"""command-center/alerts.py 규칙 검증 — run: python3 tests/command_center_alerts.py (exit 0 = PASS).

표준 라이브러리만 쓴다(Flask 불필요). UPGRADE_SPEC §3.1~3.4 의 신호·등급·지시문·쿨다운을 확인한다.
"""

import copy
import json
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "command-center"))
import alerts  # noqa: E402

KST = timezone(timedelta(hours=9))
NOW = datetime(2026, 12, 13, 9, 2, tzinfo=KST).timestamp()
OWNERS = {"hub": "꼬망", "arcade": "햄찌", "services": "햄찌", "tools": "수박이",
          "reviewreply": "수박이", "clipbrief": "수박이", "studyquest": "소피1",
          "global": "소피2", "mintdungeon": "소피3"}
RUN = "https://github.com/Monomint-Lab/Monomint.Services/actions/runs/12345678"


def iso(hours_ago):
    return datetime.fromtimestamp(NOW - hours_ago * 3600, timezone.utc).isoformat().replace("+00:00", "Z")


def repo(key="services", name="Monomint.Services", **kw):
    r = {"key": key, "name": name, "branch": "main", "sha": "1a2b3c4d5e6f7a8b", "ci": "success",
         "ci_state": "SUCCESS", "commit": "fix: 계산 오류", "committed_at": iso(1), "author_login": "someone",
         "run_url": "", "prs": [], "last_merged_at": iso(2), "stale": False}
    r.update(kw)
    return r


def failing(**kw):
    base = dict(ci="failure", ci_state="FAILURE", run_url=RUN)
    base.update(kw)
    return repo(**base)


def run(repos, notion=None, now=NOW, state=None, **kw):
    kw.setdefault("owners", OWNERS)
    return alerts.compute(repos, notion or [], now=now, state=state, **kw)


def by_signal(items, signal):
    return [a for a in items if a["signal"] == signal]


class CiRules(unittest.TestCase):
    def test_failed_ci_is_p0_with_prompt(self):
        items, _, summary = run([failing()])
        a = by_signal(items, "ci_fail")[0]
        self.assertEqual(a["level"], "P0")
        self.assertTrue(a["actionable"])
        self.assertEqual(a["agent"], "햄찌")
        self.assertTrue(a["prompt"].startswith(
            "prompt: @햄찌 [Monomint.Services] main CI 실패 (commit 1a2b3c4, run 12345678, 2026-12-13 09:02 KST) — "))
        self.assertIn(RUN, a["prompt"])
        self.assertEqual(a["sha"], "1a2b3c4")
        self.assertEqual(a["run_id"], "12345678")
        for part in ("Monomint.Services", "main", "1a2b3c4", "run 12345678", "2026-12-13 09:02 KST"):
            self.assertIn(part, a["evidence"])
        self.assertTrue(a["notion"].startswith("[Carpe.diem확인필요] 2026-12-13 09:02 · Monomint.Services · "))
        self.assertEqual(summary["p0"], 1)
        self.assertEqual(summary["actionable"], 1)

    def test_error_and_timeout_count_cancelled_does_not(self):
        for st in ("ERROR", "TIMED_OUT"):
            self.assertTrue(by_signal(run([failing(ci_state=st)])[0], "ci_fail"), st)
        self.assertFalse([a for a in run([failing(ci_state="CANCELLED")])[0] if a["level"] == "P0"])
        self.assertFalse([a for a in run([repo(ci="pending", ci_state="PENDING")])[0] if a["level"] == "P0"])

    def test_bot_commit(self):
        for kw in ({"commit": "chore(inbox): 큐 정리"}, {"author_login": "woong0327-debug"},
                   {"author_login": "github-actions[bot]"}, {"commit": "Auto-merge PR #4"}):
            items = run([failing(key="tools", name="Monomint.Tools", **kw)])[0]
            a = by_signal(items, "bot_ci_fail")
            self.assertTrue(a, kw)
            self.assertEqual(a[0]["level"], "P0")
            self.assertTrue(a[0]["prompt"].startswith("prompt: @수박이 [Monomint.Tools] main CI 실패 · 봇 커밋 "))
            self.assertIn("봇 ", a[0]["evidence"])

    def test_repeat_failure_within_24h(self):
        _, st, _ = run([failing(sha="aaaaaaa111")])
        items, st, _ = run([failing(sha="bbbbbbb222")], now=NOW + 3600, state=st)
        a = by_signal(items, "repeat_fail")
        self.assertTrue(a)
        self.assertIn("24시간 내 2회 실패", a[0]["prompt"])
        # 같은 커밋이 계속 실패로 보이는 것은 반복이 아니다.
        _, st2, _ = run([failing(sha="ccc")])
        items2, _, _ = run([failing(sha="ccc")], now=NOW + 600, state=st2)
        self.assertFalse(by_signal(items2, "repeat_fail"))
        # 24시간이 지난 실패는 세지 않는다.
        items3, _, _ = run([failing(sha="ddd")], now=NOW + 26 * 3600, state=st)
        self.assertFalse(by_signal(items3, "repeat_fail"))

    def test_no_run_link_still_has_repo_and_sha(self):
        a = run([failing(run_url="")])[0][0]
        self.assertIn("(commit 1a2b3c4, 2026-12-13 09:02 KST)", a["prompt"])
        self.assertEqual(a["run_id"], "")


class Cooldown(unittest.TestCase):
    def test_same_signal_once_per_30_minutes(self):
        items, st, _ = run([failing(sha="s1")])
        first = items[0]
        self.assertTrue(first["new"])
        self.assertEqual(first["count"], 1)
        # 10분 뒤 같은 커밋: 같은 항목, 새 알림 아님.
        items, st, _ = run([failing(sha="s1")], now=NOW + 600, state=st)
        self.assertEqual(len(by_signal(items, "ci_fail")), 1)
        self.assertFalse(items[0]["new"])
        self.assertEqual(items[0]["detected_at"], first["detected_at"])
        # 20분 뒤 다른 커밋도 실패(신호는 반복 실패로 바뀐다) — 같은 (저장소, 브랜치, 신호)만 쿨다운.
        items, st, _ = run([failing(sha="s1")], now=NOW + 1200, state=st)
        self.assertFalse(items[0]["new"])

    def test_redetected_inside_cooldown_only_raises_count(self):
        # 반복 실패 규칙이 끼지 않도록 같은 커밋으로 사라졌다 나타나기.
        _, st, _ = run([failing(sha="s1")])
        _, st, _ = run([repo()], now=NOW + 300, state=st)          # 초록
        items, st, _ = run([failing(sha="s1")], now=NOW + 600, state=st)
        a = by_signal(items, "ci_fail")
        self.assertEqual(len(a), 1)
        self.assertFalse(a[0]["new"])
        # 30분이 지나 다시 감지되면 새 알림.
        _, st, _ = run([repo()], now=NOW + 3000, state=st)
        items, st, _ = run([failing(sha="s1")], now=NOW + 3600 * 2, state=st)
        a = by_signal(items, "ci_fail")
        self.assertTrue(a[0]["new"])
        self.assertGreaterEqual(a[0]["count"], 2)

    def test_state_is_json_and_pruned(self):
        _, st, _ = run([failing()])
        json.dumps(st)
        _, st2, _ = run([repo(last_merged_at="")], now=NOW + 2 * 86400, state=copy.deepcopy(st))
        self.assertEqual(st2["seen"], {})
        self.assertEqual(st2["fails"], {})


class PrRules(unittest.TestCase):
    def pr(self, **kw):
        p = {"number": 7, "title": "feat: 새 도구", "url": "https://github.com/Monomint-Lab/Monomint.Global/pull/7",
             "branch": "claude/x", "created_at": iso(2), "head_sha": "9f8e7d6c5b", "ci": "pending",
             "mergeable": "MERGEABLE", "merge_state": "CLEAN", "draft": False}
        p.update(kw)
        return p

    def test_conflict_is_p1(self):
        items = run([repo("global", "Monomint.Global", prs=[self.pr(mergeable="CONFLICTING")])])[0]
        a = by_signal(items, "pr_conflict")[0]
        self.assertEqual(a["level"], "P1")
        self.assertEqual(a["pr"], 7)
        self.assertTrue(a["prompt"].startswith("prompt: @소피2 [Monomint.Global] PR #7 충돌 (claude/x, head 9f8e7d6"))
        self.assertIn("/pull/7", a["prompt"])

    def test_behind_needs_12_hours(self):
        r = repo("global", "Monomint.Global", prs=[self.pr(merge_state="BEHIND")])
        items, st, _ = run([r])
        self.assertFalse(by_signal(items, "pr_behind"))
        items, st, _ = run([r], now=NOW + 13 * 3600, state=st)
        a = by_signal(items, "pr_behind")[0]
        self.assertEqual(a["level"], "P2")
        self.assertFalse(a["actionable"])
        # 뒤처짐이 풀리면 시작 시각을 지운다.
        _, st, _ = run([repo("global", "Monomint.Global", prs=[self.pr()])], now=NOW + 14 * 3600, state=st)
        self.assertEqual(st["behind"], {})

    def test_stale_green_pr_after_24h(self):
        items = run([repo("hub", "monomint-lab.github.io", prs=[self.pr(ci="success", created_at=iso(30))])])[0]
        a = by_signal(items, "pr_stale")[0]
        self.assertEqual(a["level"], "P1")
        self.assertIn("30시간 머지 대기", a["prompt"])
        self.assertTrue(a["prompt"].startswith("prompt: @꼬망 "))
        for kw in ({"ci": "success", "created_at": iso(20)}, {"ci": "failure", "created_at": iso(30)}):
            self.assertFalse(by_signal(run([repo(prs=[self.pr(**kw)])])[0], "pr_stale"), kw)


class OtherRules(unittest.TestCase):
    def test_merge_gap_is_p2_not_counted(self):
        items, _, summary = run([repo(last_merged_at=iso(30))])
        a = by_signal(items, "merge_gap")[0]
        self.assertEqual(a["level"], "P2")
        self.assertEqual(summary["actionable"], 0)
        self.assertFalse(by_signal(run([repo(last_merged_at="")])[0], "merge_gap"))

    def test_notion_wait_tags_after_48h(self):
        old = {"text": "[꼬망확인필요] 소피2 · 2026-12-11 08:00 · Monomint.Studio 저장소 없음", "who": "소피2",
               "when": "2026-12-11 08:00", "edited_at": ""}
        fresh = dict(old, text="[Carpe.diem확인필요] 소피1 · 2026-12-12 20:00 · 배포", when="2026-12-12 20:00")
        mention = dict(old, text="[완료] 소피2 · 2026-12-10 08:00 · 앞서 [꼬망확인필요] 항목 해결" + " 설명" * 20)
        items = run([repo()], notion=[old, fresh, mention])[0]
        a = by_signal(items, "backlog_wait")
        self.assertEqual(len(a), 1)
        self.assertEqual(a[0]["level"], "P1")
        self.assertTrue(a[0]["prompt"].startswith("prompt: @꼬망 [뮤즈 작업 기록] [꼬망확인필요] 49시간"))
        # 노션을 캐시로 보는 중이면 판단하지 않는다.
        self.assertFalse(by_signal(run([repo()], notion=[old], notion_source="cache")[0], "backlog_wait"))

    def test_escaped_notion_tag(self):
        item = {"text": "\\[Carpe.diem확인필요\\] 2026-12-10 · 결정", "when": "2026-12-10", "who": ""}
        self.assertTrue(by_signal(run([repo()], notion=[item])[0], "backlog_wait"))


class Degraded(unittest.TestCase):
    def test_stale_cache_is_not_an_anomaly(self):
        r = failing(stale=True, source="cache")
        items, _, summary = run([r], warnings=["gh CLI 조회 실패 — 캐시로 표시"], source="cache",
                                data_age=45 * 60)
        self.assertFalse([a for a in items if a["level"] in ("P0", "P1")])
        self.assertEqual(summary["actionable"], 0)
        causes = sorted(a["branch"] for a in by_signal(items, "degraded"))
        self.assertEqual(causes, ["cache", "gh"])
        for a in by_signal(items, "degraded"):
            self.assertFalse(a["actionable"])
            self.assertEqual(a["prompt"], "")

    def test_notion_failure_and_partial_stale(self):
        items, _, summary = run([repo(), repo("arcade", "Monomint.Web-Arcade", stale=True)],
                                warnings=["노션 조회 실패 — 캐시로 표시"], notion_source="cache")
        self.assertEqual(sorted(a["branch"] for a in by_signal(items, "degraded")), ["notion", "stale"])
        self.assertEqual(summary["degraded"], 2)

    def test_fresh_data_has_no_degraded(self):
        self.assertFalse(by_signal(run([repo()], data_age=0)[0], "degraded"))


class Whitelabel(unittest.TestCase):
    """v3.3 — 다른 조직의 profile.json 값(cfg)만 바꿔도 지시문·노션 줄·백로그가 그 조직 이름으로 나온다."""

    CFG = {"controller": "Ann", "decisionTag": "[CEO-review]", "logName": "Ops log",
           "waitTags": ["[CEO-review]", "[lead-review]"], "botLogins": ["acme-bot"], "prStaleHours": 24}

    def test_names_come_from_cfg(self):
        old = {"when": "2026-12-10 09:00", "who": "Bob", "text": "[CEO-review] Bob · pricing page"}
        items, _, _ = alerts.compute([failing(key="web", name="acme-web")], [old], now=NOW,
                                     owners={"web": "Bob"}, cfg=self.CFG)
        ci = by_signal(items, "ci_fail")[0]
        self.assertTrue(ci["prompt"].startswith("prompt: @Bob [acme-web]"), ci["prompt"])
        self.assertTrue(ci["notion"].startswith("[CEO-review] "), ci["notion"])
        wait = by_signal(items, "backlog_wait")[0]
        self.assertTrue(wait["prompt"].startswith("prompt: @Ann [Ops log] [CEO-review]"), wait["prompt"])
        self.assertIn("CEO-review 결정 대기", wait["prompt"])
        for a in items:
            for f in ("prompt", "notion", "title", "evidence"):
                self.assertNotRegex(a[f] or "", "꼬망|Carpe|뮤즈", (a["id"], f))

    def test_unknown_owner_falls_back_to_controller(self):
        items, _, _ = alerts.compute([failing(key="api", name="acme-api")], [], now=NOW, owners={}, cfg=self.CFG)
        self.assertTrue(by_signal(items, "ci_fail")[0]["prompt"].startswith("prompt: @Ann "))


class Shape(unittest.TestCase):
    def test_order_and_fields(self):
        prs = [{"number": 3, "url": "https://github.com/x/y/pull/3", "branch": "b", "created_at": iso(30),
                "ci": "success", "mergeable": "CONFLICTING", "merge_state": "DIRTY", "head_sha": "abc"}]
        items, _, summary = run([repo(last_merged_at=iso(40), prs=prs), failing(key="arcade", name="Monomint.Web-Arcade")])
        self.assertEqual([a["level"] for a in items], sorted(a["level"] for a in items))
        keys = {"id", "signal", "level", "actionable", "title", "repo", "branch", "sha", "pr", "pr_url",
                "run_url", "agent", "evidence", "detected_at", "detected_kst", "count", "new", "prompt", "notion"}
        for a in items:
            self.assertTrue(keys <= set(a), a["id"])
            if a["prompt"]:
                self.assertTrue(a["prompt"].startswith("prompt: @"))
            if a["notion"]:
                self.assertRegex(a["notion"], r"^\[Carpe\.diem확인필요\] \d{4}-\d\d-\d\d \d\d:\d\d · ")
        self.assertEqual(summary["p0"] + summary["p1"], summary["actionable"])
        self.assertEqual(len({a["id"] for a in items}), len(items))

    def test_garbage_input_never_raises(self):
        items, st, summary = alerts.compute([None, {}, {"key": "x", "prs": [{}], "stale": False}], [None and {}],
                                            now=NOW, state="broken")
        self.assertIsInstance(items, list)
        self.assertEqual(st["v"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=1)
