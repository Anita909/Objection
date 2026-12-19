"""Logic Checker: 근거 관련성·신뢰성 및 논리적 약점 검토. 지금은 임시 값을 돌려줘요."""
from agents.state import AnalysisState


def logic_checker(state: AnalysisState) -> AnalysisState:
    # TODO: 반론과 자료를 검토하고, 근거가 부족하면 research로 되돌아가는 분기 추가
    return {
        "logic_check": {
            "verdict": "(임시) 검증 요약",
            "weaknesses": ["(임시) 논리적 약점"],
            "limitations": ["(임시) 근거의 한계"],
        }
    }
