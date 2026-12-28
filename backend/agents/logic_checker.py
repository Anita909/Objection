"""5단계 논리 검증: 자료가 반론을 정말 뒷받침하는지, 반론이 정말 주장을 반박하는지 따져요."""
import json

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import CHECK_PROMPT
from agents.report import MAX_SHOWN
from agents.sources import CONFIRMED, evidence_text, stale_numbers, usable
from agents.state import MAX_RERESEARCH, is_logic, targets_by_id
from agents.text_tools import counter_no, eun, tidy, unknown_numbers

REACTION_OF = {"지지": "맞는 말이다", "반대": "다시 생각해 볼 점이다", "섞임": "반반이다"}


def _key_fact(raw, sources, claim):
    """검증관이 정리한 핵심 사실을 코드로 다시 확인해요. 자료가 없거나 숫자가 안 맞으면 버려요.
    v7: 방향(relation)을 두 가지 말로 따로 물어서, 둘이 어긋나면 판단 없이 사실만 전해요."""
    if not isinstance(raw, dict):
        return None
    # v10: 핵심 사실은 K 검색 자료뿐 아니라 먼저 찾은 자료 전체에서 골라요 (v9에서 놓친 만족도 자료처럼)
    pool = {s["sid"]: s for s in sources if s.get("check") in CONFIRMED}
    sids = [sid for sid in (raw.get("sids") or []) if sid in pool]
    statement = tidy(raw.get("statement") or "")
    if not sids or not statement or raw.get("relation") not in ("지지", "반대", "섞임"):
        return None
    # 숫자는 페이지에서 확인된 글(제목, 대상, 인용, 확인된 요약)과 사용자의 주장에 있는 것만 허용해요
    allowed = claim + " " + " ".join(evidence_text(pool[i]) for i in sids)
    extra = unknown_numbers(statement, allowed)
    if extra:
        dev(f"핵심 사실에 자료에 없는 숫자 {extra} → 버림")
        return None
    stale = stale_numbers(statement, [pool[i] for i in sids])
    if stale:
        dev(f"핵심 사실이 옛 숫자를 연도 없이 씀 {stale} → 버림")
        return None
    relation = raw["relation"]
    if REACTION_OF[relation] != raw.get("user_reaction"):
        dev(f"핵심 사실 방향이 엇갈림 (relation={relation}, user_reaction={raw.get('user_reaction')}) → 판단 없이 사실만 전함")
        relation = "판단 보류"
    return {"statement": statement, "relation": relation, "reason": raw.get("relation_reason"), "sids": sids,
            "publishers": sorted({pool[i].get("publisher") or "" for i in sids} - {""})}


def _checked_line(item, cid, sources):
    """검증관이 쓴 근거 문장(evidence_line)을 코드로 다시 확인해요.
    원문에 없는 숫자, 연도를 밝히지 않은 옛 숫자, 오히려 주장을 돕는 문장은 버려요."""
    line = tidy(item.get("evidence_line") or "")
    mine = [x for x in sources if x.get("counter_id") == cid and x.get("check") in CONFIRMED and x.get("fits", True)]
    if not line or not mine:
        return ""
    if item.get("line_effect") != "반론을 도움":
        dev(f"{cid} 근거 문장이 반론을 돕지 않음 ({item.get('line_effect')}) → 버림: {line}")
        return ""
    stale = stale_numbers(line, mine)
    if stale:
        dev(f"{cid} 근거 문장이 옛 숫자를 연도 없이 씀 {stale} → 버림: {line}")
        return ""
    extra = unknown_numbers(line, " ".join(evidence_text(x) for x in mine))
    if extra:
        dev(f"{cid} 근거 문장에 원문에 없는 숫자 {extra} → 버림")
        return ""
    return line


def logic_checker(state):
    rnd = state.get("research_round", 0)
    by_id = targets_by_id(state)
    prev = {i["counter_id"]: i for i in (state.get("logic_check") or {}).get("per_counter", [])}
    if rnd > 0:  # 다시 찾은 것 + 새로 만든 반론만 다시 평가해요
        ids = list(dict.fromkeys((state.get("research_ids") or []) + (state.get("recheck_ids") or [])))
    else:
        ids = list(by_id)
    targets = [c for c in state["counterarguments"] if c["id"] in ids]
    emit("check", "찾은 자료가 반론을 정말 뒷받침하는지, 반론이 정말 주장을 반박하는지 꼼꼼히 따져 보겠다냥")
    result, _ = ask_json(effort="medium", prompt=CHECK_PROMPT.format(
        claim=state["claim"],
        scope=state["analysis"].get("scope"),
        key_question=(state.get("key_target") or {}).get("title") if "K" in ids else "(이번에는 확인하지 않음)",
        counterarguments=json.dumps([{k: c.get(k) for k in ("id", "kind", "title", "description", "if_true", "evidence_scope")}
                                     for c in targets], ensure_ascii=False),
        # 첫 검증 때는 아직 반론에 안 쓰인 자료(P)도 넘겨서 핵심 사실 후보로 보게 해요
        sources=json.dumps([s for s in usable(state["sources"])
                            if s["counter_id"] in ids or (s["counter_id"] == "P" and "K" in ids)], ensure_ascii=False),
    ))

    key_fact = state.get("key_fact")
    if "K" in ids:
        key_fact = _key_fact(result.get("key_fact"), state["sources"], state["claim"])
    # 검증관이 '대상이 맞다'고 인정한 자료(fit_sources)만 근거로 쳐요
    fit = {sid for item in result.get("per_counter", []) if item.get("counter_id") in ids
           for sid in (item.get("fit_sources") or [])}
    key_sids = set((key_fact or {}).get("sids", []))
    fit |= key_sids
    sources = []
    for src in state["sources"]:
        src = dict(src)
        if src.get("counter_id") in ids:
            src["fits"] = src.get("sid") in fit
        if src.get("sid") in key_sids:
            src["key"] = True     # 핵심 사실에 쓴 자료예요
            if src.get("counter_id") == "P":
                src["fits"] = True
        sources.append(src)
    # '강함'은 페이지를 직접 열어 확인한 자료가 있을 때만 줄 수 있어요
    # 판매사 자료(제품을 파는 회사의 글)만으로는 '강함'이 될 수 없어요
    strong_ok = {s.get("counter_id") for s in sources
                 if s.get("check") == "확인됨" and s.get("fits") and s.get("source_type") != "판매사"}
    trusted = {s.get("counter_id") for s in sources if s.get("check") in CONFIRMED and s.get("fits")}

    misdirected, dropped = [], list(state.get("dropped_ids", []))
    for item in result.get("per_counter", []):
        cid = item.get("counter_id")
        if cid not in ids or cid == "K":
            continue  # 이번에 평가하지 않기로 한 반론은 그대로 둬요
        if not isinstance(item.get("weaknesses"), list):
            item["weaknesses"] = [item["weaknesses"]] if item.get("weaknesses") else []
        if is_logic(by_id.get(cid)):  # 논리 반론은 자료가 필요 없어요. 대신 '강함'은 못 받아요
            if item.get("strength") == "강함":
                item["strength"] = "보통"
        elif cid not in trusted:  # 안전장치: 근거로 쓸 자료가 없으면 무조건 '약함'
            item["strength"] = "약함"
            item["weaknesses"].append("근거로 쓸 수 있는 자료가 없어요")
        elif item.get("strength") == "강함" and cid not in strong_ok:  # 검색 결과로만 확인한 자료는 '보통'까지
            item["strength"] = "보통"
            item["weaknesses"].append("페이지를 직접 열어 확인한 자료가 없어 '보통'으로 낮췄어요")
        item["evidence_line"] = "" if is_logic(by_id.get(cid)) else _checked_line(item, cid, sources)
        if not is_logic(by_id.get(cid)) and not item["evidence_line"] and item.get("strength") != "약함":
            item["strength"] = "약함"  # 사용자에게 말할 수 있는 근거 문장이 없으면 근거가 있다고 하지 않아요
            item["weaknesses"].append("반론을 돕는 확인된 근거 문장이 없어요")
        prev[cid] = item
        if item.get("direction", "반박") != "반박":
            if cid in state.get("fixed_ids", []) or rnd >= MAX_RERESEARCH:
                dropped.append(cid)
            else:
                misdirected.append(cid)

    order = [c["id"] for c in state["counterarguments"]]
    merged = [prev[i] for i in order if i in prev]
    weak_ids = [i["counter_id"] for i in merged
                if i["counter_id"] not in dropped + misdirected and i.get("strength") == "약함"
                and not is_logic(by_id.get(i["counter_id"]))]  # 논리 반론은 다시 찾아도 소용없어요
    usable_ids = [i["counter_id"] for i in merged
                  if i["counter_id"] not in dropped + misdirected and i.get("strength") != "약함"]
    if len(usable_ids) >= MAX_SHOWN:  # 보여 줄 만큼 모였으면, 약한 반론은 더 찾지 않고 빼요 (시간과 비용을 아껴요)
        dropped += weak_ids + misdirected
        weak_ids, misdirected = [], []
    k_found = any(s.get("counter_id") == "K" and s.get("check") in CONFIRMED for s in sources)
    if state.get("key_target") and not key_fact and not k_found:
        weak_ids.append("K")  # 확인된 자료가 아예 없을 때만 다시 찾아요 (자료는 있는데 정리만 안 된 경우는 다시 찾아도 같아요)

    can_retry = rnd < MAX_RERESEARCH
    for cid in ids:
        if cid == "K":
            if key_fact and key_fact["relation"] == "지지":
                emit("check", "주장에 직접 답하는 자료를 찾았다냥. 솔직히 네 주장에 유리한 결과다냥. 그래도 따져 볼 점이 있다냥")
            elif key_fact:
                emit("check", "주장에 직접 답하는 자료를 찾았다냥")
            elif "K" in weak_ids and can_retry:
                emit("check", "주장에 직접 답하는 통계가 아직 확인이 안 된다냥. 다른 검색어로 더 찾아보겠다냥")
            else:
                emit("check", "주장에 직접 답하는 통계는 끝내 확인하지 못했다냥. 찾은 자료로 이야기하겠다냥")
        elif cid in misdirected:
            emit("check", f"{eun(counter_no(cid))} 다시 보니 오히려 주장을 돕는 쪽이다냥. 반론을 새로 만들어 보겠다냥",
                 counter_id=cid, reason=prev[cid].get("direction_reason"))
        elif cid in dropped:
            emit("check", f"{eun(counter_no(cid))} 다른 반론보다 약해서 답변에서 빼겠다냥", counter_id=cid)
        elif is_logic(by_id.get(cid)):
            emit("check", f"{eun(counter_no(cid))} 자료 대신 논리로 반박해 보겠다냥", counter_id=cid)
        elif cid in weak_ids and can_retry:
            emit("check", f"{counter_no(cid)}의 근거가 조금 약하다냥! 더 설득력 있는 자료를 찾아보겠다냥", counter_id=cid)
        elif cid in weak_ids:
            emit("check", f"{counter_no(cid)}의 근거는 여러 번 찾아봐도 부족했다냥. 자료가 아닌 내 생각으로 말하겠다냥", counter_id=cid)
        else:
            strength = prev[cid].get("strength")
            emit("check", f"{counter_no(cid)}의 근거는 {'꽤 탄탄하다냥' if strength == '강함' else '참고할 만하다냥'}",
                 counter_id=cid, strength=strength)
    return {"logic_check": {"per_counter": merged}, "weak_ids": weak_ids, "sources": sources,
            "key_fact": key_fact, "misdirected": misdirected, "dropped_ids": dropped, "recheck_ids": []}
