"""Claim Analyzer: 주장·전제·범위·논리 구조 분석. 지금은 임시 값을 돌려줘요."""
from agents.state import AnalysisState


def claim_analyzer(state: AnalysisState) -> AnalysisState:
    # TODO: OpenAI API로 주장 구조 분석
    return {
        "analysis": {
            "core_claim": state["claim"],
            "premises": ["(임시) 전제 1", "(임시) 전제 2"],
            "scope": "(임시) 적용 범위",
            "assumptions": ["(임시) 주요 가정"],
        }
    }
