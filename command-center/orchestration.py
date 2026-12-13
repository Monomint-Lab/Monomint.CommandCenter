"""웹 AI + CLI 공용 오케스트레이션 포맷 v1 (command-center 3.5.0).

Task/Result JSON 검증과 로컬 브릿지 outbox 읽기만 한다. 표준 라이브러리만 쓰고, 파일을 쓰거나 옮기지 않는다.
규격 원본은 schemas/task.v1.json · schemas/result.v1.json, 큐 규칙은 bridge/README.md.
화면(index.html)의 `/* orch:start */` 구간이 같은 규칙을 자바스크립트로 갖고 있다 — 둘을 같이 고친다.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone

VERSION = 1
STATUSES = ("done", "blocked", "needs_review")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")
NAME_MAX = 40
TITLE_MAX = 120
BODY_MAX = 2000
SUMMARY_MAX = 300
LINE_MAX = 300
LINKS_MAX = 5
OUTBOX_MAX = 50
FILE_MAX = 64 * 1024

TASK_KEYS = {"v", "id", "from", "to", "repo", "title", "body", "createdAt", "due", "links"}
TASK_NEED = ("v", "id", "from", "to", "title", "createdAt")
RESULT_KEYS = {"v", "taskId", "by", "status", "summary", "pr", "ci", "notionLine", "finishedAt"}
RESULT_NEED = ("v", "taskId", "by", "status", "summary", "finishedAt")
CI_STATES = ("success", "failure", "pending", "none")

# 비밀·개인정보처럼 보이는 값 — 들어 있으면 통째로 거절한다(지우고 받지 않는다).
_SECRET = re.compile(
    r"ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|\bsk-[A-Za-z0-9]{16,}|\bntn_[A-Za-z0-9]{10,}"
    r"|AIza[0-9A-Za-z_-]{20,}|Bearer [A-Za-z0-9._-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}"
)
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE = re.compile(r"(?<![\d-])(?:\+?\d{1,3}[\s.-])?\d{2,4}([\s.-])\d{3,4}\1\d{4}(?![\d-])")
_SECRET_KEY = re.compile(r"(token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|cookie)", re.I)
_TIME = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$")
_HTTPS = re.compile(r"^https://[^\s<>\"']+$")


def _texts(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield str(k)
            yield from _texts(v)
    elif isinstance(value, list):
        for v in value:
            yield from _texts(v)


def leaks(doc) -> list:
    """비밀·이메일·전화로 보이는 항목 종류 목록. 빈 목록이면 깨끗하다."""
    found = []
    if isinstance(doc, dict) and any(_SECRET_KEY.search(str(k)) for k in doc):
        found.append("secret-key")
    for s in _texts(doc):
        if _SECRET.search(s) and "secret" not in found:
            found.append("secret")
        if _EMAIL.search(s) and "email" not in found:
            found.append("email")
        if _PHONE.search(s) and "phone" not in found:
            found.append("phone")
    return found


def _str(doc, key, mx, errs, need=False):
    v = doc.get(key)
    if v is None:
        if need:
            errs.append(key + ": 필요")
        return
    if not isinstance(v, str) or not v.strip() or len(v) > mx:
        errs.append("%s: 1~%d자 문자열" % (key, mx))


def validate_task(doc) -> list:
    """Task v1 검사. 오류 문장 목록(빈 목록이면 통과)."""
    if not isinstance(doc, dict):
        return ["task: 객체가 아님"]
    errs = []
    for k in TASK_NEED:
        if k not in doc:
            errs.append(k + ": 필요")
    extra = sorted(set(doc) - TASK_KEYS)
    if extra:
        errs.append("모르는 키: " + ", ".join(extra))
    if doc.get("v") != VERSION:
        errs.append("v: 1 이어야 함")
    if "id" in doc and not (isinstance(doc["id"], str) and ID_RE.match(doc["id"])):
        errs.append("id: 소문자·숫자·.-_ 3~64자")
    for k in ("from", "to"):
        _str(doc, k, NAME_MAX, errs)
    _str(doc, "repo", NAME_MAX, errs)
    _str(doc, "title", TITLE_MAX, errs)
    if "body" in doc and not (isinstance(doc["body"], str) and len(doc["body"]) <= BODY_MAX):
        errs.append("body: %d자 이하 문자열" % BODY_MAX)
    for k in ("createdAt", "due"):
        if k in doc and not (isinstance(doc[k], str) and _TIME.match(doc[k])):
            errs.append(k + ": ISO 8601 시각(시간대 포함)")
    if "links" in doc:
        ls = doc["links"]
        if not (isinstance(ls, list) and len(ls) <= LINKS_MAX and all(isinstance(u, str) and _HTTPS.match(u) for u in ls)):
            errs.append("links: https 주소 %d개 이하" % LINKS_MAX)
    lk = leaks(doc)
    if lk:
        errs.append("비밀·개인정보처럼 보이는 값: " + ", ".join(lk))
    return errs


def validate_result(doc) -> list:
    """Result v1 검사. 오류 문장 목록(빈 목록이면 통과)."""
    if not isinstance(doc, dict):
        return ["result: 객체가 아님"]
    errs = []
    for k in RESULT_NEED:
        if k not in doc:
            errs.append(k + ": 필요")
    extra = sorted(set(doc) - RESULT_KEYS)
    if extra:
        errs.append("모르는 키: " + ", ".join(extra))
    if doc.get("v") != VERSION:
        errs.append("v: 1 이어야 함")
    if "taskId" in doc and not (isinstance(doc["taskId"], str) and ID_RE.match(doc["taskId"])):
        errs.append("taskId: 소문자·숫자·.-_ 3~64자")
    _str(doc, "by", NAME_MAX, errs)
    if "status" in doc and doc["status"] not in STATUSES:
        errs.append("status: " + "|".join(STATUSES))
    _str(doc, "summary", SUMMARY_MAX, errs)
    if "pr" in doc and not (isinstance(doc["pr"], str) and _HTTPS.match(doc["pr"]) and doc["pr"].startswith("https://github.com/")):
        errs.append("pr: https://github.com/… 주소")
    if "ci" in doc and doc["ci"] not in CI_STATES:
        errs.append("ci: " + "|".join(CI_STATES))
    if "notionLine" in doc and not (isinstance(doc["notionLine"], str) and 0 < len(doc["notionLine"]) <= LINE_MAX and "\n" not in doc["notionLine"]):
        errs.append("notionLine: 한 줄 %d자 이하" % LINE_MAX)
    if "finishedAt" in doc and not (isinstance(doc["finishedAt"], str) and _TIME.match(doc["finishedAt"])):
        errs.append("finishedAt: ISO 8601 시각(시간대 포함)")
    lk = leaks(doc)
    if lk:
        errs.append("비밀·개인정보처럼 보이는 값: " + ", ".join(lk))
    return errs


def _sort_key(doc):
    try:
        return datetime.fromisoformat(doc["finishedAt"].replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0


def read_outbox(bridge_dir: str, limit: int = OUTBOX_MAX):
    """bridge/outbox/*.result.json 을 읽기만 한다. (results, info) 를 돌려준다.

    - 64KB 넘는 파일, 깨진 JSON, 규격 밖 결과는 건너뛰고 `skipped`에만 센다(내용은 돌려주지 않음).
    - 같은 taskId 는 finishedAt 이 가장 늦은 것 하나만.
    - 폴더가 없으면 빈 목록과 `state: "none"`.
    """
    outbox = os.path.join(bridge_dir, "outbox")
    info = {"state": "none", "read": 0, "skipped": 0}
    if not os.path.isdir(outbox):
        return [], info
    info["state"] = "ok"
    best = {}
    try:
        names = sorted(os.listdir(outbox))
    except OSError:
        info["state"] = "error"
        return [], info
    for name in names:
        if not name.endswith(".result.json") or name.startswith("."):
            continue
        path = os.path.join(outbox, name)
        try:
            if not os.path.isfile(path) or os.path.islink(path) or os.path.getsize(path) > FILE_MAX:
                info["skipped"] += 1
                continue
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
        except Exception:
            info["skipped"] += 1
            continue
        if validate_result(doc):
            info["skipped"] += 1
            continue
        info["read"] += 1
        cur = best.get(doc["taskId"])
        if cur is None or _sort_key(doc) >= _sort_key(cur):
            best[doc["taskId"]] = doc
    results = sorted(best.values(), key=_sort_key, reverse=True)[: max(0, int(limit))]
    for r in results:
        r["source"] = "bridge"
    return results, info


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
