"""AI 부르기: OpenAI 또는 Google AI Studio(Gemini) 호출, 재시도, 비용 계산을 여기 한 곳에서만 해요.

.env에 OPENAI_API_KEY가 있으면 OpenAI를, GEMINI_API_KEY(또는 GOOGLE_API_KEY)가 있으면 Gemini를 자동으로 써요.
둘 다 있으면 AI_PROVIDER로 고를 수 있고, 비워 두면 OpenAI를 우선으로 써요.
"""
import json
import re
import threading
import time
from contextvars import ContextVar
from types import SimpleNamespace

import openai
from google import genai
from google.genai import errors as genai_errors, types as genai_types

from agents.progress import dev, emit
from agents.text_tools import clean
from config import settings

API_ERRORS = (openai.BadRequestError, openai.APIStatusError, genai_errors.APIError)

# 가격은 OpenAI(2026-12-27 확인, gpt-6-luna) / Gemini 2.5 Flash 대략 기준이에요. 모델을 바꾸면 같이 고쳐야 해요.
PRICE_INPUT = 0.10 / 1_000_000    # 입력 토큰 1개당 달러
PRICE_CACHED = 0.01 / 1_000_000   # 캐시된 입력 토큰
PRICE_OUTPUT = 0.50 / 1_000_000   # 출력 토큰 (생각 토큰 포함)
PRICE_SEARCH = 10.00 / 1_000      # 웹 검색 1번
GEMINI_PRICE_INPUT = 0.30 / 1_000_000
GEMINI_PRICE_CACHED = 0.03 / 1_000_000
GEMINI_PRICE_OUTPUT = 2.50 / 1_000_000
GEMINI_PRICE_SEARCH = 35.00 / 1_000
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
_gemini_client = None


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


def _record_gemini(resp):
    """Gemini 응답의 토큰·검색 수로 비용을 계산해서 더해요."""
    u = getattr(resp, "usage_metadata", None)
    prompt = getattr(u, "prompt_token_count", 0) or 0
    cached = getattr(u, "cached_content_token_count", 0) or 0
    cand = getattr(u, "candidates_token_count", 0) or 0
    thoughts = getattr(u, "thoughts_token_count", 0) or 0
    searches = 0
    for c in getattr(resp, "candidates", None) or []:
        gm = getattr(c, "grounding_metadata", None)
        searches += len(getattr(gm, "web_search_queries", None) or [])
    usd = ((prompt - cached) * GEMINI_PRICE_INPUT + cached * GEMINI_PRICE_CACHED
           + (cand + thoughts) * GEMINI_PRICE_OUTPUT + searches * GEMINI_PRICE_SEARCH)
    m = meter.get()
    if m:
        m.add(usd, searches)
    with _total_lock:
        total.add(usd, searches)


def _get_client():
    global _client
    if not settings.openai_api_key:
        raise AgentError("no_api_key", "서버에 API 키가 아직 없다냥. .env 파일에 OPENAI_API_KEY 또는 GEMINI_API_KEY를 넣고 서버를 다시 켜 달라냥.")
    if _client is None:
        _client = openai.OpenAI(api_key=settings.openai_api_key, max_retries=0)  # 재시도는 generate()가 직접 해요
    return _client


def _get_gemini_client():
    global _gemini_client
    key = settings.resolved_gemini_key
    if not key:
        raise AgentError("no_api_key", "서버에 API 키가 아직 없다냥. .env 파일에 OPENAI_API_KEY 또는 GEMINI_API_KEY를 넣고 서버를 다시 켜 달라냥.")
    if _gemini_client is None:
        _gemini_client = genai.Client(api_key=key)
    return _gemini_client


def _generate_openai(prompt, search=False, max_tokens=8000, effort="low"):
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
            return SimpleNamespace(text=resp.output_text or "", raw=resp, provider="openai")
        except openai.AuthenticationError as e:
            dev("OpenAI 키가 올바르지 않아요. .env의 OPENAI_API_KEY를 확인해 주세요.")
            raise AgentError("bad_api_key", "서버의 OpenAI 키가 올바르지 않다냥. .env 파일을 확인해 달라냥.") from e
        except openai.RateLimitError as e:
            last_error = e
            if "insufficient_quota" in str(e):
                dev("API 계정 잔액이 바닥났어요. OpenAI 결제 페이지에서 충전해 주세요.")
                raise AgentError("daily_limit", "오늘은 여기까지다냥. 다음에 또 반박해 주겠다냥!") from e
            reason = "분당 한도(429)"
        except (openai.InternalServerError, openai.APIConnectionError) as e:  # 시간 초과도 여기에 들어가요
            last_error = e
            reason = f"서버 오류 {type(e).__name__}"
        if attempt < RETRIES - 1:
            wait = 5 * 2 ** attempt
            emit("wait", "잠깐 숨 고르겠다냥.")
            dev(f"{reason}, {wait}초 뒤 다시 시도")
            time.sleep(wait)
    raise AgentError("busy", "지금은 답하기 어렵다냥. 몇 분 뒤에 다시 말해 달라냥.") from last_error


def _generate_gemini(prompt, search=False, max_tokens=8000, effort="low"):
    client = _get_gemini_client()
    config_kwargs = {"max_output_tokens": max_tokens}
    if "2.5" in settings.gemini_model:
        config_kwargs["thinking_config"] = genai_types.ThinkingConfig(
            thinking_budget=1024 if effort == "low" else 4096
        )
    if search:
        config_kwargs["tools"] = [genai_types.Tool(google_search=genai_types.GoogleSearch())]
    config = genai_types.GenerateContentConfig(**config_kwargs)
    last_error = None
    for attempt in range(RETRIES):
        try:
            resp = client.models.generate_content(model=settings.gemini_model, contents=prompt, config=config)
            _record_gemini(resp)
            return SimpleNamespace(text=resp.text or "", raw=resp, provider="gemini")
        except genai_errors.APIError as e:
            code = getattr(e, "code", None)
            msg = str(e)
            if code in (401, 403) or (code == 400 and ("API_KEY_INVALID" in msg or "API key not valid" in msg)):
                dev("Google AI Studio 키가 올바르지 않아요. .env의 GEMINI_API_KEY를 확인해 주세요.")
                raise AgentError("bad_api_key", "서버의 Google AI Studio 키가 올바르지 않다냥. .env 파일을 확인해 달라냥.") from e
            if code == 429:
                last_error = e
                if "PerDay" in msg or "daily" in msg.lower():
                    dev("Gemini 일일 한도를 다 썼어요. 내일 다시 시도하거나 결제 설정을 확인해 주세요.")
                    raise AgentError("daily_limit", "오늘은 여기까지다냥. 다음에 또 반박해 주겠다냥!") from e
                reason = "분당 한도(429)"
            elif code in (500, 502, 503, 504):
                last_error = e
                reason = f"서버 오류 {code}"
            else:
                raise
        except OSError as e:
            last_error = e
            reason = f"연결 오류 {type(e).__name__}"
        if attempt < RETRIES - 1:
            wait = 5 * 2 ** attempt
            emit("wait", "잠깐 숨 고르겠다냥.")
            dev(f"{reason}, {wait}초 뒤 다시 시도")
            time.sleep(wait)
    raise AgentError("busy", "지금은 답하기 어렵다냥. 몇 분 뒤에 다시 말해 달라냥.") from last_error


def generate(prompt, search=False, max_tokens=8000, effort="low"):
    """AI를 한 번 불러요. .env 키에 따라 OpenAI 또는 Gemini로 보내고 (답변 글 text, 원래 응답 raw, provider)를 돌려줘요."""
    if total.usd >= settings.session_budget_usd:
        dev(f"정해 둔 금액({won(settings.session_budget_usd)})을 다 썼어요. .env의 SESSION_BUDGET_USD를 늘리거나 서버를 다시 켜면 이어서 할 수 있어요.")
        raise AgentError("daily_limit", "오늘은 여기까지다냥. 다음에 또 반박해 주겠다냥!")
    provider = settings.active_provider
    if provider is None:
        raise AgentError("no_api_key", "서버에 API 키가 아직 없다냥. .env 파일에 OPENAI_API_KEY 또는 GEMINI_API_KEY를 넣고 서버를 다시 켜 달라냥.")
    if provider == "gemini":
        return _generate_gemini(prompt, search=search, max_tokens=max_tokens, effort=effort)
    return _generate_openai(prompt, search=search, max_tokens=max_tokens, effort=effort)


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


def rewrite_json(prompt, problems, effort="medium"):
    """고칠 점이 있으면 한 번만 다시 써 달라고 요청해요."""
    dev(f"답변 고쳐 쓰기: {problems}")
    return ask_json(prompt + "\n\n방금 쓴 답에서 고칠 점이야. 이걸 고쳐서 전체를 다시 써:\n- " + "\n- ".join(problems),
                    effort=effort)
