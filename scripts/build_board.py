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


def notion_tables(page_id: str, token: str, opener=None):
    """페이지 맨 위 표들 → [[셀 문자열, …](머리줄 포함), …]. 하나라도 못 읽으면 None."""
    blocks = notion_blocks(page_id, token, 100, opener)
    if blocks is None:
        return None
    tables = []
    for b in blocks:
        if not isinstance(b, dict) or b.get("type") != "table" or not b.get("id"):
            continue
        rows = notion_blocks(str(b["id"]), token, 100, opener)
        if rows is None:
            return None
        tables.append([[redact(cell_text(c)).strip()[:CELL_MAX] for c in (r.get("table_row") or {}).get("cells") or []]
                       for r in rows if isinstance(r, dict) and r.get("type") == "table_row"])
    return tables


def read_sheet(page_id: str, token: str, cols: dict, opener=None) -> dict:
    """노션 표 하나 → { ok, rows, why }. 못 읽으면 ok=False 와 이유 1줄(화면은 '못 봄'으로 보여 준다)."""
    if not token:
        return {"ok": False, "rows": [], "why": "노션 시크릿이 없어 못 읽음"}
    if not page_id or not _NOTION_ID.match(page_id):
        return {"ok": False, "rows": [], "why": "프로필에 노션 페이지가 없음"}
    tables = notion_tables(page_id, token, opener)
    if tables is None:
        return {"ok": False, "rows": [], "why": "노션 표를 못 읽음(통합 연결 확인 필요)"}
    for t in tables:
        if not t:
            continue
        head = t[0]
        if not all(name in head for name in cols.values()):
            continue
        at = {k: head.index(v) for k, v in cols.items()}
        rows = []
        for r in t[1:TABLE_ROWS + 1]:
            rec = {k: (r[i] if i < len(r) else "") for k, i in at.items()}
            if any(rec.values()):
                rows.append(rec)
        return {"ok": True, "rows": rows, "why": ""}
    return {"ok": False, "rows": [], "why": "표 머리줄이 달라 못 읽음"}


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
    if svc_opener is not None:
        live["services"] = check_services(load.get("live_apps") or [], svc_opener)
        live["services_checked_at"] = datetime.now(KST).replace(microsecond=0).isoformat()
    return {
        "ok": True,
        "version": 1,
        "generated_at": datetime.now(KST).replace(microsecond=0).isoformat(),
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
    print("board.json: 저장소 %d/%d 관측 · 노션 %s %d줄 · 경고 %d건 · 서비스 %d/%d 응답 · 토큰표 %s · 홍보표 %s" % (
        seen, len(repos), live.get("notion_source"), len(live.get("notion") or []),
        len(live.get("alerts") or []), sum(1 for x in svc if x.get("ok")), len(svc),
        "%d줄" % len(live["usage"]["rows"]) if live["usage"]["ok"] else "못 봄",
        "%d줄" % len(live["promo"]["rows"]) if live["promo"]["ok"] else "못 봄"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
