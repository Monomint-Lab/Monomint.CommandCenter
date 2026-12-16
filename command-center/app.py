"""지휘본부(command center) — 미니앱 백엔드.

읽기 전용이다. GitHub(gh CLI → REST → 캐시)와 노션 '뮤즈 작업 기록'을 조회해
JSON 으로만 돌려준다. 쓰기·전송 명령은 쓰지 않는다.

조직 정보(저장소 · 팀 · 링크 · 라이브 앱 · 노션 기록 페이지 · 경고 기준)는 전부 같은 폴더의
profile.json 한 파일에서 읽는다(PROFILE_FILE 환경변수로 바꿀 수 있음). 이 파일에는 조직 값이 없다.

라우트
  GET /api/load  : 프로필 + 화면 뼈대(저장소 · 팀 · 링크 · 라이브 앱) + 마지막 스냅샷
  GET /api/live  : 지금 상태(gh 병렬 조회, 6초 예산, 실패 시 cache.json)
                   + alerts: 이상 탐지 목록(alerts.py, 읽기 전용 — 지시문만 만든다)
  GET /api/health: 살아있는지
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from flask import Flask, jsonify, send_file

app = Flask(__name__)

# 이상 탐지 규칙(같은 폴더의 alerts.py). 없거나 깨져도 /api/live 는 그대로 동작한다.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    import alerts as _alerts
except Exception:  # pragma: no cover
    _alerts = None

# 웹 AI + CLI 공용 포맷(같은 폴더의 orchestration.py). 브릿지 outbox 를 읽기만 한다.
try:
    import orchestration as _orch
except Exception:  # pragma: no cover
    _orch = None

APP_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR") or APP_DIR
CACHE_FILE = os.path.join(DATA_DIR, "cache.json")
BRIDGE_DIR = os.environ.get("BRIDGE_DIR") or os.path.join(DATA_DIR, "bridge")
SEED_FILE = os.path.join(APP_DIR, "seed.json")

KST = timezone(timedelta(hours=9))
GH_BUDGET = 6.0          # gh 조회 전체 예산(초) — 요청 상한 10초 안쪽
NOTION_BUDGET = 5.0
REST_TTL = 3600          # gh 가 막혔을 때만 쓰는 REST 보조 경로의 최소 간격(초)
PROFILE_FILE = os.environ.get("PROFILE_FILE") or os.path.join(APP_DIR, "profile.json")

# ── 프로필(profile.json) ──────────────────────────────────────────────────
# 조직 값은 profile.json 에만 있다. 여기에는 빈 뼈대만 둔다 — 파일이 없거나 키가 빠지면
# 이 뼈대로 채우고, 채운 경로를 /api/load 의 profile_filled 로 알려 화면이 1줄 안내한다.
SCHEMA_VERSION = 1
_SKELETON = {
    "schemaVersion": SCHEMA_VERSION,
    "profile": {
        "id": "default",
        "displayName": "Command Center",
        "brand": {"name": "Command Center", "mark": "CC", "accent": "", "locale": "ko",
                  "timezone": "Asia/Seoul", "tagline": ""},
        "github": {"owner": "", "repos": []},
        "notion": {"logPageId": "", "logName": "", "items": 10, "waitTags": [], "decisionLabel": ""},
        "agents": [],
        "prompts": {"all": "", "quick": [], "oneShot": []},
        "liveApps": [],
        "links": {"notion": [], "web": []},
        "alerts": {},
    },
}
_SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
_SAFE_KEY = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
_NOTION_ID = re.compile(r"^[0-9a-fA-F-]{32,36}$")
# 비밀 금지: 이런 이름의 키는 읽는 즉시 버린다(스키마에 없는 키여도).
_SECRET_KEY = re.compile(r"(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|cookie)", re.I)
_profile_cache = {"mtime": None, "value": None}


def _strip_secrets(value):
    if isinstance(value, dict):
        return {k: _strip_secrets(v) for k, v in value.items() if not _SECRET_KEY.search(str(k))}
    if isinstance(value, list):
        return [_strip_secrets(v) for v in value]
    return value


def _fill(target, base, path, filled):
    """base 에 있는 키가 target 에 없거나 타입이 다르면 base 값으로 채운다. 모르는 키는 그대로 둔다."""
    for key, default in base.items():
        here = path + "." + key if path else key
        cur = target.get(key)
        if isinstance(default, dict):
            if not isinstance(cur, dict):
                target[key] = json.loads(json.dumps(default))
                filled.append(here)
            else:
                _fill(cur, default, here, filled)
        elif cur is None or (isinstance(default, list) and not isinstance(cur, list)) or \
                (isinstance(default, str) and not isinstance(cur, str)) or \
                (isinstance(default, int) and not isinstance(cur, (int, float))):
            target[key] = json.loads(json.dumps(default))
            filled.append(here)


def _normalize(doc):
    """profile.json → (문서, 채운 경로들, 오류 1줄). 예외를 밖으로 던지지 않는다."""
    filled, error = [], ""
    if not isinstance(doc, dict) or doc.get("schemaVersion") != SCHEMA_VERSION or \
            not isinstance(doc.get("profile"), dict):
        error = "profile.json 을 읽지 못해 빈 프로필로 시작합니다"
        doc = {}
    doc = _strip_secrets(json.loads(json.dumps(doc)))
    _fill(doc, _SKELETON, "", filled)
    p = doc["profile"]
    gh = p["github"]
    if gh.get("owner") and not _SAFE_NAME.match(str(gh["owner"])):
        gh["owner"] = ""
        filled.append("profile.github.owner")
    repos, seen = [], set()
    for r in gh.get("repos") or []:
        if not isinstance(r, dict):
            continue
        key, name = str(r.get("key") or ""), str(r.get("name") or "")
        if not _SAFE_KEY.match(key) or not _SAFE_NAME.match(name) or key in seen:
            continue
        seen.add(key)
        repos.append(r)
    gh["repos"] = repos
    p["agents"] = [a for a in p.get("agents") or []
                   if isinstance(a, dict) and a.get("id") and a.get("name")]
    nid = str(p["notion"].get("logPageId") or "")
    if nid and not _NOTION_ID.match(nid):
        p["notion"]["logPageId"] = ""
    return doc, filled, error


def _profile():
    """현재 프로필(dict). 파일이 바뀌면 다시 읽는다 — profile.json 교체만으로 화면이 바뀐다."""
    try:
        mtime = os.path.getmtime(PROFILE_FILE)
    except OSError:
        mtime = -1
    if _profile_cache["value"] is None or _profile_cache["mtime"] != mtime:
        _profile_cache["value"] = _normalize(_read_json(PROFILE_FILE))
        _profile_cache["mtime"] = mtime
    return _profile_cache["value"]


def _p():
    return _profile()[0]["profile"]


def _repos():
    return _p()["github"]["repos"]


def _owner():
    return _p()["github"]["owner"]


def _controller():
    """repos 에 "*" 를 가진 첫 에이전트(없으면 첫 에이전트)의 이름."""
    agents = _p()["agents"]
    for a in agents:
        if "*" in (a.get("repos") or []):
            return a["name"]
    return agents[0]["name"] if agents else ""


def _owners():
    """저장소 키 → 담당 이름. repo.owner → agents[].repos 에 그 키가 있는 첫 에이전트 → 컨트롤 타워."""
    out, agents = {}, _p()["agents"]
    for r in _repos():
        who = r.get("owner") or ""
        if not who:
            for a in agents:
                if r["key"] in (a.get("repos") or []):
                    who = a["name"]
                    break
        out[r["key"]] = who or _controller()
    return out


def _alert_cfg():
    """프로필의 alerts + 화이트라벨 값(컨트롤 타워 · 결정 태그 · 기록 이름) → alerts.compute 설정."""
    p = _p()
    cfg = dict(p.get("alerts") or {})
    tags = ["[%s]" % str(t).strip("[]") for t in (p["notion"].get("waitTags") or []) if str(t).strip("[]")]
    if tags:
        cfg["waitTags"] = tags
        cfg["decisionTag"] = tags[0]
    if _controller():
        cfg["controller"] = _controller()
    if p["notion"].get("logName"):
        cfg["logName"] = p["notion"]["logName"]
    return cfg


# ── 도우미 ────────────────────────────────────────────────────────────────
def _now_iso() -> str:
    return datetime.now(KST).replace(microsecond=0).isoformat()


def _env() -> dict:
    env = dict(os.environ)
    env.setdefault("GH_CONFIG_DIR", "/tmp/pickle-gh")
    env.setdefault("GH_NO_UPDATE_NOTIFIER", "1")
    env.setdefault("GH_PROMPT_DISABLED", "1")
    env.setdefault("GH_PAGER", "cat")
    env.setdefault("NO_COLOR", "1")
    return env


def _read_json(path: str):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return None


def _write_json(path: str, payload) -> None:
    """원자적으로 쓴다 — 동시 요청이 반쯤 쓴 파일을 읽지 않도록."""
    try:
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp, path)
    except Exception:
        pass


def _run(cmd, timeout):
    try:
        return subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, env=_env()
        )
    except Exception:
        return None


def _kst_date(iso: str) -> str:
    """UTC ISO 시각을 KST 날짜(YYYY-MM-DD)로."""
    try:
        d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except Exception:
        return ""
    return d.astimezone(KST).date().isoformat()


def _map_ci(state) -> str:
    s = (state or "").upper()
    if s in ("SUCCESS",):
        return "success"
    if s in ("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE"):
        return "failure"
    if s in ("PENDING", "EXPECTED", "IN_PROGRESS", "QUEUED"):
        return "pending"
    return "none"


# ── GitHub: gh CLI 한 번에 ────────────────────────────────────────────────
def _graphql_query(full: bool = True) -> str:
    """full=True 면 이상 탐지에 필요한 필드(커밋 SHA·작성자·CI run 링크·PR 충돌/뒤처짐·
    PR 머리 커밋 CI)까지 한 번에 받는다. 실패하면 _fetch_gh 가 기본 질의로 한 번 더 시도한다."""
    if full:
        commit = ("oid messageHeadline committedDate author{name user{login}} "
                  "statusCheckRollup{state contexts(first:30){nodes{__typename "
                  "... on CheckRun{name conclusion detailsUrl} "
                  "... on StatusContext{context state targetUrl}}}}")
        pr_extra = (" mergeable mergeStateStatus "
                    "commits(last:1){nodes{commit{oid statusCheckRollup{state}}}}")
    else:
        commit = "messageHeadline committedDate statusCheckRollup{state}"
        pr_extra = ""
    parts = []
    owner = _owner()
    for i, r in enumerate(_repos()):
        parts.append(
            'r%d: repository(owner:"%s", name:"%s"){'
            "isPrivate nameWithOwner pushedAt "
            "defaultBranchRef{name target{... on Commit{%s}}} "
            "pullRequests(states:OPEN, first:20){totalCount nodes{number title url isDraft "
            "headRefName createdAt author{login}%s}} "
            "merged: pullRequests(states:MERGED, first:8, orderBy:{field:UPDATED_AT, direction:DESC})"
            "{nodes{number mergedAt}}"
            "}" % (i, owner, r["name"], commit, pr_extra)
        )
    return "query{" + " ".join(parts) + "}"


_RUN_URL = re.compile(r"^(https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/actions/runs/\d+)")
_BAD_CHECK = ("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED")


def _run_url(rollup) -> str:
    """CI run 링크 — 실패한 검사를 먼저, 없으면 첫 GitHub Actions run. github.com 만 받는다."""
    nodes = (((rollup or {}).get("contexts") or {}).get("nodes") or [])
    ranked = sorted(
        nodes,
        key=lambda n: 0 if ((n or {}).get("conclusion") or (n or {}).get("state") or "").upper()
        in _BAD_CHECK else 1,
    )
    for n in ranked:
        m = _RUN_URL.match((n or {}).get("detailsUrl") or (n or {}).get("targetUrl") or "")
        if m:
            return m.group(1)
    return ""


def _repo_payload(meta, node, source, fetched_at):
    branch = (node.get("defaultBranchRef") or {}).get("name") or "main"
    target = (node.get("defaultBranchRef") or {}).get("target") or {}
    prs = []
    for pr in ((node.get("pullRequests") or {}).get("nodes") or []):
        head = ((((pr.get("commits") or {}).get("nodes") or [{}])[-1] or {}).get("commit") or {})
        prs.append({
            "number": pr.get("number"),
            "title": (pr.get("title") or "").strip(),
            "url": pr.get("url") or "",
            "draft": bool(pr.get("isDraft")),
            "branch": pr.get("headRefName") or "",
            "created_at": pr.get("createdAt") or "",
            "author": ((pr.get("author") or {}).get("login") or ""),
            "mergeable": pr.get("mergeable") or "",
            "merge_state": pr.get("mergeStateStatus") or "",
            "head_sha": head.get("oid") or "",
            "ci": _map_ci((head.get("statusCheckRollup") or {}).get("state")) if head else "",
        })
    prs.sort(key=lambda p: p.get("number") or 0, reverse=True)
    total = int((node.get("pullRequests") or {}).get("totalCount") or len(prs))
    today = datetime.now(KST).date().isoformat()
    merged_today = 0
    last_merged = ""
    merged_nodes = ((node.get("merged") or {}).get("nodes") or [])
    merged_capped = len(merged_nodes) >= 8
    for m in merged_nodes:
        when = m.get("mergedAt") or ""
        if not when:
            continue
        if not last_merged or when > last_merged:
            last_merged = when
        if _kst_date(when) == today:
            merged_today += 1
    return {
        "key": meta["key"],
        "name": meta["name"],
        "private": bool(node.get("isPrivate")),
        "branch": branch,
        "commit": (target.get("messageHeadline") or "").strip(),
        "committed_at": target.get("committedDate") or "",
        "ci": _map_ci(((target.get("statusCheckRollup") or {}).get("state"))),
        "ci_state": ((target.get("statusCheckRollup") or {}).get("state") or "").upper(),
        "sha": target.get("oid") or "",
        "author_login": (((target.get("author") or {}).get("user") or {}).get("login") or ""),
        "author_name": ((target.get("author") or {}).get("name") or ""),
        "run_url": target.get("run_url") or _run_url(target.get("statusCheckRollup")),
        "prs": prs,
        "pr_count": total,
        "merged_today": merged_today,
        "merged_more": merged_capped,
        "last_merged_at": last_merged,
        "source": source,
        "fetched_at": fetched_at,
        "stale": False,
    }


def _fetch_gh():
    """모든 저장소를 GraphQL 한 번으로. 실패하면 None."""
    started = time.time()
    proc = _run(["gh", "api", "graphql", "-f", "query=" + _graphql_query(True)], GH_BUDGET)
    if proc is None or proc.returncode != 0 or not (proc.stdout or "").strip():
        # 확장 필드가 막힌 환경이면 v3.0 질의로 한 번 더(남은 예산 안에서).
        left = GH_BUDGET - (time.time() - started)
        if left < 1.5:
            return None, round(time.time() - started, 2)
        proc = _run(["gh", "api", "graphql", "-f", "query=" + _graphql_query(False)], left)
        if proc is None or proc.returncode != 0 or not (proc.stdout or "").strip():
            return None, round(time.time() - started, 2)
    try:
        data = json.loads(proc.stdout).get("data") or {}
    except Exception:
        return None, round(time.time() - started, 2)
    fetched_at = _now_iso()
    out = {}
    for i, meta in enumerate(_repos()):
        node = data.get("r%d" % i)
        if isinstance(node, dict):
            out[meta["key"]] = _repo_payload(meta, node, "gh", fetched_at)
    return (out or None), round(time.time() - started, 2)


# ── GitHub: REST 보조(공개 저장소만, gh 가 막혔을 때) ─────────────────────
def _rest_one(meta, rate, deadline=None):
    """requests 로 공개 저장소 하나. 실패하면 None. rate 는 남은 호출 수를 담는 dict."""

    def timeup():
        return deadline is not None and time.time() > deadline

    try:
        import requests
    except Exception:
        return None
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "command-center"}
    base = "https://api.github.com/repos/%s/%s" % (_owner(), meta["name"])
    try:
        if timeup():
            return None
        r = requests.get(base, headers=headers, timeout=3)
        if rate.get("left") is None:
            try:
                rate["left"] = int(r.headers.get("X-RateLimit-Remaining") or 0)
            except Exception:
                rate["left"] = 0
        if r.status_code != 200:
            return None
        repo = r.json()
        branch = repo.get("default_branch") or "main"

        commit = {}
        if timeup():
            return None
        cr = requests.get(base + "/commits/" + branch, headers=headers, timeout=3)
        if cr.status_code == 200:
            c = cr.json()
            commit = {
                "oid": c.get("sha") or "",
                "messageHeadline": ((c.get("commit") or {}).get("message") or "").split("\n")[0],
                "committedDate": ((c.get("commit") or {}).get("committer") or {}).get("date") or "",
                "author": {"name": ((c.get("commit") or {}).get("author") or {}).get("name") or "",
                           "user": {"login": ((c.get("author") or {}).get("login") or "")}},
            }

        ci_state = ""
        run_link = ""
        if timeup():
            return None
        rr = requests.get(base + "/actions/runs?per_page=1", headers=headers, timeout=3)
        if rr.status_code == 200:
            runs = ((rr.json() or {}).get("workflow_runs") or [])
            if runs:
                ci_state = runs[0].get("conclusion") or runs[0].get("status") or ""
                m = _RUN_URL.match(runs[0].get("html_url") or "")
                run_link = m.group(1) if m else ""

        pr_nodes = []
        pr_total = 0
        # open_issues_count 가 0이면 열린 PR 도 없다 — 호출 한 번을 아긴다.
        pr = None
        if int(repo.get("open_issues_count") or 0) > 0 and not timeup():
            pr = requests.get(base + "/pulls?state=open&per_page=20", headers=headers, timeout=3)
        if pr is not None and pr.status_code == 200:
            items = pr.json() or []
            pr_total = len(items)
            for it in items:
                pr_nodes.append({
                    "number": it.get("number"),
                    "title": (it.get("title") or "").strip(),
                    "url": it.get("html_url") or "",
                    "isDraft": bool(it.get("draft")),
                    "headRefName": ((it.get("head") or {}).get("ref") or ""),
                    "createdAt": it.get("created_at") or "",
                    "author": {"login": ((it.get("user") or {}).get("login") or "")},
                })
    except Exception:
        return None

    node = {
        "isPrivate": bool(repo.get("private")),
        "defaultBranchRef": {"name": branch, "target": dict(
            commit, statusCheckRollup={"state": ci_state}, run_url=run_link)},
        "pullRequests": {"totalCount": pr_total, "nodes": pr_nodes},
    }
    return _repo_payload(meta, node, "rest", _now_iso())


def _fetch_rest(keys, deadline=None):
    """keys 저장소만 REST 로. 남은 호출이 빠듯하면 아무것도 하지 않는다."""
    targets = [m for m in _repos() if m["key"] in keys]
    if not targets:
        return {}
    if deadline is not None and time.time() > deadline:
        return {}
    # /rate_limit 은 한도에서 빠지지 않는 무료 확인이다.
    try:
        import requests

        probe = requests.get("https://api.github.com/rate_limit", timeout=2.5)
        core = ((probe.json() or {}).get("resources") or {}).get("core") or {}
        left = int(core.get("remaining") or 0)
    except Exception:
        return {}
    # 저장소 9개에 약 28회가 필요하다.
    if left < 30:
        return {}

    rate = {"left": left}
    out = {}
    first = _rest_one(targets[0], rate, deadline)
    if first:
        out[first["key"]] = first
    rest = targets[1:]
    if not rest:
        return out
    try:
        with ThreadPoolExecutor(max_workers=6) as pool:
            for payload in pool.map(lambda m: _rest_one(m, rate, deadline), rest):
                if payload:
                    out[payload["key"]] = payload
    except Exception:
        pass
    return out


# ── 노션: 뮤즈 작업 기록 상단 ─────────────────────────────────────────────


def _parse_notion_item(block: dict) -> dict:
    """'[완료] 이름 · 2026-12-13 03:15 · …' 에서 누가/언제/종류를 뽑는다."""
    text = " ".join((block.get("text") or "").split())
    head = text.split("·")[0][:90]
    who = ""
    # 프로필에 등록된 에이전트 이름(긴 이름부터 — "이름1"이 "이름"보다 먼저 맞게).
    for name in sorted((a["name"] for a in _p()["agents"]), key=len, reverse=True):
        if name in text[:90]:
            who = name
            break
    kind = ""
    for token, label in (("확인필요", "확인 필요"), ("긴급", "긴급"),
                         ("완료", "완료"), ("착수", "착수"), ("진행", "진행")):
        if token in head:
            kind = label
            break
    when = ""
    m = re.search(r"(20\d\d-\d\d-\d\d)", text[:160])
    if m:
        when = m.group(1)
        t = re.search(r"(\d{1,2}:\d{2})", text[:160])
        if t:
            when = when + " " + t.group(1)
    return {
        "text": text[:400],
        "type": block.get("type") or "",
        "who": who,
        "kind": kind,
        "when": when,
        "edited_at": block.get("last_edited_time") or "",
    }


def _fetch_notion():
    notion = _p()["notion"]
    if not notion.get("logPageId"):
        return None
    items_n = max(1, min(100, int(notion.get("items") or 10)))
    proc = _run(
        ["notion", "blocks", "list", notion["logPageId"], "--limit", str(items_n)],
        NOTION_BUDGET,
    )
    if proc is None or proc.returncode != 0 or not (proc.stdout or "").strip():
        return None
    try:
        body = json.loads(proc.stdout)
    except Exception:
        return None
    if not body.get("ok"):
        return None
    blocks = ((body.get("data") or {}).get("blocks") or [])
    items = []
    for b in blocks:
        item = _parse_notion_item(b)
        if len(item["text"]) < 4:
            continue
        items.append(item)
    return items or None


# ── 캐시 ──────────────────────────────────────────────────────────────────
def _load_cache():
    cache = _read_json(CACHE_FILE)
    if isinstance(cache, dict) and isinstance(cache.get("repos"), dict):
        return cache
    # 개발용 오프라인 스냅샷(seed_data.py)은 선택이다 — 저장소에는 넣지 않는다.
    # 없으면 빈 뼈대로 시작해 첫 /api/live 호출에서 gh로 채운다.
    try:
        from seed_data import SEED as _SEED
    except Exception:
        _SEED = None
    seed = _SEED
    if isinstance(seed, dict) and isinstance(seed.get("repos"), dict):
        seed = dict(seed)
        seed["source"] = "seed"
        seed["seeded"] = True
        return seed
    return {"captured_at": "", "source": "none", "repos": {}, "notion": []}


def _placeholder(meta) -> dict:
    return {
        "key": meta["key"], "name": meta["name"], "private": None,
        "branch": "", "commit": "", "committed_at": "", "ci": "unknown",
        "prs": [], "pr_count": 0, "merged_today": 0, "merged_more": False, "last_merged_at": "",
        "source": "none", "fetched_at": "", "stale": True,
    }


def _merge(cache, fresh):
    """새로 받은 것 → 이전 캐시 → 빈 칸 순서로 저장소 9개를 채운다."""
    merged = []
    for meta in _repos():
        payload = fresh.get(meta["key"]) if fresh else None
        if payload:
            merged.append(payload)
            continue
        old = (cache.get("repos") or {}).get(meta["key"])
        if old:
            kept = dict(old)
            kept["stale"] = True
            kept["source"] = old.get("source") or "cache"
            merged.append(kept)
        else:
            merged.append(_placeholder(meta))
    return merged


def _age_seconds(cache) -> float:
    stamp = cache.get("fetched_epoch")
    if isinstance(stamp, (int, float)):
        return max(0.0, time.time() - float(stamp))
    return 1e9


# ── 이상 탐지 ────────────────────────────────────────────────────────────
def _compute_alerts(repos_payload, notion, cache, warnings, source, notion_source, data_age):
    """alerts.py 로 경고 목록을 만든다. 실패해도 빈 목록 + 열화 경고 1건으로 끝난다."""
    empty = {"actionable": 0, "p0": 0, "p1": 0, "p2": 0, "degraded": 0, "refresh_sec": 60}
    if _alerts is None:
        return [], cache.get("alerts_state"), empty
    try:
        return _alerts.compute(
            repos_payload, notion, now=time.time(), owners=_owners(), cfg=_alert_cfg(),
            state=cache.get("alerts_state"), warnings=warnings, source=source,
            notion_source=notion_source, data_age=data_age,
        )
    except Exception:
        return [], cache.get("alerts_state"), empty


# ── 라우트 ────────────────────────────────────────────────────────────────
@app.get("/api/load")
def load():
    cache = _load_cache()
    doc, filled, error = _profile()
    p = doc["profile"]
    return jsonify(
        ok=True,
        version=1,
        profile=doc,
        profile_filled=filled,
        profile_error=error,
        # 아래는 v3.0 화면과의 호환용 — 모두 profile 에서 나온다.
        owner=p["github"]["owner"],
        repos=p["github"]["repos"],
        team=p["agents"],
        live_apps=p["liveApps"],
        notion_links=p["links"]["notion"],
        web_links=p["links"]["web"],
        notion_log_id=p["notion"]["logPageId"],
        snapshot={
            "captured_at": cache.get("captured_at") or "",
            "source": cache.get("source") or "none",
            "notion": cache.get("notion") or [],
            "repos": [
                {
                    "key": r.get("key"),
                    "commit": r.get("commit"),
                    "committed_at": r.get("committed_at"),
                    "ci": r.get("ci"),
                    "private": r.get("private"),
                    "pr_count": r.get("pr_count"),
                    "prs": r.get("prs") or [],
                    "merged_today": r.get("merged_today") or 0,
                    "merged_more": bool(r.get("merged_more")),
                    "last_merged_at": r.get("last_merged_at") or "",
                    "source": r.get("source"),
                    "stale": r.get("stale"),
                }
                for r in _merge(cache, None)
            ],
        },
    )


@app.get("/api/live")
def live():
    started = time.time()
    cache = _load_cache()
    fresh, warnings = {}, []
    gh_secs = 0.0

    # gh(6초)와 노션(5초)은 서로 기다릴 이유가 없다 — 같이 돌린다.
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_gh = pool.submit(_fetch_gh)
        f_notion = pool.submit(_fetch_notion)
        try:
            fresh_gh, gh_secs = f_gh.result(timeout=GH_BUDGET + 1.0)
        except Exception:
            fresh_gh, gh_secs = None, GH_BUDGET
        try:
            notion = f_notion.result(timeout=NOTION_BUDGET + 1.0)
        except Exception:
            notion = None

    if fresh_gh:
        fresh.update(fresh_gh)
    else:
        warnings.append("gh CLI 조회 실패 — 캐시로 표시")

    # gh 가 못 채운 저장소가 있고, 캐시가 오래됐고, 시간이 남을 때만 공개 REST 로 보조한다.
    missing = [m["key"] for m in _repos() if m["key"] not in fresh]
    if missing and _age_seconds(cache) > REST_TTL and (time.time() - started) < 4.0:
        try:
            fresh.update(_fetch_rest(set(missing), deadline=started + 8.5) or {})
        except Exception:
            pass

    if notion is None:
        notion = cache.get("notion") or []
        notion_source = "cache" if notion else "none"
        warnings.append("노션 조회 실패 — 캐시로 표시")
    else:
        notion_source = "live"

    sources = {p.get("source") for p in fresh.values()}
    if "gh" in sources:
        source = "gh"
    elif "rest" in sources:
        source = "rest"
    elif cache.get("source") in ("gh", "rest") and cache.get("repos"):
        source = "cache"
    else:
        source = cache.get("source") or "cache"

    repos_payload = _merge(cache, fresh)
    totals = {
        "repos": len(repos_payload),
        "prs": sum(int(r.get("pr_count") or 0) for r in repos_payload),
        "merged_today": sum(int(r.get("merged_today") or 0) for r in repos_payload),
        "merged_capped": sum(1 for r in repos_payload if r.get("merged_more")),
        "ci_ok": sum(1 for r in repos_payload if r.get("ci") == "success"),
        "ci_bad": sum(1 for r in repos_payload if r.get("ci") == "failure"),
        "ci_other": sum(1 for r in repos_payload if r.get("ci") not in ("success", "failure")),
        "private": sum(1 for r in repos_payload if r.get("private") is True),
    }
    data_age = 0.0 if fresh else _age_seconds(cache)
    alert_list, alert_state, alert_summary = _compute_alerts(
        repos_payload, notion, cache, warnings, source, notion_source, data_age)
    results, bridge_info = [], {"state": "off", "read": 0, "skipped": 0}
    if _orch is not None:
        try:
            results, bridge_info = _orch.read_outbox(BRIDGE_DIR)
        except Exception:  # pragma: no cover - 브릿지가 깨져도 보드는 뜬다
            results, bridge_info = [], {"state": "error", "read": 0, "skipped": 0}
    payload = {
        "ok": True,
        "captured_at": _now_iso(),
        "source": source,
        "notion_source": notion_source,
        "gh_seconds": gh_secs,
        "warnings": warnings,
        "repos": repos_payload,
        "notion": notion,
        "totals": totals,
        "alerts": alert_list,
        "alerts_summary": alert_summary,
        "results": results,
        "bridge": bridge_info,
    }

    # 캐시는 '마지막으로 실제로 받아온 것'을 남긴다. 하나도 못 받았으면 그대로 둔다.
    if fresh or notion_source == "live":
        stored = {
            "captured_at": payload["captured_at"],
            "fetched_epoch": time.time(),
            "source": source,
            "repos": {p["key"]: p for p in payload["repos"] if not p.get("stale")},
            "notion": notion if notion_source == "live" else (cache.get("notion") or []),
            "alerts_state": alert_state,
        }
        # 이전 캐시에만 있던 저장소도 버리지 않는다.
        for key, old in (cache.get("repos") or {}).items():
            stored["repos"].setdefault(key, old)
        _write_json(CACHE_FILE, stored)

    return jsonify(payload)


@app.get("/")
def index():
    """로컬 단독 실행용 — index.html과 API를 같은 오리진에서 서빙한다.

    미니앱 런타임에서는 플랫폼이 index.html을 직접 서빙하고 /api만 프록시하므로
    이 라우트는 로컬 `python3 app.py` 확인용이다.
    """
    return send_file(os.path.join(APP_DIR, "index.html"), mimetype="text/html")


@app.get("/api/health")
def health():
    has_seed = os.path.exists(SEED_FILE) or os.path.exists(os.path.join(APP_DIR, "seed_data.py"))
    return jsonify(ok=True, data_dir=DATA_DIR, has_seed=has_seed)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8123, debug=False)
