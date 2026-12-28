"""4단계 자료 조사: 자료가 부족한 반론만 웹에서 더 찾아요."""
import json

import openai

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import RESEARCH_PROMPT
from agents.sources import CONFIRMED, check_source, count_checks, norm_url, search_evidence
from agents.state import is_logic, targets_by_id
from agents.text_tools import counter_no


def search(targets):
    """targets의 근거를 검색해요. (자료, {주소: 검색 결과 글}, 검색 성공 여부)"""
    if not targets:  # 찾을 게 없으면 AI를 부르지 않아요
        return [], {}, True
    brief = [{"counter_id": c["id"], "title": c["title"], "evidence_scope": c.get("evidence_scope"),
              "search_queries": c.get("search_queries", [])} for c in targets]
    prompt = RESEARCH_PROMPT.format(targets=json.dumps(brief, ensure_ascii=False))
    try:
        found, resp = ask_json(prompt, search=True)
        return found, search_evidence(resp), True
    except (openai.BadRequestError, openai.APIStatusError, json.JSONDecodeError) as e:
        dev(f"검색 실패: {type(e).__name__} {str(e)[:120]}")
        if len(targets) > 1:  # 한 번에 너무 길면 하나씩 나눠 다시 검색해요
            emit("research", "한 번에 찾기엔 양이 많다냥. 하나씩 나눠서 찾아보겠다냥")
            parts = [search([c]) for c in targets]
            merged = {}
            for p in parts:
                merged.update(p[1])
            return [s for p in parts for s in p[0]], merged, any(p[2] for p in parts)
        emit("research", f"{counter_no(targets[0]['id'])} 검색이 잘 안 됐다냥. 찾은 자료는 따로 확인해서 걸러 내겠다냥",
             counter_id=targets[0]["id"])
        found, _ = ask_json(prompt)
        return found, {}, False


def research(state):
    rnd = state.get("research_round", 0)
    by_id = targets_by_id(state)
    if rnd > 0:
        ids = state.get("research_ids") or []
    else:  # 첫 조사: 먼저 찾은 자료가 없는 반론(과 핵심 사실)만 더 찾아요
        have = {s["counter_id"] for s in state.get("sources", []) if s.get("check") in CONFIRMED}
        # v10: 핵심 사실(K)은 scout에서 같은 검색어로 이미 찾았으니 또 찾지 않아요 (먼저 찾은 자료에서 골라요)
        ids = [i for i in by_id if i not in have and i != "K"]
    ids = [i for i in ids if i in by_id and not is_logic(by_id[i])]  # 논리 반론은 검색하지 않아요
    targets = [by_id[i] for i in ids]
    if not targets:
        return {}
    if rnd == 0:
        names = ", ".join(counter_no(i) for i in ids)
        emit("research", f"{names}의 자료가 더 필요하다냥. 웹에서 더 찾아보겠다냥")
    else:
        names = ", ".join(counter_no(i) for i in ids)
        emit("research", f"{names}의 자료를 새로 찾고 있다냥 ({rnd}번째 다시 찾기)")

    new_sources, found, searched = search(targets)
    new_sources = [s for s in new_sources if s.get("counter_id") in ids and s.get("url")]
    for s in new_sources:
        check_source(s, found)

    known = {norm_url(s.get("url")) + s.get("counter_id", "") for s in state.get("sources", [])}
    # 자료 번호는 계속 늘어나게 해요 (반론을 새로 만들며 옛 자료를 지워도 번호가 겹치지 않게)
    used = [int(s["sid"][1:]) for s in state.get("sources", []) if str(s.get("sid", "")).startswith("S")]
    next_sid = max(used + [state.get("last_sid", 0)]) + 1
    added = []
    for s in new_sources:
        key = norm_url(s.get("url")) + s.get("counter_id", "")
        if key not in known:
            known.add(key)
            added.append(dict(s, round=rnd, sid=f"S{next_sid + len(added)}"))
    for c in targets:
        mine = [s for s in added if s.get("counter_id") == c["id"]]
        good = sum(s["check"] in CONFIRMED for s in mine)
        dropped = len(mine) - good
        if c["id"] == "K":
            msg = f"주장에 직접 답하는 자료 {good}개를 찾았다냥" if good else "주장에 직접 답하는 자료는 새로 나오지 않았다냥"
        elif good:
            msg = f"{counter_no(c['id'])}: 믿을 만한 자료 {good}개를 찾았다냥"
        else:
            msg = f"{counter_no(c['id'])}: 새로 믿을 만한 자료는 나오지 않아서, 지금 자료로 판단하겠다냥"
        if dropped:
            msg += f" (페이지에서 확인이 안 되는 자료 {dropped}개는 걸러 냈다냥)"
        emit("research", msg, counter_id=c["id"], good=good, dropped=dropped)

    log_entry = {
        "round": rnd,
        "counter_ids": ids,
        "reason": "fix" if rnd > 0 and set(ids) <= set(state.get("fixed_ids", [])) else ("first" if rnd == 0 else "requery"),
        "queries": {c["id"]: c.get("search_queries", []) for c in targets},
        "searched": searched,
        "found": count_checks(added),
    }
    return {"sources": state.get("sources", []) + added,
            "last_sid": next_sid + len(added) - 1,
            "research_log": state.get("research_log", []) + [log_entry],
            "search_failed": state.get("search_failed", False) or not searched}
