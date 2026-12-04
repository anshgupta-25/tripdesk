# TripDesk — AI Bus/Train Seat Booking Assistant

College final project for **Generative AI Foundations (CSB312)**.

A traveller types a trip request in plain words:

> *"Delhi to Jaipur tomorrow evening for 2 people, AC bus under ₹900 each"*

TripDesk turns the message into a validated, structured booking request. Two different LLMs check it, routes and fares are matched **only** against the database, and the booking rules run in plain code. The traveller then gets real trip options, a seat map, a 5-minute seat hold, wallet payment and a QR e-ticket. Every step is recorded and shown in a live pipeline timeline.

> The LLM only **reads** the request. It never invents a route, a fare or a seat, and it never books anything.

---

## The pipeline (visible in the code and the UI)

```
USER INPUT → PREPROCESSING → MODEL SELECTION → PROMPT ENGINEERING → LLM PROCESSING
→ STRUCTURED OUTPUT → SCHEMA VALIDATION → MULTI-MODEL VERIFICATION → ROUTE MATCHING (DB)
→ BUSINESS RULES → AUTHORIZATION → USER CONFIRMATION → DATABASE/BOOKING → AUDIT LOG
→ FRONTEND CONFIRMATION (e-ticket)
```

`server/src/orchestrator/pipeline.ts` records every stage in the `workflow_steps` table. Each record holds the model used, why the router chose it, tokens, cost in ₹, duration and the validation result.

## Gen-AI techniques used

| Technique | Where |
|---|---|
| Versioned prompts with a persona, today's date injected, 4 few-shot examples | `server/src/prompts/index.ts` (`extract.v1`) |
| Zero-shot verifier prompt | `verify.v1` |
| Structured output with JSON mode, a Zod schema and a repair loop (max 2) | `server/src/schemas/extraction.schema.ts` |
| Multi-model verification (Gemini vs Groq, parallel) and an agreement score | `pipeline.ts` → `compareExtractions` |
| Model router that records its reason | `server/src/llm/router.ts` |
| Fallback chain, retries with exponential backoff, timeouts, provider health | `server/src/llm/gateway.ts`, `health.ts` |
| Token-aware chunking with overlap and map-summarisation for long input | `llm/tokens.ts`, `summarize.v1` |
| Per-user and project budgets in ₹, low-budget downgrade, blocking | `llm/budget.ts` |
| Response cache (sha256 of input + date + prompt versions) | `llm_cache` table |
| Prompt-injection defence: regex pre-scan, delimiters, model flag | `rules/requestChecks.ts`, prompts |
| Hallucination guard: DB-only routes, "This information is not available" | `pipeline.ts` |
| Evaluation suite of 10 tests, plus a 5×3 model comparison | `server/src/eval/cases.ts`, `scripts/compareModels.ts` |

## Models

| Role | Model | Why |
|---|---|---|
| Extractor (Model A) | **Gemini 2.5 Flash** (Google) | 20/20 fields correct in our comparison; best JSON adherence |
| Verifier (Model B) and first fallback | **Qwen3 27B on Groq** (open-weight) | A different provider and model family gives an independent second opinion; fast |
| Cheapest model and second fallback | **Llama 3.1 8B on OpenRouter** (open-weight) | Around 10× cheaper; used when the budget is low and for chunk summaries |
| Tests | Mock provider | Scripted replies to force malformed JSON or disagreement, at no cost |

API keys live only in the server `.env`. The browser talks only to `/api/...`.

## Run it locally

```bash
npm run install:all
cp .env.example .env          # add GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, JWT_SECRET
npm run dev                   # API on :4000, web app on :5173 (DB is created and seeded automatically)
```

Production uses a single Node process that serves both the API and the built React app:

```bash
npm run build
NODE_ENV=production npm start   # http://localhost:4000
```

Other scripts: `npm run reset` (fresh seed), `npm run eval` (all 10 tests, writes `docs/eval-results.json`), `npm run compare` (5×3 model comparison), `npm run typecheck`.
Health checks: `GET /api/health` checks the database; `GET /api/health?deep=1` also pings all three LLM providers.

### Demo accounts (password `password123`)

| Account | Role | Notes |
|---|---|---|
| `ananya@tripdesk.app` | Traveller | ₹6,000 wallet |
| `rohan@tripdesk.app` | Traveller | ₹900 wallet (good for testing "insufficient balance") |
| `admin@tripdesk.app` | Admin | Dashboard, review queue, trips CRUD, Audit & Usage, Eval Lab |
| `eval@tripdesk.app` | Traveller | Used only by the Evaluation Lab |

## Pages

**Traveller**
- Login.
- **Ask TripDesk**: a chat on the home page, with Manual search as a fallback.
- Live pipeline timeline in the chat.
- "How I understood this", showing Model A vs Model B.
- Trip options, seat map, and confirmation with a QR e-ticket.
- My Trips, with cancellation and refund rules.

**Admin**
- Dashboard with the **review queue**: approve Model A, approve Model B, or reject.
- Trips CRUD.
- **Audit & Usage**: charts of ₹ per day per provider and run outcomes, a per-model table, pipeline runs with a full trace, AI calls, the audit log and prompt versions.
- **Evaluation Lab**: 10 tests, Run all, JSON/CSV export.

## Results

- **Evaluation:** 10/10 tests pass against the real models. The full run costs about ₹0.63 uncached and ₹0.32 with the cache warm. See [docs/EVALUATION.md](docs/EVALUATION.md).
- **Model comparison:** Gemini and Qwen each got 20/20 fields right; Llama 8B got 11/20. See [docs/MODEL_COMPARISON.md](docs/MODEL_COMPARISON.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): system and pipeline diagrams (Mermaid), data model, security.
- [docs/PROMPTS.md](docs/PROMPTS.md): every prompt, its version and its sampling settings.
- [docs/SCHEMAS.md](docs/SCHEMAS.md): the extraction schema, API schemas and DB tables.
- [docs/EVALUATION.md](docs/EVALUATION.md): the 10 tests and their results.
- [docs/MODEL_COMPARISON.md](docs/MODEL_COMPARISON.md): 5 requests × 3 models.

## Tech stack

React 19, Vite, TypeScript, Tailwind CSS v4, framer-motion, recharts · Node, Express 5, better-sqlite3, Zod, JWT, bcrypt, helmet.
