"""테스트용 가짜 AI: 돈을 쓰지 않고 에이전트 전체를 돌려 볼 수 있게 정해진 답을 돌려줘요."""
import json
from types import SimpleNamespace as NS

PAGE = ("Foldable Satisfaction Report 2026. Foldable phones scored 72 points while flagship phones scored 82 points. "
        "Samsung foldable phones scored 80 points in the same survey. ") * 3
URL = "https://survey.example.org/foldable"
SOURCE = {"counter_id": "P", "title": "Foldable Satisfaction Report 2026", "publisher": "테스트조사원", "year": 2026,
          "url": URL, "covers": "미국, 2026", "quote": "Foldable phones scored 72 points while flagship phones scored 82 points",
          "summary": "폴더블은 72점, 플래그십은 82점이에요.", "caveat": "", "stance": "지지", "source_type": "독립"}


def reply_for(prompt):
    if prompt.startswith("너는 논증 분석가야"):
        return {"core_claim": "폴더블은 살 이유가 없다", "premises": ["P1 비싸다", "P2 약하다"], "scope": "일반 소비자",
                "assumptions": [], "key_issues": [], "user_stance": "폴더블을 살 이유가 없다고 봄",
                "key_question": "폴더블과 일반 폰의 만족도 비교", "key_queries": ["폴더블 만족도", "foldable satisfaction"],
                "scout_queries": ["폴더블 내구성 시험"]}
    if prompt.startswith("너는 자료 조사원이야"):
        cid = "D" if '"counter_id": "D"' in prompt else "P" if '"counter_id": "P"' in prompt else "C3"
        # 지어낸 자료(페이지에 없는 인용)도 하나 섞어요. 걸러져야 해요
        fake = dict(SOURCE, counter_id=cid, url="https://survey.example.org/fake", title="지어낸 보고서",
                    quote="이 문장은 페이지 어디에도 없는 지어낸 문장이에요")
        return ([] if cid == "C3" else [dict(SOURCE, counter_id=cid)]) + [fake]
    if prompt.startswith("너는 토론 상대야. 아래 주장 분석"):
        return [{"id": "C1", "kind": "evidence", "title": "잘 만든 폴더블은 뒤지지 않아요", "description": "제품마다 달라요.",
                 "source_sids": ["S1"], "search_queries": []},
                {"id": "C2", "kind": "logic", "title": "모두에게 안 맞는 것과 살 이유가 없는 것은 달라요",
                 "description": "사람마다 쓰임이 달라요.", "source_sids": [], "search_queries": []},
                {"id": "C3", "kind": "evidence", "title": "값이 떨어지고 있어요", "description": "가격이 변해요.",
                 "source_sids": [], "search_queries": ["폴더블 가격"]}]
    if prompt.startswith("너는 깐깐한 논리 검증관이야"):
        def item(cid, strength, fits, line=""):
            return {"counter_id": cid, "direction": "반박", "direction_reason": "", "strength": strength,
                    "fit_sources": fits, "reasons": [], "weaknesses": [], "evidence_line": line,
                    "limit_for_user": "다만 미국 조사예요." if fits else ""}
        return {"per_counter": [item("C1", "강함", ["S1"], "테스트조사원에 따르면 삼성 폴더블은 80점이에요."),
                                item("C2", "강함", []), item("C3", "강함", [])],
                "key_fact": {"sids": ["S1"], "statement": "폴더블은 72점, 플래그십은 82점이에요.", "relation": "지지",
                             "relation_reason": "", "user_reaction": "맞는 말씀이에요"}}
    if prompt.startswith("너는 검색 전문가야"):
        return {"C3": {"queries": ["폴더블 중고가", "foldable price trend"], "why": "가격 자료를 더 찾아볼게요"}}
    if '"opening"' in prompt or "- opening:" in prompt:
        return {"opening": "그렇게 생각하실 수 있어요.", "pivot": "다만 살 이유가 없다고 하기엔 조금 성급해 보여요.",
                "per_counter": [{"counter_id": "C1", "point": "평균만 보면 좋은 제품이 가려질 수 있어요.", "evidence": ""},
                                {"counter_id": "C2", "point": "큰 화면이 꼭 필요한 사람도 있을 수 있어요.", "evidence": ""}],
                "question": "좋은 제품이 있다면, 그래도 살 이유가 없다고 보세요?"}
    if "- empathy:" in prompt:
        return {"empathy": "걱정되실 만해요.", "concede": "가격이 부담인 건 맞아요.", "reply": "그래도 오래 쓰면 달라질 수 있어요.",
                "stance_line": "그래도 제 생각은, 살 이유가 분명히 있어요.", "evidence": ["테스트조사원"], "still_standing": [],
                "question": "오래 쓴다면, 그래도 비싸다고 보세요?"}
    raise AssertionError("모르는 프롬프트: " + prompt[:60])


class FakeClient:
    """openai.OpenAI 대신 쓰는 가짜예요."""

    def __init__(self):
        self.prompts = []
        self.responses = NS(create=self.create)

    def create(self, *, input, tools=None, **_):
        self.prompts.append(input)
        return NS(output_text=json.dumps(reply_for(input), ensure_ascii=False), output=[],
                  usage=NS(input_tokens=1000, output_tokens=500, input_tokens_details=NS(cached_tokens=0)),
                  tool_usage=NS(web_search=NS(num_requests=2 if tools else 0)))


def fake_fetch(url):
    return ("ok", PAGE) if url.startswith("https://survey.example.org/") else ("missing", "")
