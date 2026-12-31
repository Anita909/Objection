# 이의있음 (Objection!)

`backend/`(토론 서버)와 `frontend/`(고양이 화면)로 구성된 프로젝트예요.

## 내 Mac에서 켜기

**준비물**: Python 3.10 이상, [Node.js](https://nodejs.org) 20.9 이상, 저장소 맨 위 `.env`에 적은 `OPENAI_API_KEY` 또는 `GEMINI_API_KEY` (Google AI Studio)

> `.env`에 넣은 키에 따라 OpenAI / Gemini가 자동으로 선택돼요. 둘 다 넣어 두면 기본은 OpenAI이고, `AI_PROVIDER=gemini`로 바꿀 수 있어요.

```bash
bash start.sh
```

서버와 화면이 함께 켜지고 브라우저에 <http://localhost:3000>이 열려요. 처음에는 설치하느라 몇 분 걸려요. 끌 때는 `Control + C`를 한 번 눌러요. 비용은 이 터미널에만 나와요.

## 웹 주소로 배포하기 (Render, 무료)

1. <https://render.com/deploy?repo=https://github.com/Anita909/Objection> 을 열고 GitHub 계정으로 로그인해요.
2. `OPENAI_API_KEY` 칸에 키를 붙여 넣고 배포 버튼을 눌러요. 키는 Render에만 저장되고 GitHub에는 올라가지 않아요.
3. 둘 다 `Live`/`Deployed`가 되면 `objection-cat`의 주소가 앱 주소예요. (`objection-cat-api`는 서버 주소예요)

- 서버는 15분 동안 아무도 안 쓰면 잠들고, 다시 깨는 데 1분쯤 걸려요. 그때 진행 중이던 토론은 사라져요.
- 주소를 아는 누구나 내 키로 비용을 쓰게 되니, OpenAI에서 자동 충전을 끄고 지출 한도를 꼭 걸어 두세요. 서버의 `SESSION_BUDGET_USD`는 서버가 다시 켜질 때마다 0부터 세요.
- 설정은 `render.yaml`에 있어요.

## 폴더 구조

- `backend/` — FastAPI 기반 토론 서버 및 에이전트 파이프라인 (자세한 내용은 [`backend/README.md`](backend/README.md))
- `frontend/` — Next.js 기반 고양이 채팅 화면
- `start.sh` — 서버와 화면을 한 번에 켜는 스크립트
- `render.yaml` — Render 배포 설정
