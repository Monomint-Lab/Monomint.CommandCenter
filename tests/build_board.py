"""scripts/build_board.py 검증 — run: python3 tests/build_board.py (exit 0 = PASS). 네트워크 없이 돈다(Flask 필요)."""
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "scripts"))
import build_board as bb  # noqa: E402

TOKEN = "ntn_" + "x" * 40  # 가짜 — 출력에 절대 나오면 안 된다


def block(kind, text, edited="2026-12-13T09:00:00.000Z"):
    return {"type": kind, "last_edited_time": edited, kind: {"rich_text": [{"plain_text": text}]}}


class FakeRes(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def opener_for(blocks, seen=None):
    def opener(req, timeout=None):
        if seen is not None:
            seen.append(req)
        return FakeRes(json.dumps({"results": blocks}).encode("utf-8"))
    return opener


def failing_opener(req, timeout=None):
    raise urllib.error.URLError("offline")


APP = bb.load_app(tempfile.mkdtemp(prefix="cc-test-"))
APP._run = lambda cmd, timeout: None          # gh 없음
APP._fetch_rest = lambda keys, deadline=None: {}  # REST 없음


class Redact(unittest.TestCase):
    def test_email_phone_token(self):
        s = bb.redact("메일 a.b@example.com · 010-1234-5678 · +1 415 555 0100 · ghp_" + "a" * 30 + " · " + TOKEN)
        for bad in ("example.com", "1234-5678", "555 0100", "ghp_", "ntn_"):
            self.assertNotIn(bad, s)
        self.assertIn("[가림]", s)

    def test_keeps_dates_and_times(self):
        s = "[완료] 소피2 · 2026-12-13 18:55 · PR #3 · v3.5.1"
        self.assertEqual(bb.redact(s), s)


class Blocks(unittest.TestCase):
    def test_block_text(self):
        self.assertEqual(bb.block_text(block("bulleted_list_item", "abc")), "abc")
        self.assertEqual(bb.block_text({"type": "child_page", "child_page": {"title": "x"}}), "")

    def test_request_shape_and_failure(self):
        seen = []
        bb.notion_blocks("433e8ab3-314b-8104-8b55-c4bcd966a8d1", TOKEN, 20, opener_for([], seen))
        req = seen[0]
        self.assertIn("/blocks/433e8ab3-314b-8104-8b55-c4bcd966a8d1/children?page_size=20", req.full_url)
        self.assertEqual(req.get_method(), "GET")
        self.assertEqual(req.headers.get("Notion-version"), bb.NOTION_VERSION)
        self.assertIsNone(bb.notion_blocks("p", TOKEN, 5, failing_opener))


class Build(unittest.TestCase):
    def setUp(self):
        # 실제 실행은 1회 1캐시(빈 임시 폴더) — 테스트끼리 캐시를 나누지 않게 지운다.
        if os.path.exists(APP.CACHE_FILE):
            os.remove(APP.CACHE_FILE)

    def test_board_with_notion(self):
        blocks = [
            block("bulleted_list_item", "[완료] 소피2 · 2026-12-13 18:55 · 연락 me@example.com"),
            block("paragraph", "ok"),  # 너무 짧아 빠진다
            {"type": "divider", "divider": {}},
        ]
        board = bb.build(TOKEN, opener_for(blocks), app_mod=APP)
        self.assertTrue(board["ok"])
        self.assertIn("profile", board["load"])
        live = board["live"]
        self.assertTrue(live["ok"])
        self.assertEqual(live["notion_source"], "live")
        self.assertEqual(len(live["notion"]), 1)
        self.assertEqual(live["notion"][0]["kind"], "완료")
        self.assertNotIn("example.com", live["notion"][0]["text"])
        text = json.dumps(board, ensure_ascii=False)
        self.assertNotIn(TOKEN, text)
        self.assertNotIn("Bearer", text)

    def test_board_without_token(self):
        board = bb.build("", opener_for([block("paragraph", "should not be read")]), app_mod=APP)
        self.assertEqual(board["live"]["notion_source"], "none")
        self.assertEqual(board["live"]["notion"], [])

    def test_board_when_notion_down(self):
        board = bb.build(TOKEN, failing_opener, app_mod=APP)
        self.assertIn("노션 조회 실패 — 캐시로 표시", board["live"]["warnings"])


def table_opener(tables, seen=None):
    """페이지 children → table 블록들, table children → table_row 들. tables = {table_id: [[셀...], ...]}."""
    def rich(t):
        return [{"plain_text": t}]

    def opener(req, timeout=None):
        if seen is not None:
            seen.append(req.full_url)
        for tid, rows in tables.items():
            if "/blocks/%s/children" % tid in req.full_url:
                return FakeRes(json.dumps({"results": [
                    {"type": "table_row", "table_row": {"cells": [rich(c) for c in r]}} for r in rows]}).encode("utf-8"))
        return FakeRes(json.dumps({"results": [{"type": "paragraph", "paragraph": {"rich_text": rich("설명")}}] + [
            {"type": "table", "id": tid, "has_children": True, "table": {}} for tid in tables]}).encode("utf-8"))
    return opener


PAGE = "438e8ab3-314b-813c-bf0b-dcf58be75ca5"


class Sheets(unittest.TestCase):
    USAGE = [["누구", "이번 주 쓴 %", "지난 시간 %", "판정", "초기화", "확인 시각", "적는 사람"],
             ["여왕1", "8%", "37%", "더 쓰기", "일요일 19:00", "12-16 09:34", "여왕1"],
             ["쪼꼬", "미확인", "미확인", "미확인", "금요일 07:57", "12-17 20:50 (직접 못 봄) me@example.com", "쪼꼬"]]

    def test_reads_by_header_name(self):
        other = [["판정", "기준", "배정"], ["아끼기", "x", "y"]]
        out = bb.read_sheet(PAGE, TOKEN, bb.USAGE_COLS, table_opener({"t-other": other, "t-usage": self.USAGE}))
        self.assertTrue(out["ok"])
        self.assertEqual([r["who"] for r in out["rows"]], ["여왕1", "쪼꼬"])
        self.assertEqual(out["rows"][0], {"who": "여왕1", "used": "8%", "elapsed": "37%", "verdict": "더 쓰기",
                                          "reset": "일요일 19:00", "checked": "12-16 09:34"})
        self.assertNotIn("example.com", json.dumps(out, ensure_ascii=False))

    def test_promo_drops_the_link_column(self):
        promo = [["날짜", "채널", "주제", "주소", "반응 숫자"], ["2026-12-17", "스레드", "B", "https://x.example/p", "좋아요 3"]]
        out = bb.read_sheet(PAGE, TOKEN, bb.PROMO_COLS, table_opener({"t1": promo}))
        self.assertEqual(out["rows"], [{"date": "2026-12-17", "channel": "스레드", "topic": "B", "numbers": "좋아요 3"}])

    def test_unseen_reasons(self):
        self.assertFalse(bb.read_sheet(PAGE, "", bb.USAGE_COLS, table_opener({}))["ok"])
        self.assertIn("못 읽음", bb.read_sheet(PAGE, TOKEN, bb.USAGE_COLS, failing_opener)["why"])
        self.assertIn("머리줄", bb.read_sheet(PAGE, TOKEN, bb.USAGE_COLS, table_opener({"t": [["a", "b"]]}))["why"])
        self.assertIn("페이지", bb.read_sheet("not-an-id", TOKEN, bb.USAGE_COLS, table_opener({}))["why"])

    def test_build_puts_both_sheets_in_live(self):
        if os.path.exists(APP.CACHE_FILE):
            os.remove(APP.CACHE_FILE)
        board = bb.build("", opener_for([]), app_mod=APP)
        self.assertEqual(board["live"]["usage"]["ok"], False)
        self.assertEqual(board["live"]["promo"]["ok"], False)
        board = bb.build(TOKEN, table_opener({"t-usage": self.USAGE}), app_mod=APP)
        self.assertTrue(board["live"]["usage"]["ok"])
        self.assertNotIn(TOKEN, json.dumps(board, ensure_ascii=False))


class FakePage(FakeRes):
    def __init__(self, body, status=200):
        super().__init__(body.encode("utf-8"))
        self.status = status


def svc_opener(pages):
    """url -> (status, html) | Exception. 실제 네트워크 없이 서비스 확인을 흉내 낸다."""
    def opener(req, timeout=None):
        v = pages.get(req.full_url)
        if isinstance(v, Exception):
            raise v
        if v is None:
            raise urllib.error.URLError("dns")
        status, html = v
        if status >= 400:
            raise urllib.error.HTTPError(req.full_url, status, "x", {}, None)
        return FakePage(html, status)
    return opener


class Services(unittest.TestCase):
    PAGES = {
        "https://a.example/game/": (200, "<script async src='https://www.googletagmanager.com/gtag/js?id=G-X'></script>"
                                         "<script async src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'></script>"),
        "https://a.example/tool/": (200, "<h1>no tags</h1>"),
        "https://a.example/gone/": (404, ""),
    }

    def test_status_ga_ads(self):
        apps = [{"name": "G", "url": "https://a.example/game/"}, {"name": "T", "url": "https://a.example/tool/"},
                {"name": "X", "url": "https://a.example/gone/"}, {"name": "D", "url": "https://down.example/"},
                {"name": "dup", "url": "https://a.example/game/"}, {"name": "http", "url": "http://a.example/"},
                {"name": "js", "url": "javascript:alert(1)"}, "bad", None]
        out = bb.check_services(apps, svc_opener(self.PAGES))
        self.assertEqual([r["url"] for r in out], ["https://a.example/game/", "https://a.example/tool/",
                                                   "https://a.example/gone/", "https://down.example/"])
        g, t, x, d = out
        self.assertTrue(g["ok"] and g["ga"] and g["ads"] and g["status"] == 200)
        self.assertTrue(t["ok"] and not t["ga"] and not t["ads"])
        self.assertEqual((x["ok"], x["status"]), (False, 404))
        self.assertEqual((d["ok"], d["status"]), (False, 0))
        for r in out:
            self.assertEqual(set(r), {"url", "ok", "status", "ms", "ga", "ads"})

    def test_capped_and_empty(self):
        apps = [{"url": "https://a.example/%d" % i} for i in range(bb.SVC_MAX + 5)]
        self.assertEqual(len(bb.check_services(apps, svc_opener({}))), bb.SVC_MAX)
        self.assertEqual(bb.check_services([], svc_opener({})), [])

    def test_build_adds_services_only_when_asked(self):
        if os.path.exists(APP.CACHE_FILE):
            os.remove(APP.CACHE_FILE)
        board = bb.build("", opener_for([]), app_mod=APP)
        self.assertNotIn("services", board["live"])
        board = bb.build("", opener_for([]), app_mod=APP, svc_opener=svc_opener(self.PAGES))
        self.assertIn("services_checked_at", board["live"])
        apps = board["load"].get("live_apps") or []
        self.assertEqual(len(board["live"]["services"]),
                         len({a["url"] for a in apps if str(a.get("url", "")).startswith("https://")}))


class GraphQLPartial(unittest.TestCase):
    def test_partial_data_is_used(self):
        class P:
            returncode, stdout, stderr = 1, json.dumps({"data": {"r0": {"x": 1}, "r1": None}}), "err"
        mod = type("M", (), {})()
        mod._run = lambda cmd, timeout: P()
        bb.tolerate_graphql_errors(mod)
        self.assertEqual(mod._run(["gh", "api", "graphql", "-f", "q"], 1).returncode, 0)
        self.assertEqual(mod._run(["gh", "pr", "list"], 1).returncode, 1)


if __name__ == "__main__":
    unittest.main(verbosity=1)
