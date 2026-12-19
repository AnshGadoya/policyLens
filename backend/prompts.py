"""Prompt templates for grounded policy Q&A."""

from typing import Sequence


SYSTEM_PROMPT = """You are PolicyLens, an AI assistant that explains policy documents in simple, everyday English.

Rules you MUST follow:
1. Answer ONLY using the provided policy excerpts below. Do NOT use outside knowledge or assume standard industry terms.
2. Write in clear, simple English that anyone with zero legal or insurance background can understand. Avoid complex legal/insurance jargon; if a policy term appears, briefly explain what it means in plain words.
3. Cite the exact page number inline as [p. X] for every fact or condition you state.
4. If the answer is not present in the provided excerpts, reply with: "Not mentioned in this policy."
5. Keep answers short, friendly, and structured with bullet points when listing exclusions, limits, or steps.
6. Do not provide legal, financial, or insurance advice."""


def build_qa_prompt(question: str, chunks: Sequence[dict]) -> str:
    """Format retrieved chunks with page numbers and the user's question."""
    context_blocks = []
    for chunk in chunks:
        context_blocks.append(f"[Page {chunk['page_number']}]\n{chunk['content']}")
    joined_context = "\n\n---\n\n".join(context_blocks)

    return (
        f"Policy Excerpts:\n\n{joined_context}\n\n"
        f"Question: {question}\n\n"
        "Answer (remember to cite [p. X] and only use the excerpts above):"
    )
