"""이의있음 백엔드 (FastAPI)."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from agents import run_analysis
from config import settings
from db.database import check_connection
from schemas import AnalyzeRequest, AnalyzeResponse

app = FastAPI(title="이의있음 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    return {"database": "ok" if check_connection() else "unreachable"}


@app.post("/analyze", response_model=AnalyzeResponse)
def analyze(req: AnalyzeRequest):
    state = run_analysis(req.claim)
    return AnalyzeResponse(claim=req.claim, **{k: state[k] for k in (
        "analysis", "counterarguments", "sources", "logic_check")})
