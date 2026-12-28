"""API 요청/응답 구조 (Pydantic). 여기에 없는 칸(예: 비용)은 밖으로 나가지 않아요."""
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

UserText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class ClaimRequest(BaseModel):
    claim: UserText


class ReplyRequest(BaseModel):
    message: UserText


class Source(BaseModel):
    title: str
    publisher: str
    url: str
    check: str


class Detail(BaseModel):
    """더보기를 누르면 보여 줄 자세한 설명 한 덩어리"""
    counter_id: str | None  # 어느 반론의 설명인지. 핵심 사실이나 재주장 답변이면 null
    title: str
    text: str
    sources: list[Source]


class Counterargument(BaseModel):
    id: str
    title: str
    description: str  # 한두 줄 근거
    detail: str       # 더보기에 보여 줄 자세한 설명
    strength: str


class Message(BaseModel):
    role: Literal["user", "frog"]
    text: str              # 처음 보여 줄 짧은 글
    details: list[Detail]  # 더보기 내용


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
    details: list[Detail]
