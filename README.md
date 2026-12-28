# 이의있음 (Objection!)

`backend/`(토론 서버)와 `frontend/`(고양이 화면)로 구성된 프로젝트예요.

## 내 Mac에서 켜기

**준비물**: Python 3.10 이상, [Node.js](https://nodejs.org) 20.9 이상, 저장소 맨 위 `.env`에 적은 `OPENAI_API_KEY` 또는 `GEMINI_API_KEY` (Google AI Studio)

> `.env`에 넣은 키에 따라 OpenAI / Gemini가 자동으로 선택돼요. 둘 다 넣어 두면 기본은 OpenAI이고, `AI_PROVIDER=gemini`로 바꿀 수 있어요.

```bash
bash start.sh
```

서버와 화면이 함께 켜지고 브라우저에 <http://localhost:3000>이 열려요. 처음에는 설치하느라 몇 분 걸려요. 끌 때는 `Control + C`를 한 번 눌러요. 비용은 이 터미널에만 나와요.

## 폴더 구조

- `backend/` — FastAPI 기반 토론 서버 및 에이전트 파이프라인 (자세한 내용은 [`backend/README.md`](backend/README.md))
- `frontend/` — Next.js 기반 고양이 채팅 화면
- `start.sh` — 서버와 화면을 한 번에 켜는 스크립트
