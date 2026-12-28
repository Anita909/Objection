"""3단계 반론 만들기: 확인된 자료를 보고 약한 전제를 공격하는 반론 3개를 골라요."""
import json

from agents.llm import ask_json
from agents.progress import emit
from agents.prompts import COUNTER_PROMPT
from agents.sources import assign, pool
from agents.text_tools import counter_no, tidy


def counterargument(state):
    emit("counter", "찾은 자료로 흔들 수 있는 전제를 골라서 반론을 만들어 보겠다냥")
    counters, _ = ask_json(COUNTER_PROMPT.format(analysis=json.dumps(state["analysis"], ensure_ascii=False),
                                                 pool=json.dumps(pool(state), ensure_ascii=False)),
                           effort="medium")
    counters = [c for c in (counters if isinstance(counters, list) else []) if isinstance(c, dict) and c.get("id")][:3]
    sources = assign(counters, state["sources"])
    for c in counters:
        emit("counter", f"{counter_no(c['id'])}: {tidy(c['title'])}", counter_id=c["id"])
    return {"counterarguments": counters, "sources": sources,
            "fixed_ids": [], "dropped_ids": [], "misdirected": []}
