from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated runtime configuration for the War Room agent service."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    warroom_env: str = Field(default="local")
    database_url: str = Field(
        default="postgresql://warroom:change_me@postgres:5432/warroom"
    )
    prometheus_url: str = Field(default="http://prometheus:9090")
    loki_url: str = Field(default="http://loki:3100")
    jaeger_url: str = Field(default="http://jaeger:16686")
    repo_path: str = Field(default=".")

    openai_api_key: str = Field(default="")
    google_api_key: str = Field(default="")
    llm_model_openai: str = Field(default="gpt-4o-mini")
    llm_model_google: str = Field(default="gemini-2.0-flash")

    langsmith_tracing: bool = Field(default=False)
    langsmith_api_key: str = Field(default="")
    langsmith_project: str = Field(default="incident-war-room")

    pinecone_api_key: str = Field(default="")
    pinecone_index: str = Field(default="warroom-knowledge")

    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000"
    )
    tool_timeout_seconds: float = Field(default=5.0, ge=1.0, le=30.0)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
