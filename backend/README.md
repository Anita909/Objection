# 이의있음 백엔드

주장을 받아 에이전트로 반박하고, 결과를 화면에 돌려주는 서버예요. 프론트엔드가 없어도 볼 수 있게 개구리 시연 화면이 들어 있어요.

## 내 Mac에서 켜기

**준비물**: Python 3.10 이상, OpenAI API 키. 터미널에서 `python3 --version`을 쳐서 3.10보다 낮으면 [python.org](https://www.python.org/downloads/)에서 새로 설치해 주세요.

처음 한 번만 (터미널에 한 줄씩):

```bash
git clone https://github.com/Anita909/Objection.git
cd Objection/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example ../.env
open -e ../.env
```

마지막 줄에서 메모장이 열리면 `OPENAI_API_KEY=` 바로 뒤에 키를 붙여 넣고 저장해요. 따옴표나 띄어쓰기는 넣지 않아요. `.env`는 GitHub에 올라가지 않아요.

키가 되는지 확인하고 서버를 켜요:

```bash
python scripts/check_openai.py
uvicorn main:app
```

브라우저에서 <http://localhost:8000> 을 열면 개구리가 나와요. 끌 때는 터미널에서 `Control + C`를 눌러요.

다음부터는 `Objection/backend` 폴더에서 이 두 줄이면 돼요:

```bash
source .venv/bin/activate
uvicorn main:app
```

## 비용 확인 (개발자만)

답변이 하나 끝날 때마다 **서버를 켠 터미널에만** 이런 줄이 나와요. 화면과 API 응답에는 나가지 않아요.

```
[개발자용] 첫 답변 (56c597): AI 호출 n번 · 웹 검색 m번 · $0.0xx (약 00원) · 서버 켠 뒤 합계 ...
```

서버를 켜 둔 동안 합계 $1.00를 넘으면 멈춰요. 테스트를 많이 하는 날에는 `.env`의 `SESSION_BUDGET_USD`를 늘리거나 서버를 다시 켜면 돼요.

## 파일마다 하는 일

| 파일 | 하는 일 |
| --- | --- |
| `main.py` | 요청을 받는 문. 주소마다 무엇을 할지 정해요 |
| `schemas.py` | 주고받는 데이터의 모양. 여기 없는 칸은 밖으로 나가지 않아요 |
| `debates.py` | 토론마다 대화와 진행 상황을 기억하고 에이전트를 돌려요 |
| `config.py` | `.env`의 키와 설정을 읽어요 |
| `agents/graph.py` | 에이전트 단계의 순서. 근거가 약하면 되돌아가는 길도 여기 있어요 |
| `agents/claim_analyzer.py` | 1. 주장을 전제와 핵심 질문으로 나눠요 |
| `agents/scout.py` | 2. 반론을 만들기 전에 자료부터 넓게 찾아요 |
| `agents/counterargument.py` | 3. 찾은 자료를 보고 반론 3개를 만들어요 |
| `agents/research.py` | 4. 자료가 부족한 반론만 더 찾아요 |
| `agents/logic_checker.py` | 5. 자료가 반론을 정말 뒷받침하는지 따져요 |
| `agents/retry.py` | 약한 반론은 검색어를 바꾸고, 방향이 틀린 반론은 새로 만들어요 |
| `agents/report.py` | 6. 짧은 답과 더보기 내용으로 정리해요. 근거 수와 글자 수도 여기서 정해요 |
| `agents/debate.py` | 재주장에 다시 반박해요 |
| `agents/prompts.py` | AI에게 주는 지시문. 말투는 `PARTNER_STYLE`에 있어요 |
| `agents/sources.py` | 출처 주소를 직접 열어 진짜인지 확인해요 |
| `agents/text_tools.py` | 냥체 말투와 숫자를 코드로 다듬고 확인해요 |
| `agents/llm.py` | AI를 부르고 비용을 세요. AI를 바꿀 때 고치는 곳이에요 |
| `agents/progress.py` | 진행 문구를 화면용과 개발자용으로 나눠 보내요 |
| `static/` | 시연 화면과 개구리 GIF |
| `scripts/make_frog.py` | 개구리 GIF를 만드는 도트 원본 |
| `tests/` | 가짜 AI로 서버 전체를 점검해요 (무료) |

테스트: `python -m unittest discover tests`

## API

서버를 켜고 <http://localhost:8000/docs> 를 열면 직접 눌러 볼 수 있어요.

| 요청 | 하는 일 |
| --- | --- |
| `POST /debates` `{"claim": "..."}` | 토론 시작. 바로 `id`를 돌려줘요 |
| `GET /debates/{id}` | 지금 상태. `status`가 `working`인 동안 1초마다 물어보면 돼요 |
| `POST /debates/{id}/replies` `{"message": "..."}` | 재주장 보내기 |
| `DELETE /debates/{id}` | 그만하기 |
| `POST /analyze` `{"claim": "..."}` | 진행 상황 없이 첫 답변만 한 번에 받기 |

`GET /debates/{id}`의 응답 모양:

```json
{
  "id": "…", "claim": "퇴사할까?", "status": "ready",
  "events": [{ "step": "scout", "message": "자료부터 넓게 찾아볼게요" }],
  "messages": [
    { "role": "user", "text": "퇴사할까?", "details": [] },
    {
      "role": "frog",
      "text": "짧은 의견\n\n근거 하나, …\n\n근거 둘, …\n\n질문",
      "details": [
        { "counter_id": "C1", "title": "근거 하나. …", "text": "자세한 설명",
          "sources": [{ "title": "…", "publisher": "…", "url": "…", "check": "확인됨" }] }
      ]
    }
  ],
  "counterarguments": [
    { "id": "C1", "title": "…", "description": "한두 줄 근거", "detail": "자세한 설명", "strength": "보통" }
  ],
  "error": null
}
```

- 처음에는 `text`만 보여 주고, `details`는 **더보기**를 눌렀을 때 보여 주면 돼요.
- `POST /analyze`는 `reply`(짧은 답), `counterarguments`, `details`를 한 번에 돌려줘요.

실패하면 `status`가 `error`가 되고 `error`에 `{"error": "daily_limit", "message": "…"}`처럼 담겨요. `step`에 따라 개구리 표정을 바꾸는 표는 `static/app.js`의 `FACE`에 있어요.

토론은 서버 메모리에만 있어서 서버를 끄면 사라져요.
