"""FastAPI entrypoint for PolicyLens backend."""

from typing import List, Optional
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from google.genai import errors as genai_errors
from pydantic import BaseModel, Field

from config import get_settings
from db import get_db_connection
from ingest import ingest_pdf
from search import (
    answer_question,
    check_coverage_scenario,
    compare_policies,
    generate_policy_brief,
    stream_answer_question,
)

settings = get_settings()

app = FastAPI(
    title="PolicyLens API",
    description="RAG backend for querying policy PDFs with page citations.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AskRequest(BaseModel):
    """Request body for policy Q&A."""

    policy_id: str = Field(..., description="UUID of the uploaded policy")
    question: str = Field(..., min_length=2, max_length=1000)


class CompareRequest(BaseModel):
    """Request body for comparing two policies."""

    policy_a_id: str = Field(..., description="UUID of the first policy")
    policy_b_id: str = Field(..., description="UUID of the second policy")


class ScenarioRequest(BaseModel):
    """Request body for the 'Am I Covered?' scenario checker."""

    scenario: str = Field(..., min_length=4, max_length=1000)


class PolicySummary(BaseModel):
    """Metadata for an ingested policy."""

    id: str
    filename: str
    page_count: int
    created_at: str


def _assert_policy_access(policy_id: str, session_id: str) -> None:
    """Ensure the requested policy belongs to the caller's session."""
    if not session_id:
        raise HTTPException(status_code=403, detail="Missing X-Session-Id header.")
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "select 1 from policies where id = %s::uuid and session_id = %s",
                (policy_id, session_id),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Policy not found.")


@app.get("/health")
def health_check() -> dict:
    """Liveness check for local dev and hosting platforms."""
    return {"status": "ok"}


@app.get("/policies", response_model=List[PolicySummary])
def list_policies(
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> List[PolicySummary]:
    """List uploaded policies belonging to the caller's browser session."""
    session_id = (x_session_id or "").strip()
    if not session_id:
        return []
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    select id::text, filename, page_count, created_at::text
                    from policies
                    where session_id = %s
                    order by created_at desc
                    """,
                    (session_id,),
                )
                rows = cur.fetchall()
        return [
            PolicySummary(id=r[0], filename=r[1], page_count=r[2], created_at=r[3])
            for r in rows
        ]
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/policies/upload")
async def upload_policy(
    file: UploadFile = File(...),
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Upload a text-based PDF, chunk it, embed it, and store in pgvector."""
    session_id = (x_session_id or "").strip()
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing X-Session-Id header.")

    filename = file.filename or "policy.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported.")

    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        return ingest_pdf(filename=filename, pdf_bytes=pdf_bytes, session_id=session_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except genai_errors.ClientError as exc:
        if exc.code == 429:
            raise HTTPException(
                status_code=429,
                detail="Gemini Free Tier embedding rate limit reached (100 chunks/min). Please wait ~45s and try again.",
            ) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.delete("/policies/{policy_id}")
def delete_policy(
    policy_id: str,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Delete a policy and all of its stored chunks for the caller's session."""
    session_id = (x_session_id or "").strip()
    if not session_id:
        raise HTTPException(status_code=403, detail="Missing X-Session-Id header.")
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "delete from policies where id = %s::uuid and session_id = %s returning id::text",
                    (policy_id, session_id),
                )
                deleted = cur.fetchone()
            conn.commit()
        if not deleted:
            raise HTTPException(status_code=404, detail="Policy not found.")
        return {"deleted_policy_id": deleted[0]}
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/ask")
def ask_policy(
    payload: AskRequest,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Answer a question from the policy with page citations."""
    _assert_policy_access(payload.policy_id, (x_session_id or "").strip())
    try:
        return answer_question(
            policy_id=payload.policy_id,
            question=payload.question,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/ask/stream")
def ask_policy_stream(
    payload: AskRequest,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> StreamingResponse:
    """Stream citations and answer tokens using Server-Sent Events (SSE)."""
    _assert_policy_access(payload.policy_id, (x_session_id or "").strip())
    return StreamingResponse(
        stream_answer_question(
            policy_id=payload.policy_id,
            question=payload.question,
        ),
        media_type="text/event-stream",
    )


@app.post("/policies/{policy_id}/brief")
def policy_brief(
    policy_id: str,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Generate a plain-English 4-part summary with page citations."""
    _assert_policy_access(policy_id, (x_session_id or "").strip())
    try:
        return generate_policy_brief(policy_id=policy_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except genai_errors.ClientError as exc:
        if exc.code == 429:
            raise HTTPException(
                status_code=429,
                detail="Gemini rate limit reached. Please wait a moment and try again.",
            ) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/policies/compare")
def compare_two_policies(
    payload: CompareRequest,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Compare two policies side-by-side in plain English."""
    session_id = (x_session_id or "").strip()
    _assert_policy_access(payload.policy_a_id, session_id)
    _assert_policy_access(payload.policy_b_id, session_id)
    try:
        return compare_policies(
            policy_a_id=payload.policy_a_id,
            policy_b_id=payload.policy_b_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except genai_errors.ClientError as exc:
        if exc.code == 429:
            raise HTTPException(
                status_code=429,
                detail="Gemini rate limit reached. Please wait a moment and try again.",
            ) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/policies/{policy_id}/check-scenario")
def scenario_check(
    policy_id: str,
    payload: ScenarioRequest,
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Check whether a real-life scenario is covered by the policy."""
    _assert_policy_access(policy_id, (x_session_id or "").strip())
    try:
        return check_coverage_scenario(
            policy_id=policy_id,
            scenario=payload.scenario,
        )
    except genai_errors.ClientError as exc:
        if exc.code == 429:
            raise HTTPException(
                status_code=429,
                detail="Gemini rate limit reached. Please wait a moment and try again.",
            ) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
