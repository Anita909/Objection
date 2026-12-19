"""LangGraph 워크플로: Claim Analyzer → Counterargument → Research → Logic Checker."""
from langgraph.graph import END, START, StateGraph

from agents.claim_analyzer import claim_analyzer
from agents.counterargument import counterargument
from agents.logic_checker import logic_checker
from agents.research import research
from agents.state import AnalysisState


def build_graph():
    graph = StateGraph(AnalysisState)
    graph.add_node("claim_analyzer", claim_analyzer)
    graph.add_node("counterargument", counterargument)
    graph.add_node("research", research)
    graph.add_node("logic_checker", logic_checker)

    graph.add_edge(START, "claim_analyzer")
    graph.add_edge("claim_analyzer", "counterargument")
    graph.add_edge("counterargument", "research")
    graph.add_edge("research", "logic_checker")
    # TODO: 검증 결과가 불충분하면 research로 되돌아가는 조건부 분기(add_conditional_edges)
    graph.add_edge("logic_checker", END)
    return graph.compile()


workflow = build_graph()


def run_analysis(claim: str) -> AnalysisState:
    return workflow.invoke({"claim": claim})
