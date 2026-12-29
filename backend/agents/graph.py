"""단계들을 잇는 지도(LangGraph).

claim_analyzer → scout → counterargument → research → logic_checker ─(괜찮음)→ partner_report → 끝
                                              ↑              │
                                              ├─ fix_counter ←┤ (오히려 주장을 돕는 반론이 있으면)
                                              └─ re_query  ←──┘ (근거가 약한 반론이 있으면)
"""
from langgraph.graph import END, START, StateGraph

from agents.claim_analyzer import claim_analyzer
from agents.counterargument import counterargument
from agents.llm import over_budget
from agents.logic_checker import logic_checker
from agents.progress import emit
from agents.report import partner_report
from agents.research import research
from agents.retry import fix_counter, re_query
from agents.scout import scout
from agents.state import MAX_RERESEARCH, AgentState



def after_analyze(state):
    if (state.get("analysis") or {}).get("stance_type") in ("twist", "undebatable"):
        return "report"
    return "scout"


def after_requery(state):
    """검색어가 하나도 안 바뀌었으면 다시 찾지 않고 정리로 넘어가요 (같은 검색은 호출만 써요)."""
    return "research" if state.get("research_ids") else "report"


def after_fix(state):
    """새로 만든 반론이 하나도 없으면 검색을 건너뛰어요. 있으면 (필요할 때만 검색하고) 다시 평가해요."""
    if state.get("recheck_ids"):
        return "research"
    return after_check(state)


def after_check(state):
    if (state.get("misdirected") or state.get("weak_ids")) and over_budget():
        return "report"
    if state.get("misdirected"):
        return "fix_counter"
    if state.get("weak_ids") and state.get("research_round", 0) < MAX_RERESEARCH:
        return "re_query"
    return "report"


def build_graph():
    graph = StateGraph(AgentState)
    for node in (claim_analyzer, scout, counterargument, research, logic_checker, re_query, fix_counter,
                 partner_report):
        graph.add_node(node.__name__, node)
    graph.add_edge(START, "claim_analyzer")
    graph.add_conditional_edges("claim_analyzer", after_analyze, {"scout": "scout", "report": "partner_report"})
    graph.add_edge("scout", "counterargument")
    graph.add_edge("counterargument", "research")
    graph.add_edge("research", "logic_checker")
    graph.add_conditional_edges("logic_checker", after_check,
                                {"re_query": "re_query", "fix_counter": "fix_counter", "report": "partner_report"})
    graph.add_conditional_edges("re_query", after_requery, {"research": "research", "report": "partner_report"})
    graph.add_conditional_edges("fix_counter", after_fix,
                                {"research": "research", "re_query": "re_query", "report": "partner_report"})
    graph.add_edge("partner_report", END)
    return graph.compile()


workflow = build_graph()


def run_agent(claim: str) -> AgentState:
    """주장 하나를 처음부터 끝까지 반박해요. 사용자에게 보여 줄 답변은 result["report"]에 있어요."""
    emit("start", f"'{claim}', 흥미로운 주장이다냥, 내가 반박해보겠다냥.")
    result = workflow.invoke({"claim": claim}, {"recursion_limit": 30})
    emit("done", "정리를 마쳤다냥!")
    return result
