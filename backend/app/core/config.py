"""Application configuration.

Every secret (signing key, admin password, database URL) is read from the
environment or from a local ``.env`` file. Nothing sensitive is hard-coded.
"""

from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        # backend/.env is preferred; a repository-root .env also works.
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "IDENTRIX"
    environment: str = Field(default="development", description="development | production")

    # --- Required secrets (no defaults on purpose) -------------------------
    database_url: str = Field(
        ...,
        description="SQLAlchemy URL, e.g. postgresql+psycopg://user:pass@localhost:5432/identrix",
    )
    identrix_secret_key: str = Field(
        ...,
        min_length=32,
        description="Master key used to derive the HMAC keys that sign credentials and sessions.",
    )
    admin_username: str = Field(default="admin", min_length=3, max_length=64)
    admin_password: str = Field(..., min_length=8, description="Dashboard administrator password.")

    # --- Behaviour ----------------------------------------------------------
    admin_session_minutes: int = Field(default=480, ge=5, le=1440)
    cors_origins: str = Field(default="http://localhost:3000")
    demo_mode: bool = Field(
        default=True,
        description="Enables demo scenarios, simulation overrides, tamper simulation and reset.",
    )
    seed_on_startup: bool = Field(
        default=True, description="Populate demonstration data when the database is empty."
    )
    business_timezone: str = Field(
        default="UTC", description="IANA time zone used to judge an agent's usual working hours."
    )

    @field_validator("identrix_secret_key")
    @classmethod
    def _reject_placeholder_key(cls, value: str) -> str:
        if "change-me" in value.lower() or "replace" in value.lower():
            raise ValueError(
                "IDENTRIX_SECRET_KEY still contains the placeholder text. "
                "Generate a real key with: python -m app.core.keygen"
            )
        return value

    @field_validator("admin_password")
    @classmethod
    def _reject_placeholder_password(cls, value: str) -> str:
        if "<" in value or "choose-a-strong" in value.lower():
            raise ValueError("ADMIN_PASSWORD still contains the placeholder text from .env.example.")
        return value

    @field_validator("business_timezone")
    @classmethod
    def _valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:  # pragma: no cover - configuration error
            raise ValueError(f"Unknown time zone: {value}") from exc
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.business_timezone)


@lru_cache
def get_settings() -> Settings:
    """Return the cached settings object (read once per process)."""
    return Settings()  # type: ignore[call-arg]
