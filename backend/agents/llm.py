"""AI 부르기: OpenAI 호출, 재시도, 비용 계산을 여기 한 곳에서만 해요.

다른 AI(예: Gemini)로 바꾸고 싶으면 이 파일의 generate()와 sources.py의 search_evidence()를 고치면 돼요.
"""
import json
import re
import threading
import time
from contextvars import ContextVar
from types import SimpleNamespace

import openai

from agents.progress import dev, emit
from agents.text_tools import clean
from config import settings

# 가격은 developers.openai.com 가격표(2026-12-27 확인, gpt-6-luna) 기준이에요. 모델을 바꾸면 같이 고쳐야 해요.
PRICE_INPUT = 0.10 / 1_000_000    # 입력 토큰 1개당 달러
PRICE_CACHED = 0.01 / 1_000_000   # 캐시된 입력 토큰
PRICE_OUTPUT = 0.50 / 1_000_000   # 출력 토큰 (생각 토큰 포함)
PRICE_SEARCH = 10.00 / 1_000      # 웹 검색 1번
KRW_PER_USD = 1450                # 원화로 보여 줄 때 쓰는 환율 (대략)
MAX_SEARCHES_PER_CALL = 5         # 한 번 부를 때 검색 상한
RETRIES = 3


class AgentError(RuntimeError):
    """사용자에게 그대로 보여 줘도 되는 오류예요. code는 프론트가 구분할 때 써요."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class Meter:
    """답변 하나에 AI를 몇 번 부르고 얼마를 썼는지 세요. 개발자 기록에만 써요."""

    def __init__(self):
        self.calls = 0
        self.searches = 0
        self.usd = 0.0

    def add(self, usd, searches):
        self.calls += 1
        self.searches += searches
        self.usd += usd


meter: ContextVar = ContextVar("meter", default=None)  # 지금 답변의 비용
total = Meter()                                        # 서버를 켠 뒤 전체 비용
_total_lock = threading.Lock()
_client = None


def won(usd):
    return f"${usd:.3f} (약 {usd * KRW_PER_USD:,.0f}원)"


def report_cost(label, m):
    """답변 하나가 끝날 때마다 터미널에 한 줄로 남겨요."""
    dev(f"{label}: AI 호출 {m.calls}번 · 웹 검색 {m.searches}번 · {won(m.usd)} · 서버 켠 뒤 합계 {won(total.usd)}")


def over_budget():
    """이번 답변에 쓴 돈이 CLAIM_BUDGET_USD를 넘었는지 봐요."""
    m = meter.get()
    if m and m.usd >= settings.claim_budget_usd:
        dev(f"이번 주장에 {won(m.usd)}를 써서 더 찾지 않고 정리해요 (상한 {won(settings.claim_budget_usd)})")
        return True
    return False


def _record(resp):
    """응답 하나의 토큰·검색 수로 비용을 계산해서 더해요."""
    u = resp.usage
    cached = getattr(getattr(u, "input_tokens_details", None), "cached_tokens", 0) or 0
    web = getattr(getattr(resp, "tool_usage", None), "web_search", None)
    if web is not None:
        searches = web.num_requests or 0   # 돈이 나가는 검색 수
    else:
        searches = sum(1 for item in resp.output if item.type == "web_search_call")
    usd = ((u.input_tokens - cached) * PRICE_INPUT + cached * PRICE_CACHED
           + u.output_tokens * PRICE_OUTPUT + searches * PRICE_SEARCH)
    m = meter.get()
    if m:
        m.add(usd, searches)
    with _total_lock:
        total.add(usd, searches)


def _get_client():
    global _client
    if not settings.openai_api_key:
        raise AgentError("no_api_key", "서버에 OpenAI 키가 아직 없어요. .env 파일에 OPENAI_API_KEY를 넣고 서버를 다시 켜 주세요.")
    if _client is None:
        _client = openai.OpenAI(api_key=settings.openai_api_key, max_retries=0)  # 재시도는 generate()가 직접 해요
    return _client


def generate(prompt, search=False, max_tokens=8000, effort="low"):
    """AI를 한 번 불러요. 서버가 바쁘면 기다렸다 다시 해요. (답변 글 text, 원래 응답 raw)를 담아 돌려줘요."""
    if total.usd >= settings.session_budget_usd:
        dev(f"정해 둔 금액({won(settings.session_budget_usd)})을 다 썼어요. .env의 SESSION_BUDGET_USD를 늘리거나 서버를 다시 켜면 이어서 할 수 있어요.")
        raise AgentError("daily_limit", "오늘은 여기까지 이야기할게요. 다음에 또 반박해 드릴게요!")
    client = _get_client()
    kwargs = dict(model=settings.openai_model, input=prompt, reasoning={"effort": effort}, max_output_tokens=max_tokens)
    if search:
        kwargs.update(
            tools=[{"type": "web_search", "search_context_size": "medium",
                    "user_location": {"type": "approximate", "country": "KR", "timezone": "Asia/Seoul"}}],
            tool_choice="required",
            include=["web_search_call.action.sources"],
            max_tool_calls=MAX_SEARCHES_PER_CALL,
        )
    last_error = None
    for attempt in range(RETRIES):
        try:
            resp = client.responses.create(**kwargs)
            _record(resp)
            return SimpleNamespace(text=resp.output_text or "", raw=resp)
        except openai.AuthenticationError as e:
            dev("OpenAI 키가 올바르지 않아요. .env의 OPENAI_API_KEY를 확인해 주세요.")
            raise AgentError("bad_api_key", "서버의 OpenAI 키가 올바르지 않아요. .env 파일을 확인해 주세요.") from e
        except openai.RateLimitError as e:
            last_error = e
            if "insufficient_quota" in str(e):
                dev("API 계정 잔액이 바닥났어요. OpenAI 결제 페이지에서 충전해 주세요.")
                raise AgentError("daily_limit", "오늘은 여기까지 이야기할게요. 다음에 또 반박해 드릴게요!") from e
            reason = "분당 한도(429)"
        except (openai.InternalServerError, openai.APIConnectionError) as e:  # 시간 초과도 여기에 들어가요
            last_error = e
            reason = f"서버 오류 {type(e).__name__}"
        if attempt < RETRIES - 1:
            wait = 5 * 2 ** attempt
            emit("wait", "잠깐 숨 고를게요.")
            dev(f"{reason}, {wait}초 뒤 다시 시도")
            time.sleep(wait)
    raise AgentError("busy", "지금은 답을 드리기 어려워요. 몇 분 뒤에 다시 해 볼게요.") from last_error


def parse_json(text):
    """모델 답에서 JSON 부분만 꺼내 파이썬 객체로 바꿔요."""
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", clean(text))
    starts = [i for i in (text.find("{"), text.find("[")) if i != -1]
    return json.loads(text[min(starts) if starts else 0:])


def ask_json(prompt, search=False, effort="low"):
    """(JSON 결과, 원래 응답)을 돌려줘요. JSON이 깨져 오면 한 번 더 부탁해요.
    effort: 판단이 중요한 단계(검증, 정리)는 "medium"으로 더 생각하게 해요."""
    resp = generate(prompt, search=search, effort=effort)
    try:
        return parse_json(resp.text), resp
    except json.JSONDecodeError:
        dev("답이 JSON 모양이 아니라 한 번 더 요청")
        # 다시 부탁할 땐 검색비를 아껴요
        resp = generate(prompt + "\n\n반드시 설명 없이 JSON만 출력해.", search=False, effort=effort)
        return parse_json(resp.text), resp
