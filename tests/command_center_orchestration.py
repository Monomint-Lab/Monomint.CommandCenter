"""Task/Result v1 검증과 브릿지 outbox 읽기 — run: python3 tests/command_center_orchestration.py"""
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CC = os.path.join(HERE, "..", "command-center")
sys.path.insert(0, CC)
import orchestration as o  # noqa: E402

TASK = {"v": 1, "id": "t-20261213-0930-kq7m", "from": "Lead", "to": "Ann", "repo": "web",
        "title": "결제 화면 문구 정리", "body": "버튼 문구를 쉬운 말로", "createdAt": "2026-12-13T00:30:00Z",
        "links": ["https://github.com/acme/web/issues/3"]}
RESULT = {"v": 1, "taskId": "t-20261213-0930-kq7m", "by": "Ann", "status": "needs_review",
          "summary": "문구를 바꾸고 PR을 올렸어요", "pr": "https://github.com/acme/web/pull/9", "ci": "success",
          "notionLine": "[완료] Ann · 2026-12-13 10:00 · web — 결제 문구 정리 → PR #9", "finishedAt": "2026-12-13T01:00:00Z"}


def bad(doc, fn):
    return fn(doc) != []


class Task(unittest.TestCase):
    def test_good(self):
        self.assertEqual(o.validate_task(TASK), [])
        self.assertEqual(o.validate_task({k: TASK[k] for k in o.TASK_NEED}), [])

    def test_required_and_unknown(self):
        for k in o.TASK_NEED:
            d = dict(TASK); d.pop(k)
            self.assertTrue(bad(d, o.validate_task), k)
        self.assertTrue(bad(dict(TASK, extra=1), o.validate_task))
        self.assertTrue(bad(dict(TASK, v=2), o.validate_task))
        self.assertTrue(bad([], o.validate_task))

    def test_fields(self):
        for k, v in (("id", "T 1"), ("id", "ab"), ("title", ""), ("title", "x" * 121), ("to", 3),
                     ("createdAt", "2026-12-13 09:30"), ("links", ["http://x.y"]), ("links", ["https://a"] * 6),
                     ("body", "x" * 2001)):
            self.assertTrue(bad(dict(TASK, **{k: v}), o.validate_task), (k, v))

    def test_leaks(self):
        for body in ("token ghp_ABCDEFGHIJKLMNOP", "mail a.b@example.com", "call 010-1234-5678"):
            self.assertTrue(bad(dict(TASK, body=body), o.validate_task), body)
        self.assertTrue(bad(dict(TASK, links=[]) | {"title": "x"} | {"due": TASK["createdAt"]} | {"body": ""}, lambda d: o.validate_task(dict(d, api_key="x"))))
        self.assertEqual(o.leaks({"a": "t-20261213-0930-0412 2026-12-13T00:30:00Z PR #16"}), [])


class Result(unittest.TestCase):
    def test_good(self):
        self.assertEqual(o.validate_result(RESULT), [])
        self.assertEqual(o.validate_result({k: RESULT[k] for k in o.RESULT_NEED}), [])

    def test_fields(self):
        for k, v in (("status", "ok"), ("pr", "https://evil.example/pull/1"), ("pr", "javascript:alert(1)"),
                     ("ci", "green"), ("notionLine", "a\nb"), ("summary", ""), ("finishedAt", "어제"), ("taskId", "X")):
            self.assertTrue(bad(dict(RESULT, **{k: v}), o.validate_result), (k, v))

    def test_leak(self):
        self.assertTrue(bad(dict(RESULT, summary="키 sk-ABCDEFGHIJKLMNOPQRST 넣음"), o.validate_result))


class Outbox(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.box = os.path.join(self.tmp.name, "outbox")
        os.makedirs(self.box)

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, name, doc):
        with open(os.path.join(self.box, name), "w", encoding="utf-8") as fh:
            fh.write(doc if isinstance(doc, str) else json.dumps(doc, ensure_ascii=False))

    def test_none(self):
        res, info = o.read_outbox(os.path.join(self.tmp.name, "nope"))
        self.assertEqual((res, info["state"]), ([], "none"))

    def test_reads_valid_skips_rest(self):
        self.put("a.result.json", RESULT)
        self.put("b.result.json", dict(RESULT, taskId="t-2", status="done", finishedAt="2026-12-13T02:00:00Z"))
        self.put("c.result.json", "{broken")
        self.put("d.result.json", dict(RESULT, taskId="t-3", summary="a.b@example.com"))
        self.put("e.result.json", "x" * (o.FILE_MAX + 10))
        self.put(".f.result.json.tmp", RESULT)
        self.put("g.task.json", TASK)
        res, info = o.read_outbox(self.tmp.name)
        self.assertEqual([r["taskId"] for r in res], ["t-2", "t-20261213-0930-kq7m"], "newest first")
        self.assertEqual(info, {"state": "ok", "read": 2, "skipped": 3})
        self.assertTrue(all(r["source"] == "bridge" for r in res))

    def test_latest_per_task_and_limit(self):
        self.put("a.result.json", dict(RESULT, status="blocked", finishedAt="2026-12-13T01:00:00Z"))
        self.put("b.result.json", dict(RESULT, status="done", finishedAt="2026-12-13T03:00:00Z"))
        res, _ = o.read_outbox(self.tmp.name)
        self.assertEqual([r["status"] for r in res], ["done"])
        for i in range(5):
            self.put("x%d.result.json" % i, dict(RESULT, taskId="t-x%d" % i))
        self.assertEqual(len(o.read_outbox(self.tmp.name, limit=3)[0]), 3)


class Schemas(unittest.TestCase):
    def test_schema_files_match_the_code(self):
        t = json.load(open(os.path.join(CC, "schemas", "task.v1.json"), encoding="utf-8"))
        r = json.load(open(os.path.join(CC, "schemas", "result.v1.json"), encoding="utf-8"))
        self.assertEqual(set(t["properties"]), o.TASK_KEYS)
        self.assertEqual(set(t["required"]), set(o.TASK_NEED))
        self.assertEqual(set(r["properties"]), o.RESULT_KEYS)
        self.assertEqual(set(r["required"]), set(o.RESULT_NEED))
        self.assertEqual(r["properties"]["status"]["enum"], list(o.STATUSES))
        self.assertEqual(t["properties"]["id"]["pattern"], o.ID_RE.pattern)
        self.assertFalse(t["additionalProperties"] or r["additionalProperties"])


if __name__ == "__main__":
    unittest.main(verbosity=1)
