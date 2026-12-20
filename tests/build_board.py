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


def page_opener(page_blocks, tables):
    """페이지 children → page_blocks(표 블록 포함), table children → table_row 들(줄 고친 시각 포함)."""
    def opener(req, timeout=None):
        for tid, rows in tables.items():
            if "/blocks/%s/children" % tid in req.full_url:
                return FakeRes(json.dumps({"results": [
                    {"type": "table_row", "last_edited_time": "2026-12-18T03:17:00.000Z",
                     "table_row": {"cells": [[{"plain_text": c}] for c in r]}} for r in rows]}).encode("utf-8"))
        return FakeRes(json.dumps({"results": page_blocks}).encode("utf-8"))
    return opener


def table_block(tid):
    return {"type": "table", "id": tid, "has_children": True, "table": {}}


class Plan(unittest.TestCase):
    """결정할 일(일 현황표) · 파트 카드 · 향후 일정(파트별 현황·계획) — 노션이 기준, 못 읽으면 '못 봄'."""
    STATUS = "438e8ab3-314b-81bd-be50-e17777569de6"
    PLAN = "43ae8ab3-314b-8158-96b1-cba868a8b175"
    DECIDE = [["순서", "할 것", "왜 필요한지"],
              ["1", "Services PR 35(약관) 머지할지 결정", "검토 PASS, 약관이라 대표님이 정함"],
              ["2", "ReviewReply PR 10 머지할지 결정", "검토 PASS me@example.com"],
              ["3", "앱인토스 광고 사업자 등록할지 결정", "유입 미확인"]]
    WHO = [["담당", "상태", "지금 하는 일", "마지막 기록"], ["쪼꼬", "🟢", "배정", "12-18 17:50"]]
    PARTS = [["파트", "지금 단계", "다음 큰 단계", "담당", "대표 결정"],
             ["1. 앱인토스", "1호 출시 미룸", "1호 출시", "쪼꼬", "출시 시점"],
             ["3. 홍보", "스레드 매일 1개 진행 중", "채널 확대 판단", "쪼꼬", "없음"]]

    def test_decisions_follow_the_status_table(self):
        blocks = [block("quote", "설명"), block("paragraph", "확인 시각: 12-18 17:50"), table_block("t-who"), table_block("t-dec")]
        out = bb.read_decisions(self.STATUS, TOKEN, page_opener(blocks, {"t-who": self.WHO, "t-dec": self.DECIDE}))
        self.assertTrue(out["ok"])
        self.assertEqual(len(out["rows"]), 3)
        self.assertEqual(out["rows"][0], {"order": "1", "what": "Services PR 35(약관) 머지할지 결정", "why": "검토 PASS, 약관이라 대표님이 정함"})
        self.assertEqual(out["checked"], "12-18 17:50")
        self.assertNotIn("example.com", json.dumps(out, ensure_ascii=False))

    def test_decisions_unseen(self):
        self.assertIn("시크릿", bb.read_decisions(self.STATUS, "", failing_opener)["why"])
        self.assertIn("못 읽음", bb.read_decisions(self.STATUS, TOKEN, failing_opener)["why"])
        out = bb.read_decisions(self.STATUS, TOKEN, page_opener([table_block("t")], {"t": self.WHO}))
        self.assertFalse(out["ok"])
        self.assertIn("머리줄", out["why"])
        self.assertEqual(out["rows"], [])

    def test_plan_reads_parts_schedule_and_daily(self):
        blocks = [block("quote", "기준"), block("heading_2", "한눈에 — 파트 7개"), table_block("t-parts"),
                  block("heading_2", "향후 일정 계획"), block("heading_3", "매일 반복"),
                  block("bulleted_list_item", "09:00 스레드 홍보 1개"), block("heading_3", "날짜별 큰 일정"),
                  block("bulleted_list_item", "12-19: 스레드 3일째"), block("bulleted_list_item", "2027-01-16: 개발로그 마지막 발행"),
                  block("bulleted_list_item", "사업자등록 완료 시: 1호 출시 · 010-1234-5678"),
                  block("heading_2", "대시보드 설계안"), block("numbered_list_item", "대표 결정할 일")]
        out = bb.read_plan(self.PLAN, TOKEN, page_opener(blocks, {"t-parts": self.PARTS}))
        self.assertTrue(out["ok"])
        self.assertEqual([p["part"] for p in out["parts"]], ["1. 앱인토스", "3. 홍보"])
        self.assertEqual(out["parts"][1]["decide"], "없음")
        self.assertEqual(out["parts"][0]["at"], "2026-12-18T03:17:00.000Z")
        self.assertNotIn("stage", out["parts"][0])
        self.assertEqual([x["text"] for x in out["schedule"]][:2], ["12-19: 스레드 3일째", "2027-01-16: 개발로그 마지막 발행"])
        self.assertEqual(len(out["schedule"]), 3, "the next heading ends the list")
        self.assertNotIn("1234-5678", json.dumps(out, ensure_ascii=False))
        self.assertEqual([x["text"] for x in out["daily"]], ["09:00 스레드 홍보 1개"])

    def test_plan_optional_stage_column_and_unseen(self):
        parts = [["파트", "단계", "지금 단계", "다음 큰 단계", "담당", "대표 결정"], ["2. 해외 포털", "준비", "계획서 완료", "itch.io", "쪼꼬", "시작 시점"]]
        out = bb.read_plan(self.PLAN, TOKEN, page_opener([table_block("t")], {"t": parts}))
        self.assertEqual(out["parts"][0]["stage"], "준비")
        self.assertEqual(out["schedule"], [])
        bad = bb.read_plan(self.PLAN, TOKEN, page_opener([table_block("t")], {"t": self.WHO}))
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["parts"], [])
        self.assertIn("페이지", bb.read_plan("", TOKEN, failing_opener)["why"])

    WORK = [["번호", "일", "담당", "상태", "다음 할 사람", "바뀐 시각"]] + [
        ["1219-%d" % i, "일 %d" % i, "꼬망", "하는 중", "꼬망", "12-19 22:45"] for i in range(1, 31)] + [
        ["1219-34", "Tools 외부 링크 확인 막힘", "햄찌", "막힘", "대표님 확인", "12-19 22:30"]]

    def test_status_page_reads_glance_agents_and_work_once(self):
        blocks = [block("paragraph", "확인 시각: 12-19 22:50"),
                  block("bulleted_list_item", "전체 상태: 🟡 확인 필요 · 여왕2 착수 기록 없음"),
                  block("bulleted_list_item", "대표님이 할 것: 5개 · 가장 급한 것: 링크 열어 보기"),
                  block("bulleted_list_item", "막힌 일: 1개(1219-34) · 연락 010-1234-5678"),
                  block("heading_2", "대표님이 할 것"), table_block("t-dec"),
                  block("heading_2", "담당별 상태"), table_block("t-who"),
                  block("heading_2", "지금 하는 일"), table_block("t-work"),
                  block("bulleted_list_item", "전체 상태: 적는 법 예시(무시)")]
        seen = []
        opener = page_opener(blocks, {"t-who": self.WHO, "t-dec": self.DECIDE, "t-work": self.WORK})
        dec, st = bb.read_status_page(self.STATUS, TOKEN, lambda req, timeout=None: (seen.append(req), opener(req, timeout))[1])
        self.assertTrue(dec["ok"] and st["ok"])
        self.assertEqual(len(dec["rows"]), 3)
        self.assertEqual(st["checked"], "12-19 22:50")
        self.assertEqual(st["glance"]["overall"], "🟡 확인 필요 · 여왕2 착수 기록 없음")
        self.assertTrue(st["glance"]["mine"].startswith("5개"))
        self.assertNotIn("1234-5678", st["glance"]["blocked"], "phone redacted")
        self.assertEqual(st["agents"], [{"who": "쪼꼬", "state": "🟢", "now": "배정", "last": "12-18 17:50"}])
        self.assertEqual(len(st["work"]), 31, "work table is not cut at 20 rows")
        self.assertEqual(st["work"][-1]["state"], "막힘")
        self.assertEqual(st["work"][-1]["next"], "대표님 확인")
        self.assertEqual(len([r for r in seen if "/blocks/%s/" % self.STATUS in r.full_url]), 1, "page read once")

    def test_status_unseen_and_partial(self):
        dec, st = bb.read_status_page(self.STATUS, "", failing_opener)
        self.assertFalse(st["ok"])
        self.assertIn("시크릿", st["why"])
        self.assertEqual(st["agents"], [])
        dec, st = bb.read_status_page(self.STATUS, TOKEN, page_opener([table_block("t")], {"t": self.DECIDE}))
        self.assertTrue(dec["ok"])
        self.assertFalse(st["ok"])
        self.assertIn("머리줄", st["why"])
        dec, st = bb.read_status_page(self.STATUS, TOKEN, page_opener([table_block("t")], {"t": self.WHO}))
        self.assertTrue(st["ok"])
        self.assertIn("지금 하는 일", st["why"])

    def test_subak_page(self):
        op = table_opener({"t-agents": [["담당", "상태", "마지막으로 한 일", "오늘 끝낸 일", "오늘 실패"],
                                         ["수박이", "🟢 잘 돌아감", "12-19 20:01 서비스 점검", "0건", "0건"],
                                         ["올라마", "🟡 오래 새 일이 없음", "12-20 00:02 깨진 링크 확인", "197건", "3건"]],
                           "t-svc": [["항목", "내용"], ["이번 바퀴", "3번째 / 전체 37개"],
                                     ["마지막 점검", "12-19 20:01 · 점검 정상 · Web-Arcade (3/37)"],
                                     ["고장 난 서비스", "2개: 16-post-precheck, Tools"]]})
        out = bb.read_subak(PAGE, TOKEN, op)
        self.assertTrue(out["ok"])
        self.assertEqual([a["who"] for a in out["agents"]], ["수박이", "올라마"])
        self.assertEqual(out["agents"][0]["state"], "🟢 잘 돌아감")
        self.assertEqual((out["round"], out["broken"]), ("3번째 / 전체 37개", "2개: 16-post-precheck, Tools"))
        self.assertTrue(out["last"].startswith("12-19 20:01"))
        self.assertFalse(bb.read_subak(PAGE, TOKEN, failing_opener)["ok"])
        self.assertIn("시크릿", bb.read_subak(PAGE, "", failing_opener)["why"])

    def test_decided_box(self):
        def page(title, kind, done=False, trash=False):
            return {"object": "page", "id": "43be8ab3-314b-8106-97d8-f8357d5843a9", "in_trash": trash, "created_time": "2026-12-19T16:40:00.000Z",
                    "properties": {"항목": {"type": "title", "title": [{"plain_text": title}]},
                                   "결정": {"type": "select", "select": {"name": kind} if kind else None},
                                   "결정 시각": {"type": "date", "date": {"start": "2026-12-19T16:41:00.000Z"}},
                                   "반영됨": {"type": "checkbox", "checkbox": done}}}
        rows = [page("약관 머지", "승인"), page("포털 가입", "보류", done=True), page("빈 결정", ""), page("지운 줄", "승인", trash=True)]

        def opener(req, timeout=None):
            return FakeRes(json.dumps({"results": rows}).encode("utf-8"))
        out = bb.read_decided("43be8ab3-314b-8106-97d8-f8357d5843a9", TOKEN, opener)
        self.assertTrue(out["ok"])
        self.assertEqual([(r["title"], r["kind"], r["done"]) for r in out["rows"]], [("약관 머지", "ok", False), ("포털 가입", "hold", True)])
        self.assertEqual(out["rows"][0]["at"], "2026-12-19T16:41:00.000Z")
        self.assertFalse(bb.read_decided("43be8ab3-314b-8106-97d8-f8357d5843a9", TOKEN, failing_opener)["ok"])

    def test_ideas_from_the_database(self):
        def page(pid, title, state, prio, score, basis, **extra):
            d = {"object": "page", "id": pid, "last_edited_time": "2026-12-19T15:30:00.000Z", "properties": {
                "아이디어": {"type": "title", "title": [{"plain_text": title}]},
                "상태": {"type": "select", "select": {"name": state} if state else None},
                "우선순위": {"type": "select", "select": {"name": prio} if prio else None},
                "수익성 점수": {"type": "number", "number": score},
                "점수 근거": {"type": "rich_text", "rich_text": [{"plain_text": basis}]}}}
            d.update(extra)
            return d
        rows = [page("437e8ab3-314b-818f-8920-e6a57ccaa795", "학습만화 제작기 me@example.com", "후보", "P1", 54, "돈 20 · 가정"),
                page("438e8ab3-314b-8188-800f-e504b4ac699f", "WebGPU 체커", "후보", "", None, ""),
                page("438e8ab3-314b-8188-800f-e504b4ac6990", "지운 줄", "후보", "", 1, "", in_trash=True)]
        seen = []

        def opener(req, timeout=None):
            seen.append(req)
            return FakeRes(json.dumps({"results": rows}).encode("utf-8"))
        out = bb.read_ideas("437e8ab3-314b-814d-9852-f38ddd59246c", TOKEN, opener)
        self.assertTrue(out["ok"])
        self.assertEqual([r["title"] for r in out["rows"]], ["학습만화 제작기 [가림]", "WebGPU 체커"])
        self.assertEqual(out["rows"][0]["score"], 54)
        self.assertEqual(out["rows"][0]["basis"], "돈 20 · 가정")
        self.assertIsNone(out["rows"][1]["score"])
        self.assertEqual(seen[0].get_method(), "POST")
        self.assertIn("/databases/437e8ab3-314b-814d-9852-f38ddd59246c/query", seen[0].full_url)
        self.assertIn("통합", bb.read_ideas("437e8ab3-314b-814d-9852-f38ddd59246c", TOKEN, failing_opener)["why"])
        self.assertIn("시크릿", bb.read_ideas("437e8ab3-314b-814d-9852-f38ddd59246c", "", failing_opener)["why"])

    def test_build_puts_decisions_and_plan_in_live(self):
        board = bb.build("", opener_for([]), app_mod=APP)
        self.assertFalse(board["live"]["decisions"]["ok"])
        self.assertFalse(board["live"]["plan"]["ok"])
        self.assertFalse(board["live"]["status"]["ok"])
        self.assertFalse(board["live"]["ideas"]["ok"])
        self.assertFalse(board["live"]["subak"]["ok"])
        self.assertFalse(board["live"]["decided"]["ok"])
        self.assertTrue(bb._NOTION_ID.match(APP._p()["notion"].get("subakPageId") or "") and bb._NOTION_ID.match(APP._p()["notion"].get("decideDbId") or ""))
        self.assertTrue(bb._NOTION_ID.match(APP._p()["notion"].get("ideasDbId") or ""), "profile names the idea bank")
        self.assertEqual(board["live"]["generated_at"], board["generated_at"])
        profile = APP._p()["notion"]
        self.assertTrue(bb._NOTION_ID.match(profile.get("statusPageId") or ""), "profile names the 일 현황표 page")
        self.assertTrue(bb._NOTION_ID.match(profile.get("planPageId") or ""), "profile names the plan page")


class AssignBoard(unittest.TestCase):
    """v4.10 배정상황판(1220-112): 노션 「[풀 1] 배정상황판」 → live.assign. 못 읽으면 '못 봄'."""
    PAGE = "43ce8ab3-314b-81f2-880f-ddddc2b1d93d"
    TABLE = [["담당", "현재 배정 번호", "저장소", "상태", "타임아웃 기한(야간 정지)"],
             ["햄찌", "1220-92", "Monomint.Services (라이브 확인)", "완료 · 12-20 19:00 가이드 16개 전부 200", "착수 확인됨"],
             ["여왕2 (호출 전용)", "1219-32", "CommandCenter", "완료 · PR 23 검토·머지 기다림", "호출 전용이라 타이머 없음"],
             ["소피 (호출 전용)", "1220-112", "CommandCenter", "착수 · 12-20 19:36 연동", "호출 전용이라 타이머 없음"],
             ["수박이 (햄찌 중계)", "없음", "—", "노션 직접 연동 확인 · 010-1234-5678", "—"],
             ["", "", "", "", ""]]

    def test_reads_rows_basis_and_guard(self):
        blocks = [block("quote", "모든 담당이 매 회차 가장 먼저 이 표 하나만 봅니다."),
                  block("paragraph", "기준: 12-20 19:10 쪼꼬 배정. 여왕1 완료 1220-101은 완료 보관소로."),
                  table_block("t-asg"), block("heading_3", "멈춤 장치 (V3.1 §7)"),
                  block("bulleted_list_item", "B등급 PR 대기 3개 이상이면 새 개발 배정 중단."),
                  block("bulleted_list_item", "주간 타이머: 착수 없이 2시간이면 [변경] 1회.")]
        out = bb.read_assign_board(self.PAGE, TOKEN, page_opener(blocks, {"t-asg": self.TABLE}))
        self.assertTrue(out["ok"])
        self.assertEqual(out["checked"], "12-20 19:10 쪼꼬 배정. 여왕1 완료 1220-101은 완료 보관소로.")
        top = bb.read_assign_board(self.PAGE, TOKEN, page_opener(
            [block("paragraph", "기준 갱신: 12-20 22:01 쪼꼬 우선 배정."), block("paragraph", "기준: 12-20 19:50 쪼꼬 배정 회차."),
             table_block("t-asg")], {"t-asg": self.TABLE}))
        self.assertEqual(top["checked"], "12-20 22:01 쪼꼬 우선 배정.", "the newer '기준 갱신' line on top wins")
        self.assertEqual([r["who"] for r in out["rows"]], ["햄찌", "여왕2", "소피", "수박이"], "empty rows dropped, notes split off")
        q2 = out["rows"][1]
        self.assertEqual((q2["note"], q2["no"], q2["repo"]), ("호출 전용", "1219-32", "CommandCenter"))
        self.assertEqual(q2["timeout"], "호출 전용이라 타이머 없음", "timeout column matched by its first word")
        self.assertEqual(q2["at"], "2026-12-18T03:17:00.000Z")
        self.assertEqual(out["rows"][0]["repo"], "Monomint.Services (라이브 확인)", "only the who cell loses brackets")
        sb = out["rows"][3]
        self.assertEqual((sb["no"], sb["repo"], sb["note"]), ("", "", "햄찌 중계"))
        self.assertNotIn("1234-5678", json.dumps(out, ensure_ascii=False))
        self.assertEqual([g["text"] for g in out["guard"]], ["B등급 PR 대기 3개 이상이면 새 개발 배정 중단.", "주간 타이머: 착수 없이 2시간이면 [변경] 1회."])

    def test_unseen(self):
        self.assertIn("시크릿", bb.read_assign_board(self.PAGE, "", failing_opener)["why"])
        self.assertIn("페이지", bb.read_assign_board("", TOKEN, failing_opener)["why"])
        self.assertIn("못 읽음", bb.read_assign_board(self.PAGE, TOKEN, failing_opener)["why"])
        bad = bb.read_assign_board(self.PAGE, TOKEN, page_opener([table_block("t")], {"t": Plan.WHO}))
        self.assertFalse(bad["ok"])
        self.assertIn("머리줄", bad["why"])
        self.assertEqual((bad["rows"], bad["guard"], bad["checked"]), ([], [], ""))

    def test_build_puts_assign_in_live(self):
        self.assertTrue(bb._NOTION_ID.match(APP._p()["notion"].get("assignPageId") or ""), "profile names the 배정상황판 page")
        board = bb.build("", opener_for([]), app_mod=APP)
        self.assertFalse(board["live"]["assign"]["ok"])
        self.assertIn("시크릿", board["live"]["assign"]["why"])
        board = bb.build(TOKEN, page_opener([table_block("t-asg")], {"t-asg": self.TABLE}), app_mod=APP)
        self.assertTrue(board["live"]["assign"]["ok"])
        self.assertEqual(len(board["live"]["assign"]["rows"]), 4)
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


class Directory(unittest.TestCase):
    CAT = "https://hub.example/apps.json"

    def cat_opener(self, body, extra=None):
        pages = dict(extra or {})
        pages[self.CAT] = (200, body)
        return svc_opener(pages)

    def test_catalog_shapes_and_relative_urls(self):
        for body in (
            [{"no": 1, "name": "Orbit Merge", "group": "게임", "url": "./Monomint.Web-Arcade/apps/01-orbit-merge/", "guide": "guide/orbit.html", "version": "1.10.2"}],
            {"apps": [{"title": {"ko": "Orbit Merge", "en": "Orbit"}, "category": "game", "href": "https://hub.example/Monomint.Web-Arcade/apps/01-orbit-merge/"}]},
            {"meta": {"n": 1}, "list": [{"label": "Orbit Merge", "type": "게임", "link": "/Monomint.Web-Arcade/apps/01-orbit-merge/"}]},
            {"sections": [{"title": "게임", "items": [{"titleKo": "Orbit Merge", "cat": "game", "pageUrl": "Monomint.Web-Arcade/apps/01-orbit-merge/"}]}]},
            {"games": {"list": [{"appName": {"ko": "Orbit Merge"}, "playHref": "./Monomint.Web-Arcade/apps/01-orbit-merge/"}]}},
        ):
            out = bb.read_catalog(self.CAT, self.cat_opener(json.dumps(body)))
            self.assertTrue(out["ok"], body)
            self.assertEqual(out["rows"][0]["name"], "Orbit Merge")
            self.assertEqual(out["rows"][0]["url"], "https://hub.example/Monomint.Web-Arcade/apps/01-orbit-merge/")
        out = bb.read_catalog(self.CAT, self.cat_opener(json.dumps([{"name": "Orbit Merge", "url": "x/", "guide": "g.html", "version": "1.10.2"}])))
        self.assertEqual((out["rows"][0]["guide"], out["rows"][0]["version"]), ("https://hub.example/g.html", "1.10.2"))
        bad = [{"name": "js", "url": "javascript:alert(1)"}, {"name": "", "url": "https://hub.example/a/"}, "x"]
        self.assertFalse(bb.read_catalog(self.CAT, self.cat_opener(json.dumps(bad)))["ok"])
        self.assertFalse(bb.read_catalog(self.CAT, self.cat_opener("not json"))["ok"])
        self.assertFalse(bb.read_catalog(self.CAT, svc_opener({}))["ok"])
        self.assertIn("주소", bb.read_catalog("", svc_opener({}))["why"])

    def test_services_db(self):
        def page(name, url, state, model, owner):
            return {"object": "page", "id": "437e8ab3-314b-818f-8920-e6a57ccaa795", "properties": {
                "서비스": {"type": "title", "title": [{"plain_text": name}]}, "URL": {"type": "url", "url": url},
                "상태": {"type": "select", "select": {"name": state}}, "수익모델": {"type": "select", "select": {"name": model}},
                "담당": {"type": "select", "select": {"name": owner}}}}
        rows = [page("시험지 메이커", "https://hub.example/Monomint.Services/apps/06-exam-maker/", "라이브", "유입", "소피1"),
                page("계약서 독소조항 체커", None, "라이브", "유료팩", "소피1"), page("나쁜 주소", "javascript:x", "보류", "", "")]

        def opener(req, timeout=None):
            return FakeRes(json.dumps({"results": rows}).encode("utf-8"))
        out = bb.read_services_db("437e8ab3-314b-81b6-87a0-e77d7493a550", TOKEN, opener)
        self.assertTrue(out["ok"])
        self.assertEqual([(r["name"], r["url"]) for r in out["rows"]],
                         [("시험지 메이커", "https://hub.example/Monomint.Services/apps/06-exam-maker/"), ("계약서 독소조항 체커", ""), ("나쁜 주소", "")])
        self.assertEqual(out["rows"][0]["owner"], "소피1")
        self.assertIn("시크릿", bb.read_services_db("437e8ab3-314b-81b6-87a0-e77d7493a550", "", failing_opener)["why"])

    def test_merge_by_address_type_repo_and_health(self):
        cat = {"ok": True, "rows": [{"name": "Orbit Merge", "type": "게임", "url": "https://monomint-lab.github.io/Monomint.Web-Arcade/apps/01-orbit-merge/",
                                     "guide": "", "version": "1.10.2"},
                                    {"name": "루트 허브", "type": "", "url": "https://monomint-lab.github.io/", "guide": "", "version": ""}]}
        db = {"ok": True, "rows": [{"name": "Orbit Merge", "url": "https://monomint-lab.github.io/Monomint.Web-Arcade/apps/01-orbit-merge/index.html",
                                    "state": "라이브", "model": "유입", "owner": "소피3"},
                                   {"name": "계약서 독소조항 체커", "url": "", "state": "라이브", "model": "유료팩", "owner": "소피1"},
                                   {"name": "티스토리 블로그", "url": "https://kkarpe-diem.tistory.com", "state": "진행 중", "model": "애드센스", "owner": "쪼꼬"}]}
        apps = [{"name": "시험지 메이커", "group": "도구", "url": "https://monomint-lab.github.io/Monomint.Services/apps/06-exam-maker/"}]
        checks = {"https://monomint-lab.github.io/Monomint.Web-Arcade/apps/01-orbit-merge/": {"ok": True, "status": 200, "ms": 120}}
        d = bb.build_directory(cat, db, apps, checks)
        self.assertTrue(d["ok"])
        names = [r["name"] for r in d["rows"]]
        self.assertEqual(names, ["Orbit Merge", "루트 허브", "계약서 독소조항 체커", "티스토리 블로그", "시험지 메이커"], "one row per address")
        o = d["rows"][0]
        self.assertEqual((o["type"], o["repo"], o["version"], o["owner"], o["src"]), ("게임", "Monomint.Web-Arcade", "1.10.2", "소피3", ["허브", "노션"]))
        self.assertEqual(o["live"], {"ok": True, "status": 200, "ms": 120})
        by = {r["name"]: r for r in d["rows"]}
        self.assertEqual((by["루트 허브"]["type"], by["루트 허브"]["repo"]), ("허브", "루트 허브"))
        self.assertEqual((by["티스토리 블로그"]["type"], by["티스토리 블로그"]["repo"]), ("블로그", "kkarpe-diem.tistory.com"))
        self.assertEqual((by["시험지 메이커"]["type"], by["시험지 메이커"]["live"]), ("도구", None))
        self.assertEqual(by["계약서 독소조항 체커"]["url"], "")
        self.assertEqual(d["sources"]["catalog"]["n"], 2)
        self.assertFalse(bb.build_directory({}, {}, [], {})["ok"])
        self.assertEqual(bb.type_of("", "https://monomint-lab.github.io/Monomint.ClipBrief/"), "앱")

    def test_build_puts_directory_in_live(self):
        board = bb.build("", opener_for([]), app_mod=APP)
        d = board["live"]["directory"]
        self.assertFalse(d["sources"]["notion"]["ok"])
        self.assertFalse(d["sources"]["catalog"]["ok"])
        self.assertTrue(d["rows"], "profile liveApps still fill the directory when Notion and the hub list are unseen")
        self.assertTrue(all(r["live"] is None for r in d["rows"]))
        self.assertTrue(bb._HTTPS.match(str((APP._p().get("directory") or {}).get("catalogUrl") or "")), "profile names the hub list")
        self.assertTrue(bb._NOTION_ID.match(APP._p()["notion"].get("servicesDbId") or ""), "profile names 서비스 현황")
        board = bb.build("", opener_for([]), app_mod=APP, svc_opener=svc_opener({}))
        d = board["live"]["directory"]
        self.assertTrue(all(r["live"] is not None for r in d["rows"] if r["url"]), "every address is checked")
        self.assertIn("checked_at", d)


class GraphQLPartial(unittest.TestCase):
    def test_partial_data_is_used(self):
        class P:
            returncode, stdout, stderr = 1, json.dumps({"data": {"r0": {"x": 1}, "r1": None}}), "err"
        mod = type("M", (), {})()
        mod._run = lambda cmd, timeout: P()
        bb.tolerate_graphql_errors(mod)
        self.assertEqual(mod._run(["gh", "api", "graphql", "-f", "q"], 1).returncode, 0)
        self.assertEqual(mod._run(["gh", "pr", "list"], 1).returncode, 1)


class Tidy(unittest.TestCase):
    """v4.9 문구 정리층: 기록 문법을 걷어 낸 문장 + 양식에서 벗어난 줄을 숨기지 않고 센다."""

    def test_tidy_text(self):
        t = bb.tidy_text
        self.assertEqual(t("1219-36\\~40 숫자·정리 5건"), "숫자·정리 5건")
        self.assertEqual(t("부를 때만, 1219-12 완료·머지"), "부를 때만, 완료·머지")
        self.assertEqual(t("1219-6 완료, 창고 N16, 확정 뒤 개발 배정"), "완료, 아이디어 창고, 확정 뒤 개발 배정")
        self.assertEqual(t("열리면 유지, 안 열리면 제거 PR(1219-34)"), "열리면 유지, 안 열리면 제거 PR")
        self.assertEqual(t("여왕2 1219-28·올라마 1219-13 착수 기록 없음"), "여왕2·올라마 착수 기록 없음")
        self.assertEqual(t("배정 관리 22:50 회차"), "배정 관리 22:50 회차", "times stay")
        self.assertEqual(t("1219-28·올라마", drop_numbers=False), "1219-28·올라마")

    def test_tidy_live_cleans_and_counts(self):
        live = {
            "status": {"ok": True, "glance": {"overall": "🟡 확인 필요 · 여왕2 1219-28"},
                       "agents": [{"who": "꼬망", "state": "🟢", "now": "1219-36\\~40 숫자·정리 5건", "last": "12-19 22:45"},
                                  {"who": "여왕2", "state": "바쁨", "now": "허브 확인", "last": "어제"}],
                       "work": [{"no": "1219-34", "what": "Tools 외부 링크 확인 막힘", "who": "햄찌", "state": "막힘", "next": "대표님 확인", "at": "12-19 22:30"},
                                {"no": "1216-27·31\\~33", "what": "대기: 점검", "who": "여왕2", "state": "기다림", "next": "", "at": "12-18 13:50"},
                                {"no": "", "what": "번호 빈 줄", "who": "쪼꼬", "state": "진행중", "next": "", "at": "12-18 13:50"}]},
            "decisions": {"ok": True, "rows": [{"order": "1", "what": "시그널 경매전 계획서 확정할지 결정", "why": "1218-34 완료, 확정 뒤 개발 배정"}]},
            "directory": {"rows": [{"name": "계약서 독소조항 체커", "url": "", "state": "라이브", "src": ["노션"]},
                                   {"name": "생활누수진단기", "url": "", "state": "진행 중", "src": ["노션"]}]},
            "notion": [{"text": "[완료] 소피 · 12-19 18:21 · 1219-12 머지"}, {"text": "그냥 메모 한 줄"}],
        }
        bb.tidy_live(live)
        st = live["status"]
        self.assertEqual(st["agents"][0]["now"], "숫자·정리 5건")
        self.assertEqual(st["agents"][0]["raw"], "1219-36\\~40 숫자·정리 5건", "original kept")
        self.assertEqual(st["work"][1]["no"], "1216-27·31~33", "notion escape removed")
        self.assertEqual(live["decisions"]["rows"][0]["why"], "완료, 확정 뒤 개발 배정")
        self.assertEqual(st["glance"]["overall"], "🟡 확인 필요 · 여왕2 1219-28", "glance keeps numbers")
        f = live["format"]
        whys = sorted(i["src"] + "|" + i["row"] + "|" + i["why"].split(" ")[0] for i in f["issues"])
        self.assertEqual(f["n"], len(f["issues"]))
        self.assertTrue(any("여왕2|상태" in w for w in whys) and any("여왕2|마지막" in w for w in whys), whys)
        self.assertTrue(any(w.startswith("일 현황표 · 지금 하는 일|번호 빈칸|번호") for w in whys), whys)
        self.assertIn("일 현황표 · 지금 하는 일|번호 빈칸|상태는", whys)
        self.assertTrue(any(w.startswith("노션 서비스 현황|계약서 독소조항 체커") for w in whys), whys)
        self.assertFalse(any("생활누수진단기" in w for w in whys), "not live yet → not an issue")
        self.assertTrue(any(w.startswith("뮤즈 작업 기록|그냥 메모") for w in whys), whys)
        self.assertEqual(f["checked"], 2 + 3 + 1 + 2)


class LiveRefresh(unittest.TestCase):
    """v4.9.1 실시간 관리: 일 현황표가 80분 넘게 그대로면 최신 소스(작업 기록 · 수박이 자동 상황 · GitHub 시각)로 다시 채운다."""

    def setUp(self):
        from datetime import datetime
        self.now = datetime(2026, 12, 20, 14, 10, tzinfo=bb.KST)
        self.profile = {"agents": [{"name": "꼬망"}, {"name": "햄찌"}, {"name": "쪼꼬"}, {"name": "여왕2"}]}
        self.meta = [{"key": "hub", "owner": "꼬망", "short": "루트 허브"}, {"key": "arcade", "owner": "햄찌", "short": "게임 포털"}]
        self.live = {
            "status": {"ok": True, "why": "", "checked": "12-19 22:50",
                       "glance": {"overall": "🟡 확인 필요 · 옛 줄", "mine": "옛것", "blocked": "옛것"},
                       "agents": [{"who": "꼬망", "state": "⚪", "now": "옛 일", "last": "12-19 22:50"}],
                       "work": [{"no": "1219-34", "what": "옛 막힘", "who": "햄찌", "state": "막힘", "next": "대표님 확인", "at": "12-19 22:30"}]},
            "decisions": {"ok": True, "why": "", "checked": "12-19 22:50", "rows": [
                {"order": "1", "what": "시그널 경매전 계획서(초안) 확정할지 결정", "why": "완료, 확정 뒤 개발 배정"},
                {"order": "2", "what": "열다섯 쟁탈전 계획서(초안) 확정할지 결정", "why": "완료, 확정 뒤 개발 배정"},
                {"order": "3", "what": "앱인토스 광고 사업자·정산 등록할지 결정", "why": "자연 유입 500명이 조건"},
                {"order": "4", "what": "Tools 보험 링크 폰·PC로 열어 보기", "why": "열리면 유지"},
                {"order": "5", "what": "사업자등록 완료 뒤 플레이 조직 계정 등록", "why": "결제는 대표님 직접"}]},
            "subak": {"ok": True, "checked": "12-20 13:40", "broken": "2개: 16-post-precheck, Tools", "agents": []},
            "notion": [
                {"text": "[배정→햄찌] 쪼꼬 · 12-20 13:00 · 1220-76 · 시그널 경매전 개발(대표님 확정): 예상 이미지대로", "edited_at": "2026-12-20T04:00:00Z"},
                {"text": "[착수] 햄찌 · 1220-76 · 12-20 13:37 · 시그널 경매전 개발 시작", "edited_at": "2026-12-20T04:37:00Z"},
                {"text": "[완료] 꼬망 · 1220-90 · 12-20 13:59 · 오늘 완료 목록 취합해 주간 회고 재료 정리", "edited_at": "2026-12-20T04:59:00Z"},
                {"text": "[배정→꼬망] 쪼꼬 · 12-20 00:10 · 1220-4 · Web-Arcade CI qa에 node 테스트 추가", "edited_at": "2026-12-19T15:10:00Z"},
                {"text": "[막힘] 꼬망 · 1220-4 · 12-20 00:17 · Workflows 권한 없음 / 다음: 대표님 확인", "edited_at": "2026-12-19T15:17:00Z"},
                {"text": "[지시→쪼꼬] 12-20 12:54 · 대표님 · 결정 1·2·4 반영: ① 시그널 경매전 계획서 확정 ② 열다섯 쟁탈전 계획서 확정 ④ Tools 보험 링크 머지 지시 · 링크 유지", "edited_at": "2026-12-20T03:54:00Z"},
                {"text": "[배정→여왕2] 쪼꼬 · 12-19 23:53 · 1219-32 · CommandCenter 첫 화면 숫자 대조", "edited_at": "2026-12-19T14:54:00Z"}] ,
            "repos": [{"key": "hub", "committed_at": "2026-12-20T05:01:00Z", "last_merged_at": "2026-12-20T05:01:00Z"}],
        }
        self.archive = {"ok": True, "closed": ["1219-32"],
                        "pending": [{"no": "1220-44", "raw": "월급 실수령 비교기 v1.1.9 대조, 비과세 안내 어긋남 1건 대표님 결정 필요"}]}

    def test_stale_table_refilled_from_fresh_sources(self):
        bb.refresh_stale_live(self.live, self.profile, self.meta, self.archive, self.now)
        st, dec = self.live["status"], self.live["decisions"]
        by = {r["who"]: r for r in st["agents"]}
        self.assertEqual((by["햄찌"]["state"], by["햄찌"]["now"], by["햄찌"]["last"]), ("🟢", "하는 중 · 시그널 경매전 개발", "12-20 13:37"))
        self.assertEqual((by["꼬망"]["state"], by["꼬망"]["now"], by["꼬망"]["last"]), ("🟢", "막힘 · Web-Arcade CI qa에 node 테스트 추가", "12-20 14:01"),
                         "GitHub merge time is the newest record, blocked job from the ledger")
        self.assertEqual((by["여왕2"]["state"], by["여왕2"]["now"], by["여왕2"]["last"]), ("⚪", "지금 맡은 일 없음", "12-19 23:53"),
                         "archive-closed number is not a stall any more")
        self.assertEqual([w["no"] for w in st["work"] if w["state"] == "막힘"], ["1220-4"], "blocked comes from the work log, not the stale table")
        nos = [w["no"] for w in st["work"]]
        self.assertNotIn("1219-34", nos, "stale table rows dropped")
        self.assertNotIn("1219-32", nos, "archive-closed number closed")
        self.assertEqual([r["what"] for r in dec["rows"]], ["월급 실수령 비교기 v1.1.9 대조, 비과세 안내 어긋남 1건"],
                         "v4.10.3: the stale table's own rows (앱인토스 정산 etc.) are not carried — only 보관함 pending")
        self.assertEqual([r["order"] for r in dec["rows"]], ["1"])
        self.assertTrue(dec["refreshed"] and st["refreshed"]["table_checked"] == "12-19 22:50")
        self.assertEqual((st["basis"], st["checked"], st["fresh_min"]), ("일 현황표", "12-19 22:50", 80), "no assign board → old basis")
        self.assertIn("막힌 일 1개", st["glance"]["overall"])
        self.assertIn("고장 2개", st["glance"]["blocked"])
        bb.tidy_live(self.live)
        self.assertFalse([i for i in self.live["format"]["issues"] if i["src"] == "일 현황표 · 지금 하는 일"], self.live["format"]["issues"])

    def test_assign_board_is_the_basis(self):
        self.live["assign"] = {"ok": True, "checked": "12-20 13:50 쪼꼬 배정 회차. 햄찌 1220-76 착수.", "rows": [], "guard": []}
        bb.refresh_stale_live(self.live, self.profile, self.meta, self.archive, self.now)
        st, dec = self.live["status"], self.live["decisions"]
        self.assertEqual((st["basis"], st["checked"], st["fresh_min"]), ("배정상황판", "12-20 13:50", 80),
                         "V3.1 배정상황판 time replaces the stalled 12-19 22:50 table time")
        self.assertEqual((dec["basis"], dec["checked"]), ("배정상황판", "12-20 13:50"))
        from datetime import datetime
        night = dict(self.live, status=dict(self.live["status"], checked="12-19 22:50"),
                     assign={"ok": True, "checked": "12-21 01:50 쪼꼬 밤 회차", "rows": [], "guard": []})
        bb.refresh_stale_live(night, self.profile, self.meta, self.archive, datetime(2026, 12, 21, 2, 30, tzinfo=bb.KST))
        self.assertEqual(night["status"]["fresh_min"], 140, "night rounds run every 2 hours")

    def test_handover_closes_the_old_number(self):
        lines = [{"text": "[배정→햄찌] 1220-129 · 1220-4 Web-Arcade CI qa에 node --test 추가 이어받기(꼬망 막힘, 대표님 지시 12-20 21:14, "
                          "대기 1220-96을 배정으로 올림) / 목표: 꼬망 패치 · 레퍼런스: 1220-77"},
                 {"text": "[대기→햄찌] 맥미니 클로드 · 12-20 14:50 · 1220-96 · 목표: 꼬망이 막힌 1220-4 이어받기"},
                 {"text": "[배정→여왕2] 1220-131 · 루트 허브 PR #61 게임 수 문구 2곳"}]
        self.assertEqual(bb.log_handovers(lines), ["1220-4", "1220-96"],
                         "only an assignment line's head; a wait line is not a handover; numbers after ' / ' are references")
        arc = dict(self.archive, closed=self.archive["closed"] + bb.log_handovers(lines))
        bb.refresh_stale_live(self.live, self.profile, self.meta, arc, self.now)
        self.assertNotIn("1220-4", [w["no"] for w in self.live["status"]["work"]], "1220-4 taken over by 1220-129 is not blocked any more")

    def test_fresh_table_is_left_alone(self):
        self.live["status"]["checked"] = "12-20 14:00"
        bb.refresh_stale_live(self.live, self.profile, self.meta, self.archive, self.now)
        self.assertEqual(self.live["status"]["agents"][0]["now"], "옛 일")
        self.assertEqual(self.live["decisions"]["rows"][0]["what"], "시그널 경매전 계획서(초안) 확정할지 결정")
        self.assertNotIn("refreshed", self.live["status"])

    def test_archive_closed_and_pending(self):
        blocks = [block("bulleted_list_item", "[취소/정리] 1219-32·1219-69 여왕2 [보류]→PR 16에 함께 반영돼 끝남 · 1219-34 Tools [막힘]→대표님 11:41 결정으로 링크 유지·해제 · [개선점] 4줄(1220-6 → 후속 1220-4로 반영)"),
                  block("bulleted_list_item", "[완료] 여왕1 1220-45(...)·1220-44(월급 실수령 비교기 v1.1.9 대조, 비과세 안내 어긋남 1건 대표님 결정 필요)")]
        out = bb.read_archive("437e8ab3-314b-81fb-9712-f5329634fc01", TOKEN, opener_for(blocks))
        self.assertTrue(out["ok"])
        self.assertEqual(out["closed"], ["1219-32", "1219-69", "1219-34"])
        self.assertNotIn("1220-4", out["closed"], "a follow-up mention is not a closed number")
        self.assertEqual(out["pending"][0]["no"], "1220-44")
        self.assertIn("비과세", out["pending"][0]["raw"])
        self.assertEqual(out["owners"], {}, "no names → no owner times")
        self.assertFalse(bb.read_archive("", TOKEN, opener_for(blocks))["ok"])

    def test_archive_owners_keep_the_newest_block_per_name(self):
        blocks = [block("bulleted_list_item", "[취소/정리] 1219-32 여왕2 끝남", edited="2026-12-20T03:46:00.000Z"),
                  block("bulleted_list_item", "[완료] 여왕1 1220-45 · 여왕2 1219-19", edited="2026-12-19T11:44:00.000Z"),
                  block("bulleted_list_item", "[완료] 꼬망 1220-1 · 여왕2 1219-10 언급", edited="2026-12-20T05:00:00.000Z"),
                  block("heading_3", "12-20 오전", edited="2026-12-20T06:00:00.000Z")]
        out = bb.read_archive("437e8ab3-314b-81fb-9712-f5329634fc01", TOKEN, opener_for(blocks), names=["꼬망", "여왕1", "여왕2", "쪼꼬"])
        self.assertEqual(out["owners"]["여왕2"], "2026-12-20T05:00:00.000Z", "newest block that names her")
        self.assertEqual(out["owners"]["여왕1"], "2026-12-19T11:44:00.000Z")
        self.assertEqual(out["owners"]["꼬망"], "2026-12-20T05:00:00.000Z")
        self.assertNotIn("쪼꼬", out["owners"], "a heading without the name is not a record")

    def test_token_tail_only_on_done_lines(self):
        self.assertIsNone(bb.token_from_line("[배정→소피] 쪼꼬 · 12-20 14:00 · 1220-93 · 완료 줄에 토큰 사용량(확인 숫자 또는 못 봄) 표기 · 토큰 절감 3원칙"))
        self.assertIsNone(bb.token_from_line("[지시→수박이] 1220-71 금지: 봇 토큰·계정 실제 연결, 토큰 값 기록"))
        a = bb.token_from_line("[완료] 쪼꼬 · 2026-12-20 달팽이 수정 · 토큰 못 봄(보통)")
        self.assertEqual((a["seen"], a["size"]), (False, "보통"))
        b = bb.token_from_line("[완료] 꼬망 · 1220-86 · 12-20 13:59 · 정리 끝 · 토큰 사용량: 못 봄 · 일 크기: 보통")
        self.assertEqual((b["seen"], b["size"]), (False, "보통"))
        c = bb.token_from_line("[완료] 여왕1 · 1220-46 · 12-20 14:20 · 점검 끝 · 토큰 확인 45%")
        self.assertEqual((c["seen"], c["pct"]), (True, 45.0))

    def test_top200_lines_give_the_missing_owner_a_time(self):
        """v4.9.2: 상단 100줄(live.notion)에는 없는 담당도 상단 200줄(recent)에 있으면 그 시각을 쓴다 — 여왕2 '기록 시각 없음' 해소."""
        self.live["repos"] = []
        self.live["notion"] = [x for x in self.live["notion"] if "여왕2" not in x["text"]]
        self.archive = {"ok": True, "closed": ["1219-32"], "pending": []}
        before = json.loads(json.dumps(self.live, ensure_ascii=False))
        bb.refresh_stale_live(before, self.profile, self.meta, self.archive, self.now)
        self.assertEqual({r["who"]: r for r in before["status"]["agents"]}["여왕2"]["last"], "", "top 100 only → no time")
        recent = list(self.live["notion"]) + [{"text": "[배정→여왕2] 쪼꼬 · 12-19 23:53 · 1219-32 · CommandCenter 첫 화면 숫자 대조",
                                                 "edited_at": "2026-12-19T14:54:00Z"}]
        bb.refresh_stale_live(self.live, self.profile, self.meta, self.archive, self.now, recent=recent)
        by = {r["who"]: r for r in self.live["status"]["agents"]}
        self.assertEqual(by["여왕2"]["last"], "12-19 23:53")
        self.assertEqual(by["여왕2"]["now"], "지금 맡은 일 없음", "the archive closed 1219-32, so it is not her current job")
        self.assertEqual(len(self.live["status"]["work"]), len(before["status"]["work"]), "the ledger still uses top 100 + [막힘] lines")

    def test_archive_owner_time_when_no_record_in_the_top_200(self):
        self.live["repos"] = []
        self.live["notion"] = [x for x in self.live["notion"] if "여왕2" not in x["text"]]
        self.archive = {"ok": True, "closed": [], "pending": [], "owners": {"여왕2": "2026-12-20T03:46:00.000Z"}}
        bb.refresh_stale_live(self.live, self.profile, self.meta, self.archive, self.now)
        by = {r["who"]: r for r in self.live["status"]["agents"]}
        self.assertEqual(by["여왕2"]["last"], "12-20 12:46", "보관함 (지난 기록)에서 이 이름이 나온 가장 늦은 줄")
        self.assertIn("보관함 (지난 기록)", self.live["status"]["refreshed"]["sources"])
        # 상단 200줄에 기록이 있으면(햄찌 13:37) 보관함 줄 시각으로 덮지 않는다
        self.archive["owners"]["햄찌"] = "2026-12-20T05:00:00.000Z"
        live2 = json.loads(json.dumps(self.live, ensure_ascii=False))
        live2["status"]["agents"] = []
        bb.refresh_stale_live(live2, self.profile, self.meta, self.archive, self.now)
        self.assertEqual({r["who"]: r for r in live2["status"]["agents"]}["햄찌"]["last"], "12-20 13:37")

    def test_github_activity_reads_commit_pr_and_review_times(self):
        meta = [{"key": "Monomint.CommandCenter", "name": "Monomint.CommandCenter", "short": "지휘본부", "owner": "여왕2"}]
        repo = {"key": "Monomint.CommandCenter", "committed_at": "2026-12-20T04:41:14Z", "last_merged_at": "2026-12-20T04:41:15Z",
                "prs": [{"number": 21, "created_at": "2026-12-20T04:00:00Z", "updated_at": "2026-12-20T04:41:17Z"}],
                "reviewed_at": "2026-12-20T04:30:00Z"}
        gh = bb._github_activity([repo], meta, self.now)
        self.assertEqual(gh["여왕2"]["stamp"], "12-20 13:41")
        self.assertIn("PR 활동", gh["여왕2"]["text"])
        review = dict(repo, committed_at="", last_merged_at="", prs=[], reviewed_at="2026-12-20T04:50:00Z")
        got = bb._github_activity([review], meta, self.now)["여왕2"]
        self.assertEqual((got["stamp"], "리뷰" in got["text"]), ("12-20 13:50", True))
        pr_only = dict(repo, committed_at="", last_merged_at="", reviewed_at="",
                       prs=[{"number": 22, "created_at": "2026-12-20T04:10:00Z"}])
        self.assertEqual(bb._github_activity([pr_only], meta, self.now)["여왕2"]["stamp"], "12-20 13:10")
        self.assertEqual(bb._github_activity([dict(repo, committed_at="2026-12-20T06:00:00Z")], meta, self.now)["여왕2"]["stamp"], "12-20 13:41",
                         "a future time is ignored")

    def test_github_activity_repo_refills_owner_and_parses_graphql(self):
        self.live["repos"] = []
        self.live["notion"] = [x for x in self.live["notion"] if "여왕2" not in x["text"]]
        meta = list(self.meta) + [{"key": "Monomint.CommandCenter", "short": "지휘본부", "owner": "여왕2"}]
        acts = [{"key": "Monomint.CommandCenter", "committed_at": "2026-12-20T04:41:14Z", "last_merged_at": "2026-12-20T04:41:15Z", "prs": []}]
        bb.refresh_stale_live(self.live, self.profile, meta, {"ok": True, "closed": [], "pending": []}, self.now, activity_repos=acts)
        self.assertEqual({r["who"]: r for r in self.live["status"]["agents"]}["여왕2"]["last"], "12-20 13:41")
        m = {"name": "Monomint.CommandCenter", "owner": "여왕2", "short": "지휘본부"}
        node = {"defaultBranchRef": {"target": {"committedDate": "2026-12-20T04:41:14Z"}},
                "open": {"nodes": [{"number": 22, "createdAt": "2026-12-20T04:30:00Z", "updatedAt": "2026-12-20T04:31:00Z"}]},
                "merged": {"nodes": [{"number": 21, "mergedAt": "2026-12-20T04:41:15Z", "updatedAt": "2026-12-20T04:41:17Z"}]},
                "recent": {"nodes": [{"number": 21, "updatedAt": "2026-12-20T04:41:17Z", "mergedAt": "2026-12-20T04:41:15Z",
                                        "reviews": {"nodes": [{"submittedAt": "2026-12-20T04:40:00Z"}]}}]}}
        out = bb.parse_activity_repo(m, node)
        self.assertEqual((out["key"], out["committed_at"], out["last_merged_at"], out["reviewed_at"]),
                         ("Monomint.CommandCenter", "2026-12-20T04:41:14Z", "2026-12-20T04:41:15Z", "2026-12-20T04:40:00Z"))
        self.assertEqual([(p["number"], p["created_at"], p["updated_at"]) for p in out["prs"]],
                         [(22, "2026-12-20T04:30:00Z", "2026-12-20T04:31:00Z"), (21, "", "2026-12-20T04:41:17Z")])
        class P:
            returncode, stdout, stderr = 0, json.dumps({"data": {"r0": node}}), ""
        seen = []
        prof = {"github": {"owner": "Monomint-Lab", "repos": [], "activityRepos": [m]}}
        got = bb.fetch_activity_repos(prof, lambda cmd, timeout: (seen.append(cmd), P())[1])
        self.assertEqual(got[0]["key"], "Monomint.CommandCenter")
        self.assertIn('repository(owner:"Monomint-Lab", name:"Monomint.CommandCenter")', seen[0][-1])
        self.assertIn("reviews(last:1)", seen[0][-1])
        self.assertEqual(bb.fetch_activity_repos(prof, lambda c, t: None), [])
        self.assertEqual(bb.fetch_activity_repos(prof, lambda c, t: type("F", (), {"returncode": 1, "stdout": "", "stderr": ""})()), [])
        self.assertEqual(bb.activity_repo_meta(prof)[0]["owner"], "여왕2")
        self.assertEqual(bb.activity_repo_meta({"github": {"activityRepos": [{"name": "bad name", "owner": "x"}, {"name": "ok", "owner": ""}]}}), [])
        with open(os.path.join(HERE, "..", "command-center", "profile.json"), encoding="utf-8") as fh:
            real = json.load(fh)["profile"]
        self.assertIn({"name": "Monomint.CommandCenter", "owner": "여왕2"},
                      [{k: mm.get(k) for k in ("name", "owner")} for mm in bb.activity_repo_meta(real)], "profile names 여왕2's extra repo")


class VaultClosers(unittest.TestCase):
    """v4.9.3 (12-20 여왕2 현황판 숫자 점검): V3.1에서 끝난 줄이 「[풀 3] 완료 보관소」로 옮겨져도 끝난 일·정해진 결정이 다시 열리지 않는다."""

    def setUp(self):
        from datetime import datetime
        self.now = datetime(2026, 12, 20, 19, 10, tzinfo=bb.KST)
        self.names = ["꼬망", "햄찌", "쪼꼬", "여왕2", "소피", "수박이"]
        self.vault_lines = [
            "[머지]·[완료] 소피 · 1220-93 · 12-20 14:33 · StudyQuest PR #31 머지(1c089ea)",
            "[지시→쪼꼬] 12-20 12:54 · 대표님 · 계획서 확정 승인 · [결정] 12-20 11:41 결정 1·2·4 반영(Tools 보험 링크 유지)",
            "[취소] 12-20 15:50 · 1220-36·1220-55·1220-62 · 쪼꼬 대기 초과분 창고로 · 쪼꼬 대기는 1220-37·53·54만 남김",
            "[완료] 쪼꼬 · 1220-95 · 12-20 15:50 · 오래된 대기 정리 끝 · 남긴 것: 1220-37 주간회고",
            "[배정→꼬망] 쪼꼬 · 12-20 14:50 · 1220-66 · 해외 포털 자료 (원문 요약)"]

    def vault_opener(self, seen=None):
        pages = {"43ce8ab3-314b-8136-b5f7-e79bfa4226eb": [
                     {"type": "child_page", "id": "a1", "child_page": {"title": "옛 규칙 원문 백업 · 12-20"}},
                     {"type": "child_page", "id": "v1", "child_page": {"title": "작업 기록 이동분 · 12-20"}}],
                 "v1": [block("bulleted_list_item", t, "2026-12-20T07:20:00.000Z") for t in self.vault_lines]}

        def opener(req, timeout=None):
            pid = req.full_url.split("/blocks/")[1].split("/")[0]
            if seen is not None:
                seen.append(pid)
            return FakeRes(json.dumps({"results": pages.get(pid, []), "has_more": False}).encode("utf-8"))
        return opener

    def test_read_vault_closers_and_lines(self):
        seen = []
        out = bb.read_vault("43ce8ab3-314b-8136-b5f7-e79bfa4226eb", TOKEN, self.vault_opener(seen), self.names, self.now)
        self.assertTrue(out["ok"])
        self.assertEqual(out["done"], ["1220-93", "1220-36", "1220-55", "1220-62", "1220-95"])
        self.assertNotIn("1220-37", out["done"], "a 'kept' mention is not a closed number")
        self.assertNotIn("1220-66", out["done"], "a moved [배정] line closes nothing")
        self.assertNotIn("a1", seen, "only 작업 기록 이동분 · 뮤즈 작업 기록 보관 pages are read")
        self.assertEqual(len(out["lines"]), 5)
        self.assertFalse(bb.read_vault("", TOKEN, self.vault_opener())["ok"])
        self.assertIn("시크릿", bb.read_vault("43ce8ab3-314b-8136-b5f7-e79bfa4226eb", "", failing_opener)["why"])
        self.assertFalse(bb.read_vault("43ce8ab3-314b-8136-b5f7-e79bfa4226eb", TOKEN, failing_opener)["ok"])

    def test_archive_done_summary_numbers(self):
        blocks = [block("bulleted_list_item", "[완료] 꼬망 1220-1~5(1220-4 workflows 403 막힘) / 햄찌 1220-40(닷지 러시 점검 → 1220-78) / 여왕2 1219-28(루트 허브 PR 51 머지)"),
                  block("bulleted_list_item", "[머지] 12-20 오전: 루트 허브 PR 51(여왕2 1219-28, main 2870fa6)")]
        out = bb.read_archive("437e8ab3-314b-81fb-9712-f5329634fc01", TOKEN, opener_for(blocks))
        self.assertEqual(out["done"], ["1220-40", "1219-28"])
        self.assertEqual(out["closed"], [], "[취소/정리] numbers stay in closed only")
        arc = bb.merge_closed(dict(out, closed=["1219-32"]), {"done": ["1220-93", "1219-28"]})
        self.assertEqual(arc["closed"], ["1219-32", "1220-40", "1219-28", "1220-93"])

    def test_moved_lines_keep_jobs_and_decisions_closed(self):
        notion = [
            {"text": "[배정→여왕2] 쪼꼬 · 12-19 18:14 · 1219-28 · 루트 허브 PR 47 머지 뒤 라이브·390px 확인", "edited_at": ""},
            {"text": "[배정→소피] 쪼꼬 · 12-20 14:00 · 1220-93 · StudyQuest XP 검사", "edited_at": ""},
            {"text": "[착수] 소피 · 1220-93 · 12-20 14:12 · StudyQuest XP 검사 시작", "edited_at": ""},
            {"text": "[배정→꼬망] 쪼꼬 · 12-20 14:50 · 1220-66 · 해외 포털 자료 정리", "edited_at": ""},
            {"text": "[변경] 쪼꼬 · 12-20 17:50 · 1220-66 · 꼬망 배정 해제, 바깥 트랙 일로 돌림", "edited_at": ""},
            {"text": "[배정→수박이] 쪼꼬 · 12-20 11:29 · 1220-72 · 서비스 주소 전수 정리", "edited_at": ""},
            {"text": "[변경] 12-20 15:50 · 1220-70·1220-72 · 수박이 → 햄찌 대기 뒤순서", "edited_at": ""},
            {"text": "[대기→쪼꼬] 쪼꼬 · 12-20 01:34 · 1220-37 · 일요일 주간 회고 준비", "edited_at": ""}]
        rows = [{"order": str(i + 1), "what": w, "why": ""} for i, w in enumerate(["계획서 A 확정", "계획서 B 확정", "광고 사업자", "보험 링크"])]
        live = {"status": {"ok": True, "checked": "12-19 22:50"}, "decisions": {"ok": True, "rows": rows}, "notion": notion}
        arc = bb.read_archive("437e8ab3-314b-81fb-9712-f5329634fc01", TOKEN,
                              opener_for([block("bulleted_list_item", "[완료] 여왕2 1219-28(루트 허브 PR 51 머지)")]))
        vault = bb.read_vault("43ce8ab3-314b-8136-b5f7-e79bfa4226eb", TOKEN, self.vault_opener(), self.names, self.now)
        bb.merge_closed(arc, vault)
        bb.refresh_stale_live(live, {"agents": [{"name": n} for n in self.names]}, [], arc, self.now)
        work = {w["no"]: w for w in live["status"]["work"]}
        self.assertNotIn("1219-28", work, "done in 보관함 summary → not '착수 전' again")
        self.assertNotIn("1220-93", work, "merged line moved to 완료 보관소 → not '하는 중' again")
        self.assertNotIn("1220-66", work, "[변경] … 배정 해제 closes the job")
        self.assertEqual(work["1220-72"]["who"], "햄찌", "a change line with two numbers moves both")
        self.assertIn("1220-37", work)
        by = {r["who"]: r for r in live["status"]["agents"]}
        self.assertNotEqual(by["여왕2"]["state"], "🔴")
        self.assertEqual(live["decisions"]["rows"], [], "v4.10.3: a stale table's rows are not carried, so settled ones never come back")

    def test_profile_points_at_the_vault(self):
        self.assertEqual(APP._p()["notion"].get("vaultPageId"), "43ce8ab3-314b-8136-b5f7-e79bfa4226eb")


class PlanRefresh(unittest.TestCase):
    """v4.9.2 파트별 진행표의 옛 정적 숫자(라이브 12종 · v4.3.0)를 실제 서비스 수 · index.html ccVersion 으로 바꾼다."""

    def test_read_cc_version_from_index_html(self):
        self.assertEqual(bb.read_cc_version(), "v4.10.3")
        self.assertEqual(bb.read_cc_version("/nonexistent/index.html"), "")

    def test_live_service_count_counts_only_https_urls(self):
        live = {"directory": {"ok": True, "rows": [
            {"name": "A", "url": "https://a.example/"}, {"name": "B", "url": "https://b.example/x"},
            {"name": "C", "url": ""}, {"name": "D", "url": "javascript:alert(1)"}, None, {"name": ""}]}}
        self.assertEqual(bb.live_service_count(live), 2)
        self.assertEqual(bb.live_service_count({"directory": {"ok": False, "rows": [{"name": "A", "url": "https://a.example/"}]}}), 0)
        self.assertEqual(bb.live_service_count({}), 0)

    def test_plan_texts_are_replaced_with_current_values(self):
        live = {"directory": {"ok": True, "rows": [{"name": "S%d" % i, "url": "https://s%d.example/" % i} for i in range(43)] +
                                                     [{"name": "준비 중", "url": ""}]},
                "plan": {"ok": True, "parts": [
                    {"part": "5. 서비스 개발·점검", "now": "라이브 12종, 열린 PR 정리 중", "next": "숫자 오류 수정 머지", "decide": "없음"},
                    {"part": "6. 커맨드센터·운영", "now": "읽기 전용 현황판 v4.3.0", "next": "파트별 카드 v4.3 개선", "decide": "운영 스위치 토큰"}]}}
        bb.refresh_plan_live(live)
        p5, p6 = live["plan"]["parts"]
        self.assertEqual(p5["now"], "라이브 43종, 열린 PR 정리 중")
        self.assertEqual(p5["raw"], {"now": "라이브 12종, 열린 PR 정리 중"}, "only the changed cell gets a raw entry")
        self.assertEqual(p6["now"], "읽기 전용 현황판 v4.10.3")
        self.assertEqual(p6["next"], "파트별 카드 v4.10.3 개선")
        unknown = {"plan": {"ok": True, "parts": [{"part": "6", "now": "현황판 v4.3.0"}]}}
        bb.refresh_plan_live(unknown, cc_version="", count=0)
        self.assertEqual(unknown["plan"]["parts"][0]["now"], "현황판 v4.3.0", "unknown values are left alone")
        self.assertFalse(bb.refresh_plan_live({"plan": {"ok": False}}, "v4.9.2", 10)["plan"]["ok"])


class TokenLog(unittest.TestCase):
    """v4.9 작업 끝 토큰 점검: 완료 줄 끝 「· 토큰 확인 …」을 긁어 토큰 점검표보다 새것이면 덮어쓴다."""

    def test_merge(self):
        from datetime import datetime
        now = datetime(2026, 12, 20, 12, 0, tzinfo=bb.KST)
        live = {"usage": {"ok": True, "rows": [
                    {"who": "햄찌·클로드", "used": "75%", "elapsed": "48%", "verdict": "아끼기", "reset": "일요일 01:00", "checked": "12-16 09:40"},
                    {"who": "여왕1", "used": "8%", "elapsed": "37%", "verdict": "더 쓰기", "reset": "일요일 19:00", "checked": "12-20 12:30"},
                    {"who": "꼬망 (하루 한도)", "used": "오늘 54%", "elapsed": "", "verdict": "아끼기", "reset": "매일 04:00", "checked": "12-16 오전"}]},
                "notion": [{"who": "햄찌", "text": "[완료] 햄찌 · 12-20 11:40 · 1220-39 · 점검 끝 · 토큰 확인 이번 주 20%"},
                           {"who": "햄찌", "text": "[완료] 햄찌 · 12-20 09:00 · 토큰 확인 90%"},
                           {"who": "여왕1", "text": "[완료] 여왕1 · 12-20 11:10 · 토큰 확인 50%"},
                           {"who": "꼬망", "text": "[완료] 꼬망 · 2026-12-20 11:30 · 정리 · 토큰 못 봄 · 일 크기 보통"},
                           {"who": "소피", "text": "[완료] 소피 · 12-20 10:00 · 토큰 확인 남은 61.5달러"},
                           {"who": "쪼꼬", "text": "[완료] 쪼꼬 · 12-20 10:00 · 배정 끝"}]}
        bb.merge_token_log(live, [], now)
        by = {r["who"]: r for r in live["usage"]["rows"]}
        h = by["햄찌·클로드"]
        self.assertEqual((h["used"], h["elapsed"], h["verdict"], h["src"]), ("20%", "6.5%", "아끼기", "작업 기록"), "newest line wins, verdict from reset time")
        self.assertTrue(h["checked"].startswith("12-20 11:40"))
        self.assertEqual(by["여왕1"]["used"], "8%", "the sheet is newer → kept")
        k = by["꼬망 (하루 한도)"]
        self.assertEqual((k["used"], k["verdict"]), ("못 봄", "미확인"))
        self.assertIn("일 크기 보통", k["checked"])
        self.assertEqual(by["소피"]["used"], "61.5달러 남음", "a Duet balance becomes a new row")
        self.assertNotIn("쪼꼬", by, "no token tail → nothing")
        self.assertEqual(len(live["token_log"]["rows"]), 4)

    def test_no_sheet_still_shows_log(self):
        live = {"usage": {"ok": False, "why": "표를 못 읽음", "rows": []},
                "notion": [{"who": "여왕1", "text": "[완료] 여왕1 · 12-20 11:10 · 토큰 확인 50%"}]}
        bb.merge_token_log(live, [])
        self.assertTrue(live["usage"]["ok"])
        self.assertEqual(live["usage"]["rows"][0]["used"], "50%")
        self.assertIn("작업 끝 기록만", live["usage"]["why"])

    def test_elapsed(self):
        from datetime import datetime
        now = datetime(2026, 12, 20, 12, 0, tzinfo=bb.KST)  # 일요일
        self.assertEqual(bb.elapsed_pct("일요일 01:00", now), 6.5)
        self.assertEqual(bb.elapsed_pct("매일 04:00", now), 33.3)
        self.assertEqual(bb.elapsed_pct("금요일 08:50", now), round((2 * 24 + 3 + 10 / 60) / 168 * 100, 1))
        self.assertIsNone(bb.elapsed_pct("미확인", now))


if __name__ == "__main__":
    unittest.main(verbosity=1)
