"""토론: 답변이 나온 뒤 사용자의 재주장에 다시 답해요. 지난 대화를 기억해요."""
import json
import re

from agents.llm import ask_json
from agents.progress import dev, emit
from agents.prompts import DEBATE_PROMPT
from agents.report import ORDINALS, as_question
from agents.research import search
from agents.sources import CONFIRMED, MAX_SOURCES_TO_CHECK, check_source, stale_numbers, usable
from agents.text_tools import drop_internal, one_daman, tidy, unknown_numbers

REPLY_MAX = 190  # 짧은 답변 전체 글자 수. 휴대폰 화면에서 대여섯 줄이에요


class Debate:
    def __init__(self, result):
        self.result = result
        self.turns = []          # [{"user": 재주장, "message": 보여 준 글}, ...]
        self.extra_sources = []  # 토론 중에 새로 찾은 자료

    def _counters(self):
        by_id = {c["id"]: c for c in self.result["counterarguments"]}
        # 답변에 보여 준 이름(근거 하나, 근거 둘) 그대로 넘겨서, 토론에서도 같은 이름으로 말하게 해요
        return [{"id": f"근거 {ORDINALS[n]}", "title": by_id[cid]["title"], "said": self.result["shorts"][cid]}
                for n, cid in enumerate(self.result["shown_ids"])]

    def _research(self, message):
        emit("research", "네 말을 확인할 자료도 찾아보겠다냥")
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
        emit("research", f"새로 믿을 만한 자료 {len(good)}개를 찾았다냥" if good else "새 자료는 확인되는 게 없었다냥. 지금까지 찾은 자료로 이야기하겠다냥")
        self.extra_sources += good

    def reply(self, message, research=True):
        """(짧은 답변, 더보기 내용)을 돌려줘요. research=True면 새 자료도 찾아봐요."""
        emit("debate", "좋은 지적이다냥! 내 생각을 말해 주겠다냥")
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
        problems = self._problems(out, prompt)
        if problems:
            dev(f"답변 고쳐 쓰기: {problems}")
            out, _ = ask_json(prompt + "\n\n방금 쓴 답에서 고칠 점이야. 이걸 고쳐서 전체를 다시 써:\n- " + "\n- ".join(problems),
                              effort="medium")
        text, detail, used = self._build(out)
        self.turns.append({"user": message, "message": text})
        if not detail:
            return text, []
        return text, [{"counter_id": None, "title": "조금 더 자세히 말하면", "text": detail, "sources": used}]

    def _used(self, out):
        sids = out.get("used_sids") or []
        return [s for s in self.result["sources"] + self.extra_sources
                if s.get("sid") in sids and s.get("check") in CONFIRMED]

    def _problems(self, out, prompt):
        text, detail, used = self._build(out)
        problems = []
        if not out.get("answer"):
            problems.append("answer가 비어 있어")
        if len(text) > REPLY_MAX:
            problems.append(f"짧은 글이 모두 {len(text)}자라 너무 길어. concede 35자, answer 70자, question 40자 안으로 줄여")
        extra = unknown_numbers(f"{text} {detail}", prompt.split("원래 주장:")[1])
        if extra:
            problems.append(f"{extra} 같은 숫자는 자료에 없어. 쓰지 마")
        problems += [f"{number}은 {year}년 숫자야. {year}년이라고 밝혀"
                     for number, year in stale_numbers(text, used) + stale_numbers(detail, used)]
        return problems

    def _build(self, out):
        """(처음 보여 줄 짧은 글, 더보기 글, 쓴 자료)를 만들어요."""
        concede = re.sub(r"^(하지만|그런데|그러나)[,\s]*", "", out.get("concede") or "").strip()
        question = as_question(out.get("question") or "")
        if re.search(r"동의하|맞지|그렇지", question):
            question = ""  # 합의를 구하는 질문은 빼요. 반박하는 상대는 끝까지 입장을 지켜요
        said = " ".join(x for x in (drop_internal(concede), drop_internal(out.get("answer") or "")) if x)
        text = "\n\n".join(tidy(x) for x in (said, question) if x)
        return text, tidy(drop_internal(one_daman(out.get("detail") or ""))), self._used(out)
