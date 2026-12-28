"""OpenAI API 키 테스트: backend 폴더에서 `python scripts/check_openai.py` 실행."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from openai import OpenAI  # noqa: E402

from config import settings  # noqa: E402

if not settings.openai_api_key:
    sys.exit("OPENAI_API_KEY가 .env에 없어요.")

client = OpenAI(api_key=settings.openai_api_key)
resp = client.responses.create(model=settings.openai_model, input="한 단어로 대답해: 안녕?")
print("OpenAI 연결 성공:", resp.output_text)
