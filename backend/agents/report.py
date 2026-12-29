"""6단계 말하기: 검증한 결과를 짧은 답과 '더보기' 내용으로 나눠 정리해요.

처음 보이는 답은 한두 줄짜리 의견 + 근거 하나 + 근거 둘 + 질문이에요. 자세한 근거와 출처는 details에만 담아요.
"""
import json
import re

from agents.llm import ask_json, rewrite_json
from agents.progress import emit
from agents.prompts import REPORT_PROMPT
from agents.sources import CONFIRMED, evidence_text, stale_warnings, usable
from agents.state import is_logic
from agents.text_tools import drop_internal, one_daman, one_sentence, tidy, unknown_numbers

MAX_SHOWN = 2                    # 답변에 보여 줄 근거 수
ORDINALS = ("하나", "둘", "셋")
LEAD_MAX, SHORT_MAX, QUESTION_MAX = 80, 75, 55  # 휴대폰 화면에서 한두 줄이 되는 글자 수
STRENGTH_TEXT = {  # 강도 문구는 코드가 정해요. 모델이 평가와 다른 말을 못 하게요.
    "강함": "근거가 꽤 탄탄하다냥.",
    "보통": "참고할 만한 근거지만, 아직 결정적이진 않다냥.",
    "약함": "아직 확인된 자료가 없어서, 논리로 말하는 내 생각이다냥.",
}
KEY_TITLE = {"지지": "솔직히, 네 주장에 유리한 사실도 있다냥", "반대": "네 주장과 잘 맞지 않는 사실이다냥",
             "섞임": "한쪽으로 딱 떨어지지 않는 사실이다냥", "판단 보류": "먼저 확인한 사실이다냥"}
LOGIC_TEXT = "이 부분은 자료가 아니라 논리로 말하는 내 생각이다냥."
SELLER_TEXT = "이 근거는 제품을 파는 회사의 자료라서, 조금 걸러 들어야 한다냥."


def shown_counters(state):
    """답변에 보여 줄 반론을 가장 탄탄한 것부터 2개 골라요. 자료가 있는 반론이 논리 반론보다 먼저예요."""
    evals = {i["counter_id"]: i for i in state["logic_check"].get("per_counter", [])}

    def rank(c):
        strength = evals.get(c["id"], {}).get("strength", "약함")
        if is_logic(c):
            return 1 if strength != "약함" else 0
        return {"강함": 3, "보통": 2}.get(strength, 0)
    left = [c for c in state["counterarguments"] if c["id"] not in state.get("dropped_ids", [])]
    return sorted(left, key=rank, reverse=True)[:MAX_SHOWN]


def as_question(text):
    text = drop_internal(one_sentence(text))
    return text if not text or text.endswith("?") else text.rstrip(".") + "?"


def partner_report(state):
    emit("report", "다 찾았다냥! 내 반박을 정리해 주겠다냥")
    evals = {i["counter_id"]: i for i in state["logic_check"].get("per_counter", [])}
    shown = shown_counters(state)
    good = {c["id"]: [] for c in shown}  # 반론마다 근거로 인정받은 자료
    for s in state["sources"]:
        if s.get("check") in CONFIRMED and s.get("fits") and s.get("counter_id") in good:
            good[s["counter_id"]].append(s)
    # 자료로 뒷받침되지 않은 반론은 '내 생각'이라고 밝혀요
    opinion = {c["id"] for c in shown
               if is_logic(c) or not good[c["id"]] or not evals.get(c["id"], {}).get("evidence_line")}
    counters = [{"counter_id": c["id"], "kind": "내 생각" if c["id"] in opinion else "자료", "title": c["title"],
                 "description": c.get("description"), "evidence_line": evals.get(c["id"], {}).get("evidence_line"),
                 "limit": evals.get(c["id"], {}).get("limit_for_user")} for c in shown]
    key_fact = state.get("key_fact")
    stance_type = state["analysis"].get("stance_type") or "debatable"
    prompt = REPORT_PROMPT.format(
        claim=state["claim"],
        stance_type=stance_type,
        user_stance=state["analysis"].get("user_stance") or state["claim"],
        key_fact=json.dumps({k: key_fact[k] for k in ("statement", "relation")} if key_fact else "확인 못 함",
                            ensure_ascii=False),
        counters=json.dumps(counters, ensure_ascii=False),
        sources=json.dumps([s for s in usable(state["sources"], require_fit=True) if s["counter_id"] in good],
                           ensure_ascii=False),
    )
    allowed = state["claim"] + " " + (key_fact or {}).get("statement", "")

    def short_problems(cid, text):
        """근거 한 줄이 그대로 내보내도 되는지 봐요. 괜찮으면 빈 목록이에요."""
        proof = " ".join(evidence_text(s) for s in good[cid]) if cid not in opinion else ""
        out = []
        if not text:
            out.append("비어 있어")
        if len(text) > SHORT_MAX:
            out.append(f"{len(text)}자라 너무 길어. {SHORT_MAX - 20}자 안으로 줄여")
        extra = unknown_numbers(text, proof + " " + state["claim"])
        if extra:
            out.append(f"자료에 없는 숫자 {extra}는 쓰지 마")
        out += stale_warnings(text, good[cid])
        return out

    def read(parts):
        """모델 답을 다듬고, 고칠 점을 모아요."""
        by_id = {p.get("counter_id"): p for p in parts.get("per_counter") or [] if isinstance(p, dict)}
        lead = tidy(drop_internal(parts.get("lead") or ""))
        question = tidy(as_question(parts.get("question") or ""))
        shorts = {c["id"]: tidy(drop_internal(by_id.get(c["id"], {}).get("short") or "")) for c in shown}
        problems = [f"{cid} short: {p}" for cid, text in shorts.items() for p in short_problems(cid, text)]
        if not lead or len(lead) > LEAD_MAX or (shown and unknown_numbers(lead, allowed)):
            problems.append(f"lead: 숫자 없이 {LEAD_MAX - 20}자 안으로 써" if shown else f"lead: {LEAD_MAX - 20}자 안으로 써")
        if len(question) > QUESTION_MAX or (shown and unknown_numbers(question, allowed)):
            problems.append(f"question: 숫자 없이 {QUESTION_MAX - 15}자 안으로 써" if shown else f"question: {QUESTION_MAX - 15}자 안으로 써")
        return by_id, lead, question, shorts, problems

    parts, _ = ask_json(prompt, effort="medium")
    by_id, lead, question, shorts, problems = read(parts)
    if problems:
        parts, _ = rewrite_json(prompt, problems, effort="medium")
        by_id, lead, question, shorts, _ = read(parts)

    if shown:
        mood = "objection"
    else:
        mode = parts.get("mode") if isinstance(parts, dict) else None
        if mode not in ("twist", "surrender"):
            mode = "surrender" if stance_type == "undebatable" else "twist"
        mood = "poof" if mode == "surrender" else "sulky"

    # 고쳐 써도 안 맞는 부분은, 이미 확인된 문장으로 바꿔요
    if not lead or (shown and unknown_numbers(lead, allowed)):
        if mood == "poof":
            lead = "냐아앜! 이번엔 진짜 빈틈이 없다냥. 분하지만 인정한다냥!"
        elif mood == "sulky":
            lead = "냐아앜, 맞는 말이긴 하다냥. 근데 조건을 바꿔 보면 얘기가 다르다냥!"
        else:
            lead = "그렇게 생각할 수 있다냥. 그래도 내 생각은 다르다냥."
    if mood == "poof" or len(question) > QUESTION_MAX or (shown and unknown_numbers(question, allowed)):
        question = ""
    for c in shown:
        cid = c["id"]
        text = shorts[cid]
        if unknown_or_stale(short_problems(cid, text)):
            text = tidy(c["title"]) if cid in opinion else evals[cid]["evidence_line"]
        if cid in opinion and not text.startswith("내 생각"):
            text = f"내 생각엔, {text}"
        shorts[cid] = text

    lines = [lead] + [f"근거 {ORDINALS[n]}, {shorts[c['id']]}" for n, c in enumerate(shown)] + [question]
    details = []
    if key_fact:
        who = f"{', '.join(key_fact['publishers'])} 자료를 보면 " if key_fact["publishers"] else ""
        details.append({"counter_id": None, "title": KEY_TITLE[key_fact["relation"]], "text": who + key_fact["statement"],
                        "sources": [s for s in state["sources"] if s.get("sid") in key_fact["sids"]]})
    for n, c in enumerate(shown):
        cid, item = c["id"], evals.get(c["id"], {})
        point = tidy(drop_internal(by_id.get(cid, {}).get("point") or c.get("description") or ""))
        if unknown_numbers(point, " ".join(evidence_text(s) for s in good[cid]) + state["claim"]):
            point = tidy(c.get("description") or "")
        body = [point]
        if cid in opinion:
            body.append(LOGIC_TEXT if is_logic(c) else STRENGTH_TEXT["약함"])
        else:
            limit = tidy(drop_internal(one_sentence(item.get("limit_for_user") or "")))
            if limit:  # 한계 문장이 '다만'을 맡으니, 앞 문장들의 '다만'은 지워요
                body[0] = re.sub(r"다만[,\s]*", "", point)
            seller = SELLER_TEXT if all(s.get("source_type") == "판매사" for s in good[cid]) else ""
            body += [item["evidence_line"], limit, seller, STRENGTH_TEXT.get(item.get("strength"), "")]
        details.append({"counter_id": cid, "title": f"근거 {ORDINALS[n]}. {tidy(c['title'])}",
                        "text": one_daman(" ".join(x for x in body if x)),
                        "sources": [] if cid in opinion else good[cid]})
    return {"report": "\n\n".join(x for x in lines if x), "details": details, "shorts": shorts,
            "shown_ids": [c["id"] for c in shown], "mood": mood}


def unknown_or_stale(problems):
    """길이만 문제면 그대로 쓰고, 내용(숫자, 연도, 빈칸)이 문제면 True예요."""
    return any("너무 길어" not in p for p in problems)
