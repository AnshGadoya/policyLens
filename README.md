# PolicyLens

AI-powered policy Q&A web application using Retrieval-Augmented Generation (RAG) with page-level citations, plain-English policy briefs, coverage scenario checks, and side-by-side policy comparison.

**Live Demo:** [policylens.tybca234.workers.dev](https://policylens.tybca234.workers.dev/)

> **Disclaimer:** Answers are an AI-generated guide for reading convenience only, not legal or insurance advice.

---

## Screenshots

### Policy Upload & Library
Drag-and-drop text-based policy PDFs with real-time upload/indexing progress and quick access to recently indexed documents.

![PolicyLens Upload View](docs/screenshots/upload-view.png)

### Policy Q&A with Page Citations
Ask questions in natural language and receive grounded answers with clickable page citations (`[p. X]`), retrieved source excerpts, a 4-part **Plain-English Summary**, and an **Am I Covered?** scenario checker.

![PolicyLens Chat View](docs/screenshots/chat-view.png)

### Side-by-Side Policy Comparison
Compare any two uploaded policies side-by-side in plain English.

![PolicyLens Compare View](docs/screenshots/compare-view.png)

---

## Features

- **PDF Ingestion & Vector Indexing:** Extracts text per page using PyMuPDF (`fitz`), chunks with configurable size/overlap (`1800`/`200` by default), generates 768-dimensional embeddings via `gemini-embedding-001` (with automatic fallback to **Cloudflare Workers AI** `@cf/baai/bge-base-en-v1.5` if Gemini hits rate/daily limits), and stores them in PostgreSQL with `pgvector` (HNSW cosine index).
- **Streaming Policy Q&A (`/ask/stream` & `/ask`):** Server-Sent Events (SSE) streaming answers strictly grounded in the uploaded document, formatted with markdown and clickable page-level citations (`[p. X]`), plus retrieved chunk excerpts.
- **Automatic Multi-Provider Fallback:**
  - **Embeddings:** `gemini-embedding-001` → **Cloudflare Workers AI** (`@cf/baai/bge-base-en-v1.5`, 768 dims), tracked per policy in `policies.embedding_provider`.
  - **Generation (Q&A, Brief, Compare, Scenario Check):** `gemini-3.5-flash-lite` → **Groq** (`llama-3.3-70b-versatile`, if `GROQ_API_KEY` is set) → **Cloudflare Workers AI** (`@cf/meta/llama-3.1-8b-instruct-fast`).
- **Plain-English Policy Brief (`/policies/{policy_id}/brief`):** Generates a structured 4-part summary of a policy with page references.
- **"Am I Covered?" Scenario Checker (`/policies/{policy_id}/check-scenario`):** Evaluates real-life scenarios against the policy text.
- **Side-by-Side Policy Comparison (`/policies/compare`):** Compares two indexed policies to highlight differences in coverage, limits, and exclusions.
- **RAG Evaluation Suite (`eval/`):** Automated evaluation script (`run_eval.py`) measuring retrieval hit rate and answer accuracy against `questions.json`.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Framer Motion, Lucide React
- **Backend:** FastAPI, Uvicorn, Pydantic Settings, PyMuPDF (`pymupdf`), `google-genai`
- **Database:** PostgreSQL with `pgvector` (Supabase-compatible)
- **AI Models:**
  - **Primary:** Google Gemini (`gemini-embedding-001` for embeddings, `gemini-3.5-flash-lite` for generation)
  - **Fallbacks:** Groq (`llama-3.3-70b-versatile`) & Cloudflare Workers AI (`@cf/baai/bge-base-en-v1.5`, `@cf/meta/llama-3.1-8b-instruct-fast`)

---

## Project Structure

```text
policyLens/
├── backend/
│   ├── main.py            # FastAPI app & API routes
│   ├── config.py          # Typed settings loaded from .env
│   ├── db.py              # PostgreSQL / pgvector connection helper
│   ├── ingest.py          # PDF text extraction, chunking & embedding
│   ├── search.py          # Vector similarity search, RAG Q&A, brief, compare & scenario check
│   ├── prompts.py         # System & task prompts
│   ├── schema.sql         # Postgres + pgvector table & HNSW index definitions
│   ├── requirements.txt   # Python dependencies
│   └── .env.example       # Environment variable template
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── components/    # CloudDropzone, UploadQueuePanel, PolicyChatView,
│   │   │                  # PolicyBriefPanel, ScenarioCheckerPanel, ComparePoliciesView
│   │   └── lib/           # API client helpers
│   └── package.json
├── eval/
│   ├── questions.json     # Evaluation test cases
│   └── run_eval.py        # Retrieval & answer accuracy evaluation runner
└── docs/
    └── screenshots/       # Webapp screenshots
```

---

## Getting Started

### Prerequisites

- Python 3.9+
- Node.js 20+
- A PostgreSQL database with `pgvector` enabled (e.g., [Supabase](https://supabase.com/))
- A Google AI Studio API key (`GEMINI_API_KEY`)

### 1. Database Setup

Run [`backend/schema.sql`](backend/schema.sql) in your Supabase SQL Editor (or local Postgres instance) to enable `vector` and create the `policies` and `policy_chunks` tables with the HNSW index.

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env and fill in GEMINI_API_KEY and DATABASE_URL

uvicorn main:app --reload
```

The API will be available at `http://127.0.0.1:8000` (interactive Swagger docs at `http://127.0.0.1:8000/docs`).

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Liveness check |
| `GET` | `/policies` | List all uploaded policies |
| `POST` | `/policies/upload` | Upload, chunk, embed, and index a `.pdf` policy |
| `DELETE` | `/policies/{policy_id}` | Delete a policy and its chunks |
| `POST` | `/ask` | Ask a question with page-level citations |
| `POST` | `/ask/stream` | Stream citations and answer tokens via SSE |
| `POST` | `/policies/{policy_id}/brief` | Generate a 4-part plain-English policy summary |
| `POST` | `/policies/{policy_id}/check-scenario` | Check if a real-life scenario is covered |
| `POST` | `/policies/compare` | Compare two policies side-by-side |

---

## Running Evaluations

1. Update `policy_id` in `eval/questions.json` with a valid policy UUID from `GET /policies`.
2. Ensure the backend server is running on `http://127.0.0.1:8000`, then run:

```bash
cd eval
../backend/.venv/bin/python run_eval.py
```

Results are printed to stdout and saved to `eval/last_results.json`.
