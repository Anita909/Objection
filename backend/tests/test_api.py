"""서버 전체 점검 (가짜 AI라 돈이 들지 않아요). backend 폴더에서: python -m unittest discover tests"""
import contextlib
import io
import sys
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]

from fake_ai import FakeClient, fake_fetch  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from agents import llm, sources  # noqa: E402
from config import settings  # noqa: E402
from main import app  # noqa: E402

COST_WORDS = ("usd", "cost", "비용", "원)", "$", "호출", "개발자용")


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.ai = FakeClient()
        self.log = io.StringIO()
        self.api = TestClient(app)
        for ctx in (mock.patch.object(llm, "_client", self.ai), mock.patch.object(sources, "fetch_page", fake_fetch),
                    mock.patch.object(settings, "openai_api_key", "test"), mock.patch.object(llm, "total", llm.Meter()),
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
        self.assertIn("72점", answer["text"])                     # 핵심 사실을 솔직하게 말해요
        self.assertIn("삼성 폴더블은 80점", answer["text"])
        self.assertEqual([c["id"] for c in data["counterarguments"]], ["C1", "C2"])  # 근거를 못 찾은 C3는 빼요
        self.assertEqual([s["url"] for s in answer["sources"]], ["https://survey.example.org/foldable"])
        self.assertTrue({"analyze", "scout", "counter", "research", "check", "requery", "report"}
                        <= {e["step"] for e in data["events"]})

        path = f"/debates/{data['id']}"
        self.assertEqual(self.api.post(path + "/replies", json={"message": "그래도 비싸잖아"}).status_code, 202)
        second = self.wait(data["id"])
        self.assertIn("그래도 제 생각은", second.json()["messages"][-1]["text"])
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

    def test_analyze_returns_everything_at_once(self):
        data = self.api.post("/analyze", json={"claim": "폴더블 폰은 살 이유가 없다"}).json()
        self.assertEqual(set(data), {"claim", "reply", "counterarguments", "sources"})
        self.assertIn("80점", data["reply"])

    def test_demo_page(self):
        self.assertIn("개구리", self.api.get("/").text)

    def test_private_addresses_are_not_opened(self):
        for url in ("http://127.0.0.1/", "http://192.168.0.1/", "http://169.254.169.254/"):
            self.assertFalse(sources._is_public(url), url)


if __name__ == "__main__":
    unittest.main()
