"""API 요청/응답 구조 (Pydantic). 여기에 없는 칸(예: 비용)은 밖으로 나가지 않아요."""
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

UserText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class ClaimRequest(BaseModel):
    claim: UserText


class ReplyRequest(BaseModel):
    message: UserText


class Source(BaseModel):
    counter_id: str | None  # C1~C3: 그 반론의 근거, K·P: 핵심 사실, D: 토론 중 찾은 자료
    title: str
    publisher: str
    url: str
    check: str


class Counterargument(BaseModel):
    id: str
    title: str
    description: str
    strength: str


class Message(BaseModel):
    role: Literal["user", "frog"]
    text: str
    sources: list[Source]


class Event(BaseModel):
    step: str
    message: str


class ErrorInfo(BaseModel):
    error: str
    message: str


class DebateResponse(BaseModel):
    id: str
    claim: str
    status: Literal["working", "ready", "error"]
    events: list[Event]
    messages: list[Message]
    counterarguments: list[Counterargument]
    error: ErrorInfo | None


class AnalyzeResponse(BaseModel):
    claim: str
    reply: str
    counterarguments: list[Counterargument]
    sources: list[Source]
