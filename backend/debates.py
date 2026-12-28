"""토론 관리: 토론마다 진행 문구와 대화를 기억하고, 에이전트를 뒤에서 돌려요.

지금은 서버 메모리에만 기억해서, 서버를 끄면 토론도 사라져요. (나중에 db/로 옮기면 돼요)
"""
import threading
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor

from agents import Debate, run_agent
from agents.llm import AgentError, Meter, meter, report_cost
from agents.progress import dev, listener
from agents.sources import CONFIRMED
from config import settings

MAX_DEBATES = 100  # 이보다 많아지면 오래된 토론부터 잊어요


class DebateSession:
    """사용자 한 명과 개구리의 토론 하나예요. 화면은 이 내용을 물어봐서 보여 줘요."""

    def __init__(self, claim):
        self.id = uuid.uuid4().hex
        self.claim = claim
        self.status = "working"     # working: 생각 중 / ready: 답변 완료 / error: 실패
        self.events = []            # 이번 답변의 진행 문구
        self.messages = [{"role": "user", "text": claim, "sources": []}]
        self.counterarguments = []
        self.error = None
        self.debate = None          # 첫 답변이 나온 뒤에 생겨요
        self._lock = threading.Lock()

    def begin_reply(self, message):
        """재주장을 받아요. 아직 답하는 중이거나 첫 답변이 없으면 False예요."""
        with self._lock:
            if self.status == "working" or self.debate is None:
                return False
            self.status, self.error, self.events = "working", None, []
            self.messages.append({"role": "user", "text": message, "sources": []})
            return True

    def answer_claim(self):
        def work():
            result = run_agent(self.claim)
            self.debate = Debate(result)
            self.counterarguments = _public_counters(result)
            return result["report"], _used_sources(result)
        self._run("첫 답변", work)

    def answer_reply(self, message):
        self._run("재주장 답변", lambda: self.debate.reply(message, research=settings.reply_research))

    def _run(self, label, work):
        """에이전트를 돌리고 결과나 오류를 적어 둬요. 비용은 터미널에만 남겨요."""
        cost = Meter()
        meter.set(cost)
        listener.set(lambda step, message: self.events.append({"step": step, "message": message}))
        try:
            text, sources = work()
            self.messages.append({"role": "frog", "text": text, "sources": _public_sources(sources)})
            self.status = "ready"
        except Exception as e:
            if isinstance(e, AgentError):
                self.error = {"error": e.code, "message": str(e)}
            else:  # 예상 못 한 오류의 자세한 내용은 터미널에만 남겨요
                dev(traceback.format_exc())
                self.error = {"error": "failed", "message": "앗, 답변을 만들다가 꼬였어요. 한 번 더 말씀해 주실래요?"}
            if self.debate is not None:
                self.messages.pop()  # 답하지 못한 재주장은 빼서, 같은 말을 다시 보낼 수 있게 해요
            self.status = "error"
        finally:
            report_cost(f"{label} ({self.id[:6]})", cost)


def _public_counters(result):
    evals = {i["counter_id"]: i for i in result["logic_check"]["per_counter"]}
    by_id = {c["id"]: c for c in result["counterarguments"]}
    return [{"id": cid, "title": by_id[cid]["title"], "description": by_id[cid].get("description") or "",
             "strength": evals.get(cid, {}).get("strength") or "약함"} for cid in result["shown_ids"]]


def _used_sources(result):
    """답변에 실제로 쓴 자료(보여 준 반론의 근거와 핵심 사실)만 골라요."""
    return [s for s in result["sources"] if s.get("check") in CONFIRMED and s.get("fits")
            and (s.get("key") or s.get("counter_id") in result["shown_ids"])]


def _public_sources(sources):
    return [{"counter_id": s.get("counter_id"), "title": str(s.get("title") or ""),
             "publisher": str(s.get("publisher") or ""), "url": s["url"], "check": s["check"]} for s in sources]


_sessions: dict[str, DebateSession] = {}
_sessions_lock = threading.Lock()
_workers = ThreadPoolExecutor(max_workers=4)  # 동시에 답할 수 있는 토론 수


def create(claim):
    session = DebateSession(claim)
    with _sessions_lock:
        while len(_sessions) >= MAX_DEBATES:
            _sessions.pop(next(iter(_sessions)))
        _sessions[session.id] = session
    return session


def get(debate_id):
    return _sessions.get(debate_id)


def remove(debate_id):
    with _sessions_lock:
        _sessions.pop(debate_id, None)


def run_later(work, *args):
    """시간이 오래 걸리는 일을 뒤에서 돌려요. 그래서 화면은 기다리지 않고 진행 상황을 물어볼 수 있어요."""
    _workers.submit(work, *args)
