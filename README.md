<div align="center">

# Incident War Room

**An autonomous multi-agent incident-response platform built with LangGraph, FastAPI, OpenTelemetry, Prometheus, Loki, Jaeger, Grafana, PostgreSQL (`pgvector`), and React.**

Correlates live metrics, logs, traces, deploy history, past incidents, and runbooks in parallel; ranks corroborated root-cause hypotheses; enforces deterministic safety guardrails (`safety.yaml`) and human sign-off; drafts blameless postmortems; and runs alongside a live fault-injectable microservice sandbox.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](pyproject.toml)
[![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-1C3C3C.svg)](https://github.com/langchain-ai/langgraph)
[![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TypeScript-0EA5E9.svg)](frontend/README.md)
[![Live Demo](https://img.shields.io/badge/Live-Vercel%20%2B%20Render%20%2B%20Neon-10B981.svg)](#live-cloud-deployment)

</div>

---

## Table of Contents

[Overview](#overview) | [Live Cloud Deployment](#live-cloud-deployment) | [System Architectures (4 Views)](#system-architectures) |
[14-Agent Roster](#14-agent-roster) | [Data Contracts & Scoring](#data-contracts-and-scoring) | [Sandbox & Fault Injection](#sandbox-and-fault-injection) |
[Observability Stack](#observability-stack) | [Frontend Operator Console](#frontend-operator-console) | [Repository Layout](#repository-layout) |
[Quick Start (Local Docker)](#quick-start-local-docker) | [Configuration](#configuration) | [API Reference](#api-reference) |
[Testing & Evaluation](#testing-and-evaluation) | [Security Model](#security-model) | [Known Limitations & Roadmap](#known-limitations-and-roadmap) | [License](#license-and-third-party-components)

---

## Overview

During a production outage, an on-call engineer normally has to pivot across Prometheus metrics, Loki logs, Jaeger traces, git deploy history, past postmortems, and runbooks under pressure.

**Incident War Room** separates **probabilistic LLM reasoning** from **deterministic telemetry collection, scoring, and safety enforcement**:

- **Parallel 6-signal investigation:** Six specialist investigators query Prometheus, Loki, Jaeger, `git log`, `past_incidents`, and `runbooks` simultaneously and emit typed, redacted `EvidenceCard` objects.
- **Adversarial review & explainable ranking:** `hypothesis_generator` proposes candidate root causes citing evidence IDs, `skeptic` challenges single-source or low-reliability claims, and `ranker` scores survivors using a deterministic weighted formula.
- **Policy-as-code & human-in-the-loop gate:** `safety_checker` validates every proposed remediation against `agent/warroom_agent/policies/safety.yaml` (destructive blocklist, `allowed_action_keywords`, blast radius, risk level, mandatory rollback plan) and enforces human approval (`409 Conflict` if blocked).
- **Live streaming cockpit & self-contained sandbox:** Streams node-by-node updates over WebSocket to a dark/light React 18 console (`frontend/`) paired with four instrumented target microservices (`gateway` → `orders` → `inventory` & `payments`) and a chaos/traffic lab.
- **Works online or offline:** Uses **Groq → Gemini → optional OpenAI** failover when API keys are set and falls back cleanly to deterministic rule paths when offline.

---

## Live Cloud Deployment

The platform runs locally via `docker compose up -d` and is also deployed across **Vercel**, **Render**, and **Neon**:

| Layer | Cloud Host | Live Endpoint |
|---|---|---|
| **Operator Console** | Vercel (`frontend/`) | https://warroom-ten-omega.vercel.app |
| **Control Plane & 14 Agents** | Render (`agent/Dockerfile`) | https://warroom-agent.onrender.com |
| **API Gateway (Target App)** | Render (`services/gateway/Dockerfile`) | https://warroom-gateway.onrender.com |
| **Orders / Inventory / Payments** | Render (`services/*/Dockerfile`) | `warroom-orders`, `warroom-inventory`, `warroom-payments` on `.onrender.com` |
| **PostgreSQL 16 + pgvector** | Neon Serverless (`neondb`) | Persists `warroom_incidents`, `runbooks`, `past_incidents`, `orders`, `payments`, `inventory` |
| **Grafana** | Render (`infra/grafana/Dockerfile.cloud`) | https://warroom-grafana.onrender.com |
| **Prometheus** | Render (`infra/prometheus/Dockerfile.cloud`) | https://warroom-prometheus.onrender.com |
| **Loki** | Render (`infra/loki/Dockerfile.cloud`) | https://warroom-loki.onrender.com |
| **Jaeger** | Render (`infra/jaeger/Dockerfile.cloud`) | https://warroom-jaeger.onrender.com |
| **Alertmanager** | Render (`infra/alertmanager/Dockerfile.cloud`) | https://warroom-alertmanager.onrender.com |

> [!NOTE]
> Render Free services spin down after 15 minutes of inactivity and take ~30–50 seconds to cold-start on the first request.

---

## System Architectures

To make every layer easy to reason about, the architecture is broken into **four focused views**.

### 1. End-to-End Platform & Multi-Cloud Topology

How the React operator console, War Room agent service, target microservices, PostgreSQL storage, and observability backends connect in both local Docker Compose and cloud production.

```mermaid
flowchart LR
    Operator["On-Call Engineer Browser"] -->|"HTTPS + WSS"| UI["React 18 Console (Vercel or Nginx :5173)"]
    UI -->|"REST + WS /ws/incidents"| Agent["War Room Agent API (FastAPI + LangGraph :8080)"]

    Agent <-->|"Incidents + Runbooks + Past Incidents"| DB[("PostgreSQL 16 + pgvector")]
    Agent -->|"Groq -> Gemini -> OpenAI"| LLM["LLM Providers + LangSmith"]

    Agent -->|"Query PromQL / LogQL / Traces"| ObsRead["Prometheus + Loki + Jaeger"]
    Agent -->|"Traffic Burst & Fault Control"| GW["Gateway (:8000)"]

    subgraph Sandbox["Target Microservices"]
        GW --> ORD["Orders (:8000)"]
        ORD --> INV["Inventory (:8000)"]
        ORD --> PAY["Payments (:8000)"]
        ORD & INV & PAY --> DB
    end

    Sandbox -->|"Metrics /metrics"| Prom["Prometheus (:9090)"]
    Sandbox -->|"JSON Logs (Promtail or HTTP Push)"| Loki["Loki (:3100)"]
    Sandbox -->|"OTLP HTTP /v1/traces"| Jaeger["Jaeger (:16686 / :4318)"]
    Prom -->|"Firing Alerts"| AM["Alertmanager (:9093)"]
    AM -->|"POST /alerts/prometheus"| Agent
    Prom & Loki & Jaeger --> Grafana["Grafana Unified UI (:3000)"]
```

### 2. 14-Agent LangGraph Orchestration & Fan-Out / Fan-In Pipeline

Defined in [`agent/warroom_agent/graph.py`](agent/warroom_agent/graph.py) over shared typed `IncidentState` ([`state.py`](agent/warroom_agent/state.py)). Parallel nodes write to `evidence`, `comms`, and `timeline` using `Annotated[list, operator.add]` reducers so concurrent results merge without overwriting.

```mermaid
flowchart TD
    Start(["POST /incidents or /alerts/prometheus"]) --> Triage["1. triage (Severity + Investigator Selection)"]

    Triage -->|"Conditional fan-out"| LogA["2. log_analyst (Loki)"]
    Triage -->|"Conditional fan-out"| MetA["3. metrics_analyst (Prometheus)"]
    Triage -->|"Conditional fan-out"| TrcA["4. trace_analyst (Jaeger)"]
    Triage -->|"Conditional fan-out"| DepA["5. deploy_inspector (git log)"]
    Triage -->|"Conditional fan-out"| PastA["6. past_incident_retriever (Postgres)"]
    Triage -->|"Conditional fan-out"| RunA["7. runbook_retriever (Postgres)"]

    LogA & MetA & TrcA & DepA & PastA & RunA -->|"Fan-in EvidenceCards"| Hyp["8. hypothesis_generator"]
    Hyp --> Skeptic["9. skeptic (Challenge Single-Source & Low Reliability)"]
    Skeptic --> Ranker["10. ranker (Weighted Score & Order)"]
    Ranker --> Planner["11. remediation_planner (Action + Blast Radius + Rollback)"]
    Planner --> Safety["12. safety_checker (safety.yaml Policy Gate)"]

    Safety -->|"Parallel output"| Comms["13. communicator"]
    Safety -->|"Parallel output"| PM["14. postmortem_writer"]

    Comms & PM --> Wait(["awaiting_approval -> POST /remediation/decision"])
    Wait -->|"Approved in local sandbox"| Exec["execute_sandbox_remediation -> resolved"]
```

### 3. LLM Failover Gateway, Redaction & Deterministic Safety Engine

How [`llm.py`](agent/warroom_agent/llm.py), [`logging.py`](services/common/warroom_common/logging.py), and [`safety_checker.py`](agent/warroom_agent/agents/safety_checker.py) prevent secret leaks, handle provider outages, and block unsafe remediations even if an LLM suggests one.

```mermaid
flowchart TD
    Prompt["Agent Prompt Input"] --> Redact["redact_sensitive_text (Masks sk-, gsk_, lsv2_, pcsk_, AQ., Bearer, DB passwords)"]
    Redact --> Order["LLM_PROVIDER_ORDER: groq -> gemini -> openai"]

    Order --> CB{"Circuit Breaker CLOSED?"}
    CB -->|"OPEN (3 failures -> 30s cooldown)"| Order
    CB -->|"CLOSED"| Call["Provider HTTP / LangChain Call (fast or reasoning model)"]

    Call -->|"429 / 5xx / Timeout"| Retry{"First Attempt?"}
    Retry -->|"Yes"| Backoff["Backoff 350ms -> Retry"] --> Call
    Retry -->|"No"| Fail["record_failure -> Next Provider"] --> Order

    Call -->|"JSON Object"| Ok["record_success -> Structured Dict"]
    Order -->|"All Exhausted or Unconfigured"| Fallback["Deterministic Rule Fallback (Never Crashes)"]

    subgraph Gate["Deterministic Safety Gate (safety_checker.py)"]
        Rem["Proposed Remediation"] --> Block["Check blocked_patterns (drop table, rm -rf, --force)"]
        Block --> Allow["Check allowed_action_keywords (rollback, restart, kill_query, ...)"]
        Allow --> Blast["Check allowed_risk_levels + restricted_blast_radius + rollback_plan"]
        Blast --> ForceHITL["Force requires_human_approval = True"]
        ForceHITL -->|"Any Violation"| Blocked["safety_approved = False (API rejects approve with HTTP 409)"]
        ForceHITL -->|"All Rules Pass"| Ready["safety_approved = True (Awaits Operator Sign-Off)"]
    end
```

### 4. Microservice Sandbox, Saga Compensation & Dual-Mode Telemetry Pipeline

How the target application (`services/`) simulates realistic distributed failures and ships metrics, logs, and traces in both local Docker Compose and single-port cloud Render containers.

```mermaid
flowchart LR
    Trigger["Loadtest (Locust) / Sandbox Lab / Fault CLI"] -->|"POST /checkout"| GW["gateway (Rate Limit + Security Headers)"]
    GW -->|"POST /orders"| ORD["orders"]
    ORD -->|"POST /reserve"| INV["inventory (Postgres FOR UPDATE / RSS Leak)"]
    ORD -->|"POST /charge"| PAY["payments (Simulated 5xx + Latency Hook)"]
    ORD -->|"Compensate on Charge Failure -> POST /release"| INV

    subgraph Signals["warroom_common Instrumentation"]
        M["RED + Process RSS (/metrics)"] --> Prom["Prometheus (5s local / 15s cloud HTTPS)"]
        L["Redacted JSON Logs (trace_id + UTC ms)"] -->|"Local: Promtail Docker SD"| Loki["Loki"]
        L -->|"Cloud: Non-blocking _LokiPushHandler"| Loki
        T["OpenTelemetry FastAPI + HTTPX Spans"] -->|"OTLP HTTP /v1/traces"| Jaeger["Jaeger (:4318 local / Nginx single-port cloud)"]
    end

    ORD & INV & PAY & GW --> Signals
```

---

## 14-Agent Roster

All agents live in [`agent/warroom_agent/agents/`](agent/warroom_agent/agents/) and follow `run(state) -> partial state update`:

| # | Agent | Stage | Reads | Produces | Execution |
|---|---|---|---|---|---|
| 1 | `triage` | Intake | `title`, `service`, `alert_payload` | `severity`, `selected_investigators` | LLM-optional (`tier="fast"`) |
| 2 | `log_analyst` | Parallel | Loki logs + `alert_payload.logs` | Up to 5 log `EvidenceCard`s | Deterministic |
| 3 | `metrics_analyst` | Parallel | Prometheus RED/RSS + `alert_payload.metrics` | Cards for 5xx > 0, p95 > 0.5 s, RSS > 128 MB | Deterministic |
| 4 | `trace_analyst` | Parallel | Jaeger traces + `alert_payload.traces` | Cards for error spans or max duration > 500 ms | Deterministic |
| 5 | `deploy_inspector` | Parallel | `git log` (`REPO_PATH`) + `alert_payload.deploys` | Up to 3 recent commit change cards | Deterministic |
| 6 | `past_incident_retriever` | Parallel | Postgres `past_incidents` + payload | Up to 3 historical match cards | Deterministic |
| 7 | `runbook_retriever` | Parallel | Postgres `runbooks` table | Matching operational runbook cards | Deterministic |
| 8 | `hypothesis_generator` | Reasoning | All collected `EvidenceCard`s | Up to 4 hypotheses citing valid evidence IDs | LLM-optional (`tier="reasoning"`) |
| 9 | `skeptic` | Reasoning | `hypotheses`, `evidence` | Objections; status `challenged` or `corroborated` | Deterministic |
| 10 | `ranker` | Reasoning | `hypotheses`, `evidence` | Ordered `ranked_hypotheses` | Deterministic |
| 11 | `remediation_planner` | Action | Top-ranked root cause & service | `Remediation` (`kill_query`, `restart`, `rollback`, `investigate`) | Deterministic |
| 12 | `safety_checker` | Action | `remediation`, `safety.yaml` | `safety_approved`, `safety_violations`, forced HITL | Deterministic |
| 13 | `communicator` | Output | Ranked hypotheses, safety verdict | Operator-ready status messages (`comms`) | Deterministic |
| 14 | `postmortem_writer` | Output | Full `IncidentState` & `timeline` | Blameless Markdown postmortem | Deterministic |

---

## Data Contracts and Scoring

Shared Pydantic v2 models in [`services/common/warroom_common/models.py`](services/common/warroom_common/models.py):

| Model | Key Fields |
|---|---|
| `EvidenceCard` | `id`, `source`, `service`, `timestamp`, `summary`, `raw_ref`, `reliability` (`0.0–1.0`) |
| `Hypothesis` | `id`, `root_cause`, `evidence_ids`, `confidence` (`0.0–1.0`), `skeptic_objections`, `status` |
| `Remediation` | `action`, `risk`, `blast_radius`, `rollback_plan`, `requires_human_approval` (default `True`) |

**Deterministic Ranking Formula** ([`agents/ranker.py`](agent/warroom_agent/agents/ranker.py)):

```text
adjusted = confidence * 0.60
         + avg_evidence_reliability * 0.40
         + 0.08 * min(distinct_sources, 3)
         - 0.12 * len(skeptic_objections)
clamped to [0.05, 0.99]
```

Both the backend ranker and the frontend **"Why this score"** inspector compute and display this exact formula.

---

## Sandbox and Fault Injection

The target application (`gateway` → `orders` → `inventory` & `payments`) exposes `/_fault` hooks gated behind `WARROOM_ENV=local`, controllable via CLI (`fault_injector/`), Makefile, or directly from the **Sandbox & Chaos** UI (`/sandbox`).

| Scenario | Target Service | Failure Mode | Expected Telemetry & Root Cause |
|---|---|---|---|
| `bad_deploy` | `payments` | High 5xx error rate (`0.8`) + injected latency (`850 ms`) | Prometheus 5xx & p95 spike, Loki error logs, Jaeger error spans, git deploy correlation |
| `db_lock` | `inventory` | Holds uncommitted `SELECT ... FOR UPDATE` row lock on `SKU-LAPTOP` | Checkout timeouts, long `inventory_reserve` traces, Loki lock warnings |
| `memory_leak` | `inventory` | Retains unbounded in-memory byte chunks (`> 128 MB`) | Prometheus `process_resident_memory_bytes` RSS climb & saturation |

CLI usage:

```bash
make fault-bad-deploy
make fault-db-lock
make fault-memory-leak
make fault-reset
```

Optional baseline traffic with Locust:

```bash
locust -f loadtest/locustfile.py --host http://localhost:8000
```

---

## Observability Stack

Every microservice and the agent API emit all three telemetry signals through [`warroom_common`](services/common/warroom_common):

| Signal | Production Mechanism | Where to Inspect |
|---|---|---|
| **Metrics** | Prometheus RED (`http_requests_total`, `http_request_duration_seconds`, `http_requests_in_progress`) + `process_resident_memory_bytes` | Prometheus (`:9090`), Grafana `"Incident War Room — Services RED Metrics"` dashboard |
| **Logs** | Redacted structured JSON with UTC ms timestamps, `trace_id`, and `span_id`; shipped via **Promtail** (local) or **`_LokiPushHandler`** (`LOKI_PUSH_URL` in cloud) | Loki (`:3100`), Grafana Explore & Dashboard Live Logs panel |
| **Traces** | OpenTelemetry FastAPI + HTTPX auto-instrumentation + custom `charge_process` / `inventory_reserve` spans over OTLP HTTP | Jaeger (`:16686` local; Nginx single-port wrapper `/v1/traces` + UI in cloud) |
| **Alerting** | `ServiceDown`, `HighErrorRate`, `HighRequestLatencyP95` in [`infra/prometheus/alerts.yml`](infra/prometheus/alerts.yml) → Alertmanager → `POST /alerts/prometheus` | Alertmanager (`:9093`) |

---

## Frontend Operator Console

Rebuilt in `frontend/` with React 18, TypeScript (`strict`), Vite, Zustand, React Router, self-hosted `@fontsource/inter` & `@fontsource/jetbrains-mono`, and `lucide-react` (strict CSP, zero external CDNs). See [`frontend/README.md`](frontend/README.md) for details.

- **Command Center (`/`):** Health strip, live WS stream, searchable/filterable/sortable incidents table, and empty-state quick drill.
- **Incident War Room (`/incidents/:id`):** Sticky header with elapsed timer, clickable 5-stage 14-agent topology with Node Output Inspector, ranked hypotheses with evidence citation jumps and score breakdown, filterable/virtualized Evidence Board, Safety Gate confirmation dialog with explicit `409 Conflict` handling, copyable comms, and XSS-safe Markdown postmortem renderer with `.md` download.
- **Sandbox & Chaos (`/sandbox`):** Live microservice probes, Postgres inventory stock table, checkout traffic generator, and one-click fault injection + live investigation.
- **Agents Roster (`/agents`) & System Stack (`/system`):** 14-agent reference table, LLM circuit breaker states, live `/health` JSON, and clickable links to Grafana, Prometheus, Jaeger, and Alertmanager.
- **Global Utilities:** `Cmd/Ctrl + K` Command Palette, `C` shortcut for New Incident modal (with drill presets & JSON validator), Dark/Light theme toggle, toasts, ErrorBoundary, and offline `VITE_DEMO_MODE=true`.

---

## Repository Layout

```text
Warroom/
├── agent/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── tests/                       # Agent unit, failover, safety & sandbox tests
│   └── warroom_agent/
│       ├── main.py                  # FastAPI + asyncio.Queue WebSocket streaming + lifespan
│       ├── graph.py                 # 14-node LangGraph StateGraph
│       ├── state.py                 # IncidentState with operator.add reducers
│       ├── config.py                # Pydantic Settings + postgres:// normalization
│       ├── llm.py                   # Groq -> Gemini -> OpenAI failover, circuit breakers, redaction
│       ├── storage.py               # Durable warroom_incidents Postgres store + default seeding
│       ├── sandbox_api.py           # /sandbox/status, /sandbox/traffic, /sandbox/fault, safe reset
│       ├── agents/                  # 14 agent modules + _helpers.py
│       ├── tools/                   # prometheus.py, loki.py, jaeger.py, git_deploys.py, vector_search.py
│       └── policies/safety.yaml     # Blocked patterns, allowed keywords, blast radius, HITL rules
├── services/
│   ├── common/warroom_common/       # models.py, logging.py (+ Loki push), metrics.py, tracing.py, db.py
│   ├── gateway/ orders/ payments/ inventory/
│   └── tests/
├── frontend/                        # React 18 + TS + Vite console, Nginx CSP proxy, Vitest suite
├── fault_injector/                  # Scenario YAMLs (bad_deploy, db_lock, memory_leak) + safe CLI
├── evals/                           # Golden incident fixtures, root-cause accuracy & security evals
├── loadtest/                        # Locust traffic generator
├── infra/                           # postgres, prometheus, alertmanager, loki, promtail, jaeger, grafana
├── docker-compose.yml               # Full 13-container local stack
├── render.yaml                      # Multi-service Render Blueprint (app + observability)
├── Makefile                         # up, down, build, ps, logs, seed, test, lint, fault-*
└── .env.example                     # Environment template
```

---

## Quick Start (Local Docker)

### Prerequisites
- Docker and Docker Compose v2
- Python 3.12+ (for host tests, linting, and fault CLI)
- Node.js 20+ (for local frontend dev/tests)

### 1. Configure & Boot

```bash
git clone https://github.com/mudasir-007/Warroom.git
cd Warroom
cp .env.example .env
# Optional: set GROQ_API_KEY / GOOGLE_API_KEY / LANGSMITH_API_KEY in .env
make up
make ps
```

### 2. Local Endpoints

| Interface | URL | Notes |
|---|---|---|
| **War Room UI** | http://localhost:5173 | Dark/Light console + Sandbox Lab |
| **Agent API** | http://localhost:8080 | REST + `ws://localhost:8080/ws/incidents` |
| **Sandbox Gateway** | http://localhost:8000 | Target app `/items`, `/checkout`, `/health` |
| **Grafana** | http://localhost:3000 | User `admin` / password from `GRAFANA_ADMIN_PASSWORD` |
| **Prometheus** | http://localhost:9090 | Targets, PromQL, and alert rules |
| **Alertmanager** | http://localhost:9093 | Alert webhook router |
| **Jaeger** | http://localhost:16686 | Distributed trace UI |
| **Loki** | http://localhost:3100 | Log API (queried via Grafana / `log_analyst`) |

---

## Configuration

Copy `.env.example` to `.env` (never commit `.env`). Key variables:

| Variable | Default / Example | Purpose |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `warroom` / `change_me` / `warroom` | Postgres credentials |
| `DATABASE_URL` | `postgresql://warroom:change_me@localhost:5432/warroom` | Postgres connection string (`postgres://` auto-normalized) |
| `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` | `admin` / `change_me` | Grafana login |
| `LLM_PROVIDER_ORDER` | `groq,gemini,openai` | Ordered provider failover chain |
| `GROQ_API_KEY` / `GOOGLE_API_KEY` / `OPENAI_API_KEY` | empty | API keys (OpenAI optional; falls back to rules if none set) |
| `LLM_MODEL_GROQ` / `LLM_MODEL_GROQ_REASONING` | `qwen/qwen3.8-27b` / `openai/gpt-oss-120b` | Fast & reasoning Groq models |
| `LLM_MODEL_GOOGLE` / `LLM_MODEL_GOOGLE_REASONING` | `gemini-3.5-flash-lite` | Fast & reasoning Gemini models |
| `LANGSMITH_TRACING` / `LANGSMITH_API_KEY` / `LANGSMITH_PROJECT` | `false` / empty / `incident-war-room` | Optional LangSmith tracing |
| `AGENT_API_KEY` | empty | Optional API key protecting `POST` routes (`X-API-Key` or `Bearer`) |
| `LOKI_PUSH_URL` / `OTEL_EXPORTER_OTLP_ENDPOINT` | empty / `http://jaeger:4318` | Cloud Loki HTTP log shipper & OTLP trace collector |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Allowed HTTP CORS and WebSocket origins |

---

## API Reference

Base URL: `http://localhost:8080` (or `https://warroom-agent.onrender.com`). Invalid payloads return `422`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness, environment, active incident count, LLM circuit breaker status |
| `POST` | `/incidents` | Start investigation (`?wait=true` blocks until completion) |
| `POST` | `/alerts/prometheus` | Alertmanager webhook intake starting an investigation from firing alerts |
| `GET` | `/incidents` | List incidents, newest first |
| `GET` | `/incidents/{id}` | Full incident record and state |
| `POST` | `/incidents/{id}/remediation/decision` | Approve or reject remediation (`409 Conflict` if blocked by `safety.yaml`) |
| `GET` | `/sandbox/status` | Probes for microservices, Postgres, Prometheus, Loki, Jaeger, inventory, LLM circuits |
| `POST` | `/sandbox/traffic` | Generate real checkout/item requests through `gateway` |
| `POST` | `/sandbox/fault` | Inject/reset `bad_deploy`, `db_lock`, `memory_leak` (requires `WARROOM_ENV=local`) |
| `WS` | `/ws/incidents` | Live `snapshot`, `incident_started`, `node_update`, `incident_completed`, `remediation_decision`, `incident_error` (rejects untrusted origins with `1008`) |

---

## Testing and Evaluation

```bash
# Python unit, security, fault-injector & golden-incident eval suites
pytest -v fault_injector/tests agent/tests evals

# Service & common suites (or run inside warroom-gateway container with full OTel/Prometheus deps)
pytest -v

# Frontend static checks, Vitest suite & production build
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run test
npm --prefix frontend run build
```

Golden incidents in `evals/golden_incidents/` (`bad_deploy.json`, `db_lock.json`, `memory_leak.json`) verify root-cause ranking accuracy, `EvidenceCard` citation integrity, secret redaction, PromQL sanitization, and non-root container enforcement.

---

## Security Model

| Control | Implementation |
|---|---|
| **Human-in-the-loop gate** | `Remediation.requires_human_approval` is forced `True` by `safety_checker`; approving policy-blocked actions returns `409 Conflict` |
| **Deterministic policy** | [`safety.yaml`](agent/warroom_agent/policies/safety.yaml) enforces `blocked_patterns`, `allowed_action_keywords`, `allowed_risk_levels`, `restricted_blast_radius`, and `require_rollback_plan` |
| **Secret & PII redaction** | Masks API keys (`sk-`, `gsk_`, `lsv2_`, `pcsk_`, `AQ.`), `Bearer` tokens, `?key=` params, and DB URL passwords in both LLM prompts and structured JSON logs |
| **Input & query safety** | Pydantic validation + `^[a-zA-Z0-9_-]{1,64}$` service allowlist preventing PromQL/LogQL injection; strict tool timeouts |
| **Web & container hardening** | WebSocket `Origin` allowlist (`1008`), gateway sliding-window rate limiting (`429`), Nginx strict CSP (self-hosted fonts & icons), non-root `appuser` / `nginx-unprivileged` containers, `no-new-privileges` |

---

## Known Limitations and Roadmap

### Current Limitations
1. **Only `triage` and `hypothesis_generator` call LLMs:** Investigators, `skeptic`, `ranker`, `remediation_planner`, `communicator`, and `postmortem_writer` are deterministic rule/template stages.
2. **Keyword knowledge search:** `runbooks` and `past_incidents` queries use SQL `ILIKE` rather than semantic `pgvector` embeddings (`embedding vector(1536)` columns are provisioned in Postgres for future writes).
3. **Ephemeral cloud observability storage:** On Render Free tier, Prometheus/Loki/Jaeger containers use ephemeral `/tmp` storage and sleep after 15 minutes of idle time.
4. **No user-session RBAC yet:** Optional `AGENT_API_KEY` guards `POST` routes, but per-operator JWT/RBAC authentication is not implemented.

### Roadmap
- [ ] Populate `vector(1536)` embeddings and add hybrid `pgvector` + FTS retrieval for `past_incident_retriever` and `runbook_retriever`
- [ ] Add LLM-backed `skeptic` critique and tool-calling query refinement for investigators
- [ ] Add operator JWT authentication & role-based approval enforcement
- [ ] Persist LangGraph checkpoints via Postgres checkpointer for resumable `interrupt()` approvals
- [ ] Add GitHub Actions CI for `ruff`, `pytest`, `vitest`, and Docker image builds

---

## License and Third-Party Components

Released under the [MIT License](LICENSE). Runtime observability and database containers run as separate services:

| Component | License |
|---|---|
| Prometheus, Alertmanager, Jaeger, OpenTelemetry | Apache-2.0 |
| LangChain, LangGraph | MIT |
| Grafana, Loki, Promtail | AGPL-3.0 |
| PostgreSQL, pgvector | PostgreSQL License |
