"""API 요청/응답 구조 (Pydantic)."""
from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    claim: str = Field(min_length=1, max_length=2000)


class ClaimAnalysis(BaseModel):
    core_claim: str
    premises: list[str]
    scope: str
    assumptions: list[str]


class Counterargument(BaseModel):
    title: str
    description: str


class Source(BaseModel):
    title: str
    publisher: str
    url: str
    summary: str


class LogicCheck(BaseModel):
    verdict: str
    weaknesses: list[str]
    limitations: list[str]


class AnalyzeResponse(BaseModel):
    claim: str
    analysis: ClaimAnalysis
    counterarguments: list[Counterargument]
    sources: list[Source]
    logic_check: LogicCheck
