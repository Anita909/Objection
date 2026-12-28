"""AI API 키 테스트: backend 폴더에서 `python scripts/check_ai.py` 실행."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from agents.llm import AgentError, generate  # noqa: E402
from config import settings  # noqa: E402

provider = settings.active_provider
if provider is None:
    sys.exit("OPENAI_API_KEY 또는 GEMINI_API_KEY가 .env에 없어요.")

model = settings.gemini_model if provider == "gemini" else settings.openai_model
try:
    resp = generate("한 단어로 대답해: 안녕?")
except AgentError as e:
    sys.exit(f"{provider} ({model}) 연결 실패: {e}")

print(f"{resp.provider} ({model}) 연결 성공:", resp.text)
