"""환경 변수 설정. 프로젝트 루트의 .env 파일을 읽어요."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_DIR / ".env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    claim_budget_usd: float = 0.15    # 주장 하나에 쓸 최대 금액. 넘으면 더 찾지 않고 정리해요
    session_budget_usd: float = 1.00  # 서버를 켜 둔 동안 쓸 최대 금액. 넘으면 멈춰요
    reply_research: bool = True       # 재주장마다 새 자료를 찾을지. false면 더 빠르고 싸요
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/objection"
    frontend_origin: str = "http://localhost:3000"


settings = Settings()
