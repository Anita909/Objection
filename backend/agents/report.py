"""6단계 말하기: 검증한 결과를 개구리가 말할 답변으로 정리해요."""
import json
import re

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import REPORT_PROMPT
from agents.sources import CONFIRMED, usable
from agents.state import is_logic
from agents.text_tools import drop_internal, eun, one_daman, one_sentence, tidy, unknown_numbers

STRENGTH_TEXT = {  # 강도 문구는 코드가 정해요. 모델이 평가와 다른 말을 못 하게요.
    "강함": "근거가 꽤 탄탄해요.",
    "보통": "참고할 만한 근거가 있지만, 아직 결정적이진 않아요.",
    "약함": "아직 근거가 부족해요. 더 확인이 필요한 부분이에요.",
}
KEY_TEXT = {  # 핵심 사실을 말하는 틀도 코드가 정해요. 사용자에게 유리해도 솔직하게요.
    "지지": "솔직하게 말씀드리면, {who}{statement} 이 점은 주장에 힘을 실어 줘요.",
    "반대": "{who}{statement} 이 점은 주장과 잘 맞지 않아요.",
    "섞임": "{who}{statement} 결과가 한쪽으로 딱 떨어지진 않아요.",
    "판단 보류": "{who}{statement}",   # 방향 판단이 엇갈리면 사실만 전해요
}
LOGIC_TEXT = "이 부분은 자료가 아니라 논리로 드리는 제 생각이에요."
SELLER_TEXT = "이 근거는 제품을 파는 회사의 자료라서, 조금 걸러 들으셔야 해요."


def shown_counters(state):
    """답변에 보여 줄 반론이에요. 끝까지 근거를 못 찾은 자료 반론은, 반론이 2개 이상 남는 한 빼요."""
    evals = {i["counter_id"]: i for i in (state.get("logic_check") or {}).get("per_counter", [])}
    shown = [c for c in state["counterarguments"] if c["id"] not in state.get("dropped_ids", [])]
    for c in list(reversed(shown)):
        if len(shown) <= 2:
            break
        if not is_logic(c) and evals.get(c["id"], {}).get("strength", "약함") == "약함":
            shown.remove(c)
    return shown


def partner_report(state):
    emit("report", "다 찾았어요! 제 반박을 정리해 드릴게요")
    evals = {i["counter_id"]: i for i in state["logic_check"].get("per_counter", [])}
    shown = shown_counters(state)
    hidden_weak = [c["id"] for c in state["counterarguments"]
                   if c["id"] not in state.get("dropped_ids", []) and c not in shown]
    number = {c["id"]: f"반론 {n}" for n, c in enumerate(shown, 1)}  # 뺀 반론이 있어도 1, 2, 3 순서로 보여 줘요
    counters = [{"counter_id": c["id"], "kind": c.get("kind", "evidence"), "title": c["title"],
                 "description": c.get("description")} for c in shown]
    good = [g for g in usable(state["sources"], require_fit=True) if g["counter_id"] != "K"]
    key_fact = state.get("key_fact")
    stance = state["analysis"].get("user_stance") or state["claim"]
    prompt = REPORT_PROMPT.format(
        claim=state["claim"],
        user_stance=stance,
        key_fact=json.dumps({k: key_fact[k] for k in ("statement", "relation")} if key_fact else "확인 못 함",
                            ensure_ascii=False),
        counters=json.dumps(counters, ensure_ascii=False),
        sources=json.dumps(good, ensure_ascii=False),
    )
    allowed = prompt.split("원래 주장:")[1]

    # 무엇을 다시 했는지는 코드가 조사 기록을 보고 써요 (모델이 내부 작업을 지어내지 않게요)
    process = []
    fixed = [i for i in state.get("fixed_ids", []) if i in number]
    if fixed:
        process.append(f"{eun(', '.join(number[i] for i in fixed))} 처음 만든 반론이 오히려 주장을 돕는 쪽이라 새로 만들었어요.")
    # v10: 다시 찾아서 실제로 쓸 자료가 생긴 반론만 말해요 ("근거가 약해서"는 위 평가와 어긋나서 안 써요)
    requeried = [i for i in number if any(g.get("counter_id") == i and g.get("round", 0) > 0 and g.get("fits")
                                      and g.get("check") in CONFIRMED for g in state["sources"])
                 and i not in fixed]
    if requeried:
        process.append(f"{eun(', '.join(number[i] for i in requeried))} 검색어를 바꿔 한 번 더 찾아서 자료를 보강했어요.")
    if hidden_weak:
        process.append("여러 번 찾아봐도 근거가 나오지 않은 반론은 답변에서 뺐어요.")

    def build(parts):
        by_id = {p.get("counter_id"): p for p in parts.get("per_counter", [])}
        # 인정 → 핵심 사실 → "다만 ~ 성급해요" → 반론, 한 사람이 말하듯 이어지게 코드가 순서를 잡아요
        first = [drop_internal(parts.get("opening", ""))]
        if key_fact:
            who = f"{', '.join(key_fact['publishers'])} 자료를 보면 " if key_fact["publishers"] else ""
            first.append(KEY_TEXT[key_fact["relation"]].format(who=who, statement=key_fact["statement"]))
        pivot = drop_internal(one_sentence(parts.get("pivot", "")))
        if not pivot.startswith("다만"):
            pivot = "그래도 제가 반박해볼게요."
        lines = [" ".join(x for x in first if x), f"{pivot} 반박할 점은 {len(shown)}가지예요.", ""]
        for c in shown:
            p = by_id.get(c["id"], {})
            strength = evals.get(c["id"], {}).get("strength", "약함")
            mine = [g for g in good if g["counter_id"] == c["id"]]
            # v10: 검증관이 원문에서 고르고 코드가 숫자를 확인한 근거 문장을 먼저 써요. 없을 때만 정리 모델 문장
            evidence = (evals.get(c["id"], {}).get("evidence_line") or p.get("evidence", "")) if mine else ""
            lines.append(f"{number[c['id']]}. {c['title']}")
            # 근거가 있으면 그 근거의 가장 큰 한계도 같이 말해요 (유리한 쪽만 말하지 않게요)
            limit = drop_internal(one_sentence(evals.get(c["id"], {}).get("limit_for_user", ""))) if mine else ""
            seller = SELLER_TEXT if mine and all(g.get("source_type") == "판매사" for g in mine) else ""
            tail = LOGIC_TEXT if is_logic(c) else STRENGTH_TEXT.get(strength, "")
            if is_logic(c):
                evidence, limit, seller = "", "", ""
            said = " ".join(x for x in (drop_internal(p.get("point", "")), drop_internal(evidence)) if x)
            if limit:  # 한계 문장이 '다만'을 맡으니, 앞 문장들의 '다만'은 지워요
                said = re.sub(r"다만[,\s]*", "", said)
            body = one_daman(" ".join(x for x in (said, limit, seller) if x))
            lines.append(f"{body} {tail}".strip())
            lines.append("")
        if process:
            lines += [" ".join(process), ""]
        # v10: 사용자에게 자료를 가져오라고 하지 않아요. 마무리는 입장에 맞춘 질문 하나로 끝내요
        question = drop_internal(one_sentence(parts.get("question", "")))
        if question:
            lines.append(question if question.endswith("?") else question.rstrip(".") + "?")
        return tidy("\n".join(x for x in lines if x is not None)).replace("\n ", "\n")

    parts, _ = ask_json(prompt, effort="medium")
    report = build(parts)
    extra = unknown_numbers(report, allowed)
    if extra:  # 안전장치: 자료에 없는 숫자가 나오면 한 번 더 고쳐 쓰게 해요
        dev(f"자료에 없는 숫자 {extra} 발견, 다시 쓰기")
        parts, _ = ask_json(prompt + f"\n\n주의: {extra} 같은 숫자는 자료에 없어. 이런 숫자 없이 다시 써.", effort="medium")
        report = build(parts)
    return {"report": report, "shown_ids": [c["id"] for c in shown]}
