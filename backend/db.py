"""Database and Gemini client helpers."""

from contextlib import contextmanager
from typing import Iterator

import psycopg
from google import genai
from pgvector.psycopg import register_vector

from config import get_settings


def get_genai_client() -> genai.Client:
    """Return a configured Google GenAI client."""
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add it to backend/.env before calling Gemini."
        )
    return genai.Client(api_key=settings.gemini_api_key)


@contextmanager
def get_db_connection() -> Iterator[psycopg.Connection]:
    """Yield a Postgres connection with pgvector type adapters registered."""
    settings = get_settings()
    if not settings.database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Add your Supabase/Postgres URL to backend/.env."
        )
    with psycopg.connect(settings.database_url) as conn:
        register_vector(conn)
        yield conn
