"""Counterargument Agent: 반대 논거와 반례 생성. 지금은 임시 값을 돌려줘요."""
from agents.state import AnalysisState


def counterargument(state: AnalysisState) -> AnalysisState:
    # TODO: state["analysis"]를 바탕으로 OpenAI API로 반론 생성
    return {
        "counterarguments": [
            {"title": "(임시) 반론 1", "description": "반대 관점의 설명이 들어갈 자리"},
            {"title": "(임시) 반론 2", "description": "반례가 들어갈 자리"},
        ]
    }
