"""Vector similarity search and Gemini Flash grounded answering."""

import json
from typing import Dict, Iterator, List

from google.genai import types
from pydantic import BaseModel, Field

from config import get_settings
from db import get_db_connection, get_genai_client
from ingest import embed_texts
from prompts import SYSTEM_PROMPT, build_qa_prompt


def search_chunks(policy_id: str, question: str, top_k: int = 5) -> List[Dict[str, object]]:
    """Return top-k most relevant chunks for a question using cosine similarity."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "select embedding_provider from policies where id = %s::uuid",
                (policy_id,),
            )
            policy_row = cur.fetchone()
            provider = policy_row[0] if policy_row and policy_row[0] else "gemini"

            query_vector = embed_texts(
                [question],
                task_type="RETRIEVAL_QUERY",
                provider=provider,
            )[0]

            cur.execute(
                """
                select
                  page_number,
                  chunk_index,
                  content,
                  1 - (embedding <=> %s::vector) as similarity
                from policy_chunks
                where policy_id = %s::uuid
                order by embedding <=> %s::vector asc
                limit %s
                """,
                (query_vector, policy_id, query_vector, top_k),
            )
            rows = cur.fetchall()

    return [
        {
            "page_number": row[0],
            "chunk_index": row[1],
            "content": row[2],
            "similarity": round(float(row[3]), 4),
        }
        for row in rows
    ]


def answer_question(policy_id: str, question: str) -> Dict[str, object]:
    """Retrieve relevant chunks and generate a grounded answer (non-streaming)."""
    settings = get_settings()
    chunks = search_chunks(policy_id, question, top_k=settings.top_k)

    if not chunks:
        return {
            "answer": "Not mentioned in this policy.",
            "citations": [],
        }

    client = get_genai_client()
    prompt = build_qa_prompt(question, chunks)

    response = client.models.generate_content(
        model=settings.generation_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
        ),
    )

    return {
        "answer": (response.text or "").strip(),
        "citations": [
            {
                "page_number": c["page_number"],
                "similarity": c["similarity"],
                "snippet": c["content"][:220],
            }
            for c in chunks
        ],
    }


def stream_answer_question(policy_id: str, question: str) -> Iterator[str]:
    """Stream citations followed by Gemini Flash answer tokens as SSE events."""
    settings = get_settings()
    chunks = search_chunks(policy_id, question, top_k=settings.top_k)

    citations = [
        {
            "page_number": c["page_number"],
            "similarity": c["similarity"],
            "snippet": c["content"][:220],
        }
        for c in chunks
    ]
    yield f"data: {json.dumps({'type': 'citations', 'citations': citations})}\n\n"

    if not chunks:
        yield f"data: {json.dumps({'type': 'token', 'text': 'Not mentioned in this policy.'})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"
        return

    client = get_genai_client()
    prompt = build_qa_prompt(question, chunks)

    stream = client.models.generate_content_stream(
        model=settings.generation_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
        ),
    )

    for chunk in stream:
        if chunk.text:
            yield f"data: {json.dumps({'type': 'token', 'text': chunk.text})}\n\n"

    yield f"data: {json.dumps({'type': 'done'})}\n\n"


class BriefItem(BaseModel):
    """A single bullet point in the structured policy brief."""

    point: str = Field(..., description="Concise plain-English fact from the policy")
    page_number: int = Field(..., description="1-based page number where this appears")


class PolicyBrief(BaseModel):
    """Structured 4-part summary of a policy document."""

    summary: str = Field(..., description="1-2 sentence plain-English overview")
    covered: List[BriefItem] = Field(default_factory=list)
    exclusions: List[BriefItem] = Field(default_factory=list)
    limits_and_waiting: List[BriefItem] = Field(default_factory=list)
    claim_process: List[BriefItem] = Field(default_factory=list)


def generate_policy_brief(policy_id: str) -> Dict[str, object]:
    """Generate a structured 4-part Policy Brief from representative chunks."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                select page_number, chunk_index, content
                from policy_chunks
                where policy_id = %s::uuid
                order by chunk_index asc
                """,
                (policy_id,),
            )
            rows = cur.fetchall()

    if not rows:
        raise ValueError("No indexed chunks found for this policy.")

    # Evenly sample up to 20 chunks across the document so long PDFs stay fast.
    max_chunks = 20
    if len(rows) > max_chunks:
        step = len(rows) / max_chunks
        sampled = [rows[int(i * step)] for i in range(max_chunks)]
    else:
        sampled = rows

    excerpts = "\n\n---\n\n".join(
        f"[Page {r[0]}]\n{r[2]}" for r in sampled
    )

    prompt = (
        "You are explaining a policy document to someone with zero legal or insurance background.\n"
        "Analyze ONLY the policy excerpts below and write in simple, everyday English "
        "(avoid legal jargon; explain what each rule means in real life).\n"
        "For each category (covered, exclusions, limits_and_waiting, claim_process), "
        "return up to 5 clear, easy-to-understand points with the exact page_number. "
        "If a category is not mentioned in the excerpts, return an empty list [].\n\n"
        f"{excerpts}"
    )

    settings = get_settings()
    client = get_genai_client()
    response = client.models.generate_content(
        model=settings.generation_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=PolicyBrief,
        ),
    )

    parsed = json.loads(response.text)
    return parsed


class ComparisonRow(BaseModel):
    """One comparison dimension between two policies."""

    aspect: str = Field(..., description="Topic being compared, e.g. Coverage, Exclusions, Limits")
    policy_a_summary: str = Field(..., description="Plain-English summary for Policy A")
    policy_a_pages: List[int] = Field(default_factory=list)
    policy_b_summary: str = Field(..., description="Plain-English summary for Policy B")
    policy_b_pages: List[int] = Field(default_factory=list)


class PolicyComparison(BaseModel):
    """Structured side-by-side comparison of two policies."""

    overall_takeaway: str = Field(..., description="2-3 sentence plain-English comparison")
    rows: List[ComparisonRow] = Field(default_factory=list)


def _sample_policy_chunks(policy_id: str, max_chunks: int = 12) -> tuple:
    """Return (filename, sampled_rows) for a policy."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "select filename from policies where id = %s::uuid",
                (policy_id,),
            )
            policy_row = cur.fetchone()
            if not policy_row:
                raise ValueError(f"Policy {policy_id} not found.")
            filename = policy_row[0]

            cur.execute(
                """
                select page_number, chunk_index, content
                from policy_chunks
                where policy_id = %s::uuid
                order by chunk_index asc
                """,
                (policy_id,),
            )
            rows = cur.fetchall()

    if not rows:
        raise ValueError(f"No indexed chunks found for {filename}.")

    if len(rows) > max_chunks:
        step = len(rows) / max_chunks
        sampled = [rows[int(i * step)] for i in range(max_chunks)]
    else:
        sampled = rows

    return filename, sampled


def compare_policies(policy_a_id: str, policy_b_id: str) -> Dict[str, object]:
    """Compare two policies side-by-side in plain English with page citations."""
    if policy_a_id == policy_b_id:
        raise ValueError("Please select two different policies to compare.")

    name_a, chunks_a = _sample_policy_chunks(policy_a_id, max_chunks=12)
    name_b, chunks_b = _sample_policy_chunks(policy_b_id, max_chunks=12)

    excerpts_a = "\n\n".join(f"[Policy A - Page {r[0]}]\n{r[2]}" for r in chunks_a)
    excerpts_b = "\n\n".join(f"[Policy B - Page {r[0]}]\n{r[2]}" for r in chunks_b)

    prompt = (
        "Compare Policy A and Policy B in simple, everyday English for someone with no legal background.\n"
        "Use ONLY the excerpts below. Compare them across 5 clear aspects: "
        "1) Main Coverage, 2) Key Exclusions, 3) Limits & Deductibles, 4) Waiting Periods, 5) Claim Process.\n"
        "If an aspect is not mentioned in one of the policies, say 'Not mentioned in this policy.' and return [] for its pages.\n\n"
        f"=== POLICY A ({name_a}) ===\n{excerpts_a}\n\n"
        f"=== POLICY B ({name_b}) ===\n{excerpts_b}"
    )

    settings = get_settings()
    client = get_genai_client()
    response = client.models.generate_content(
        model=settings.generation_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=PolicyComparison,
        ),
    )

    parsed = json.loads(response.text)
    parsed["policy_a_name"] = name_a
    parsed["policy_b_name"] = name_b
    return parsed


class ScenarioVerdict(BaseModel):
    """Structured coverage verdict for a real-life user scenario."""

    verdict: str = Field(
        ...,
        description="Must be one of: Covered, Excluded, Depends on Conditions, Not Mentioned",
    )
    plain_english_reason: str = Field(
        ...,
        description="2-3 sentence explanation in simple everyday English",
    )
    key_clauses: List[BriefItem] = Field(default_factory=list)
    documents_needed: List[str] = Field(default_factory=list)


def check_coverage_scenario(policy_id: str, scenario: str) -> Dict[str, object]:
    """Evaluate a real-life scenario against the policy with page citations."""
    chunks = search_chunks(policy_id, scenario, top_k=6)
    if not chunks:
        return {
            "verdict": "Not Mentioned",
            "plain_english_reason": "This policy does not contain indexed sections matching your scenario.",
            "key_clauses": [],
            "documents_needed": [],
        }

    excerpts = "\n\n---\n\n".join(
        f"[Page {c['page_number']}]\n{c['content']}" for c in chunks
    )

    prompt = (
        "You are helping a policyholder check if a real-life situation is covered.\n"
        "Use ONLY the policy excerpts below and write in simple, everyday English.\n"
        "Set verdict to exactly one of: 'Covered', 'Excluded', 'Depends on Conditions', or 'Not Mentioned'.\n"
        "List the exact key_clauses with their page_number, and list any documents_needed if mentioned (otherwise []).\n\n"
        f"Policy Excerpts:\n{excerpts}\n\n"
        f"User Scenario: {scenario}"
    )

    settings = get_settings()
    client = get_genai_client()
    response = client.models.generate_content(
        model=settings.generation_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=ScenarioVerdict,
        ),
    )

    return json.loads(response.text)
