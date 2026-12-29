"""에이전트 단계들이 주고받는 상태(State)."""
from typing import TypedDict

MAX_RERESEARCH = 2         # 다시 조사하는 최대 횟수 (반론 새로 만들기 포함)


class AgentState(TypedDict, total=False):
    claim: str
    analysis: dict
    counterarguments: list
    key_target: dict        # 주장에 직접 답하는 핵심 사실을 찾는 검색 (id "K")
    key_fact: dict          # 찾은 핵심 사실 {statement, relation, sids}
    sources: list
    logic_check: dict
    weak_ids: list          # 근거가 약한 반론 id (K 포함 가능)
    research_ids: list      # 이번 조사에서 찾을 id
    recheck_ids: list       # 새로 만들어서 다시 평가할 반론 id
    misdirected: list       # 오히려 주장을 돕는 반론 id (새로 만들 것)
    fixed_ids: list         # 한 번 새로 만든 반론 id
    dropped_ids: list       # 새로 만들어도 방향이 틀려서 답변에서 뺀 반론 id
    research_round: int     # 0 = 첫 조사, 1부터 = 다시 조사
    last_sid: int           # 마지막으로 붙인 자료 번호
    research_log: list      # 조사할 때마다 무엇을 어떻게 찾았는지 기록
    search_failed: bool
    report: str             # 사용자에게 처음 보여 줄 짧은 답변
    details: list           # 더보기를 누르면 보여 줄 자세한 근거와 출처
    shorts: dict            # 반론 id → 한두 줄 근거
    shown_ids: list         # 답변에 보여 준 반론 id (순서대로 근거 하나, 둘)
    mood: str               # 답변할 때 고양이 자세 (objection / sulky / poof)


def targets_by_id(state):
    out = {c["id"]: c for c in state["counterarguments"]}
    if state.get("key_target"):
        out["K"] = state["key_target"]
    return out


def is_logic(c):
    return (c or {}).get("kind") == "logic"
