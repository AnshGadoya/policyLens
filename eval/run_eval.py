"""RAG evaluation runner for PolicyLens.

Usage:
  cd /Users/apple/Projects/ItsDemo/policyLens/eval
  ../backend/.venv/bin/python run_eval.py
"""

import json
import sys
from pathlib import Path
from typing import Dict, List

import requests

API_URL = "http://127.0.0.1:8000/ask"
QUESTIONS_PATH = Path(__file__).parent / "questions.json"
RESULTS_PATH = Path(__file__).parent / "last_results.json"


def evaluate_case(case: Dict) -> Dict:
    """Send one evaluation question to /ask and score retrieval + groundedness."""
    resp = requests.post(
        API_URL,
        json={"policy_id": case["policy_id"], "question": case["question"]},
        timeout=60,
    )
    resp.raise_for_status()
    data = resp.json()

    answer = data.get("answer", "")
    answer_lower = answer.lower()
    cited_pages = [c["page_number"] for c in data.get("citations", [])]

    expected_pages: List[int] = case.get("expected_pages", [])
    retrieval_hit = (
        True if not expected_pages else any(p in cited_pages for p in expected_pages)
    )

    if case.get("should_refuse"):
        answer_pass = "not mentioned" in answer_lower
    else:
        keywords = [k.lower() for k in case.get("expected_keywords", [])]
        keyword_ok = all(k in answer_lower for k in keywords)
        citation_ok = "[p." in answer_lower
        answer_pass = keyword_ok and citation_ok

    return {
        "id": case["id"],
        "question": case["question"],
        "retrieval_hit": retrieval_hit,
        "answer_pass": answer_pass,
        "cited_pages": cited_pages,
        "answer_preview": answer[:180],
    }


def main() -> int:
    cases = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    if not cases:
        print("No evaluation cases found in questions.json.")
        return 1

    if any(c["policy_id"] == "REPLACE_WITH_YOUR_POLICY_UUID" for c in cases):
        print(
            "Update 'policy_id' in eval/questions.json with a real UUID from GET /policies first."
        )
        return 1

    results = []
    for case in cases:
        res = evaluate_case(case)
        results.append(res)
        status = "PASS" if (res["retrieval_hit"] and res["answer_pass"]) else "FAIL"
        print(
            f"[{status}] {res['id']}: retrieval={res['retrieval_hit']} "
            f"answer={res['answer_pass']} pages={res['cited_pages']}"
        )

    total = len(results)
    retrieval_score = sum(1 for r in results if r["retrieval_hit"]) / total * 100
    answer_score = sum(1 for r in results if r["answer_pass"]) / total * 100

    print("\n--- Evaluation Summary ---")
    print(f"Total cases       : {total}")
    print(f"Retrieval Hit Rate: {retrieval_score:.1f}%")
    print(f"Answer Accuracy   : {answer_score:.1f}%")

    RESULTS_PATH.write_text(json.dumps(results, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
