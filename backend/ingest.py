"""PDF text extraction, chunking, and Gemini embedding ingestion."""

import logging
import re
import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import fitz  # PyMuPDF
import httpx
from google.genai import errors, types

from config import get_settings
from db import get_db_connection, get_genai_client

logger = logging.getLogger(__name__)


@dataclass
class TextChunk:
    """A single chunk of policy text paired with its source page number."""

    page_number: int
    chunk_index: int
    content: str


def _normalize_whitespace(text: str) -> str:
    """Collapse excessive whitespace while keeping readable spacing."""
    return re.sub(r"\s+", " ", text).strip()


def _ocr_page_with_gemini(page: fitz.Page) -> str:
    """Extract text from a scanned/image-only PDF page using Gemini Vision."""
    settings = get_settings()
    if not settings.gemini_api_key:
        return ""
    try:
        client = get_genai_client()
        pixmap = page.get_pixmap(dpi=150)
        img_bytes = pixmap.tobytes("png")
        response = client.models.generate_content(
            model=settings.generation_model,
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type="image/png"),
                "Extract all readable text from this policy document page verbatim. Return plain text only.",
            ],
        )
        return _normalize_whitespace(response.text or "")
    except Exception as exc:
        logger.warning("Gemini Vision OCR failed for scanned page: %s", exc)
        return ""


def extract_pages(pdf_bytes: bytes) -> Tuple[int, List[Tuple[int, str]]]:
    """Extract (1-based page_number, text) pairs from a PDF, using Vision OCR for scanned pages."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        page_count = len(doc)
        pages: List[Tuple[int, str]] = []
        ocr_pages_used = 0
        for idx in range(page_count):
            raw_text = doc[idx].get_text("text")
            cleaned = _normalize_whitespace(raw_text)
            if not cleaned and ocr_pages_used < 20:
                cleaned = _ocr_page_with_gemini(doc[idx])
                ocr_pages_used += 1
            if cleaned:
                pages.append((idx + 1, cleaned))
        if not pages:
            raise ValueError(
                "No extractable text found in this PDF. "
                "If this is a scanned PDF, please ensure GEMINI_API_KEY is configured for OCR."
            )
        return page_count, pages
    finally:
        doc.close()


def chunk_text(text: str, chunk_size: int, overlap: int) -> List[str]:
    """Split text into overlapping chunks, preferring word boundaries."""
    if len(text) <= chunk_size:
        return [text]

    chunks: List[str] = []
    start = 0
    step_floor = max(1, chunk_size - overlap)

    while start < len(text):
        end = min(start + chunk_size, len(text))
        if end < len(text):
            # Walk back to the nearest space so we don't slice a word in half.
            space_idx = text.rfind(" ", start + step_floor // 2, end)
            if space_idx > start:
                end = space_idx

        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= len(text):
            break
        start = max(start + 1, end - overlap)

    return chunks


def build_chunks(pages: List[Tuple[int, str]], chunk_size: int, overlap: int) -> List[TextChunk]:
    """Convert extracted pages into indexed TextChunk objects."""
    all_chunks: List[TextChunk] = []
    running_index = 0
    for page_num, page_text in pages:
        for piece in chunk_text(page_text, chunk_size, overlap):
            all_chunks.append(
                TextChunk(
                    page_number=page_num,
                    chunk_index=running_index,
                    content=piece,
                )
            )
            running_index += 1
    return all_chunks


def _embed_with_gemini(texts: List[str], task_type: str = "RETRIEVAL_DOCUMENT") -> List[List[float]]:
    """Generate embeddings using Gemini (gemini-embedding-001) with Free Tier pacing."""
    settings = get_settings()
    client = get_genai_client()
    vectors: List[List[float]] = []

    batch_size = 25
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]

        for attempt in range(4):
            try:
                response = client.models.embed_content(
                    model=settings.embedding_model,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task_type,
                        output_dimensionality=settings.embedding_dimensions,
                    ),
                )
                for emb in response.embeddings:
                    vectors.append(list(emb.values))
                break
            except errors.ClientError as exc:
                if exc.code == 429 and attempt < 3:
                    wait_seconds = 20 * (attempt + 1)
                    time.sleep(wait_seconds)
                    continue
                raise

        if i + batch_size < len(texts):
            time.sleep(1.5)

    return vectors


def _embed_with_cloudflare(texts: List[str]) -> List[List[float]]:
    """Generate 768-dim embeddings via Cloudflare Workers AI (@cf/baai/bge-base-en-v1.5)."""
    settings = get_settings()
    if not settings.cloudflare_account_id or not settings.cloudflare_api_token:
        raise RuntimeError(
            "Cloudflare Workers AI credentials are not configured "
            "(CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN)."
        )

    url = (
        f"https://api.cloudflare.com/client/v4/accounts/"
        f"{settings.cloudflare_account_id}/ai/run/{settings.cloudflare_embedding_model}"
    )
    headers = {
        "Authorization": f"Bearer {settings.cloudflare_api_token}",
        "Content-Type": "application/json",
    }

    vectors: List[List[float]] = []
    batch_size = 50
    with httpx.Client(timeout=60.0) as http_client:
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            resp = http_client.post(url, headers=headers, json={"text": batch})
            resp.raise_for_status()
            payload = resp.json()
            if not payload.get("success", True):
                raise RuntimeError(f"Cloudflare AI error: {payload.get('errors')}")
            data = payload.get("result", {}).get("data", [])
            vectors.extend([list(vec) for vec in data])

    return vectors


def embed_texts_with_fallback(
    texts: List[str],
    task_type: str = "RETRIEVAL_DOCUMENT",
    provider: Optional[str] = None,
) -> Tuple[List[List[float]], str]:
    """Embed texts using the specified provider, or Gemini with Cloudflare fallback."""
    settings = get_settings()
    has_cloudflare = bool(settings.cloudflare_account_id and settings.cloudflare_api_token)

    if provider == "cloudflare":
        return _embed_with_cloudflare(texts), "cloudflare"
    if provider == "gemini":
        return _embed_with_gemini(texts, task_type=task_type), "gemini"

    try:
        return _embed_with_gemini(texts, task_type=task_type), "gemini"
    except (errors.ClientError, RuntimeError) as exc:
        is_rate_limit = isinstance(exc, errors.ClientError) and exc.code == 429
        is_missing_key = isinstance(exc, RuntimeError)
        if (is_rate_limit or is_missing_key) and has_cloudflare:
            logger.warning(
                "Gemini embedding unavailable (%s); falling back to Cloudflare Workers AI.",
                exc,
            )
            return _embed_with_cloudflare(texts), "cloudflare"
        raise


def embed_texts(
    texts: List[str],
    task_type: str = "RETRIEVAL_DOCUMENT",
    provider: str = "gemini",
) -> List[List[float]]:
    """Generate embeddings for a list of strings using the given provider."""
    vectors, _ = embed_texts_with_fallback(
        texts,
        task_type=task_type,
        provider=provider,
    )
    return vectors


def ingest_pdf(filename: str, pdf_bytes: bytes, session_id: str = "") -> Dict[str, object]:
    """Parse a PDF, embed its chunks, and store them in pgvector."""
    settings = get_settings()
    page_count, pages = extract_pages(pdf_bytes)
    chunks = build_chunks(pages, settings.chunk_size, settings.chunk_overlap)
    embeddings, provider_used = embed_texts_with_fallback(
        [c.content for c in chunks],
        task_type="RETRIEVAL_DOCUMENT",
    )

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                insert into policies (filename, page_count, embedding_provider, session_id)
                values (%s, %s, %s, %s)
                returning id::text
                """,
                (filename, page_count, provider_used, session_id),
            )
            policy_id = cur.fetchone()[0]

            rows = [
                (policy_id, chunk.page_number, chunk.chunk_index, chunk.content, emb)
                for chunk, emb in zip(chunks, embeddings)
            ]
            cur.executemany(
                """
                insert into policy_chunks (policy_id, page_number, chunk_index, content, embedding)
                values (%s, %s, %s, %s, %s)
                """,
                rows,
            )
        conn.commit()

    return {
        "policy_id": policy_id,
        "filename": filename,
        "page_count": page_count,
        "chunk_count": len(chunks),
        "embedding_provider": provider_used,
    }
