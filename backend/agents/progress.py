"""진행 문구: 에이전트가 지금 무엇을 하는지 화면(emit)과 개발자(dev)에게 따로 알려요."""
from contextvars import ContextVar

# 지금 처리 중인 토론의 '진행 문구 받는 함수'예요. 여러 명이 동시에 써도 문구가 섞이지 않아요.
listener: ContextVar = ContextVar("listener", default=None)


def emit(step, message, **_details):
    """사용자에게 보여 줄 진행 문구예요. 비용이나 내부 사정은 여기에 넣지 않아요."""
    print(f"[{step}] {message}", flush=True)
    send = listener.get()
    if send:
        send(step, message)


def dev(message):
    """서버를 켠 터미널에만 나오는 개발자용 기록이에요. 화면과 API로는 나가지 않아요."""
    print(f"   [개발자용] {message}", flush=True)
