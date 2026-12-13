"""지휘본부 이상 탐지 규칙 — 한 파일에 모은다 (UPGRADE_SPEC §3).

읽기 전용이다. `/api/live` 가 이미 모은 저장소·PR·노션 상태만 보고 경고 목록을 만든다.
추가 API 호출, 재실행, 머지, 이슈 생성은 하지 않는다. "복구"는 사람이나 에이전트가
붙여 넣을 `prompt:` 지시문 1줄과 노션 1줄 초안을 만드는 데까지다.

표준 라이브러리만 쓴다 — Flask 없이 `python3 command-center/test_alerts.py` 로 검증한다.

    alerts, state, summary = compute(repos, notion, now=time.time(), ...)

- repos   : `/api/live` 의 `repos` 배열(저장소별 dict)
- notion  : `/api/live` 의 `notion` 배열
- state   : 이전 호출이 돌려준 상태(cache.json 의 `alerts_state`). 없으면 None.
- summary : {"actionable", "p0", "p1", "p2", "degraded"}
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

# 프로필(PR C)의 `alerts` 키와 같은 이름을 쓴다. 나머지는 스펙 §3.1 의 고정 값.
DEFAULTS = {
    "ciFailP0": True,
    "prStaleHours": 24,
    "waitTagHours": 48,
    "cooldownMin": 30,
    "refreshSec": 60,
    "behindHours": 12,
    "mergeGapHours": 24,
    "repeatHours": 24,
    "repeatCount": 2,
    "cacheStaleMin": 30,
    "waitTags": ["[Carpe.diem확인필요]", "[꼬망확인필요]"],
    # 화이트라벨(프로필에서 덮어쓴다): 담당이 없을 때 받는 사람 · 결정 요청 태그 ·
    # 기록 페이지 이름 · 자동화 계정 로그인.
    "controller": "꼬망",
    "decisionTag": "[Carpe.diem확인필요]",
    "logName": "뮤즈 작업 기록",
    "botLogins": ["woong0327-debug"],
}

# 자동화가 만든 커밋으로 보는 규칙(수박이 inbox · 햄찌 자동 머지 · 꼬망 봇 계정).
BOT_HEADLINE_PREFIX = ("chore(inbox)",)
BOT_HEADLINE_TOKENS = ("auto-merge", "automerge", "자동 머지", "자동머지")
BOT_LOGINS = ("woong0327-debug",)

CI_BAD = ("FAILURE", "ERROR", "TIMED_OUT")
LEVEL_ORDER = {"P0": 0, "P1": 1, "P2": 2}

SIGNAL_LABEL = {
    "ci_fail": "CI 실패",
    "bot_ci_fail": "봇 커밋 CI 실패",
    "repeat_fail": "반복 실패",
    "pr_conflict": "충돌 PR",
    "pr_behind": "뒤처진 PR",
    "pr_stale": "PR 정체",
    "backlog_wait": "밀린 확인 요청",
    "merge_gap": "머지 공백",
    "degraded": "관측 불가",
}

DAY = 86400.0


# ── 도우미 ────────────────────────────────────────────────────────────────
def _epoch(iso) -> float | None:
    if not iso or not isinstance(iso, str):
        return None
    s = iso.strip().replace("Z", "+00:00")
    try:
        d = datetime.fromisoformat(s)
    except ValueError:
        # 노션 줄의 'YYYY-MM-DD HH:MM' 또는 'YYYY-MM-DD' (KST)
        for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                d = datetime.strptime(s, fmt).replace(tzinfo=KST)
                break
            except ValueError:
                d = None
        if d is None:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=KST)
    return d.timestamp()


def kst(epoch: float) -> str:
    return datetime.fromtimestamp(epoch, KST).strftime("%Y-%m-%d %H:%M")


def kst_iso(epoch: float) -> str:
    return datetime.fromtimestamp(epoch, KST).replace(microsecond=0).isoformat()


def _hours(seconds: float) -> int:
    return max(0, int(seconds // 3600))


def _sha7(sha) -> str:
    return (sha or "")[:7]


def _run_id(url) -> str:
    m = re.search(r"/actions/runs/(\d+)", url or "")
    return m.group(1) if m else ""


def is_bot_commit(repo: dict, bot_logins=None) -> str:
    """자동화 커밋이면 그 근거(짧은 문자열), 아니면 ''."""
    head = (repo.get("commit") or "").strip()
    low = head.lower()
    for p in BOT_HEADLINE_PREFIX:
        if low.startswith(p):
            return p
    for t in BOT_HEADLINE_TOKENS:
        if t in low:
            return t
    login = (repo.get("author_login") or "").strip()
    logins = BOT_LOGINS if bot_logins is None else tuple(bot_logins)
    if (login and login in logins) or login.endswith("[bot]"):
        return login
    return ""


def _ci_failed(repo: dict) -> bool:
    raw = (repo.get("ci_state") or "").upper()
    if raw:
        return raw in CI_BAD
    return repo.get("ci") == "failure"


def _agent(repo_key: str, owners: dict, fallback: str = DEFAULTS["controller"]) -> str:
    return (owners or {}).get(repo_key) or fallback


def _cfg(cfg) -> dict:
    out = dict(DEFAULTS)
    for k, v in (cfg or {}).items():
        if k in out and v is not None:
            out[k] = v
    return out


# ── 상태(쿨다운·반복 실패·뒤처짐 시작 시각) ────────────────────────────────
def _fresh_state(state) -> dict:
    s = state if isinstance(state, dict) else {}
    return {
        "v": 1,
        "seen": dict(s.get("seen") or {}),
        "fails": {k: list(v) for k, v in (s.get("fails") or {}).items() if isinstance(v, list)},
        "behind": dict(s.get("behind") or {}),
    }


def _note(state, aid, fp, now, cooldown):
    """같은 (저장소, 브랜치, 신호)는 쿨다운 동안 새 알림을 만들지 않고 횟수만 올린다."""
    seen = state["seen"]
    e = seen.get(aid)
    if not isinstance(e, dict):
        e = {"first": now, "last": now, "notified": now, "count": 1, "fp": fp}
        seen[aid] = e
        return e, True
    is_new = False
    if e.get("fp") != fp or (now - float(e.get("last") or 0)) > 2 * cooldown:
        # 새 근거(다른 커밋 등)이거나, 사라졌다가 다시 나타났다.
        e["count"] = int(e.get("count") or 1) + 1
        e["fp"] = fp
        if now - float(e.get("notified") or 0) >= cooldown:
            e["notified"] = now
            is_new = True
    e["last"] = now
    return e, is_new


# ── 알림 하나 만들기 ──────────────────────────────────────────────────────
def _make(state, now, cooldown, *, signal, level, repo_key, repo_name, branch, fp,
          title, evidence, prompt="", notion_reason="", sha="", pr=None, pr_url="",
          run_url="", agent="", detail="", dtag=DEFAULTS["decisionTag"]):
    aid = "%s|%s|%s" % (signal, repo_key, branch)
    if pr is not None:
        aid += "#%s" % pr
    e, is_new = _note(state, aid, fp, now, cooldown)
    first = float(e.get("first") or now)
    line = ""
    if notion_reason:
        line = "%s %s · %s · %s" % (dtag, kst(first), repo_name, notion_reason)
    return {
        "id": aid,
        "signal": signal,
        "label": SIGNAL_LABEL.get(signal, signal),
        "level": level,
        "actionable": level in ("P0", "P1"),
        "title": title,
        "detail": detail,
        "repo": repo_key,
        "repo_name": repo_name,
        "branch": branch,
        "sha": sha,
        "pr": pr,
        "pr_url": pr_url,
        "run_url": run_url,
        "run_id": _run_id(run_url),
        "agent": agent,
        "evidence": evidence,
        "detected_at": kst_iso(first),
        "detected_kst": kst(first) + " KST",
        "count": int(e.get("count") or 1),
        "new": is_new,
        "prompt": prompt,
        "notion": line,
    }


# ── 규칙 ──────────────────────────────────────────────────────────────────
def _ci_rules(repo, state, now, c, owners, out):
    key, name = repo.get("key") or "", repo.get("name") or repo.get("key") or ""
    branch = repo.get("branch") or "main"
    sha = repo.get("sha") or ""
    fkey = "%s|%s" % (key, branch)
    window = float(c["repeatHours"]) * 3600
    fails = [f for f in state["fails"].get(fkey, []) if isinstance(f, list) and len(f) == 2
             and now - float(f[1]) <= window]
    failed = _ci_failed(repo)
    if failed:
        mark = sha or (repo.get("committed_at") or "")
        if mark and all(f[0] != mark for f in fails):
            fails.append([mark, now])
    if fails:
        state["fails"][fkey] = fails
    else:
        state["fails"].pop(fkey, None)
    if not failed or not c["ciFailP0"]:
        return

    bot = is_bot_commit(repo, c["botLogins"])
    n = len(fails)
    if n >= int(c["repeatCount"]):
        signal, what = "repeat_fail", "CI %d시간 내 %d회 실패" % (int(c["repeatHours"]), n)
    elif bot:
        signal, what = "bot_ci_fail", "CI 실패 · 봇 커밋 %s" % bot
    else:
        signal, what = "ci_fail", "CI 실패"
    run_url = repo.get("run_url") or ""
    rid = _run_id(run_url)
    agent = _agent(key, owners, c["controller"])
    # 감지 시각은 쿨다운 상태의 첫 감지 시각을 쓴다 — 지시문에 같은 시각이 남는다.
    probe = _make(state, now, c["cooldownMin"] * 60, signal=signal, level="P0", repo_key=key,
                  repo_name=name, branch=branch, fp=sha or repo.get("committed_at") or "",
                  title="", evidence="")
    when = probe["detected_kst"]
    bits = ["commit %s" % (_sha7(sha) or "?")]
    if rid:
        bits.append("run %s" % rid)
    bits.append(when)
    prompt = "prompt: @%s [%s] %s %s (%s) — 원인 분석 → 수정 PR → 테스트 통과 후 결과 보고" % (
        agent, name, branch, what, ", ".join(bits))
    if run_url:
        prompt += " · " + run_url
    ev = [name, branch, _sha7(sha) or "커밋 ?"]
    if rid:
        ev.append("run " + rid)
    if bot:
        ev.append("봇 " + bot)
    ev.append(when)
    probe.update({
        "title": "%s %s %s" % (name, branch, what),
        "detail": (repo.get("commit") or "")[:120],
        "sha": _sha7(sha),
        "run_url": run_url,
        "run_id": rid,
        "agent": agent,
        "evidence": " · ".join(ev),
        "prompt": prompt,
        "notion": "%s %s · %s · %s %s (%s)" % (
            c["decisionTag"], when[:16], name, branch, what, _sha7(sha) or "커밋 ?"),
    })
    out.append(probe)


def _pr_rules(repo, state, now, c, owners, out, behind_live):
    key, name = repo.get("key") or "", repo.get("name") or repo.get("key") or ""
    agent = _agent(key, owners, c["controller"])
    cool = c["cooldownMin"] * 60
    for pr in repo.get("prs") or []:
        num = pr.get("number")
        if num is None:
            continue
        branch = pr.get("branch") or ""
        url = pr.get("url") or ""
        head = pr.get("head_sha") or ""
        created = _epoch(pr.get("created_at"))
        mergeable = (pr.get("mergeable") or "").upper()
        merge_state = (pr.get("merge_state") or "").upper()

        if mergeable == "CONFLICTING":
            a = _make(state, now, cool, signal="pr_conflict", level="P1", repo_key=key,
                      repo_name=name, branch=branch, pr=num, fp=head or "conflict",
                      title="%s PR #%s 충돌" % (name, num), evidence="",
                      sha=_sha7(head), pr_url=url, agent=agent)
            a["prompt"] = ("prompt: @%s [%s] PR #%s 충돌 (%s, head %s, %s) — 최신 main 위로 리베이스 → "
                           "충돌 정리 → 테스트 통과 후 푸시·결과 보고 · %s") % (
                agent, name, num, branch or "?", _sha7(head) or "?", a["detected_kst"], url)
            a["evidence"] = " · ".join(x for x in (name, branch, _sha7(head), "PR #%s" % num,
                                                     a["detected_kst"]) if x)
            a["detail"] = (pr.get("title") or "")[:120]
            a["notion"] = c["decisionTag"] + " %s · %s · PR #%s 충돌" % (
                a["detected_kst"][:16], name, num)
            out.append(a)

        bkey = "%s#%s" % (key, num)
        if merge_state == "BEHIND":
            behind_live.add(bkey)
            since = float(state["behind"].get(bkey) or now)
            state["behind"][bkey] = since
            if now - since >= float(c["behindHours"]) * 3600:
                h = _hours(now - since)
                a = _make(state, now, cool, signal="pr_behind", level="P2", repo_key=key,
                          repo_name=name, branch=branch, pr=num, fp=head or "behind",
                          title="%s PR #%s main보다 %d시간 뒤처짐" % (name, num, h), evidence="",
                          sha=_sha7(head), pr_url=url, agent=agent)
                a["prompt"] = ("prompt: @%s [%s] PR #%s main보다 %d시간 뒤처짐 (%s, head %s, %s) — "
                               "최신 main 반영(리베이스) → 테스트 통과 후 푸시 · %s") % (
                    agent, name, num, h, branch or "?", _sha7(head) or "?", a["detected_kst"], url)
                a["evidence"] = " · ".join(x for x in (name, branch, _sha7(head), "PR #%s" % num,
                                                         a["detected_kst"]) if x)
                a["detail"] = (pr.get("title") or "")[:120]
                out.append(a)

        ci = (pr.get("ci") or "").lower()
        if created is not None and ci == "success" and \
                now - created > float(c["prStaleHours"]) * 3600:
            h = _hours(now - created)
            a = _make(state, now, cool, signal="pr_stale", level="P1", repo_key=key,
                      repo_name=name, branch=branch, pr=num, fp="stale",
                      title="%s PR #%s %d시간 머지 대기" % (name, num, h), evidence="",
                      sha=_sha7(head), pr_url=url, agent=agent)
            a["prompt"] = ("prompt: @%s [%s] PR #%s %d시간 머지 대기 (CI 통과, %s, %s) — 대기 사유 확인 → "
                           "필요하면 리베이스·보완 → %s 검수 요청 후 결과 보고 · %s") % (
                agent, name, num, h, branch or "?", a["detected_kst"], c["controller"] or "리뷰어", url)
            a["evidence"] = " · ".join(x for x in (name, branch, _sha7(head), "PR #%s" % num,
                                                     "열린 지 %d시간" % h, a["detected_kst"]) if x)
            a["detail"] = (pr.get("title") or "")[:120]
            a["notion"] = c["decisionTag"] + " %s · %s · PR #%s %d시간 머지 대기(CI 통과)" % (
                a["detected_kst"][:16], name, num, h)
            out.append(a)


def _merge_gap(repo, state, now, c, owners, out):
    last = _epoch(repo.get("last_merged_at"))
    if last is None:
        return
    gap = now - last
    if gap <= float(c["mergeGapHours"]) * 3600:
        return
    key, name = repo.get("key") or "", repo.get("name") or repo.get("key") or ""
    branch = repo.get("branch") or "main"
    agent = _agent(key, owners, c["controller"])
    h = _hours(gap)
    a = _make(state, now, c["cooldownMin"] * 60, signal="merge_gap", level="P2", repo_key=key,
              repo_name=name, branch=branch, fp=repo.get("last_merged_at") or "",
              title="%s 머지 %d시간 없음" % (name, h), evidence="", agent=agent)
    a["prompt"] = ("prompt: @%s [%s] 머지 %d시간 없음 (마지막 %s KST) — 열린 PR·백로그 점검 → "
                   "다음 작업 결과 보고") % (agent, name, h, kst(last))
    a["evidence"] = "%s · %s · 마지막 머지 %s KST" % (name, branch, kst(last))
    out.append(a)


def _backlog_rules(notion, state, now, c, out):
    tags = [t for t in (c.get("waitTags") or []) if isinstance(t, str) and t]
    limit = float(c["waitTagHours"]) * 3600
    for it in notion or []:
        text = (it.get("text") or "").replace("\\", "")
        # 태그는 줄 머리(첫 '·' 앞)에 있을 때만 센다 — 본문에서 언급만 한 것은 제외.
        head = text.split("·")[0][:60]
        tag = next((t for t in tags if t in head), "")
        if not tag:
            continue
        since = _epoch(it.get("when")) or _epoch(it.get("edited_at"))
        if since is None or now - since < limit:
            continue
        h = _hours(now - since)
        digest = hashlib.sha1(text[:200].encode("utf-8")).hexdigest()[:10]
        target = c["controller"]
        log = c["logName"]
        a = _make(state, now, c["cooldownMin"] * 60, signal="backlog_wait", level="P1",
                  repo_key="notion", repo_name=log, branch=digest, fp=digest,
                  title="%s %d시간 대기" % (tag, h), evidence="", agent=target)
        what = "결정 대기" if tag == c["decisionTag"] else "확인 대기"
        if what == "결정 대기":
            who = tag.strip("[]").replace("확인필요", "").strip()
            if who:
                what = who + " 결정 대기"
        a["prompt"] = ("prompt: @%s [%s] %s %d시간 %s (%s KST, %s) — 항목 확인 → 결정·담당 배정 → "
                       "노션 항목 상태 갱신 후 결과 보고") % (
            target, log, tag, h, what, kst(since), it.get("who") or "작성자 ?")
        a["evidence"] = "%s · %s · %s KST · %d시간" % (
            log, it.get("who") or "작성자 ?", kst(since), h)
        a["detail"] = text[:120]
        a["notion"] = "%s %s · %s · %s 항목 %d시간 대기" % (
            c["decisionTag"], a["detected_kst"][:16], log, tag, h)
        out.append(a)


def _degraded(state, now, c, warnings, source, notion_source, data_age, stale_keys, out):
    causes = []
    for w in warnings or []:
        if "gh" in w or "GitHub" in w:
            causes.append(("gh", "GitHub 조회 실패 — 캐시로 표시"))
        elif "노션" in w or "notion" in w.lower():
            causes.append(("notion", "노션 조회 실패 — 캐시로 표시"))
    if data_age is not None and data_age > float(c["cacheStaleMin"]) * 60 and \
            source in ("cache", "seed", "none"):
        causes.append(("cache", "캐시가 %d분 지남" % int(data_age // 60)))
    if stale_keys and not any(k == "gh" for k, _ in causes):
        causes.append(("stale", "저장소 %d곳은 캐시 값" % len(stale_keys)))
    seen = set()
    for cause, text in causes:
        if cause in seen:
            continue
        seen.add(cause)
        a = _make(state, now, c["cooldownMin"] * 60, signal="degraded", level="P2",
                  repo_key="observe", repo_name="관측", branch=cause, fp=cause,
                  title="관측 불가 · " + text, evidence=text)
        a["actionable"] = False
        out.append(a)


# ── 진입점 ────────────────────────────────────────────────────────────────
def compute(repos, notion, *, now, owners=None, state=None, cfg=None, warnings=None,
            source="gh", notion_source="live", data_age=0.0):
    """경고 목록, 다음 상태, 요약을 돌려준다. 예외를 밖으로 던지지 않는다."""
    c = _cfg(cfg)
    st = _fresh_state(state)
    out: list = []
    behind_live: set = set()
    stale_keys = []
    for repo in repos or []:
        if not isinstance(repo, dict) or not repo.get("key"):
            continue
        if repo.get("stale"):
            # 캐시 값으로는 이상을 판정하지 않는다 — '관측 불가'로만 표시한다.
            stale_keys.append(repo["key"])
            for k in list(st["behind"]):
                if k.startswith(repo["key"] + "#"):
                    behind_live.add(k)
            continue
        try:
            _ci_rules(repo, st, now, c, owners or {}, out)
            _pr_rules(repo, st, now, c, owners or {}, out, behind_live)
            _merge_gap(repo, st, now, c, owners or {}, out)
        except Exception:
            continue
    if notion_source == "live":
        try:
            _backlog_rules(notion, st, now, c, out)
        except Exception:
            pass
    _degraded(st, now, c, warnings, source, notion_source, data_age, stale_keys, out)

    # 뒤처짐이 풀린 PR 은 시작 시각을 지운다.
    st["behind"] = {k: v for k, v in st["behind"].items() if k in behind_live}
    # 하루 넘게 다시 보이지 않은 쿨다운 기록은 버린다.
    st["seen"] = {k: v for k, v in st["seen"].items()
                  if isinstance(v, dict) and now - float(v.get("last") or 0) <= DAY}

    # 등급 순(P0 → P2), 같은 등급 안에서는 최근 감지가 위로.
    out.sort(key=lambda a: a["detected_at"], reverse=True)
    out.sort(key=lambda a: LEVEL_ORDER.get(a["level"], 9))
    summary = {
        "actionable": sum(1 for a in out if a["actionable"]),
        "p0": sum(1 for a in out if a["level"] == "P0"),
        "p1": sum(1 for a in out if a["level"] == "P1"),
        "p2": sum(1 for a in out if a["level"] == "P2" and a["signal"] != "degraded"),
        "degraded": sum(1 for a in out if a["signal"] == "degraded"),
        "refresh_sec": int(c["refreshSec"]),
    }
    return out, st, summary
