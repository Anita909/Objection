# Objection! (이의있음)

사용자의 주장을 AI Agent가 분석하고, 반대 논거와 근거를 수집해 논리적 타당성을 검증하는 AI 반대의견 생성기.

- Frontend: Next.js (TypeScript, Tailwind CSS)
- Backend: FastAPI + LangGraph
- LLM / 검색: OpenAI API (Web Search)
- DB: PostgreSQL (SQLAlchemy)

## 폴더 구조

```
Objection/
├─ frontend/                 Next.js
│  └─ src/
│     ├─ app/
│     │  ├─ page.tsx         메인 (Main / Dashboard)
│     │  ├─ input/           주장 입력 (Input)
│     │  ├─ analysis/        분석 결과 (Analysis)
│     │  └─ debate/          토론 (Debate)
│     └─ lib/api.ts          백엔드 호출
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

Node.js 20 이상, Python 3.11 이상, PostgreSQL, Git

```bash
node -v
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

# 3) 프론트엔드
cd ../frontend
npm install
```

## 실행

터미널 두 개를 열어요.

```bash
# 터미널 1: 백엔드 (http://localhost:8000, API 문서는 /docs)
cd backend
source .venv/bin/activate     # Windows: .venv\Scripts\activate
uvicorn main:app --reload --port 8000

# 터미널 2: 프론트엔드 (http://localhost:3000)
cd frontend
npm run dev
```

브라우저에서 http://localhost:3000 을 열면 메인 화면 아래에 "백엔드 상태: 연결됨"이 보여요.
"새 분석 시작"에서 주장을 입력하고 분석 시작을 누르면 백엔드의 임시 결과가 분석 결과 화면에 나와요.

## 연결 확인

```bash
curl http://localhost:8000/health        # {"status":"ok"}
curl http://localhost:8000/health/db     # {"database":"ok"} 이면 PostgreSQL 연결 성공
cd backend && python scripts/check_openai.py   # OpenAI 키 테스트
```

PostgreSQL에 `objection` 데이터베이스가 없다면 먼저 만들어 주세요: `createdb objection`

OpenAI 모델 이름은 `.env`의 `OPENAI_MODEL`로 바꿀 수 있어요.
