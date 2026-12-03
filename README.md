# Incident War Room

> **Autonomous Multi-Agent Incident Response & Root-Cause Analysis Platform**
>
> A production-oriented multi-agent AI system built with LangGraph that investigates microservice outages across logs, metrics, distributed traces, and deployment history, debates competing hypotheses, enforces safety policies on remediations, streams live updates to a War Room dashboard, and drafts the postmortem.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](pyproject.toml)
[![Security Policy](https://img.shields.io/badge/Security-Policy-green.svg)](SECURITY.md)
[![Build Log](https://img.shields.io/badge/Trace-BUILD__LOG.md-orange.svg)](BUILD_LOG.md)
[![Project Blueprint](https://img.shields.io/badge/Blueprint-PROJECT__BLUEPRINT.md-purple.svg)](PROJECT_BLUEPRINT.md)

> **Project Status:** Under active, milestone-driven development. See [`PROJECT_BLUEPRINT.md`](PROJECT_BLUEPRINT.md) for the complete end-to-end build plan and [`BUILD_LOG.md`](BUILD_LOG.md) for the continuous change log.

---

## Table of Contents

- [Why Incident War Room](#why-incident-war-room)
- [Architecture](#architecture)
- [Agent Roster](#agent-roster)
- [Full Project Structure](#full-project-structure)
- [Tech Stack & Observability](#tech-stack--observability)
- [Security & Governance](#security--governance)
- [Demo Failure Scenarios & Evals](#demo-failure-scenarios--evals)
- [Getting Started](#getting-started)
- [Roadmap](#roadmap)
- [Licenses](#licenses)

---

## Why Incident War Room

When a production microservice degrades or crashes, on-call engineers must manually jump between Grafana dashboards, Prometheus alerts, Loki logs, Jaeger traces, recent Git deploys, and past postmortems under high time pressure.

**Incident War Room** automates that investigation end to end while keeping humans in control of high-risk actions:

1. **Correlates every signal in parallel** — logs, metrics, traces, deploys, runbooks, and historical incidents.
2. **Adversarial verification** — a dedicated `skeptic` agent challenges proposed root causes against contradicting evidence before ranking.
3. **Policy-guarded remediation** — `safety_checker` validates proposed fixes against YAML policies (`safety.yaml`) with human approval enforced by default.
4. **Self-contained chaos & evaluation harness** — ships with demo microservices, Locust load generation, YAML-driven fault injection, and golden-incident accuracy tests.

---

## Architecture

```mermaid
flowchart TD
    Alert([Incident Alert / Anomaly]) --> Triage[Triage Agent]

    subgraph Investigators["Parallel Evidence Gathering"]
        Triage --> Logs[Log Analyst<br/>Loki / Promtail]
        Triage --> Metrics[Metrics Analyst<br/>Prometheus / Grafana]
        Triage --> Traces[Trace Analyst<br/>Jaeger / OTel]
        Triage --> Deploys[Deploy Inspector<br/>Git / Release History]
        Triage --> Past[Past Incident Retriever<br/>pgvector / Pinecone]
        Triage --> Runbooks[Runbook Retriever<br/>pgvector / Pinecone]
    end

    Logs & Metrics & Traces & Deploys & Past & Runbooks --> HypGen[Hypothesis Generator]
    HypGen --> Skeptic[Skeptic Agent<br/>Contradiction Check]
    Skeptic --> Ranker[Ranker Agent<br/>Confidence Scoring]
    Ranker --> Planner[Remediation Planner]
    Planner --> Safety[Safety Checker<br/>policies/safety.yaml]

    Safety --> Comms[Communicator Agent]
    Safety --> Postmortem[Postmortem Writer]
    Comms --> UI[React + WebSocket<br/>War Room Dashboard]

    subgraph Observability["Telemetry & Dashboards"]
        Services[Demo Microservices<br/>gateway / orders / payments / inventory]
        Services -->|Metrics| Prom[Prometheus]
        Services -->|JSON Logs| Loki[Promtail -> Loki]
        Services -->|OTLP Traces| Jaeger[Jaeger]
        Prom & Loki & Jaeger --> Grafana[Grafana Dashboards]
    end
```

---

## Agent Roster

| Agent | Module | Responsibility |
|---|---|---|
| `triage` | `agent/warroom_agent/agents/triage.py` | Classifies incident severity/scope and selects relevant investigators |
| `log_analyst` | `agent/warroom_agent/agents/log_analyst.py` | Queries Loki for structured JSON error bursts and stack traces |
| `metrics_analyst` | `agent/warroom_agent/agents/metrics_analyst.py` | Queries Prometheus for latency spikes, error rates, and resource saturation |
| `trace_analyst` | `agent/warroom_agent/agents/trace_analyst.py` | Inspects Jaeger distributed traces to pinpoint failing or slow hops |
| `deploy_inspector` | `agent/warroom_agent/agents/deploy_inspector.py` | Correlates recent commits, config changes, and releases |
| `past_incident_retriever` | `agent/warroom_agent/agents/past_incident_retriever.py` | Retrieves semantically similar historical incidents (`pgvector` / Pinecone) |
| `runbook_retriever` | `agent/warroom_agent/agents/runbook_retriever.py` | Fetches relevant operational runbooks for the affected service |
| `hypothesis_generator` | `agent/warroom_agent/agents/hypothesis_generator.py` | Synthesizes `EvidenceCard` findings into candidate `Hypothesis` objects |
| `skeptic` | `agent/warroom_agent/agents/skeptic.py` | Challenges each hypothesis and logs `skeptic_objections` from counter-evidence |
| `ranker` | `agent/warroom_agent/agents/ranker.py` | Scores and ranks surviving hypotheses by confidence and evidence reliability |
| `remediation_planner` | `agent/warroom_agent/agents/remediation_planner.py` | Drafts `Remediation` steps with blast radius and rollback plan |
| `safety_checker` | `agent/warroom_agent/agents/safety_checker.py` | Enforces `policies/safety.yaml` and human-approval guardrails |
| `communicator` | `agent/warroom_agent/agents/communicator.py` | Publishes structured status updates to the live WebSocket dashboard |
| `postmortem_writer` | `agent/warroom_agent/agents/postmortem_writer.py` | Generates the final blameless postmortem report |

---

## Full Project Structure

Legend: `[ready]` = implemented/populated, `[scaffold]` = directory/file placeholder ready for implementation, `[planned]` = scheduled in roadmap.

```text
warroom/
├── README.md                              # [ready] Project documentation & architecture
├── PROJECT_BLUEPRINT.md                   # [ready] Complete end-to-end structure & phase roadmap
├── BUILD_LOG.md                           # [ready] Continuous trace of all changes & checks
├── LICENSE                                # [ready] MIT License
├── SECURITY.md                            # [ready] Security policy & architecture controls
├── pyproject.toml                         # [ready] Root Python 3.12+, Ruff, Pytest config
├── docker-compose.yml                     # [ready] Local stack (Postgres active; observability & services incremental)
├── .env.example                           # [ready] Environment variable template (never commit .env)
├── .gitignore                             # [ready] Git ignore rules
│
├── agent/                                 # [scaffold] LangGraph multi-agent system
│   ├── pyproject.toml
│   └── warroom_agent/
│       ├── __init__.py
│       ├── main.py                        # FastAPI / WebSocket entry point
│       ├── graph.py                       # LangGraph state machine & routing
│       ├── state.py                       # Shared IncidentState schema
│       ├── policies/
│       │   └── safety.yaml                # Guardrails & approval policies
│       ├── agents/                        # 14 specialist agents (see Agent Roster)
│       └── tools/
│           ├── prometheus.py              # PromQL query tool
│           ├── loki.py                    # LogQL query tool
│           ├── jaeger.py                  # Trace lookup tool
│           ├── git_deploys.py             # Deploy & diff inspection tool
│           └── vector_search.py           # pgvector / Pinecone similarity search
│
├── services/                              # Demo microservices under investigation
│   ├── common/                            # [ready] Shared warroom-common library
│   │   ├── pyproject.toml
│   │   └── warroom_common/
│   │       ├── __init__.py
│   │       ├── logging.py                 # Structured JSONFormatter logger
│   │       ├── models.py                  # EvidenceCard, Hypothesis, Remediation
│   │       └── tracing.py                 # OpenTelemetry + FastAPI OTLP instrumentation
│   ├── payments/                          # [ready] FastAPI payments service + Dockerfile
│   │   ├── Dockerfile
│   │   └── main.py
│   ├── gateway/                           # [scaffold] API gateway service
│   ├── orders/                            # [scaffold] Orders service (Postgres-backed)
│   └── inventory/                         # [scaffold] Inventory service
│
├── infra/                                 # Observability & database infrastructure
│   ├── postgres/
│   │   └── init.sql                       # [ready] pgvector extension, runbooks, past_incidents, orders, payments
│   ├── prometheus/
│   │   └── prometheus.yml                 # [scaffold] Scrape targets & alert rules
│   ├── grafana/                           # [planned] Datasources & pre-provisioned dashboards
│   │   ├── provisioning/
│   │   │   ├── datasources/               # Prometheus, Loki, Jaeger datasources
│   │   │   └── dashboards/                # Service health, RED metrics, War Room KPIs
│   ├── loki/
│   │   └── loki-config.yml                # [scaffold] Log retention & storage config
│   ├── promtail/
│   │   └── promtail-config.yml            # [scaffold] Container JSON log shipping
│   └── jaeger/                            # [scaffold] OTLP collector config
│
├── fault_injector/                        # [scaffold] Controlled chaos & outage simulator
│   ├── pyproject.toml
│   └── scenarios/
│       ├── bad_deploy.yaml                # Faulty release regression
│       ├── db_lock.yaml                   # Long-held Postgres lock contention
│       └── memory_leak.yaml               # Gradual memory exhaustion / OOM
│
├── loadtest/                              # [scaffold] Baseline synthetic traffic
│   └── locustfile.py
│
├── evals/                                 # [scaffold] Agent accuracy & regression suite
│   ├── pyproject.toml
│   ├── test_root_cause_accuracy.py
│   └── golden_incidents/                  # Ground-truth incident fixtures
│
└── frontend/                              # [scaffold] React + TypeScript + Vite dashboard
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── store.ts                       # Client state store
        ├── ws.ts                          # Live WebSocket client
        └── components/
            ├── IncidentHeader.tsx
            ├── EvidenceFeed.tsx
            ├── HypothesisBoard.tsx
            ├── DebatePanel.tsx
            ├── RemediationCard.tsx
            └── CommsFeed.tsx
```

---

## Tech Stack & Observability

| Layer | Technologies |
|---|---|
| **Multi-Agent AI** | Python 3.12+, LangGraph, LangChain, Pydantic v2, LangSmith (tracing & evals) |
| **Metrics & Dashboards** | **Prometheus** (metrics scraping & alerting), **Grafana** (unified dashboards for RED metrics, logs, and traces) |
| **Logging** | Structured JSON logging (`warroom_common.logging`), Promtail, Grafana Loki |
| **Distributed Tracing** | OpenTelemetry SDK + FastAPI auto-instrumentation (`warroom_common.tracing`), OTLP HTTP (`4318`), Jaeger |
| **Data & Vector Search** | PostgreSQL 16 + `pgvector` (`vector(1536)` with IVFFlat cosine indexes), Pinecone (optional) |
| **Microservices** | FastAPI, Docker, `warroom-common` |
| **Frontend** | React, TypeScript, Vite, WebSockets |
| **Quality & Testing** | Ruff (`E`, `F`, `I`, `UP`, `B`), Pytest, Locust |

---

## Security & Governance

Production-grade reliability requires strict safety boundaries around autonomous AI agents. See [`SECURITY.md`](SECURITY.md) for the full policy. Key principles built into this repository:

* **Human-in-the-Loop Guardrails:** `Remediation.requires_human_approval` defaults to `True` (`services/common/warroom_common/models.py`), and all proposed actions must pass `safety_checker` against `agent/warroom_agent/policies/safety.yaml`.
* **Secrets Isolation:** `.env` is gitignored; only `.env.example` is committed. API keys (`OPENAI_API_KEY`, `GOOGLE_API_KEY`, `LANGSMITH_API_KEY`, `PINECONE_API_KEY`) and DB credentials are injected via environment variables.
* **Least-Privilege & Container Hardening:** Microservices are structured for isolated Docker networks, non-root container execution, Pydantic input validation, and structured log sanitization to avoid leaking credentials or PII into Loki or LLM prompts.
* **Blast-Radius Containment:** `fault_injector/` scenarios are isolated to local/staging Docker stacks and never target external environments.

---

## Demo Failure Scenarios & Evals

| Scenario | File | Simulated Failure | Expected Investigation Signal |
|---|---|---|---|
| `bad_deploy` | `fault_injector/scenarios/bad_deploy.yaml` | Faulty release degrades endpoint latency/errors | Deploy Inspector + Metrics/Logs spike correlation |
| `db_lock` | `fault_injector/scenarios/db_lock.yaml` | Long-held PostgreSQL lock blocks transactions | Jaeger slow DB spans + Postgres lock metrics/logs |
| `memory_leak` | `fault_injector/scenarios/memory_leak.yaml` | Unbounded memory growth leads to OOM/degradation | Prometheus memory trend + container restart logs |

`evals/test_root_cause_accuracy.py` evaluates the agent graph against `evals/golden_incidents/` to measure root-cause precision and citation accuracy.

---

## Getting Started

### Prerequisites
* Docker & Docker Compose
* Python `>=3.12` (with `uv` or `pip`)
* Node.js `>=20` (for `frontend/`, once implemented)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/mudasir-007/Warroom.git
cd Warroom
cp .env.example .env
# Edit .env with your PostgreSQL credentials and LLM / LangSmith / Pinecone keys
```

### 2. Start Local Infrastructure (Step 1: PostgreSQL + pgvector)

```bash
docker compose up -d
docker compose ps
```

`infra/postgres/init.sql` automatically initializes the `vector` extension, `runbooks`, `past_incidents`, `orders`, and `payments` tables on first boot.

### 3. Developer Tooling (Linting & Tests)

```bash
ruff check .
pytest
```

### 4. Track Every Change

All incremental milestones, file edits, and verification runs are logged chronologically in [`BUILD_LOG.md`](BUILD_LOG.md).

---

## Roadmap

- [x] Root project scaffold, `pyproject.toml`, `.env.example`, `.gitignore`
- [x] Continuous change tracking (`BUILD_LOG.md`), `LICENSE`, `SECURITY.md`, and production `README.md`
- [x] PostgreSQL 16 + `pgvector` schema (`infra/postgres/init.sql`) and Compose service
- [x] Shared package `warroom-common` (JSON logging, OTel tracing, Prometheus metrics, Pydantic domain models)
- [x] Initial `payments` microservice scaffold (`services/payments/`)
- [x] Observability stack in `docker-compose.yml` (**Prometheus**, **Grafana**, **Loki**, **Promtail**, **Jaeger**)
- [x] Demo microservices (`gateway`, `orders`, `payments`, `inventory`) + unit tests
- [x] Locust baseline traffic generator (`loadtest/`)
- [x] Fault injector CLI & scenarios (`bad_deploy`, `db_lock`, `memory_leak`)
- [x] Agent shared state, tool integrations, and LangGraph workflow (`agent/`)
- [x] All 14 specialist agents, `safety.yaml` policy engine, and WebSocket event stream
- [x] React + TypeScript live War Room dashboard (`frontend/`)
- [x] Golden incidents dataset, accuracy evaluation suite (`evals/`), and LangSmith tracing
- [x] CI/CD pipeline (GitHub Actions for Ruff, Pytest, Docker builds, security scanning)

---

## Licenses

* **Project License:** This repository is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for full terms.
* **Observability & Infrastructure Components (Runtime Dependencies):**
  * **Prometheus**, **Jaeger**, **OpenTelemetry**, **LangChain/LangGraph** (MIT) — Apache-2.0 / MIT
  * **Grafana**, **Loki**, **Promtail** — AGPL-3.0 (run as external containers via Docker Compose, not statically linked)
  * **PostgreSQL & pgvector** — PostgreSQL License