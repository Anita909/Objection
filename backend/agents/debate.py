"""토론: 답변이 나온 뒤 사용자의 재주장에 다시 답해요. 지난 대화를 기억해요."""
import json
import re

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import DEBATE_PROMPT
from agents.research import search
from agents.sources import CONFIRMED, MAX_SOURCES_TO_CHECK, check_source, usable
from agents.text_tools import drop_internal, one_daman, one_sentence, tidy, unknown_numbers


class Debate:
    def __init__(self, result):
        self.result = result
        self.turns = []          # [{"user": 재주장, "ai": 판단 JSON, "message": 보여 준 글}, ...]
        self.extra_sources = []  # 토론 중에 새로 찾은 자료

    def _counters(self):
        evals = {i["counter_id"]: i for i in self.result["logic_check"].get("per_counter", [])}
        shown = self.result.get("shown_ids") or [c["id"] for c in self.result["counterarguments"]]
        by_id = {c["id"]: c for c in self.result["counterarguments"]}
        # 답변에 보여 준 번호(반론 1, 2, 3) 그대로 넘겨서, 토론에서도 같은 번호로 말하게 해요
        return [{"id": f"반론 {n}", "kind": by_id[cid].get("kind", "evidence"), "title": by_id[cid]["title"],
                 "strength": evals.get(cid, {}).get("strength")}
                for n, cid in enumerate(shown, 1) if cid in by_id]

    def _research(self, message):
        emit("research", "말씀하신 내용을 확인할 자료도 찾아볼게요")
        target = [{"id": "D", "title": f"사용자 주장 '{message}'을 확인하거나 반박할 자료",
                   "evidence_scope": self.result["analysis"].get("scope"),
                   "search_queries": [message]}]  # 조사원이 2~5단어 핵심어로 줄여서 검색해요
        sources, found, _ = search(target)
        good = []
        for i, s in enumerate(sources):
            if not s.get("url"):
                continue
            s.update(counter_id="D", sid=f"D{len(self.extra_sources) + i + 1}", fits=True)
            check_source(s, found)
            if s["check"] in CONFIRMED:
                good.append(s)
        emit("research", f"새로 믿을 만한 자료 {len(good)}개를 찾았어요" if good else "새 자료는 확인되는 게 없었어요. 지금까지 찾은 자료로 이야기할게요")
        self.extra_sources += good

    def reply(self, message, research=True):
        """(답변 글, 답변에 쓴 자료)를 돌려줘요. research=True면 새 자료도 찾아봐요."""
        emit("debate", "좋은 지적이에요! 제 생각을 말씀드릴게요")
        if research:
            self._research(message)
        spare = [s for s in usable(self.result["sources"]) if s["counter_id"] == "P"]  # 처음에 찾아 둔 남은 자료도 써요
        sources = (usable(self.result["sources"], require_fit=True) + spare + usable(self.extra_sources))[-MAX_SOURCES_TO_CHECK:]
        prompt = DEBATE_PROMPT.format(
            claim=self.result["claim"],
            user_stance=self.result["analysis"].get("user_stance") or self.result["claim"],
            key_fact=json.dumps({k: kf[k] for k in ("statement", "relation")} if (kf := self.result.get("key_fact")) else "확인 못 함",
                                ensure_ascii=False),
            counters=json.dumps(self._counters(), ensure_ascii=False),
            sources=json.dumps(sources, ensure_ascii=False),
            history=json.dumps([{"user": t["user"], "ai": t["message"]} for t in self.turns[-4:]],
                               ensure_ascii=False),  # 최근 4번만 넘겨서 토큰을 아껴요
            message=message,
        )
        out, _ = ask_json(prompt, effort="medium")
        text = self._build(out)
        extra = unknown_numbers(text, prompt.split("원래 주장:")[1])
        if extra:
            dev(f"자료에 없는 숫자 {extra} 발견, 다시 쓰기")
            out, _ = ask_json(prompt + f"\n\n주의: {extra} 같은 숫자는 자료에 없어. 이런 숫자 없이 다시 써.", effort="medium")
            text = self._build(out)
        self.turns.append({"user": message, "ai": out, "message": text})
        cited = out.get("evidence") if isinstance(out.get("evidence"), list) else []
        used = {x["sid"] for x in sources if x.get("publisher") and x["publisher"] in cited}
        return text, [x for x in self.result["sources"] + self.extra_sources if x.get("sid") in used]

    @staticmethod
    def _build(out):
        empathy = re.sub(r"^(하지만|그런데|그러나)[,\s]*", "", out.get("empathy", "")).strip()
        first = " ".join(x for x in (empathy, out.get("concede", "")) if x)
        question = one_sentence(out.get("question", ""))
        if re.search(r"동의하시|동의하세요|맞죠\?|그렇죠\?", question):
            question = ""  # 합의를 구하는 질문은 빼요. 반박하는 상대는 끝까지 입장을 지켜요
        stance = one_sentence(out.get("stance_line", ""))
        if stance and not stance.startswith("그래도 제 생각은"):
            stance = ""
        parts = (first, one_daman(out.get("reply", "")), stance, question)
        return tidy("\n".join(drop_internal(x) for x in parts if x))
