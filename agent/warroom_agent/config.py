from functools import lru_cache

from pydantic import Field, field_validator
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
    gateway_url: str = Field(default="http://gateway:8000")
    orders_url: str = Field(default="http://orders:8000")
    inventory_url: str = Field(default="http://inventory:8000")
    payments_url: str = Field(default="http://payments:8000")
    repo_path: str = Field(default=".")

    groq_api_key: str = Field(default="")
    openai_api_key: str = Field(default="")
    google_api_key: str = Field(default="")
    llm_provider_order: str = Field(default="groq,gemini,openai")
    llm_model_groq: str = Field(default="qwen/qwen3.8-27b")
    llm_model_groq_reasoning: str = Field(default="openai/gpt-oss-120b")
    llm_model_google: str = Field(default="gemini-3.5-flash-lite")
    llm_model_google_reasoning: str = Field(default="gemini-3.5-flash-lite")
    llm_model_openai: str = Field(default="gpt-4o-mini")
    llm_model_openai_reasoning: str = Field(default="gpt-4o-mini")

    langsmith_tracing: bool = Field(default=False)
    langsmith_api_key: str = Field(default="")
    langsmith_project: str = Field(default="incident-war-room")

    pinecone_api_key: str = Field(default="")
    pinecone_index: str = Field(default="warroom-knowledge")

    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000"
    )
    agent_api_key: str = Field(default="")
    tool_timeout_seconds: float = Field(default=5.0, ge=1.0, le=30.0)

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_db_url(cls, value: str) -> str:
        if isinstance(value, str) and value.startswith("postgres://"):
            return "postgresql://" + value[len("postgres://") :]
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
