"""FastAPI entrypoint for PolicyLens backend."""

from typing import List, Optional
import fitz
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


def _build_sample_policy_pdf() -> bytes:
    """Create a realistic 3-page sample health policy PDF in memory for instant demos."""
    pages_content = [
        (
            "SampleCare Health Shield Policy\n"
            "Page 1 - Coverage Overview & Hospitalization\n\n"
            "1. Inpatient Hospitalization: We cover medically necessary hospitalization "
            "lasting at least 24 consecutive hours due to illness or accidental injury, "
            "up to the annual Sum Insured of $50,000.\n\n"
            "2. Room Rent & ICU Limits: Standard single private room charges are covered "
            "up to 1.5% of Sum Insured per day ($750/day). Intensive Care Unit (ICU) "
            "charges are covered up to 3% of Sum Insured per day ($1,500/day).\n\n"
            "3. Daycare Procedures: Over 140 listed daycare surgeries (such as cataract "
            "surgery, dialysis, and chemotherapy) requiring less than 24 hours of "
            "hospitalization are covered in full.\n\n"
            "4. Emergency Ambulance: Road ambulance expenses up to $300 per hospitalization "
            "are covered when transporting the insured to the nearest network hospital."
        ),
        (
            "SampleCare Health Shield Policy\n"
            "Page 2 - Waiting Periods & Key Exclusions\n\n"
            "5. Initial Waiting Period: A 30-day initial waiting period applies from the "
            "policy start date for all illnesses, except accidental injuries which are "
            "covered from Day 1.\n\n"
            "6. Pre-Existing Diseases (PED): Any pre-existing medical condition diagnosed "
            "or treated within 48 months prior to policy inception has a 24-month waiting period.\n\n"
            "7. Specific Illness Waiting Period: Hernia, knee replacement, and kidney stones "
            "carry a 12-month waiting period.\n\n"
            "8. Permanent Exclusions: Cosmetic or plastic surgery (unless required due to "
            "accident), routine dental or vision checkups, experimental treatments, and "
            "injuries from self-harm or substance abuse are excluded."
        ),
        (
            "SampleCare Health Shield Policy\n"
            "Page 3 - Claim Process & Required Documents\n\n"
            "9. Cashless Claims: Present your PolicyLens Health ID Card at any network "
            "hospital desk at least 48 hours before planned admission, or within 24 hours "
            "for emergency admission.\n\n"
            "10. Reimbursement Claims: Submit claim forms within 15 days of discharge "
            "along with: (a) Original itemized hospital bills and payment receipts, "
            "(b) Signed discharge summary, (c) Diagnostic lab and radiology reports, and "
            "(d) Attending doctor's prescriptions.\n\n"
            "11. Deductible & Co-Pay: A $250 annual deductible applies to reimbursement "
            "claims. Senior citizens aged 65+ have a 10% co-payment on each claim."
        ),
    ]
    doc = fitz.open()
    for text in pages_content:
        page = doc.new_page()
        page.insert_text((50, 60), text, fontsize=11)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


@app.post("/policies/sample")
def upload_sample_policy(
    x_session_id: Optional[str] = Header(default=None, alias="X-Session-Id"),
) -> dict:
    """Index a built-in 3-page sample policy so new visitors can test PolicyLens immediately."""
    session_id = (x_session_id or "").strip()
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing X-Session-Id header.")

    try:
        pdf_bytes = _build_sample_policy_pdf()
        return ingest_pdf(
            filename="SampleCare_Health_Shield_Policy.pdf",
            pdf_bytes=pdf_bytes,
            session_id=session_id,
        )
    except genai_errors.ClientError as exc:
        if exc.code == 429:
            raise HTTPException(
                status_code=429,
                detail="Rate limit reached. Please wait a moment and try again.",
            ) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc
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
