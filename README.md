# Objection! (이의있음)

사용자의 주장을 AI Agent가 분석하고, 반대 논거와 근거를 수집해 논리적 타당성을 검증하는 AI 반대의견 생성기.

- Frontend: Next.js (TypeScript, Tailwind CSS) 예정, 아직 코드 없음
- Backend: FastAPI + LangGraph
- LLM / 검색: OpenAI API (Web Search)
- DB: PostgreSQL (SQLAlchemy)

## 폴더 구조

```
Objection/
├─ frontend/                 프론트엔드 자리 (지금은 .gitignore만 있음)
├─ backend/                  FastAPI
│  ├─ main.py                /health, /health/db, /analyze
│  ├─ config.py              .env 읽기
│  ├─ schemas.py             요청·응답 구조 (Pydantic)
│  ├─ agents/                LangGraph 워크플로
│  │  ├─ graph.py            노드 연결
│  │  ├─ claim_analyzer.py
│  │  ├─ counterargument.py
│  │  ├─ research.py
│  │  └─ logic_checker.py
│  ├─ db/database.py         PostgreSQL 연결
│  └─ scripts/check_openai.py  OpenAI 키 테스트
├─ .env.example
└─ README.md
```

Agent 흐름: `주장 입력 → Claim Analyzer → Counterargument → Research → Logic Checker → 결과`
지금은 각 노드가 임시 값을 돌려줘요. 각 파일의 `TODO` 자리에 실제 로직을 채우면 돼요.

## 준비물

Python 3.11 이상, PostgreSQL, Git

```bash
python --version
psql --version
git --version
```

## 처음 한 번 설정

```bash
# 1) 환경 변수
cp .env.example .env          # Windows: copy .env.example .env
# .env 를 열어 OPENAI_API_KEY 등을 채워요

# 2) 백엔드
cd backend
python -m venv .venv
source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## 실행

```bash
# 백엔드 (http://localhost:8000, API 문서는 /docs)
cd backend
source .venv/bin/activate     # Windows: .venv\Scripts\activate
uvicorn main:app --reload --port 8000
```

## 프론트엔드 시작하기

`frontend/`는 프론트엔드 담당이 채울 자리예요. 저장소 맨 위 폴더에서 아래 명령을 실행하면 그 안에 새 Next.js 프로젝트가 만들어져요 (Node.js 필요).

```bash
npx create-next-app@latest frontend
```

백엔드와는 이렇게 연결해요.

- 분석 요청: `POST http://localhost:8000/analyze`, 본문은 `{"claim": "주장"}`
- 요청·응답 구조: `backend/schemas.py` 또는 백엔드를 켠 뒤 http://localhost:8000/docs
- 백엔드는 `.env`의 `FRONTEND_ORIGIN`(기본값 `http://localhost:3000`)에서 오는 브라우저 요청만 허용해요. 프론트 주소가 다르면 이 값을 바꿔 주세요.

## 연결 확인

```bash
curl http://localhost:8000/health        # {"status":"ok"}
curl http://localhost:8000/health/db     # {"database":"ok"} 이면 PostgreSQL 연결 성공
cd backend && python scripts/check_openai.py   # OpenAI 키 테스트
```

PostgreSQL에 `objection` 데이터베이스가 없다면 먼저 만들어 주세요: `createdb objection`

OpenAI 모델 이름은 `.env`의 `OPENAI_MODEL`로 바꿀 수 있어요.
