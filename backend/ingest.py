"""PDF text extraction, chunking, and Gemini embedding ingestion."""

import re
import time
from dataclasses import dataclass
from typing import Dict, List, Tuple

import fitz  # PyMuPDF
from google.genai import errors, types

from config import get_settings
from db import get_db_connection, get_genai_client


@dataclass
class TextChunk:
    """A single chunk of policy text paired with its source page number."""

    page_number: int
    chunk_index: int
    content: str


def _normalize_whitespace(text: str) -> str:
    """Collapse excessive whitespace while keeping readable spacing."""
    return re.sub(r"\s+", " ", text).strip()


def extract_pages(pdf_bytes: bytes) -> Tuple[int, List[Tuple[int, str]]]:
    """Extract (1-based page_number, text) pairs from a text-based PDF."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        page_count = len(doc)
        pages: List[Tuple[int, str]] = []
        for idx in range(page_count):
            raw_text = doc[idx].get_text("text")
            cleaned = _normalize_whitespace(raw_text)
            if cleaned:
                pages.append((idx + 1, cleaned))
        if not pages:
            raise ValueError(
                "No extractable text found in this PDF. "
                "Scanned/image-only PDFs require OCR and are not supported yet."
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


def embed_texts(texts: List[str], task_type: str = "RETRIEVAL_DOCUMENT") -> List[List[float]]:
    """Generate embeddings for a list of strings using gemini-embedding-001.

    Automatically paces large PDFs and retries on 429 Free Tier rate limits
    (100 embed requests/minute).
    """
    settings = get_settings()
    client = get_genai_client()
    vectors: List[List[float]] = []

    batch_size = 40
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
                    # Wait for the Free Tier per-minute window to reset, then retry.
                    wait_seconds = 20 * (attempt + 1)
                    time.sleep(wait_seconds)
                    continue
                raise

        # Small pause between batches on large PDFs to stay under 100 req/min
        if i + batch_size < len(texts):
            time.sleep(1.5)

    return vectors


def ingest_pdf(filename: str, pdf_bytes: bytes) -> Dict[str, object]:
    """Parse a PDF, embed its chunks, and store them in pgvector."""
    settings = get_settings()
    page_count, pages = extract_pages(pdf_bytes)
    chunks = build_chunks(pages, settings.chunk_size, settings.chunk_overlap)
    embeddings = embed_texts(
        [c.content for c in chunks],
        task_type="RETRIEVAL_DOCUMENT",
    )

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                insert into policies (filename, page_count)
                values (%s, %s)
                returning id::text
                """,
                (filename, page_count),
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
    }
