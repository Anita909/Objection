"""1단계 주장 분석: 전제, 범위, 먼저 확인할 핵심 질문을 뽑아요."""
from agents.llm import ask_json
from agents.progress import emit
from agents.prompts import ANALYZE_PROMPT


def claim_analyzer(state):
    emit("analyze", "좋다냥, 이 주장을 차근차근 뜯어보겠다냥!")
    analysis, _ = ask_json(ANALYZE_PROMPT.format(claim=state["claim"]))
    stance_type = analysis.get("stance_type")
    if stance_type in ("twist", "undebatable"):
        emit("analyze", "음… 정면으로 뒤집긴 어렵다냥. 대신 숨은 전제를 비틀어 보겠다냥!"
             if stance_type == "twist" else "냐아앜! 이건 반박할 틈이 있는지부터 보겠다냥…")
        return {"analysis": analysis, "key_target": None, "counterarguments": [], "sources": [],
                "logic_check": {"per_counter": []}, "dropped_ids": []}
    emit("analyze", f"이 주장이 성립하려면 필요한 전제가 {len(analysis.get('premises', []))}개 보인다냥")
    key = None
    if analysis.get("key_question"):
        key = {"id": "K", "title": analysis["key_question"], "evidence_scope": analysis.get("scope"),
               "search_queries": analysis.get("key_queries") or [analysis["key_question"]]}
        emit("analyze", f"먼저 이것부터 확인해 보겠다냥: {analysis['key_question']}")
    return {"analysis": analysis, "key_target": key}
