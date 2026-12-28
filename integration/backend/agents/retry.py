"""되돌아가기: 방향이 틀린 반론은 새로 만들고, 근거가 약한 반론은 검색어를 바꿔요."""
import json

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import FIX_COUNTER_PROMPT, REQUERY_PROMPT
from agents.sources import CONFIRMED, assign, pool
from agents.state import targets_by_id
from agents.text_tools import counter_no, tidy


def fix_counter(state):
    """오히려 주장을 돕는 반론을 같은 번호로 새로 만들어요 (반론마다 한 번만)."""
    evals = {i["counter_id"]: i for i in state["logic_check"].get("per_counter", [])}
    bad = [{"id": cid, "title": c["title"], "description": c.get("description"),
            "reason": evals.get(cid, {}).get("direction_reason")}
           for cid, c in targets_by_id(state).items() if cid in state["misdirected"]]
    others = [{"id": c["id"], "title": c["title"]} for c in state["counterarguments"]
              if c["id"] not in state["misdirected"] + state.get("dropped_ids", [])]
    new, _ = ask_json(effort="medium", prompt=FIX_COUNTER_PROMPT.format(claim=state["claim"],
                                                analysis=json.dumps(state["analysis"], ensure_ascii=False),
                                                bad=json.dumps(bad, ensure_ascii=False),
                                                others=json.dumps(others, ensure_ascii=False),
                                                pool=json.dumps(pool(state), ensure_ascii=False)))
    if isinstance(new, dict):  # {"C1": {...}} 이나 반론 하나만 온 경우도 받아요
        new = [dict(v, id=k) for k, v in new.items() if isinstance(v, dict)] if "title" not in new else [new]
    new = [c for c in (new or []) if isinstance(c, dict) and c.get("title")]
    if new and not any(c.get("id") in state["misdirected"] for c in new):
        new = [dict(c, id=cid) for c, cid in zip(new, state["misdirected"])]  # 번호가 틀려 오면 순서대로 붙여요
    new = {c.get("id"): c for c in new}
    updated, fixed = [], []
    for c in state["counterarguments"]:
        if c["id"] in state["misdirected"] and c["id"] in new:
            c = dict(new[c["id"]], id=c["id"])
            fixed.append(c["id"])
            emit("counter", f"새 {counter_no(c['id'])}: {tidy(c['title'])}", counter_id=c["id"])
        updated.append(c)
    lost = [cid for cid in state["misdirected"] if cid not in fixed]  # 새로 못 만든 건 빼요
    # 옛 반론의 자료는 다시 자료 모음(P)으로 돌려놓고, 새 반론이 고른 자료를 붙여요
    sources = [dict(s, counter_id="P") if s.get("counter_id") in fixed else s for s in state["sources"]]
    sources = assign([c for c in updated if c["id"] in fixed], sources)
    per = [i for i in state["logic_check"].get("per_counter", []) if i["counter_id"] not in fixed]
    return {"counterarguments": updated, "sources": sources, "logic_check": {"per_counter": per},
            "fixed_ids": state.get("fixed_ids", []) + fixed,
            "dropped_ids": state.get("dropped_ids", []) + lost,
            "research_ids": [i for i in fixed
                             if not any(s["counter_id"] == i and s.get("check") in CONFIRMED for s in sources)],
            "misdirected": [], "recheck_ids": fixed,
            "research_round": state.get("research_round", 0) + 1}


def re_query(state):
    by_id = targets_by_id(state)
    evals = {i["counter_id"]: i for i in state["logic_check"].get("per_counter", [])}
    tried = {}
    for entry in state.get("research_log", []):
        for cid, qs in entry["queries"].items():
            tried.setdefault(cid, []).extend(qs)
    targets = [{"counter_id": cid, "title": by_id[cid]["title"],
                "weaknesses": evals.get(cid, {}).get("weaknesses", []) if cid != "K" else ["주장에 직접 답하는 통계를 못 찾음"],
                "tried_queries": tried.get(cid, [])}
               for cid in state["weak_ids"] if cid in by_id]
    emit("requery", "같은 검색어로는 한계가 있으니, 다른 각도로 검색어를 바꿔 보겠다냥")
    new_queries, _ = ask_json(REQUERY_PROMPT.format(scope=state["analysis"].get("scope"),
                                                    targets=json.dumps(targets, ensure_ascii=False)))

    if not isinstance(new_queries, dict):
        new_queries = {}
    # 모델이 키 이름을 다르게 주면(예: "핵심 사실") 순서대로 맞춰요
    if not any(k in new_queries for k in state["weak_ids"]):
        values = [v for v in new_queries.values() if isinstance(v, dict)]
        new_queries = dict(zip([t["counter_id"] for t in targets], values))

    def renew(c):
        c = dict(c)
        q = new_queries.get(c["id"])
        if isinstance(q, list):
            q = {"queries": q}
        if q and c["id"] in state["weak_ids"]:
            old = c.get("search_queries", [])
            fresh = [x for x in (q.get("queries") or []) if x and x not in tried.get(c["id"], [])]
            if not fresh:
                dev(f"{c['id']}: 새 검색어가 이미 써 본 것과 같아요")
                return c
            c["search_queries"] = fresh
            emit("requery", tidy(f"{counter_no(c['id'])}: {q.get('why') or '검색어를 바꿔서 다시 찾아보겠다냥'}"),
                 counter_id=c["id"], old=old, new=c["search_queries"])
        return c

    renewed = [renew(c) for c in state["counterarguments"]]
    key = renew(state["key_target"]) if state.get("key_target") else None
    changed = [c["id"] for c in renewed + ([key] if key else [])
               if c["id"] in state["weak_ids"] and c.get("search_queries") != by_id[c["id"]].get("search_queries")]
    out = {"counterarguments": renewed,
           "research_ids": changed,  # 검색어가 실제로 바뀐 것만 다시 찾아요
           "research_round": state.get("research_round", 0) + 1}
    if key:
        out["key_target"] = key
    return out
