"""서버 전체 점검 (가짜 AI라 돈이 들지 않아요). backend 폴더에서: python -m unittest discover tests"""
import contextlib
import io
import sys
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]

import fake_ai  # noqa: E402
from fake_ai import FakeClient, FakeGeminiClient, fake_fetch  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from google.genai import errors as genai_errors  # noqa: E402

from agents import llm, sources  # noqa: E402
from agents.logic_checker import _checked_line  # noqa: E402
from agents.text_tools import tidy  # noqa: E402
from config import settings  # noqa: E402
from main import app  # noqa: E402

COST_WORDS = ("usd", "cost", "비용", "원)", "$", "호출", "개발자용")


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.ai = FakeClient()
        self.log = io.StringIO()
        self.api = TestClient(app)
        for ctx in (mock.patch.object(llm, "_client", self.ai), mock.patch.object(llm, "_gemini_client", None),
                    mock.patch.object(sources, "fetch_page", fake_fetch),
                    mock.patch.object(settings, "openai_api_key", "test"),
                    mock.patch.object(settings, "gemini_api_key", ""),
                    mock.patch.object(settings, "google_api_key", ""),
                    mock.patch.object(settings, "ai_provider", ""),
                    mock.patch.object(llm, "total", llm.Meter()),
                    contextlib.redirect_stdout(self.log)):
            ctx.__enter__()
            self.addCleanup(ctx.__exit__, None, None, None)

    def wait(self, debate_id):
        for _ in range(200):
            res = self.api.get(f"/debates/{debate_id}")
            if res.json()["status"] != "working":
                return res
            time.sleep(0.05)
        self.fail("답변이 끝나지 않아요")

    def start(self):
        res = self.api.post("/debates", json={"claim": "폴더블 폰은 살 이유가 없다"})
        self.assertEqual(res.status_code, 202)
        return self.wait(res.json()["id"])

    def test_claim_then_reply_then_stop(self):
        first = self.start()
        data = first.json()
        self.assertEqual(data["status"], "ready", data)
        answer = data["messages"][-1]
        self.assertEqual(answer["mood"], "objection")
        lead, one, two, question = answer["text"].split("\n\n")
        self.assertTrue(one.startswith("근거 하나, 2026년 미국 조사에서"))
        self.assertTrue(two.startswith("근거 둘, 내 생각엔"))        # 자료가 없는 근거는 의견이라고 밝혀요
        self.assertTrue(question.endswith("냥?"))
        self.assertLess(len(answer["text"]), 220)
        self.assertNotIn("요.", answer["text"])                     # 냥체만 써요
        self.assertNotIn("테스트조사원", answer["text"])             # 출처와 자세한 근거는 더보기에만 있어요
        self.assertEqual([d["title"][:4] for d in answer["details"][1:]], ["근거 하", "근거 둘"])
        self.assertIn("72점", answer["details"][0]["text"])         # 핵심 사실을 솔직하게 말해요
        self.assertEqual(answer["details"][1]["sources"][0]["url"], "https://survey.example.org/foldable")
        self.assertEqual([c["id"] for c in data["counterarguments"]], ["C1", "C2"])
        self.assertIn("80점", data["counterarguments"][0]["description"])
        self.assertTrue({"analyze", "scout", "counter", "research", "check", "report"}
                        <= {e["step"] for e in data["events"]})

        path = f"/debates/{data['id']}"
        self.assertEqual(self.api.post(path + "/replies", json={"message": "그래도 비싸잖아"}).status_code, 202)
        second = self.wait(data["id"])
        again = second.json()["messages"][-1]
        self.assertLess(len(again["text"]), 190)
        self.assertEqual(len(again["details"][0]["sources"]), 1)
        self.assertEqual(len(second.json()["messages"]), 4)
        self.assertTrue(any('"counter_id": "D"' in p for p in self.ai.prompts))  # 재주장마다 새 자료를 찾아요

        for res in (first, second):  # 비용은 밖으로 나가지 않아요
            for word in COST_WORDS:
                self.assertNotIn(word, res.text)
        self.assertEqual(self.log.getvalue().count("웹 검색"), 2)  # 대신 답변마다 터미널에 한 줄씩 남아요

        self.assertEqual(self.api.delete(path).status_code, 204)
        self.assertEqual(self.api.get(path).json()["error"], "not_found")

    def test_failed_reply_can_be_sent_again(self):
        debate_id = self.start().json()["id"]
        with mock.patch.object(settings, "session_budget_usd", 0):
            self.api.post(f"/debates/{debate_id}/replies", json={"message": "비싸요"})
            data = self.wait(debate_id).json()
        self.assertEqual((data["status"], data["error"]["error"], len(data["messages"])), ("error", "daily_limit", 2))
        self.api.post(f"/debates/{debate_id}/replies", json={"message": "비싸요"})
        self.assertEqual(self.wait(debate_id).json()["status"], "ready")

    def test_missing_key_and_bad_input(self):
        with mock.patch.object(settings, "openai_api_key", ""):
            self.assertEqual(self.start().json()["error"]["error"], "no_api_key")
        self.assertEqual(self.api.post("/debates", json={"claim": "   "}).status_code, 422)

    def test_unexpected_error_details_stay_in_terminal(self):
        with mock.patch.object(self.ai.responses, "create", side_effect=ValueError("비밀 내용")):
            res = self.start()
        self.assertEqual(res.json()["error"]["error"], "failed")
        self.assertNotIn("비밀 내용", res.text)

    def test_old_number_is_not_told_as_new(self):
        page = {"title": "US interest in foldable phones", "year": 2026,
                "excerpt": "Interest has cooled. In 2024, 37% of Americans were not interested. In 2026, 53% are not interested."}
        self.assertEqual(sources.stale_numbers("미국인 37%가 관심이 없다냥.", [page]), [("37", 2024)])
        self.assertEqual(sources.stale_numbers("2024년엔 미국인 37%가 관심이 없었다냥.", [page]), [])
        self.assertEqual(sources.stale_numbers("미국인 53%가 관심이 없다냥.", [page]), [])

    def test_line_that_helps_the_claim_is_dropped(self):
        src = {"counter_id": "C1", "check": "확인됨", "fits": True, "year": 2026, "excerpt": "In 2026, 53% are not interested."}
        line = {"evidence_line": "2026년 53%가 관심이 없다.", "line_effect": "주장을 도움"}
        self.assertEqual(_checked_line(line, "C1", [src]), "")
        self.assertEqual(_checked_line(dict(line, line_effect="반론을 도움"), "C1", [src]), "2026년 53%가 관심이 없다냥.")

    def test_bad_short_answer_falls_back_to_checked_text(self):
        bad = {"lead": "맞다냥. 99%가 그렇다냥.", "question": "77%라도 그렇냥?",
               "per_counter": [{"counter_id": "C1", "short": "91%가 만족했다냥."}]}
        real = fake_ai.reply_for
        with mock.patch.object(fake_ai, "reply_for", lambda p: bad if "- lead:" in p else real(p)):
            text = self.start().json()["messages"][-1]["text"]
        for number in ("99", "77", "91"):
            self.assertNotIn(number, text)
        self.assertIn("근거 하나, 테스트조사원에 따르면 2026년 삼성 폴더블은 80점이다냥.", text)

    def test_cat_speech(self):
        for before, after in (("80점이에요.", "80점이다냥."), ("비슷했습니다", "비슷했다냥"), ("중요합니다.", "중요하다냥."),
                              ("살 이유가 없을까요?", "살 이유가 없을까냥?"), ("다르다냥.", "다르다냥."), ("82점", "82점"),
                              ("더 찾아볼게요", "더 찾아보겠다냥"), ("아닙니다.", "아니다냥."), ("확인이 필요", "확인이 필요")):
            self.assertEqual(tidy(before), after)

    def test_private_addresses_are_not_opened(self):
        for url in ("http://127.0.0.1/", "http://192.168.0.1/", "http://169.254.169.254/"):
            self.assertFalse(sources._is_public(url), url)

    def test_provider_auto_selection(self):
        cases = [
            (("k", "", "", ""), "openai"),
            (("", "g", "", ""), "gemini"),
            (("", "", "g2", ""), "gemini"),
            (("k", "g", "", ""), "openai"),
            (("k", "g", "", "gemini"), "gemini"),
            (("k", "g", "", "openai"), "openai"),
            (("", "", "", ""), None),
        ]
        for (o_key, g_key, google_key, override), expected in cases:
            with (mock.patch.object(settings, "openai_api_key", o_key),
                  mock.patch.object(settings, "gemini_api_key", g_key),
                  mock.patch.object(settings, "google_api_key", google_key),
                  mock.patch.object(settings, "ai_provider", override)):
                self.assertEqual(settings.active_provider, expected)

    def test_gemini_full_debate_flow(self):
        gemini_ai = FakeGeminiClient()
        with (mock.patch.object(settings, "openai_api_key", ""),
              mock.patch.object(settings, "gemini_api_key", "test-gemini"),
              mock.patch.object(llm, "_gemini_client", gemini_ai)):
            first = self.start()
            data = first.json()
            self.assertEqual(data["status"], "ready", data)
            answer = data["messages"][-1]
            self.assertEqual(answer["details"][1]["sources"][0]["url"], "https://survey.example.org/foldable")

            path = f"/debates/{data['id']}"
            self.assertEqual(self.api.post(path + "/replies", json={"message": "그래도 비싸잖아"}).status_code, 202)
            second = self.wait(data["id"])
            self.assertEqual(second.json()["status"], "ready")
            for res in (first, second):
                for word in COST_WORDS:
                    self.assertNotIn(word, res.text)
            self.assertEqual(self.log.getvalue().count("웹 검색"), 2)

    def test_gemini_bad_key_error(self):
        bad_err = genai_errors.APIError(403, {"error": {"message": "API key not valid"}})
        gemini_ai = FakeGeminiClient()
        with (mock.patch.object(settings, "openai_api_key", ""),
              mock.patch.object(settings, "gemini_api_key", "bad-key"),
              mock.patch.object(llm, "_gemini_client", gemini_ai),
              mock.patch.object(gemini_ai.models, "generate_content", side_effect=bad_err)):
            res = self.start()
        self.assertEqual(res.json()["error"]["error"], "bad_api_key")

    def test_twist_claim_uses_sulky_mood(self):
        real = fake_ai.reply_for

        def custom_reply(prompt):
            if prompt.startswith("너는 논증 분석가야"):
                return {"core_claim": "1+1=2", "premises": [], "scope": "산술", "assumptions": [],
                        "key_issues": [], "user_stance": "1+1=2", "key_question": "",
                        "key_queries": [], "scout_queries": [], "stance_type": "twist"}
            if "- mode:" in prompt:
                return {"mode": "twist", "lead": "냐아앜, 십진법에선 맞다냥! 이진법에선 10이다냥.",
                        "per_counter": [], "question": "진법을 바꿔도 똑같냥?"}
            return real(prompt)

        with mock.patch.object(fake_ai, "reply_for", custom_reply):
            res = self.api.post("/debates", json={"claim": "1+1=2"})
            data = self.wait(res.json()["id"]).json()
        self.assertEqual(data["status"], "ready", data)
        self.assertEqual(data["messages"][-1]["mood"], "sulky")
        self.assertEqual(data["counterarguments"], [])
        self.assertFalse(any(p.startswith("너는 자료 조사원이야") for p in self.ai.prompts))

    def test_undebatable_claim_uses_poof_mood(self):
        real = fake_ai.reply_for

        def custom_reply(prompt):
            if prompt.startswith("너는 논증 분석가야"):
                return {"core_claim": "사과는 사과다", "premises": [], "scope": "언어", "assumptions": [],
                        "key_issues": [], "user_stance": "사과는 사과다", "key_question": "",
                        "key_queries": [], "scout_queries": [], "stance_type": "undebatable"}
            if "- mode:" in prompt:
                return {"mode": "surrender", "lead": "냐아앜! 이건 진짜 빈틈이 없다냥. 인정한다냥!",
                        "per_counter": [], "question": ""}
            return real(prompt)

        with mock.patch.object(fake_ai, "reply_for", custom_reply):
            res = self.api.post("/debates", json={"claim": "사과는 사과다"})
            data = self.wait(res.json()["id"]).json()
        self.assertEqual(data["status"], "ready", data)
        self.assertEqual(data["messages"][-1]["mood"], "poof")
        self.assertEqual(data["counterarguments"], [])
        self.assertFalse(any(p.startswith("너는 자료 조사원이야") for p in self.ai.prompts))


if __name__ == "__main__":
    unittest.main()
