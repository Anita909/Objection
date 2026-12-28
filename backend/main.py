"""이의있음 백엔드 (FastAPI). 화면의 요청을 받아 에이전트에게 넘기고 결과를 돌려줘요."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import debates
from config import settings
from db.database import check_connection
from schemas import ClaimRequest, DebateResponse, ErrorInfo, ReplyRequest

app = FastAPI(title="이의있음 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)


def error(status, code, message):
    return JSONResponse(status_code=status, content={"error": code, "message": message})


def not_found():
    return error(404, "not_found", "이 토론을 찾을 수 없다냥. 처음부터 다시 시작해 달라냥.")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    return {"database": "ok" if check_connection() else "unreachable"}


@app.post("/debates", response_model=DebateResponse, status_code=202)
def start_debate(req: ClaimRequest):
    """주장을 받아 토론을 시작해요. 답을 기다리지 않고 바로 토론 id를 돌려줘요."""
    session = debates.create(req.claim)
    debates.run_later(session.answer_claim)
    return session


@app.get("/debates/{debate_id}", response_model=DebateResponse, responses={404: {"model": ErrorInfo}})
def get_debate(debate_id: str):
    """토론의 지금 모습이에요. 화면은 status가 working인 동안 1초마다 물어보면 돼요."""
    return debates.get(debate_id) or not_found()


@app.post("/debates/{debate_id}/replies", response_model=DebateResponse, status_code=202,
          responses={404: {"model": ErrorInfo}, 409: {"model": ErrorInfo}})
def reply(debate_id: str, req: ReplyRequest):
    """재주장을 받아 토론을 이어 가요."""
    session = debates.get(debate_id)
    if session is None:
        return not_found()
    if not session.begin_reply(req.message):
        return error(409, "not_ready", "아직 답을 준비하고 있다냥. 조금만 기다려 달라냥.")
    debates.run_later(session.answer_reply, req.message)
    return session


@app.delete("/debates/{debate_id}", status_code=204)
def end_debate(debate_id: str):
    """그만하기: 토론을 지워요."""
    debates.remove(debate_id)
