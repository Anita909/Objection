# 이의있음 결합본

`backend/`(토론 서버)와 `frontend/`(고양이 화면)를 복사해 와서 하나로 연결한 폴더예요. 두 코드를 연결하는 작업은 앞으로 여기에서만 하고, 저장소 맨 위의 `backend/`와 `frontend/`는 건드리지 않아요.

## 내 Mac에서 켜기

**준비물**: Python 3.10 이상, [Node.js](https://nodejs.org) 20.9 이상, 저장소 맨 위 `.env`에 적은 OpenAI 키 (이미 쓰던 `.env`를 그대로 읽어요)

```bash
cd ~/Objection
git pull
bash integration/start.sh
```

서버와 화면이 함께 켜지고 브라우저에 <http://localhost:3000>이 열려요. 처음에는 설치하느라 몇 분 걸려요. 끌 때는 `Control + C`를 한 번 눌러요. 비용은 이 터미널에만 나와요.

## 원본에서 바꾼 것

복사해 온 시점: 커밋 `f81ced1`

| 파일 | 바꾼 점 |
| --- | --- |
| `backend/config.py` | `.env`를 저장소 맨 위에서 찾고, `integration/.env`가 있으면 그 값을 먼저 써요 |
| `frontend/next.config.ts` | 화면 구석의 개발 표시와 안내 파일 자동 생성을 껐어요 |
| `frontend/src/app/api.ts` | 새 파일. 서버와 주고받는 코드가 모두 여기 있어요 |
| `frontend/src/app/dialogue.tsx` | 반론을 하나씩 넘기는 대신 주고받은 말을 말풍선으로 쌓고, 말풍선마다 근거보기를 붙여요 |
| `frontend/src/app/page.tsx` | `/analyze` 대신 `/debates`로 토론하고, 진행 문구에 맞춰 고양이 자세를 바꿔요. 토론 중에는 방 높이를 고정해요. 첫 화면의 고양이는 자고 있다가 건드리면 깨고, 말을 보내면 채팅창이 올라와요 |
| `frontend/src/app/past.tsx` | 새 파일. 지난 토론을 이 브라우저에만 저장하고, 목록과 내용을 보여 줘요 |
| `frontend/src/app/settings.tsx` | 새 파일. 방의 시간을 고르고 지난 토론을 모두 지워요 |
| `frontend/src/app/globals.css` | 말풍선 모양과 보조 글자 색을 더했어요 |
| `frontend/src/app/layout.tsx`, `fonts/` | 글꼴을 픽셀 글꼴 하나(마루미냐 한글을 줄인 것)로 바꾸고, 설정에서 고른 시간을 읽어요 |

나머지 파일은 원본과 같아요. `http://localhost:8000`의 개구리 시연 화면도 그대로 열려요.

## 원본이 바뀌면

맨 위 `backend/`나 `frontend/`가 바뀌어도 여기에는 저절로 들어오지 않아요. 바뀐 파일을 복사해 오되, 위 표의 파일은 덮어쓰지 말고 바뀐 부분만 옮겨 주세요.
