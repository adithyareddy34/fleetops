"""FleetOps AI Service - Configuration and Settings"""

from typing import Literal
from pydantic import Field, ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    # Server settings
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "info"

    # PostgreSQL Connection String (must use postgresql+asyncpg://)
    DATABASE_URL: str = Field(
        default="postgresql+asyncpg://fleetops_user:fleetops_pass@localhost:5439/fleetops_db"
    )
    TEST_DATABASE_URL: str = Field(
        default="postgresql+asyncpg://fleetops_user:fleetops_pass@localhost:5439/fleetops_test_db"
    )

    # Inter-Service Authentication
    INTERNAL_SERVICE_KEY: str = Field(
        description="Shared secret key required on all incoming API requests from Fastify",
    )

    # Provider Options
    EMBEDDING_PROVIDER: Literal["mock", "gemini"] = "mock"
    LLM_PROVIDER: Literal["mock", "gemini"] = "mock"

    # Gemini Configuration (Google AI Studio / Gemini Developer API or Vertex AI)
    GEMINI_API_KEY: str = Field(default="", description="Developer-owned Gemini API key")
    GEMINI_EMBEDDING_MODEL: str = Field(
        default="gemini-embedding-001",
        description="Gemini Developer API model (gemini-embedding-001) or Vertex AI (text-embedding-005)",
    )
    GEMINI_LLM_MODEL: str = "gemini-1.5-flash"

    # RAG Tuning Parameters
    EMBEDDING_DIMENSION: int = 768
    CHUNK_SIZE: int = 600
    CHUNK_OVERLAP: int = 100
    SIMILARITY_THRESHOLD: float = 0.20
    TOP_K_CHUNKS: int = 4

    # Tenant Rate Limiting
    RATE_LIMIT_PER_MINUTE: int = 60

    @field_validator("INTERNAL_SERVICE_KEY")
    @classmethod
    def require_internal_service_key(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Set INTERNAL_SERVICE_KEY to a non-empty value")
        return value

    @field_validator("GEMINI_API_KEY")
    @classmethod
    def require_production_gemini_key(cls, value: str, info: ValidationInfo) -> str:
        providers = (info.data.get("EMBEDDING_PROVIDER"), info.data.get("LLM_PROVIDER"))
        if info.data.get("ENVIRONMENT") == "production" and "gemini" in providers and not value.strip():
            raise ValueError("Set GEMINI_API_KEY when a production provider uses Gemini")
        return value


settings = Settings()
