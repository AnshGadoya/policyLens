"""Application settings loaded from environment variables or .env."""

from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration for PolicyLens backend."""

    gemini_api_key: str = ""
    database_url: str = ""

    embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 768
    generation_model: str = "gemini-3.5-flash-lite"

    # Optional Cloudflare Workers AI fallback (embeddings + Llama generation)
    cloudflare_account_id: str = ""
    cloudflare_api_token: str = ""
    cloudflare_embedding_model: str = "@cf/baai/bge-base-en-v1.5"
    cloudflare_generation_model: str = "@cf/meta/llama-3.1-8b-instruct-fast"

    # Optional Groq fallback for fast Llama generation
    groq_api_key: str = ""
    groq_generation_model: str = "llama-3.3-70b-versatile"

    chunk_size: int = 1800
    chunk_overlap: int = 200
    top_k: int = 5

    cors_origins: List[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
