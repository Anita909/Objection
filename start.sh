#!/bin/bash
# 서버(backend)와 고양이 화면(frontend)을 함께 켜요. 끌 때는 Control + C를 한 번 눌러요.
# 처음 켤 때는 필요한 것을 설치하느라 몇 분 걸려요.
cd "$(dirname "$0")" || exit 1

stop_with() { echo; echo "❌ $1"; exit 1; }

# 1. 필요한 것이 있는지 확인
command -v python3 >/dev/null || stop_with "Python이 없어요. https://www.python.org/downloads/ 에서 설치해 주세요."
python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' || stop_with "Python 3.10 이상이 필요해요. https://www.python.org/downloads/ 에서 새로 설치해 주세요."
command -v node >/dev/null || stop_with "Node.js가 없어요. https://nodejs.org 에서 LTS 버전을 설치하고, 터미널을 새로 열어 다시 실행해 주세요."
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 9) ? 0 : 1)' \
  || stop_with "Node.js 20.9 이상이 필요해요. https://nodejs.org 에서 LTS 버전을 새로 설치해 주세요."
grep -Eq '^(OPENAI_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY)=.+' .env 2>/dev/null \
  || stop_with "API 키를 못 찾았어요. 저장소 맨 위의 .env 파일에 OPENAI_API_KEY 또는 GEMINI_API_KEY를 적어 주세요."
for port in 8000 3000; do
  python3 -c "import socket, sys; s = socket.socket(); s.settimeout(1); sys.exit(s.connect_ex(('127.0.0.1', $port)) == 0)" \
    || stop_with "$port번 자리를 다른 프로그램이 쓰고 있어요. 전에 켜 둔 서버 터미널에서 Control + C를 누르고 다시 실행해 주세요."
done

# 2. 처음이거나 설치 목록이 바뀌었을 때만 설치
if ! cmp -s backend/requirements.txt backend/.venv/installed.txt; then
  echo "📦 서버에 필요한 것을 설치해요..."
  python3 -m venv backend/.venv && backend/.venv/bin/python -m pip install -q -r backend/requirements.txt \
    || stop_with "서버 설치에 실패했어요. 위에 나온 글을 복사해서 알려 주세요."
  cp backend/requirements.txt backend/.venv/installed.txt
fi
if ! cmp -s frontend/package-lock.json frontend/node_modules/installed.json; then
  echo "📦 고양이 화면에 필요한 것을 설치해요..."
  (cd frontend && npm ci --no-audit --no-fund) || stop_with "화면 설치에 실패했어요. 위에 나온 글을 복사해서 알려 주세요."
  cp frontend/package-lock.json frontend/node_modules/installed.json
fi

# 3. 둘을 켜고, 하나라도 꺼지면 같이 꺼요
trap 'trap - EXIT; kill $server $screen 2>/dev/null; wait' EXIT
trap 'exit 0' INT TERM
(cd backend && exec .venv/bin/python -m uvicorn main:app --port 8000) & server=$!
(cd frontend && exec node node_modules/next/dist/bin/next dev -p 3000) & screen=$!

opened=""
while kill -0 $server 2>/dev/null && kill -0 $screen 2>/dev/null; do
  if [ -z "$opened" ] && curl -sf -o /dev/null http://localhost:8000/health && curl -sf -o /dev/null http://localhost:3000; then
    opened=1
    echo; echo "🐈‍⬛ 준비됐어요! 브라우저에서 http://localhost:3000 을 열어 주세요. (끄기: Control + C)"; echo
    command -v open >/dev/null && open http://localhost:3000
  fi
  sleep 1
done
stop_with "서버나 화면이 꺼졌어요. 위에 나온 글을 복사해서 알려 주세요."
