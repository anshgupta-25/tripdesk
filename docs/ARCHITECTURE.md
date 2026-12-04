# Architecture

## System overview

```mermaid
flowchart LR
  subgraph Browser["React app (Vite)"]
    Chat[Ask TripDesk chat]
    Manual[Manual search]
    Seat[Seat map → hold → pay]
    Admin[Admin: review · trips · usage · eval]
  end
  subgraph Server["Node + Express (one process)"]
    API[/REST API + JWT auth/]
    Orch[Orchestrator<br/>pipeline.ts]
    GW[LLM gateway<br/>router · retries · fallback · budget · cache]
    Rules[Deterministic rules<br/>requestChecks · bookingRules]
    Svc[Booking service<br/>atomic seat claim · wallet]
  end
  DB[(SQLite<br/>13 tables)]
  G[Gemini 2.5 Flash]
  Q[Groq · Qwen3 27B]
  O[OpenRouter · Llama 3.1 8B]

  Chat & Manual & Seat & Admin --> API
  API --> Orch --> GW
  GW --> G & Q & O
  Orch --> Rules --> DB
  API --> Svc --> DB
  Orch --> DB
```

The browser never talks to an LLM, and API keys exist only in the server `.env`.

## Request pipeline

```mermaid
flowchart TD
  A[1 User input] --> B[2 Preprocessing<br/>clean · token estimate · injection scan · chunk if > 1500 tokens]
  B --> C{Cache hit?}
  C -- yes --> H
  C -- no --> D{Budget}
  D -- exhausted --> X1[blocked_budget]
  D -- ok / low --> E[3 Model selection<br/>router writes its reason]
  E --> F[4 Prompt engineering<br/>extract.v1 few-shot · verify.v1 zero-shot]
  F --> G1[5 LLM processing: Model A Gemini]
  F --> G2[Model B Groq, in parallel]
  G1 --> H[6 Structured output → 7 Zod validation<br/>repair loop ≤ 2]
  H -- still invalid --> X2[failed: “AI service unavailable — no booking was made.”]
  G2 --> V[8 Multi-model verification]
  H --> V
  V -- disagree on city/date/count --> R[pending_review → traveller picks or admin reviews]
  V --> K[Deterministic checks<br/>missing · weekday↔date · seats↔people · date window · max 6]
  K -- conflict --> X3[conflict_detected + choices]
  K -- missing --> X4[needs_clarification + form]
  K -- rule broken --> X5[rejected]
  K --> M[9 Route matching — DATABASE ONLY<br/>relaxed: drop class/time, ±1–2 days]
  M -- unknown city / no route --> X6[“No such route available”]
  M --> N[10 Business rules · 11 Authorization]
  N --> P[options_ready → trip cards]
  P --> U[12 User confirmation: seats held 5 min]
  U --> DBK[13 Database: atomic seat claim + wallet debit]
  DBK --> AU[14 Audit log] --> T[15 E-ticket with QR]
```

## Fallback, retry and budget

- **Gateway** (`llm/gateway.ts`): it tries the preferred model, then the rest of the chain `gemini → groq → openrouter`.
  - Per provider, it retries up to **2** times with backoff of **500 ms and 1000 ms**, honouring `Retry-After`.
  - It retries timeouts (15 s, via AbortController), 429, 5xx and network errors.
  - It does **not** retry 401/403, since a bad key will not fix itself.
  - Every attempt is written to `ai_usage`.
  - If everything fails, the reply is `AI service unavailable — no booking was made.`
- **Health** (`llm/health.ts`): 3 real failures within 2 minutes mark a provider unhealthy, and the router skips it. Rate limits and simulated faults are not counted.
- **Budget** (`llm/budget.ts`): ₹5 per user per day and ₹200 for the whole project, both configurable.
  - Before each call, the gateway estimates its cost and skips any model it cannot afford.
  - With less than 20% left, the router uses the cheapest model and skips verification.
  - With nothing left, the request is blocked and no AI call is made.
- **Cache**: the key is sha256(input + today + prompt versions), and the cache is checked before the budget. A hit costs ₹0.

## Booking safety (plain code, no AI)

- Fares come from the `trips` table, and the client cannot send a fare, status or user id (strict Zod schemas).
- Seats are claimed with an atomic `UPDATE … WHERE is_booked = 0` inside a transaction. If one seat is taken, the whole hold rolls back.
- Holds expire after 5 minutes. A 30-second sweep releases them, and so does every booking request.
- An idempotency key of sha256(user | trip | seats | 10-minute window) makes double-submits harmless.
- The wallet is debited inside the confirming transaction, guarded so it can never go below 0.
- Limits:
  - At most 6 passengers per booking.
  - At most 60 days ahead.
  - Booking closes 60 minutes before departure.
  - At most 3 active bookings per trip.
- Refunds: 90% more than 24 hours before departure, 50% within 24 hours, and none within 2 hours.
- Only the owner can view or cancel a booking, and admins cannot book. Every rejection is audit-logged.

## Data model

```mermaid
erDiagram
  users ||--o{ bookings : makes
  cities ||--o{ routes : "from/to"
  routes ||--o{ trips : runs
  trips ||--o{ seats : has
  bookings ||--o{ booking_passengers : lists
  bookings }o--|| trips : for
  users ||--o{ workflow_runs : asks
  workflow_runs ||--o{ workflow_steps : records
  workflow_runs |o--o{ bookings : "led to"
  users ||--o{ ai_usage : spends
  users ||--o{ audit_log : acts
  llm_cache
  prompt_versions
```

## Code map

```
server/src/
  config/        env + model catalogue (₹ prices, per-task temperature/max_tokens/top_p)
  llm/           adapters (gemini, openai-compatible, mock), gateway, router, budget, health, tokens
  prompts/       versioned prompts, registered into prompt_versions at startup
  schemas/       extraction schema (Zod) + API request schemas
  orchestrator/  pipeline.ts — the 15 stages
  rules/         requestChecks (conflicts, injection) + bookingRules
  services/      tripSearch, booking, admin
  db/            schema, connection, repositories (all SQL lives here), seed
  eval/          the 10 evaluation cases
  routes/        auth, trips, bookings, assistant, admin, health
client/src/
  components/assistant/  AssistantChat, WorkflowTimeline, ModelComparison, ResolutionPanels
  pages/                 traveller pages + admin (dashboard, trips, Audit & Usage, Eval Lab)
```
