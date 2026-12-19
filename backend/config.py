"""환경 변수 설정. 프로젝트 루트의 .env 파일을 읽어요."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_DIR / ".env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-5.4-mini"
    search_api_key: str = ""
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/objection"
    frontend_origin: str = "http://localhost:3000"


settings = Settings()
