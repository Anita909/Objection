"""환경 변수 설정. 프로젝트 루트의 .env 파일을 읽어요."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_DIR / ".env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    gemini_api_key: str = ""
    google_api_key: str = ""          # GOOGLE_API_KEY로 넣은 경우도 받아요
    gemini_model: str = "gemini-2.5-flash"
    ai_provider: str = ""             # 비워 두면 키에 따라 자동 선택 (openai / gemini)
    claim_budget_usd: float = 0.15    # 주장 하나에 쓸 최대 금액. 넘으면 더 찾지 않고 정리해요
    session_budget_usd: float = 1.00  # 서버를 켜 둔 동안 쓸 최대 금액. 넘으면 멈춰요
    reply_research: bool = True       # 재주장마다 새 자료를 찾을지. false면 더 빠르고 싸요
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/objection"
    frontend_origin: str = "http://localhost:3000"

    @property
    def resolved_gemini_key(self) -> str:
        return self.gemini_api_key or self.google_api_key

    @property
    def active_provider(self) -> str | None:
        p = self.ai_provider.strip().lower()
        if p == "openai":
            return "openai"
        if p in ("gemini", "google"):
            return "gemini"
        if self.openai_api_key:
            return "openai"
        if self.resolved_gemini_key:
            return "gemini"
        return None


settings = Settings()
