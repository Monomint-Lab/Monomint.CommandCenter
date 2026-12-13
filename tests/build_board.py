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
