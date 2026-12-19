"""LangGraph 노드끼리 주고받는 상태(State)."""
from typing import TypedDict


class AnalysisState(TypedDict, total=False):
    claim: str              # 사용자 입력 주장
    analysis: dict          # Claim Analyzer 결과
    counterarguments: list  # Counterargument Agent 결과
    sources: list           # Research Agent 결과
    logic_check: dict       # Logic Checker 결과
