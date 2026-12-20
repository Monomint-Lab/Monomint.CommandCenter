"""board.json 생성기 — GitHub Pages 정적 배포용(읽기 전용).

지휘본부 서버(command-center/app.py)의 /api/load · /api/live 응답을 Actions 안에서 한 번 만들어
board.json 한 파일({ load, live })로 씁니다. 화면(index.html)은 서버 API가 없으면 이 파일을 읽습니다.

- GitHub: 서버와 같은 경로(gh CLI GraphQL → 공개 REST)를 씁니다. Actions 에서는 GH_TOKEN(=GITHUB_TOKEN)으로
  공개 저장소만 보이고, 비공개 저장소는 '관측 불가(stale)' 칸으로 남습니다.
- 노션: `notion` CLI 대신 노션 공개 API를 NOTION_TOKEN(Actions 시크릿)으로 읽습니다. 토큰이 없거나
  실패하면 노션 칸만 비고 나머지는 그대로 만들어집니다. 토큰 값은 출력·파일 어디에도 쓰지 않습니다.
- 공개 페이지에 올라가므로 노션 줄에서 이메일 · 전화번호 · 토큰처럼 보이는 값을 지우고 씁니다.
- 모듈5: 프로필의 운영 중 서비스(liveApps) https 주소마다 GET 1회로 응답 상태 · 걸린 시간 ·
  GA(gtag) · 광고(AdSense) 태그 유무를 확인해 live.services 에 넣습니다(키·로그인 없음).
- 운영 한눈에: 프로필 notion.usagePageId(「토큰 점검표」) · notion.promoPageId(「홍보 기록」)의 표를 머리줄 이름으로
  읽어 live.usage · live.promo({ ok, rows, why })에 넣습니다. 못 읽으면 ok=False 와 이유 1줄만 — 화면은 '못 봄'.
- 결정할 일 · 파트 카드 · 향후 일정: notion.statusPageId(「일 현황표」의 「대표님이 할 것」 표 + 확인 시각)와
  notion.planPageId(「파트별 현황·계획」의 파트 표 + 「날짜별 큰 일정」·「매일 반복」 목록)를 live.decisions · live.plan 에 넣습니다.
  노션 일 현황표가 기준이고 화면은 거울입니다. 못 읽으면 ok=False 와 이유 1줄 — 화면은 '못 봄'(짐작한 숫자 없음).
- 관리 한눈에(v4.5): 같은 「일 현황표」의 '오늘 한눈에' 3줄 · 「담당별 상태」 · 「지금 하는 일」 표를 live.status 에 넣습니다.
  판이 멈췄는지 화면이 알 수 있게 live.generated_at 도 싣습니다. 「💡 아이디어 뱅크」 데이터베이스(notion.ideasDbId)는 live.ideas.
- 서비스 찾기: 루트 허브의 공개 목록 파일(directory.catalogUrl) + 노션 「📦 서비스 현황」(notion.servicesDbId) + 프로필 liveApps 를
  주소로 합쳐 live.directory 에 넣고, 주소마다 응답을 확인합니다(서비스 점검과 같은 방식, 최대 80개).
- 쓰기 명령은 없습니다(머지·푸시·노션 수정 없음).

실행: python3 scripts/build_board.py --out _site/board.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
import urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CC_DIR = os.path.join(ROOT, "command-center")
KST = timezone(timedelta(hours=9))
NOTION_API = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"
NOTION_TIMEOUT = 10.0

# 공개 페이지에 내보내기 전에 지우는 값 — 이메일 · 전화번호 · 흔한 토큰 접두어.
_REDACT = [
    re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
    re.compile(r"(?<!\d)(?:\+?82[- ]?)?0?1[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)"),
    re.compile(r"(?<!\d)\+?\d{1,3}[- .]\(?\d{2,4}\)?[- .]\d{3,4}[- .]\d{3,4}(?!\d)"),
    re.compile(r"\b(?:ghp|gho|ghs|ghu|github_pat|ntn|secret|sk|xox[abp])_?[A-Za-z0-9_-]{12,}"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}"),
]
_TEXT_TYPES = (
    "paragraph", "bulleted_list_item", "numbered_list_item", "to_do", "toggle",
    "quote", "callout", "heading_1", "heading_2", "heading_3",
)


def redact(text: str) -> str:
    out = text or ""
    for rx in _REDACT:
        out = rx.sub("[가림]", out)
    return out


def block_text(block: dict) -> str:
    """노션 블록 하나의 평문(rich_text plain_text 이어 붙이기). 텍스트 블록이 아니면 빈 문자열."""
    kind = block.get("type") or ""
    if kind not in _TEXT_TYPES:
        return ""
    rich = (block.get(kind) or {}).get("rich_text") or []
    return "".join(str(r.get("plain_text") or "") for r in rich if isinstance(r, dict))


def notion_blocks(page_id: str, token: str, limit: int, opener=None):
    """노션 페이지 맨 위 블록 limit 개. 실패하면 None."""
    opener = opener or urllib.request.urlopen
    url = "%s/blocks/%s/children?page_size=%d" % (NOTION_API, page_id, max(1, min(100, limit)))
    req = urllib.request.Request(url, headers={
        "Authorization": "Bearer " + token,
        "Notion-Version": NOTION_VERSION,
        "Accept": "application/json",
    })
    try:
        with opener(req, timeout=NOTION_TIMEOUT) as res:
            body = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        # 원인 진단용 1줄(상태 코드만, 토큰·본문 출력 없음). 404 = 통합이 페이지에 연결되지 않음, 401 = 토큰 무효.
        hint = {401: "토큰 무효", 403: "권한 없음", 404: "통합이 페이지에 연결되지 않음"}.get(e.code, "")
        print("노션 API 실패: HTTP %d %s" % (e.code, hint), file=sys.stderr)
        return None
    except (urllib.error.URLError, OSError, ValueError) as e:
        print("노션 API 실패: %s" % type(e).__name__, file=sys.stderr)
        return None
    results = body.get("results") if isinstance(body, dict) else None
    return results if isinstance(results, list) else None


def make_notion_fetcher(app_mod, token: str, opener=None):
    """app._fetch_notion 자리에 들어갈 함수 — 같은 항목 모양(_parse_notion_item)을 돌려준다."""
    def fetch():
        notion = app_mod._p()["notion"]
        page_id = notion.get("logPageId")
        if not page_id or not token:
            return None
        n = max(1, min(100, int(notion.get("items") or 10)))
        blocks = notion_blocks(page_id, token, n, opener)
        if blocks is None:
            return None
        items = []
        for b in blocks:
            text = redact(block_text(b))
            item = app_mod._parse_notion_item({
                "text": text, "type": b.get("type") or "",
                "last_edited_time": b.get("last_edited_time") or "",
            })
            if len(item["text"]) < 4:
                continue
            items.append(item)
        return items or None
    return fetch


# 운영 한눈에 ①②: 노션 표 두 개를 머리줄 이름으로 읽는다(열 순서가 바뀌어도 됨). 없는 칸은 빈 문자열.
USAGE_COLS = {"who": "누구", "used": "이번 주 쓴 %", "elapsed": "지난 시간 %", "verdict": "판정",
              "reset": "초기화", "checked": "확인 시각"}
PROMO_COLS = {"date": "날짜", "channel": "채널", "topic": "주제", "numbers": "반응 숫자"}  # 주소 칸은 싣지 않는다
_NOTION_ID = re.compile(r"^[0-9a-fA-F-]{32,36}$")
CELL_MAX = 120
TABLE_ROWS = 20


def cell_text(cell) -> str:
    return "".join(str(r.get("plain_text") or "") for r in (cell or []) if isinstance(r, dict))


def tables_in(blocks, token: str, opener=None):
    """블록 목록 안의 표들 → [[(셀 문자열 목록, 줄 고친 시각), …](머리줄 포함), …]. 하나라도 못 읽으면 None."""
    tables = []
    for b in blocks:
        if not isinstance(b, dict) or b.get("type") != "table" or not b.get("id"):
            continue
        rows = notion_blocks(str(b["id"]), token, 100, opener)
        if rows is None:
            return None
        tables.append([([redact(cell_text(c)).strip()[:CELL_MAX] for c in (r.get("table_row") or {}).get("cells") or []],
                        str(r.get("last_edited_time") or ""))
                       for r in rows if isinstance(r, dict) and r.get("type") == "table_row"])
    return tables


def notion_tables(page_id: str, token: str, opener=None):
    """페이지 맨 위 표들 → [[셀 문자열, …](머리줄 포함), …]. 하나라도 못 읽으면 None."""
    blocks = notion_blocks(page_id, token, 100, opener)
    if blocks is None:
        return None
    tables = tables_in(blocks, token, opener)
    return None if tables is None else [[cells for cells, _ in t] for t in tables]


def _unseen(why: str, **extra) -> dict:
    out = {"ok": False, "rows": [], "why": why}
    out.update(extra)
    return out


def _page_check(page_id: str, token: str):
    """읽기 전 확인 — 문제가 있으면 이유 1줄, 없으면 빈 문자열."""
    if not token:
        return "노션 시크릿이 없어 못 읽음"
    if not page_id or not _NOTION_ID.match(page_id):
        return "프로필에 노션 페이지가 없음"
    return ""


def pick_table(tables, cols: dict, optional=None, stamp: bool = False, limit: int = TABLE_ROWS):
    """머리줄에 cols 이름이 모두 있는 첫 표 → 줄 목록(dict). optional 칸은 있으면 읽는다. 없으면 None."""
    optional = optional or {}
    for t in tables or []:
        if not t:
            continue
        head = t[0][0]
        if not all(name in head for name in cols.values()):
            continue
        at = {k: head.index(v) for k, v in cols.items()}
        at.update({k: head.index(v) for k, v in optional.items() if v in head})
        rows = []
        for cells, edited in t[1:limit + 1]:
            rec = {k: (cells[i] if i < len(cells) else "") for k, i in at.items()}
            if any(rec.values()):
                if stamp:
                    rec["at"] = edited
                rows.append(rec)
        return rows
    return None


def read_sheet(page_id: str, token: str, cols: dict, opener=None) -> dict:
    """노션 표 하나 → { ok, rows, why }. 못 읽으면 ok=False 와 이유 1줄(화면은 '못 봄'으로 보여 준다)."""
    why = _page_check(page_id, token)
    if why:
        return _unseen(why)
    blocks = notion_blocks(page_id, token, 100, opener)
    tables = None if blocks is None else tables_in(blocks, token, opener)
    if tables is None:
        return _unseen("노션 표를 못 읽음(통합 연결 확인 필요)")
    rows = pick_table(tables, cols)
    if rows is None:
        return _unseen("표 머리줄이 달라 못 읽음")
    return {"ok": True, "rows": rows, "why": ""}


# 결정할 일: 노션 「일 현황표」의 「대표님이 할 것」 표가 기준(커맨드센터는 거울). 같은 페이지의 「확인 시각: 12-18 17:50」 줄도 싣는다.
DECIDE_COLS = {"order": "순서", "what": "할 것", "why": "왜 필요한지"}
_CHECKED = re.compile(r"확인\s*시각\s*[:：]\s*(.{1,40})")


# v4.5 관리 한눈에: 같은 「일 현황표」에서 '오늘 한눈에' 3줄 · 「담당별 상태」 표 · 「지금 하는 일」 표도 읽는다(같은 페이지 1번 읽기).
# 현황표를 쪼꼬가 매시 50분에 고치므로 화면은 그 거울 — 담당 신호등(🟢🟡🔴⚪) · 막힌 일 · 대표님 차례인 일을 그대로 보여 준다.
AGENT_COLS = {"who": "담당", "state": "상태", "now": "지금 하는 일", "last": "마지막 기록"}
WORK_COLS = {"no": "번호", "what": "일", "who": "담당", "state": "상태", "next": "다음 할 사람", "at": "바뀐 시각"}
WORK_ROWS = 60
_GLANCE_KEYS = (("overall", "전체 상태"), ("mine", "대표님이 할 것"), ("blocked", "막힌 일"))


def status_glance(blocks) -> dict:
    """'오늘 한눈에' 목록 3줄(전체 상태 · 대표님이 할 것 · 막힌 일) → { overall, mine, blocked }. 없는 줄은 빈 문자열."""
    out = {k: "" for k, _ in _GLANCE_KEYS}
    for b in blocks or []:
        if not isinstance(b, dict) or (b.get("type") or "") not in _LIST_TYPES:
            continue
        text = redact(block_text(b)).strip()
        for key, word in _GLANCE_KEYS:
            m = re.match(r"^%s\s*[:：]\s*(.+)$" % word, text)
            if m and not out[key]:
                out[key] = m.group(1).strip()[:CELL_MAX * 2]
    return out


def read_status_page(page_id: str, token: str, opener=None):
    """「일 현황표」 한 번 읽기 → (decisions, status).
    decisions = { ok, rows:[{order, what, why}], why, checked }
    status = { ok, why, checked, glance:{overall, mine, blocked}, agents:[{who, state, now, last}], work:[{no, what, who, state, next, at}] }
    못 읽으면 ok=False 와 이유 1줄(화면은 '못 봄' — 짐작한 숫자 없음)."""
    empty = {"checked": "", "glance": {k: "" for k, _ in _GLANCE_KEYS}, "agents": [], "work": []}
    why = _page_check(page_id, token)
    if why:
        return _unseen(why, checked=""), dict(_unseen(why), **empty)
    blocks = notion_blocks(page_id, token, 100, opener)
    tables = None if blocks is None else tables_in(blocks, token, opener)
    if tables is None:
        why = "노션 현황표를 못 읽음(통합 연결 확인 필요)"
        return _unseen(why, checked=""), dict(_unseen(why), **empty)
    checked = ""
    for b in blocks:
        m = _CHECKED.search(redact(block_text(b)))
        if m:
            checked = m.group(1).strip()
            break
    rows = pick_table(tables, DECIDE_COLS)
    decisions = (_unseen("「대표님이 할 것」 표 머리줄이 달라 못 읽음", checked="") if rows is None
                 else {"ok": True, "rows": rows, "why": "", "checked": checked})
    agents = pick_table(tables, AGENT_COLS)
    work = pick_table(tables, WORK_COLS, limit=WORK_ROWS)
    if agents is None and work is None:
        status = dict(_unseen("「담당별 상태」·「지금 하는 일」 표 머리줄이 달라 못 읽음"), **empty)
        status["checked"] = checked
    else:
        status = {"ok": True, "rows": [], "why": "" if agents is not None and work is not None else
                  ("「담당별 상태」 표를 못 읽음" if agents is None else "「지금 하는 일」 표를 못 읽음"),
                  "checked": checked, "glance": status_glance(blocks), "agents": agents or [], "work": work or []}
    return decisions, status


def read_decisions(page_id: str, token: str, opener=None) -> dict:
    """「일 현황표」 → { ok, rows:[{order, what, why}], why, checked }. 못 읽으면 ok=False(화면은 '못 봄')."""
    return read_status_page(page_id, token, opener)[0]


# 파트 카드 · 향후 일정: 노션 「파트별 현황·계획」 페이지의 파트 표(파트 · 지금 단계 · 다음 큰 단계 · 담당 · 대표 결정, 단계 칸은 있으면)와
# 「날짜별 큰 일정」 · 「매일 반복」 제목 아래 목록 줄을 읽는다. 줄마다 노션에서 고친 시각(at)을 같이 싣는다.
PART_COLS = {"part": "파트", "now": "지금 단계", "next": "다음 큰 단계", "owner": "담당", "decide": "대표 결정"}
PART_OPTIONAL = {"stage": "단계"}
_HEADINGS = ("heading_1", "heading_2", "heading_3")
_LIST_TYPES = ("bulleted_list_item", "numbered_list_item", "to_do")
LIST_MAX = 30


def list_under(blocks, title_word: str):
    """제목에 title_word 가 들어간 첫 제목 블록 아래 목록 줄들(다음 제목 전까지) → [{ text, at }]. 제목이 없으면 None."""
    out, inside = None, False
    for b in blocks or []:
        if not isinstance(b, dict):
            continue
        kind = b.get("type") or ""
        if kind in _HEADINGS:
            if inside:
                break
            if title_word in block_text(b):
                inside, out = True, []
            continue
        if inside and kind in _LIST_TYPES:
            text = redact(block_text(b)).strip()[:CELL_MAX * 2]
            if text and len(out) < LIST_MAX:
                out.append({"text": text, "at": str(b.get("last_edited_time") or "")})
    return out


def read_plan(page_id: str, token: str, opener=None) -> dict:
    """「파트별 현황·계획」 → { ok, why, parts, schedule, daily, at }. 파트 표를 못 읽으면 ok=False(화면은 '못 봄')."""
    empty = {"parts": [], "schedule": [], "daily": [], "at": ""}
    why = _page_check(page_id, token)
    if why:
        return dict(_unseen(why), **empty)
    blocks = notion_blocks(page_id, token, 100, opener)
    tables = None if blocks is None else tables_in(blocks, token, opener)
    if tables is None:
        return dict(_unseen("노션 계획 페이지를 못 읽음(통합 연결 확인 필요)"), **empty)
    parts = pick_table(tables, PART_COLS, PART_OPTIONAL, stamp=True)
    if parts is None:
        return dict(_unseen("파트 표 머리줄이 달라 못 읽음"), **empty)
    schedule = list_under(blocks, "날짜별") or []
    daily = list_under(blocks, "매일") or []
    stamps = [str(b.get("last_edited_time") or "") for b in blocks if isinstance(b, dict)]
    return {"ok": True, "rows": [], "why": "", "parts": parts, "schedule": schedule, "daily": daily,
            "at": max(stamps) if stamps else ""}


# 아이디어 뱅크(v4.5): 노션 데이터베이스 「💡 아이디어 뱅크」를 공개 API(POST /databases/{id}/query)로 읽는다.
# 칸: 아이디어(제목) · 상태(후보/기획 중/개발 중/라이브/보류) · 우선순위(P0~P2) · 수익성 점수(0~100, 점수 기준 v1) · 점수 근거.
# 못 읽으면 ok=False 와 이유 1줄.
IDEA_MAX = 60


def notion_query(db_id: str, token: str, opener=None):
    """데이터베이스 줄들(최대 100개). 실패하면 None."""
    opener = opener or urllib.request.urlopen
    req = urllib.request.Request("%s/databases/%s/query" % (NOTION_API, db_id), data=json.dumps({"page_size": 100}).encode("utf-8"),
                                 method="POST", headers={"Authorization": "Bearer " + token, "Notion-Version": NOTION_VERSION,
                                                         "Accept": "application/json", "Content-Type": "application/json"})
    try:
        with opener(req, timeout=NOTION_TIMEOUT) as res:
            body = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        hint = {401: "토큰 무효", 403: "권한 없음", 404: "통합이 데이터베이스에 연결되지 않음"}.get(e.code, "")
        print("노션 API 실패: HTTP %d %s" % (e.code, hint), file=sys.stderr)
        return None
    except (urllib.error.URLError, OSError, ValueError) as e:
        print("노션 API 실패: %s" % type(e).__name__, file=sys.stderr)
        return None
    results = body.get("results") if isinstance(body, dict) else None
    return results if isinstance(results, list) else None


def _prop(page: dict, name: str):
    p = (page.get("properties") or {}).get(name) or {}
    kind = p.get("type") or ""
    if kind == "title":
        return "".join(str(r.get("plain_text") or "") for r in p.get("title") or [] if isinstance(r, dict))
    if kind == "select":
        return str((p.get("select") or {}).get("name") or "")
    if kind == "number":
        return p.get("number") if isinstance(p.get("number"), (int, float)) else None
    if kind == "rich_text":
        return "".join(str(r.get("plain_text") or "") for r in p.get("rich_text") or [] if isinstance(r, dict))
    return None


def read_ideas(db_id: str, token: str, opener=None) -> dict:
    """「아이디어 뱅크」 → { ok, why, rows:[{ id, title, state, prio, score, basis, at }] }. 휴지통·보관 줄은 뺀다."""
    why = _page_check(db_id, token)
    if why:
        return _unseen(why)
    pages = notion_query(db_id, token, opener)
    if pages is None:
        return _unseen("아이디어 뱅크를 못 읽음(통합 연결 확인 필요)")
    rows = []
    for pg in pages:
        if not isinstance(pg, dict) or pg.get("archived") or pg.get("in_trash") or not _NOTION_ID.match(str(pg.get("id") or "")):
            continue
        title = redact(str(_prop(pg, "아이디어") or "")).strip()[:CELL_MAX * 2]
        if not title:
            continue
        rows.append({"id": str(pg["id"]), "title": title, "state": _prop(pg, "상태") or "", "prio": _prop(pg, "우선순위") or "",
                     "score": _prop(pg, "수익성 점수"), "basis": redact(str(_prop(pg, "점수 근거") or "")).strip()[:CELL_MAX * 3],
                     "at": str(pg.get("last_edited_time") or "")})
    return {"ok": True, "why": "", "rows": rows[:IDEA_MAX]}


# v4.6 수박이 연동: 맥미니 스크립트(AI 아님)가 고치는 「수박이·올라마 상황 (자동)」 페이지를 읽는다 — 확인 시각 · 담당 상태 · 서비스 점검.
SUBAK_AGENT_COLS = {"who": "담당", "state": "상태", "last": "마지막으로 한 일"}
SUBAK_KV_COLS = {"k": "항목", "v": "내용"}
_SUBAK_KEYS = {"round": "이번 바퀴", "last": "마지막 점검", "broken": "고장 난 서비스"}


def read_subak(page_id: str, token: str, opener=None) -> dict:
    """「수박이·올라마 상황 (자동)」 → { ok, why, checked, agents:[{who,state,last}], round, last, broken }."""
    empty = {"checked": "", "agents": [], "round": "", "last": "", "broken": ""}
    why = _page_check(page_id, token)
    if why:
        return dict(_unseen(why), **empty)
    blocks = notion_blocks(page_id, token, 100, opener)
    tables = None if blocks is None else tables_in(blocks, token, opener)
    if tables is None:
        return dict(_unseen("수박이 상황 페이지를 못 읽음(통합 연결 확인 필요)"), **empty)
    checked = ""
    for b in blocks:
        m = _CHECKED.search(redact(block_text(b)))
        if m:
            checked = m.group(1).strip()
            break
    agents = pick_table(tables, SUBAK_AGENT_COLS) or []
    kv = {r["k"]: r["v"] for r in (pick_table(tables, SUBAK_KV_COLS) or [])}
    out = {"ok": bool(checked or agents or kv), "why": "" if (checked or agents or kv) else "수박이 상황 페이지 모양이 달라 못 읽음",
           "rows": [], "checked": checked, "agents": agents}
    for key, word in _SUBAK_KEYS.items():
        out[key] = kv.get(word, "")[:CELL_MAX * 2]
    return out


# v4.6 결정 반영: 노션 「✅ 대표님 결정함」(작은 서버가 승인·보류를 한 줄씩 씀) → live.decided. 화면은 결정할 일에 '승인함'을 붙인다.
_DECIDE_KIND = {"승인": "ok", "보류": "hold"}


def read_decided(db_id: str, token: str, opener=None) -> dict:
    """「✅ 대표님 결정함」 → { ok, why, rows:[{ title, kind, at, done }] }."""
    why = _page_check(db_id, token)
    if why:
        return _unseen(why)
    pages = notion_query(db_id, token, opener)
    if pages is None:
        return _unseen("결정함을 못 읽음(통합 연결 확인 필요)")
    rows = []
    for pg in pages:
        if not isinstance(pg, dict) or pg.get("archived") or pg.get("in_trash"):
            continue
        title = redact(str(_prop(pg, "항목") or "")).strip()[:CELL_MAX * 2]
        kind = _DECIDE_KIND.get(_prop(pg, "결정") or "")
        if not title or not kind:
            continue
        props = pg.get("properties") or {}
        at = ((props.get("결정 시각") or {}).get("date") or {}).get("start") or str(pg.get("created_time") or "")
        done = bool((props.get("반영됨") or {}).get("checkbox"))
        rows.append({"title": title, "kind": kind, "at": str(at)[:40], "done": done})
    return {"ok": True, "why": "", "rows": rows}


SVC_DB_MAX = 100
DIR_MAX = 80
CATALOG_TIMEOUT = 10.0
CATALOG_READ = 512 * 1024
_URL_KEYS = ("url", "href", "link", "play", "playUrl", "path", "src", "page")
_NAME_KEYS = ("name", "title", "ko", "name_ko", "title_ko", "label", "nameKo", "titleKo")
_TYPE_KEYS = ("group", "type", "category", "kind", "cat")
_GUIDE_KEYS = ("guide", "guideUrl", "guide_url", "docs", "help")
_VER_KEYS = ("version", "ver", "v")


def read_services_db(db_id: str, token: str, opener=None) -> dict:
    """「📦 서비스 현황」 → { ok, why, rows:[{ name, url, state, model, owner }] }."""
    why = _page_check(db_id, token)
    if why:
        return _unseen(why)
    pages = notion_query(db_id, token, opener)
    if pages is None:
        return _unseen("서비스 현황을 못 읽음(통합 연결 확인 필요)")
    rows = []
    for pg in pages[:SVC_DB_MAX]:
        if not isinstance(pg, dict) or pg.get("archived") or pg.get("in_trash"):
            continue
        name = redact(str(_prop(pg, "서비스") or "")).strip()[:CELL_MAX]
        if not name:
            continue
        u = ((pg.get("properties") or {}).get("URL") or {}).get("url") or ""
        rows.append({"name": name, "url": u if _HTTPS.match(str(u)) else "", "state": _prop(pg, "상태") or "",
                     "model": _prop(pg, "수익모델") or "", "owner": _prop(pg, "담당") or ""})
    return {"ok": True, "why": "", "rows": rows}


def _first(item: dict, keys):
    """keys 순서대로 첫 값. 없으면 키 이름에 그 말이 들어간 칸(대소문자 무시)에서 찾는다. { ko, en } 묶음은 ko."""
    def val(v):
        if isinstance(v, dict):  # { ko, en } 같은 말 묶음
            v = v.get("ko") or next((x for x in v.values() if isinstance(x, str) and x.strip()), "")
        return str(v).strip() if isinstance(v, (str, int, float)) and str(v).strip() else ""
    for k in keys:
        got = val(item.get(k))
        if got:
            return got
    for word in keys:
        for k, v in item.items():
            if isinstance(k, str) and word.lower() in k.lower():
                got = val(v)
                if got:
                    return got
    return ""


def _catalog_items(data, depth: int = 0):
    """허브 목록 파일의 모양을 가리지 않고 서비스 항목(dict) 목록을 찾는다.
    맨 위 배열, apps·items·services·cards·list 칸, 또는 안쪽(4단계까지)의 dict 배열을 모두 모은다(같은 항목은 한 번)."""
    out = []
    if depth > 4:
        return out
    if isinstance(data, list):
        dicts = [x for x in data if isinstance(x, dict)]
        if dicts and any(_first(x, _URL_KEYS) for x in dicts):
            out.extend(dicts)
        for x in data:
            if isinstance(x, (dict, list)):
                out.extend(_catalog_items(x, depth + 1))
    elif isinstance(data, dict):
        for v in data.values():
            if isinstance(v, (dict, list)):
                out.extend(_catalog_items(v, depth + 1))
    seen, uniq = set(), []
    for x in out:
        if id(x) not in seen:
            seen.add(id(x))
            uniq.append(x)
    return uniq


def _shape(data) -> str:
    """목록 파일 모양 1줄(값 없이 칸 이름만) — 못 읽었을 때 로그로 원인을 찾게."""
    if isinstance(data, list):
        first = next((x for x in data if isinstance(x, dict)), None)
        return "배열 %d개, 첫 항목 칸: %s" % (len(data), ",".join(sorted(first)[:15]) if first else type(data[0]).__name__ if data else "-")
    if isinstance(data, dict):
        return "객체 칸: %s" % ",".join("%s(%s)" % (k, type(v).__name__) for k, v in list(data.items())[:15])
    return type(data).__name__


def read_catalog(url: str, opener=None) -> dict:
    """루트 허브의 공개 목록 파일 → { ok, why, rows:[{ name, type, url, guide, version }] }. 상대 주소는 목록 주소 기준으로 푼다."""
    if not _HTTPS.match(str(url or "")):
        return _unseen("프로필에 허브 목록 주소가 없음")
    opener = opener or urllib.request.urlopen
    req = urllib.request.Request(url, headers={"User-Agent": "command-center-board/1", "Accept": "application/json"})
    try:
        with opener(req, timeout=CATALOG_TIMEOUT) as res:
            data = json.loads(res.read(CATALOG_READ).decode("utf-8"))
    except (urllib.error.URLError, OSError, ValueError) as e:
        print("허브 목록 실패: %s" % type(e).__name__, file=sys.stderr)
        return _unseen("허브 목록 파일을 못 읽음")
    rows = []
    for it in _catalog_items(data):
        if not isinstance(it, dict):
            continue
        name = redact(_first(it, _NAME_KEYS))[:CELL_MAX]
        href = _first(it, _URL_KEYS)
        full = urllib.parse.urljoin(url, href) if href else ""
        if not name or not _HTTPS.match(full):
            continue
        guide = _first(it, _GUIDE_KEYS)
        guide = urllib.parse.urljoin(url, guide) if guide else ""
        rows.append({"name": name, "type": _first(it, _TYPE_KEYS)[:20], "url": full,
                     "guide": guide if _HTTPS.match(guide) else "", "version": _first(it, _VER_KEYS)[:20]})
    if not rows:
        print("허브 목록 모양: %s" % _shape(data), file=sys.stderr)
        return _unseen("허브 목록 파일에서 서비스를 못 찾음")
    return {"ok": True, "why": "", "rows": rows}


def _url_key(u: str) -> str:
    u = re.sub(r"(index\.html?)$", "", str(u or "").strip().split("#")[0].split("?")[0])
    return u.rstrip("/").lower()


def repo_of(url: str) -> str:
    """주소에서 저장소 이름: monomint-lab.github.io/Monomint.X/… → Monomint.X, 루트 → 루트 허브, 그 밖은 호스트."""
    m = re.match(r"^https://([^/]+)(/[^/?#]*)?", str(url or ""))
    if not m:
        return ""
    host, seg = m.group(1).lower(), (m.group(2) or "/").strip("/")
    if host.endswith(".github.io"):
        return seg if seg.lower().startswith("monomint.") else "루트 허브"
    return host


def type_of(group: str, url: str) -> str:
    """종류: 게임 · 도구 · 앱 · 블로그 · 허브 · 기타. 목록에 적힌 말이 먼저, 없으면 저장소로 짐작."""
    g = str(group or "").lower()
    if "게임" in g or "game" in g:
        return "게임"
    if any(w in g for w in ("도구", "툴", "tool", "계산", "유틸")):
        return "도구"
    if "블로그" in g or "blog" in g:
        return "블로그"
    if "앱" in g or "app" in g:
        return "앱"
    repo = repo_of(url).lower()
    if any(w in repo for w in ("web-arcade", "mintdungeon")):
        return "게임"
    if any(w in repo for w in ("clipbrief", "reviewreply", "studyquest")):
        return "앱"
    if "tistory" in repo:
        return "블로그"
    if repo == "루트 허브":
        return "허브"
    if repo:
        return "도구"
    return "기타"


def build_directory(catalog: dict, svc_db: dict, live_apps, checks) -> dict:
    """허브 목록 + 노션 「서비스 현황」 + 프로필 liveApps 를 주소로 합친다. 응답은 점검 결과(checks: url→기록)."""
    by, order = {}, []

    def add(name, url, src, **kw):
        key = _url_key(url) if url else "name:" + name
        rec = by.get(key)
        if rec is None:
            rec = by[key] = {"name": name, "type": "", "group": "", "repo": repo_of(url), "url": url, "version": "",
                             "guide": "", "state": "", "model": "", "owner": "", "src": []}
            order.append(key)
        if src not in rec["src"]:
            rec["src"].append(src)
        for k, v in kw.items():
            if v and not rec.get(k):
                rec[k] = v

    for r in (catalog or {}).get("rows") or []:
        add(r["name"], r["url"], "허브", group=r.get("type"), guide=r.get("guide"), version=r.get("version"))
    for r in (svc_db or {}).get("rows") or []:
        add(r["name"], r["url"], "노션", state=r.get("state"), model=r.get("model"), owner=r.get("owner"))
    for a in live_apps or []:
        if isinstance(a, dict) and _HTTPS.match(str(a.get("url") or "")) and a.get("name"):
            add(str(a["name"])[:CELL_MAX], a["url"], "프로필", group=str(a.get("group") or ""))
    rows = []
    for key in order[:DIR_MAX]:
        rec = by[key]
        rec["type"] = type_of(rec.pop("group"), rec["url"])
        c = (checks or {}).get(rec["url"])
        rec["live"] = {"ok": bool(c["ok"]), "status": int(c.get("status") or 0), "ms": int(c.get("ms") or 0)} if c else None
        rows.append(rec)
    parts = {"catalog": {"ok": bool((catalog or {}).get("ok")), "why": (catalog or {}).get("why") or "", "n": len((catalog or {}).get("rows") or [])},
             "notion": {"ok": bool((svc_db or {}).get("ok")), "why": (svc_db or {}).get("why") or "", "n": len((svc_db or {}).get("rows") or [])}}
    return {"ok": bool(rows), "why": "" if rows else "서비스 목록을 하나도 못 읽음", "rows": rows, "sources": parts}


def tolerate_graphql_errors(app_mod):
    """gh api graphql 은 비공개 저장소 하나만 못 읽어도 exit 1 을 낸다. data 가 있으면 그 부분 결과를 쓴다."""
    original = app_mod._run

    class _Ok:
        def __init__(self, stdout):
            self.returncode, self.stdout, self.stderr = 0, stdout, ""

    def run(cmd, timeout):
        proc = original(cmd, timeout)
        if proc is None or proc.returncode == 0 or cmd[:3] != ["gh", "api", "graphql"]:
            return proc
        try:
            data = json.loads(proc.stdout or "").get("data")
        except Exception:
            return proc
        return _Ok(proc.stdout) if isinstance(data, dict) and any(data.values()) else proc
    app_mod._run = run


SVC_TIMEOUT = 8.0
SVC_MAX = 40
SVC_READ = 256 * 1024
_GA = re.compile(r"googletagmanager\.com/gtag|gtag\(\s*['\"]config|google-analytics\.com/analytics", re.I)
_ADS = re.compile(r"adsbygoogle|google-adsense-account|pagead2\.googlesyndication\.com", re.I)
_HTTPS = re.compile(r"^https://[A-Za-z0-9.-]+(?::\d+)?(?:/[^\s]*)?$")


def check_service(url: str, opener=None) -> dict:
    """서비스 주소 하나: GET 1회 → { url, ok, status, ms, ga, ads }. 실패해도 예외 없이 ok=False."""
    opener = opener or urllib.request.urlopen
    rec = {"url": url, "ok": False, "status": 0, "ms": 0, "ga": False, "ads": False}
    req = urllib.request.Request(url, headers={"User-Agent": "command-center-board/1", "Accept": "text/html"})
    t0 = time.monotonic()
    try:
        with opener(req, timeout=SVC_TIMEOUT) as res:
            rec["status"] = int(getattr(res, "status", 0) or getattr(res, "code", 0) or 200)
            body = res.read(SVC_READ).decode("utf-8", "replace")
        rec["ok"] = 200 <= rec["status"] < 400
        rec["ga"] = bool(_GA.search(body))
        rec["ads"] = bool(_ADS.search(body))
    except urllib.error.HTTPError as e:
        rec["status"] = int(e.code or 0)
    except (urllib.error.URLError, OSError, ValueError):
        rec["status"] = 0
    rec["ms"] = int((time.monotonic() - t0) * 1000)
    return rec


def check_services(apps, opener=None, workers: int = 8) -> list:
    """liveApps 의 https 주소(중복 제외, 최대 SVC_MAX 개)를 나란히 확인한다. 순서는 프로필 순서."""
    urls = []
    for a in apps or []:
        u = str((a or {}).get("url") or "").strip() if isinstance(a, dict) else ""
        if _HTTPS.match(u) and u not in urls:
            urls.append(u)
    urls = urls[:SVC_MAX]
    if not urls:
        return []
    with ThreadPoolExecutor(max_workers=max(1, min(workers, len(urls)))) as pool:
        return list(pool.map(lambda u: check_service(u, opener), urls))


def load_app(data_dir: str):
    """command-center/app.py 를 임시 DATA_DIR(캐시·브릿지 빈 폴더)로 불러온다."""
    os.environ["DATA_DIR"] = data_dir
    os.environ["BRIDGE_DIR"] = os.path.join(data_dir, "bridge")
    sys.path.insert(0, CC_DIR)
    import app as app_mod  # noqa: E402  (경로를 넣은 뒤 불러와야 한다)
    return app_mod


# ── v4.9 작업 끝 토큰 점검(대표님 12-20 11:56 "작업 종료 시 완료 줄과 함께 토큰 사용량") ──────────────
# 작업 기록의 완료 줄 끝에 붙는 「· 토큰 확인 이번 주 45%」 · 「· 토큰 확인 남은 61.5달러」 · 「· 토큰 못 봄 · 일 크기 보통」을 긁어
# 담당별 가장 최근 1줄을 「토큰 점검표」 줄보다 새것이면 덮어쓴다(표에 없는 담당은 새 줄). 판정은 초기화 요일·시각으로 지난 시간 %를 다시 재서 정한다.
_TOKEN = re.compile(r"토큰\s*[:：]?\s*(확인|못\s*봄)?\s*([^·\n]{0,60})")
_PCT = re.compile(r"(\d{1,3}(?:\.\d+)?)\s*%")
_USD = re.compile(r"(\d{1,4}(?:\.\d+)?)\s*달러")
_SIZE = re.compile(r"일\s*크기\s*[:：]?\s*(작음|보통|큼)")
_LOG_AT = re.compile(r"(?:20\d\d-)?(\d\d)-(\d\d)\s+(\d{1,2}):(\d\d)")
_DAYS = {"월": 0, "화": 1, "수": 2, "목": 3, "금": 4, "토": 5, "일": 6}


def token_from_line(text: str) -> dict:
    """작업 기록 한 줄 → { seen, pct, usd, size, text } 또는 None(토큰 꼬리가 없음)."""
    t = str(text or "")
    m = _TOKEN.search(t)
    if not m:
        return None
    tail = t[m.start():m.start() + 120]
    pct, usd, size = _PCT.search(tail), _USD.search(tail), _SIZE.search(tail)
    unseen = bool(m.group(1) and m.group(1).startswith("못")) or "미확인" in tail[:30]
    seen = bool(pct or usd) and not unseen
    return {"seen": seen, "pct": float(pct.group(1)) if seen and pct else None, "usd": float(usd.group(1)) if seen and usd else None,
            "size": size.group(1) if size else "", "text": redact(tail.split("\n")[0])[:80]}


def _stamp_key(s: str):
    m = _LOG_AT.search(str(s or ""))
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4))) if m else None


def elapsed_pct(reset: str, now) -> float:
    """「일요일 01:00」 · 「매일 04:00」 → 지난 시간 %(168시간, 매일은 24시간). 모르면 None."""
    r = str(reset or "")
    tm = re.search(r"(\d{1,2}):(\d\d)", r)
    if not tm:
        return None
    h, mi = int(tm.group(1)), int(tm.group(2))
    if "매일" in r:
        last = now.replace(hour=h, minute=mi, second=0, microsecond=0)
        if last > now:
            last -= timedelta(days=1)
        return round((now - last).total_seconds() / 864, 1)
    day = next((v for k, v in _DAYS.items() if r.startswith(k)), None)
    if day is None:
        return None
    last = now.replace(hour=h, minute=mi, second=0, microsecond=0) - timedelta(days=(now.weekday() - day) % 7)
    if last > now:
        last -= timedelta(days=7)
    return round((now - last).total_seconds() / (168 * 36), 1)


def merge_token_log(live: dict, names, now=None) -> dict:
    """live['notion'](작업 기록 위쪽 줄)의 토큰 꼬리 → live['usage'] 에 합치고 live['token_log'] 에 담당별 최근 줄을 남긴다."""
    now = now or datetime.now(KST)
    latest = {}
    for item in live.get("notion") or []:
        who = str((item or {}).get("who") or "")
        tok = token_from_line((item or {}).get("text"))
        if not who or not tok:
            continue
        key = _stamp_key(item.get("text"))
        if who not in latest or (key and (latest[who]["key"] or (0,)) < key):
            m = _LOG_AT.search(item.get("text") or "")
            latest[who] = dict(tok, who=who, key=key, at="%s-%s %02d:%s" % (m.group(1), m.group(2), int(m.group(3)), m.group(4)) if m else "")
    rows_out = [{k: v for k, v in r.items() if k != "key"} for r in latest.values()]
    live["token_log"] = {"ok": True, "rows": rows_out}
    if not latest:
        return live
    usage = live.get("usage") or {}
    rows = list(usage.get("rows") or []) if usage.get("ok") else []
    for who, rec in latest.items():
        row = next((r for r in rows if re.split(r"[\s·(]", str(r.get("who") or ""))[0] == who), None)
        if row is not None and rec["key"] and _stamp_key(row.get("checked")) and _stamp_key(row.get("checked")) >= rec["key"]:
            continue  # 표가 더 새것
        if row is None:
            row = {"who": who, "used": "", "elapsed": "", "verdict": "", "reset": "", "checked": ""}
            rows.append(row)
        if rec["seen"]:
            row["used"] = ("%g%%" % rec["pct"]) if rec["pct"] is not None else "%g달러 남음" % rec["usd"]
            el = elapsed_pct(row.get("reset"), now)
            if rec["pct"] is not None and el is not None:
                row["elapsed"] = "%g%%" % el
                gap = rec["pct"] - el
                row["verdict"] = "아끼기" if gap > 10 else "더 쓰기" if gap < -10 else "알맞음"
            elif rec["pct"] is None:
                row["verdict"] = row.get("verdict") or ""
        else:
            row["used"], row["verdict"] = "못 봄", "미확인"
        row["checked"] = rec["at"] + " (작업 끝)" + (" · 일 크기 " + rec["size"] if rec["size"] else "")
        row["src"] = "작업 기록"
    live["usage"] = {"ok": True, "rows": rows, "why": usage.get("why", "") if usage.get("ok") else "토큰 점검표 못 봄 · 작업 끝 기록만"}
    return live


# ── v4.9 문구 정리층(대표님 12-20 "어색한 문구까지 규칙 정해서 알아보기 좋게 · 앞으로 그 양식으로") ──────────────
# 규칙 원본: 노션 「커맨드센터 문구 규칙 v1」(FORMAT_RULES_PAGE). 판을 만들 때마다(10분마다) 노션 줄을 읽어
# ① 대표님 눈에 걸리는 기록 문법(일 번호 · 노션 이스케이프 \~ · 창고 코드)을 걷어 낸 문장으로 바꾸고 원문은 raw 로 둔다.
# ② 양식에서 벗어난 줄은 숨기지 않고 format.issues 에 어디 · 무엇이 · 왜 를 남긴다(화면은 「형식 확인 필요 N」).
FORMAT_RULES_PAGE = ""  # profile.notion.formatRulesPageId 가 있으면 그것을 쓴다
STATUS_WORDS = ("기다림", "하는 중", "검토 기다림", "머지 기다림", "막힘", "끝")
LIGHTS = ("🟢", "🟡", "🔴", "⚪")
_WORK_NO = re.compile(r"(?<![\d-])\d{4}-\d{1,3}(?:\s*[~·,]\s*\d{1,3})*(?![\d-])")
_WORK_NO_CELL = re.compile(r"^(\d{4}-\d{1,3}(?:[~·,]\d{1,3})*|번호 없음)$")
_STAMP = re.compile(r"^(20\d\d-)?\d\d-\d\d \d{1,2}:\d\d$")
_LOG_LINE = re.compile(r"^\[[^\]]{1,30}\]\s*\S")
CELL_LIMIT = 40
ISSUE_MAX = 40


def tidy_text(text: str, drop_numbers: bool = True) -> str:
    """기록 문법을 걷어 낸 한 줄. 일 번호(1219-36~40)는 drop_numbers 면 빼고, 남는 쉼표·가운뎃점·빈 괄호를 정리한다."""
    s = str(text or "").replace("\\~", "~").replace("\\$", "$")
    s = re.sub(r"창고\s+[A-Z]\d{1,3}", "아이디어 창고", s)
    if drop_numbers:
        s = _WORK_NO.sub("", s)
        s = re.sub(r"\(\s*\)", "", s)
    s = re.sub(r"\s{2,}", " ", s)
    s = re.sub(r"([,·])\s*(?=[,·])", "", s)  # 번호를 뺀 자리에 남은 겹친 구분점
    s = re.sub(r"\s+,", ",", s)
    s = re.sub(r"(\S)\s+·(?=\S)", r"\1·", s).strip(" ,·")
    return s


def _issue(out: list, src: str, row: str, why: str, text: str = ""):
    if len(out) < ISSUE_MAX:
        out.append({"src": src, "row": str(row)[:30], "why": why, "text": redact(str(text or ""))[:80]})


def tidy_live(live: dict) -> dict:
    """노션에서 읽은 칸들을 화면용 문장으로 다듬고 양식 검사 결과를 live['format'] 에 싣는다. 원문은 각 줄의 raw 에."""
    issues, seen = [], 0
    st = live.get("status") or {}
    for r in st.get("agents") or []:
        seen += 1
        who = r.get("who") or "?"
        if not any(x in str(r.get("state") or "") for x in LIGHTS):
            _issue(issues, "일 현황표 · 담당별 상태", who, "상태 칸은 🟢🟡🔴⚪ 중 하나", r.get("state"))
        if r.get("last") and not _STAMP.match(str(r["last"]).strip()):
            _issue(issues, "일 현황표 · 담당별 상태", who, "마지막 기록은 MM-DD HH:MM", r.get("last"))
        if len(str(r.get("now") or "")) > CELL_LIMIT:
            _issue(issues, "일 현황표 · 담당별 상태", who, "지금 하는 일은 40자 안", r.get("now"))
        raw = str(r.get("now") or "")
        nice = tidy_text(raw)
        if nice != raw:
            r["raw"], r["now"] = raw, nice or raw
    for r in st.get("work") or []:
        seen += 1
        no = str(r.get("no") or "").replace("\\~", "~").strip()
        label = no or "번호 빈칸"
        if not _WORK_NO_CELL.match(no):
            _issue(issues, "일 현황표 · 지금 하는 일", label, "번호는 1219-12 처럼, 없으면 '번호 없음'", r.get("no"))
        if str(r.get("state") or "").strip() not in STATUS_WORDS:
            _issue(issues, "일 현황표 · 지금 하는 일", label, "상태는 " + " · ".join(STATUS_WORDS) + " 중 하나", r.get("state"))
        if r.get("at") and not _STAMP.match(str(r["at"]).strip()):
            _issue(issues, "일 현황표 · 지금 하는 일", label, "바뀐 시각은 MM-DD HH:MM", r.get("at"))
        if len(str(r.get("what") or "")) > CELL_LIMIT:
            _issue(issues, "일 현황표 · 지금 하는 일", label, "일 칸은 40자 안", r.get("what"))
        r["no"] = no
        raw = str(r.get("what") or "")
        nice = tidy_text(raw)
        if nice != raw:
            r["raw"], r["what"] = raw, nice or raw
    dec = live.get("decisions") or {}
    for r in dec.get("rows") or []:
        seen += 1
        order = str(r.get("order") or "").strip()
        if order and not order.isdigit():
            _issue(issues, "일 현황표 · 대표님이 할 것", order, "순서는 1, 2, 3 숫자", order)
        if len(str(r.get("what") or "")) > CELL_LIMIT:
            _issue(issues, "일 현황표 · 대표님이 할 것", order or "?", "할 것은 40자 안", r.get("what"))
        for k in ("what", "why"):
            raw = str(r.get(k) or "")
            nice = tidy_text(raw)
            if nice != raw:
                r.setdefault("raw", {})[k] = raw
                r[k] = nice or raw
    glance = st.get("glance") or {}
    for k in list(glance):
        glance[k] = tidy_text(glance[k], drop_numbers=False)
    d = live.get("directory") or {}
    for r in d.get("rows") or []:
        if "노션" in (r.get("src") or []) and not r.get("url") and "라이브" in str(r.get("state") or ""):
            _issue(issues, "노션 서비스 현황", r.get("name") or "?", "라이브인데 URL 칸이 비어 있음", r.get("name"))
    for item in live.get("notion") or []:
        text = str((item or {}).get("text") or "").strip()
        if not text:
            continue
        seen += 1
        if not _LOG_LINE.match(text):
            _issue(issues, "뮤즈 작업 기록", text[:20], "줄 맨 앞은 [완료] 같은 꼬리표 · 이름 · 시각", text)
    live["format"] = {"ok": True, "checked": seen, "n": len(issues), "issues": issues,
                      "rules": "커맨드센터 문구 규칙 v1", "rules_page": FORMAT_RULES_PAGE}
    return live


def scrub_live(live: dict) -> dict:
    """live 응답의 노션 줄과 경고 문구를 한 번 더 가린다(공개 페이지)."""
    for item in live.get("notion") or []:
        if isinstance(item, dict) and isinstance(item.get("text"), str):
            item["text"] = redact(item["text"])
    for a in live.get("alerts") or []:
        if isinstance(a, dict):
            for k in ("title", "detail", "evidence", "notion", "prompt"):
                if isinstance(a.get(k), str):
                    a[k] = redact(a[k])
    return live


def build(token: str = "", opener=None, app_mod=None, svc_opener=None) -> dict:
    """svc_opener 를 주면(실행 시 urlopen) 운영 중 서비스 상태도 확인한다. 테스트는 가짜를 넘기거나 생략한다."""
    tmp = tempfile.mkdtemp(prefix="cc-board-")
    app_mod = app_mod or load_app(tmp)
    tolerate_graphql_errors(app_mod)
    app_mod._fetch_notion = make_notion_fetcher(app_mod, token, opener)
    client = app_mod.app.test_client()
    load = client.get("/api/load").get_json()
    live = scrub_live(client.get("/api/live").get_json())
    load.setdefault("snapshot", {})["notion"] = []  # 정적 판은 live 칸만 쓴다(중복 줄이기)
    notion = app_mod._p()["notion"]
    live["usage"] = read_sheet(str(notion.get("usagePageId") or ""), token, USAGE_COLS, opener)
    live["promo"] = read_sheet(str(notion.get("promoPageId") or ""), token, PROMO_COLS, opener)
    live["decisions"], live["status"] = read_status_page(str(notion.get("statusPageId") or ""), token, opener)
    live["plan"] = read_plan(str(notion.get("planPageId") or ""), token, opener)
    live["ideas"] = read_ideas(str(notion.get("ideasDbId") or ""), token, opener)
    live["subak"] = read_subak(str(notion.get("subakPageId") or ""), token, opener)
    live["decided"] = read_decided(str(notion.get("decideDbId") or ""), token, opener)
    catalog = read_catalog(str((app_mod._p().get("directory") or {}).get("catalogUrl") or ""), svc_opener) if svc_opener is not None \
        else _unseen("허브 목록은 판을 만들 때만 읽음")
    svc_db = read_services_db(str(notion.get("servicesDbId") or ""), token, opener)
    checks = {}
    if svc_opener is not None:
        live["services"] = check_services(load.get("live_apps") or [], svc_opener)
        live["services_checked_at"] = datetime.now(KST).replace(microsecond=0).isoformat()
        checks = {r["url"]: r for r in live["services"]}
    directory = build_directory(catalog, svc_db, load.get("live_apps") or [], checks)
    if svc_opener is not None:
        more = [{"url": r["url"]} for r in directory["rows"] if r["url"] and r["url"] not in checks]
        for rec in check_services(more, svc_opener):
            checks[rec["url"]] = rec
        directory = build_directory(catalog, svc_db, load.get("live_apps") or [], checks)
        directory["checked_at"] = live.get("services_checked_at") or ""
    live["directory"] = directory
    merge_token_log(live, [a.get("name") for a in app_mod._p().get("agents") or []])
    global FORMAT_RULES_PAGE
    FORMAT_RULES_PAGE = str(notion.get("formatRulesPageId") or FORMAT_RULES_PAGE)
    tidy_live(live)
    stamp = datetime.now(KST).replace(microsecond=0).isoformat()
    live["generated_at"] = stamp  # 화면이 '판이 멈췄는지'(1시간 넘게 그대로) 알 수 있게 live 칸에도 싣는다
    return {
        "ok": True,
        "version": 1,
        "generated_at": stamp,
        "load": load,
        "live": live,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="지휘본부 board.json 만들기(읽기 전용)")
    ap.add_argument("--out", default=os.path.join(ROOT, "_site", "board.json"))
    args = ap.parse_args(argv)
    token = os.environ.get("NOTION_TOKEN", "").strip()
    if not token:
        print("노션 시크릿 없음 — 노션 칸은 비워 둡니다", file=sys.stderr)
    board = build(token, svc_opener=urllib.request.urlopen)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(board, fh, ensure_ascii=False, separators=(",", ":"))
    live = board["live"]
    repos = live.get("repos") or []
    seen = sum(1 for r in repos if not r.get("stale"))
    svc = live.get("services") or []
    st = live["status"]
    print("board.json: 저장소 %d/%d 관측 · 노션 %s %d줄 · 경고 %d건 · 서비스 %d/%d 응답 · 토큰표 %s · 홍보표 %s · 결정할 일 %s · 파트 %s · 담당 %s · 아이디어 %s" % (
        seen, len(repos), live.get("notion_source"), len(live.get("notion") or []),
        len(live.get("alerts") or []), sum(1 for x in svc if x.get("ok")), len(svc),
        "%d줄" % len(live["usage"]["rows"]) if live["usage"]["ok"] else "못 봄",
        "%d줄" % len(live["promo"]["rows"]) if live["promo"]["ok"] else "못 봄",
        "%d건" % len(live["decisions"]["rows"]) if live["decisions"]["ok"] else "못 봄(%s)" % live["decisions"]["why"],
        "%d개 · 일정 %d줄" % (len(live["plan"]["parts"]), len(live["plan"]["schedule"])) if live["plan"]["ok"]
        else "못 봄(%s)" % live["plan"]["why"],
        "%d명 · 지금 하는 일 %d줄" % (len(st["agents"]), len(st["work"])) if st["ok"] else "못 봄(%s)" % st["why"],
        "%d개" % len(live["ideas"]["rows"]) if live["ideas"]["ok"] else "못 봄(%s)" % live["ideas"]["why"]))
    d, sk, dc = live.get("directory") or {}, live.get("subak") or {}, live.get("decided") or {}
    src = d.get("sources") or {}
    print("board.json: 서비스 찾기 %d개(허브 %s · 노션 %s) · 수박이 %s · 결정함 %s" % (
        len(d.get("rows") or []),
        "%d개" % (src.get("catalog") or {}).get("n", 0) if (src.get("catalog") or {}).get("ok") else "못 봄",
        "%d줄" % (src.get("notion") or {}).get("n", 0) if (src.get("notion") or {}).get("ok") else "못 봄",
        sk.get("checked") or "못 봄(%s)" % sk.get("why", ""),
        "%d줄" % len(dc.get("rows") or []) if dc.get("ok") else "못 봄(%s)" % dc.get("why", "")))
    fm = live.get("format") or {}
    print("board.json: 문구 규칙 검사 %d줄 · 형식 확인 필요 %d줄" % (fm.get("checked", 0), fm.get("n", 0)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
