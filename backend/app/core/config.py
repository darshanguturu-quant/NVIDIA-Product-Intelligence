from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    catalog_path: Path = PROJECT_ROOT / "data" / "nvidia_product_catalog.xlsx"
    datasheet_dir: Path = PROJECT_ROOT / "datasheets"
    llm_provider: str = "groq"
    nim_api_key: SecretStr | None = None
    nim_base_url: str = "https://integrate.api.nvidia.com/v1"
    nim_model: str = ""
    groq_api_key: SecretStr | None = None
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_s: float = 25.0
    groq_max_attempts: int = 3

    embeddings: str = "auto"          # auto | off (local model only; never downloaded at request time)
    auth_mode: str = "open"           # open: anonymous visitors see the default organization; required: sign-in only
    signup_enabled: bool = True       # self-service customer accounts; ignored (off) when auth_mode is required
    app_data_dir: Path = PROJECT_ROOT / "data" / "tenants"   # database and per-organization files (git-ignored)
    session_secret: SecretStr | None = None                  # generated into app_data_dir when unset
    session_ttl_hours: int = 12
    cookie_secure: bool = False                              # set true behind HTTPS
    analytics_enabled: bool = True
    analytics_store_questions: bool = True    # question text may contain customer information
    analytics_retention_days: int = 90
    default_org: str = "nvidia"
    default_org_name: str = "NVIDIA Marketplace"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    def resolved(self, p: Path) -> Path:
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def catalog_file(self) -> Path:
        return self.resolved(self.catalog_path)

    @property
    def datasheet_folder(self) -> Path:
        return self.resolved(self.datasheet_dir)

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
