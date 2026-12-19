"""Research Agent: 검색 도구로 근거·출처 수집. 지금은 임시 값을 돌려줘요."""
from agents.state import AnalysisState


def research(state: AnalysisState) -> AnalysisState:
    # TODO: OpenAI Web Search 등 검색 도구로 각 반론의 근거 조사
    return {
        "sources": [
            {
                "title": "(임시) 자료 제목",
                "publisher": "(임시) 발행 기관",
                "url": "https://example.com",
                "summary": "자료 핵심 내용이 들어갈 자리",
            }
        ]
    }
