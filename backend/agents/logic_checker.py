"""5단계 논리 검증: 자료가 반론을 정말 뒷받침하는지, 반론이 정말 주장을 반박하는지 따져요."""
import json

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import CHECK_PROMPT
from agents.sources import CONFIRMED, usable
from agents.state import MAX_RERESEARCH, is_logic, targets_by_id
from agents.text_tools import counter_no, eun, tidy, unknown_numbers

REACTION_OF = {"지지": "맞는 말씀이에요", "반대": "다시 생각해 볼 점이에요", "섞임": "반반이에요"}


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
    allowed = claim + " " + " ".join(
        f"{pool[i].get('title', '')} {pool[i].get('covers', '')} {pool[i].get('year', '')} {pool[i].get('quote', '')} "
        f"{pool[i].get('summary', '') if pool[i].get('summary_ok') else ''} {pool[i].get('excerpt', '')}" for i in sids)
    extra = unknown_numbers(statement, allowed)
    if extra:
        dev(f"핵심 사실에 자료에 없는 숫자 {extra} → 버림")
        return None
    relation = raw["relation"]
    if REACTION_OF[relation] != raw.get("user_reaction"):
        dev(f"핵심 사실 방향이 엇갈림 (relation={relation}, user_reaction={raw.get('user_reaction')}) → 판단 없이 사실만 전함")
        relation = "판단 보류"
    return {"statement": statement, "relation": relation, "reason": raw.get("relation_reason"), "sids": sids,
            "publishers": sorted({pool[i].get("publisher") or "" for i in sids} - {""})}


def _checked_line(line, cid, sources):
    """검증관이 쓴 근거 문장(evidence_line)의 숫자가 그 반론 자료의 원문에 있는지 확인해요. 없으면 버려요."""
    line = tidy(line or "")
    mine = [x for x in sources if x.get("counter_id") == cid and x.get("check") in CONFIRMED and x.get("fits", True)]
    if not line or not mine:
        return ""
    allowed = " ".join(f"{x.get('title', '')} {x.get('covers', '')} {x.get('year', '')} {x.get('quote', '')} "
                       f"{x.get('summary', '') if x.get('summary_ok') else ''} {x.get('excerpt', '')}" for x in mine)
    extra = unknown_numbers(line, allowed)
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
    emit("check", "찾은 자료가 반론을 정말 뒷받침하는지, 반론이 정말 주장을 반박하는지 꼼꼼히 따져 볼게요")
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
        item["evidence_line"] = _checked_line(item.get("evidence_line"), cid, sources)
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
    k_found = any(s.get("counter_id") == "K" and s.get("check") in CONFIRMED for s in sources)
    if state.get("key_target") and not key_fact and not k_found:
        weak_ids.append("K")  # 확인된 자료가 아예 없을 때만 다시 찾아요 (자료는 있는데 정리만 안 된 경우는 다시 찾아도 같아요)

    can_retry = rnd < MAX_RERESEARCH
    for cid in ids:
        if cid == "K":
            if key_fact and key_fact["relation"] == "지지":
                emit("check", "주장에 직접 답하는 자료를 찾았어요. 솔직히 말하면 주장에 유리한 결과예요. 그래도 따져 볼 점이 있어요")
            elif key_fact:
                emit("check", "주장에 직접 답하는 자료를 찾았어요")
            elif "K" in weak_ids and can_retry:
                emit("check", "주장에 직접 답하는 통계가 아직 확인이 안 돼요. 다른 검색어로 더 찾아볼게요")
            else:
                emit("check", "주장에 직접 답하는 통계는 끝내 확인하지 못했어요. 결과에 솔직하게 적어 둘게요")
        elif cid in misdirected:
            emit("check", f"{eun(counter_no(cid))} 다시 보니 오히려 주장을 돕는 쪽이네요. 반론을 새로 만들어 볼게요",
                 counter_id=cid, reason=prev[cid].get("direction_reason"))
        elif cid in dropped:
            emit("check", f"{eun(counter_no(cid))} 주장을 제대로 반박하지 못해서 답변에서 뺄게요", counter_id=cid)
        elif is_logic(by_id.get(cid)):
            emit("check", f"{eun(counter_no(cid))} 자료 대신 논리로 반박해 볼게요", counter_id=cid)
        elif cid in weak_ids and can_retry:
            emit("check", f"{counter_no(cid)}의 근거가 조금 약하네요! 더 설득력 있는 자료를 찾아볼게요", counter_id=cid)
        elif cid in weak_ids:
            emit("check", f"{counter_no(cid)}의 근거는 여러 번 찾아봐도 부족했어요. 결과에 솔직하게 적어 둘게요", counter_id=cid)
        else:
            strength = prev[cid].get("strength")
            emit("check", f"{counter_no(cid)}의 근거는 {'꽤 탄탄해요' if strength == '강함' else '참고할 만해요'}",
                 counter_id=cid, strength=strength)
    return {"logic_check": {"per_counter": merged}, "weak_ids": weak_ids, "sources": sources,
            "key_fact": key_fact, "misdirected": misdirected, "dropped_ids": dropped, "recheck_ids": []}
