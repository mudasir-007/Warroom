<div align="center">

# Incident War Room

**A multi-agent system that investigates microservice outages: it correlates metrics, logs, traces and deploys, ranks root-cause hypotheses, gates remediations behind a safety policy and human approval, and drafts the postmortem.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](pyproject.toml)
[![LangGraph](https://img.shields.io/badge/orchestration-LangGraph-1C3C3C.svg)](https://github.com/langchain-ai/langgraph)
[![Status](https://img.shields.io/badge/status-v0.1.0-orange.svg)](#project-status)

</div>

---

## Table of Contents

[Overview](#overview) | [Status](#project-status) | [How It Works](#how-it-works) | [Architecture](#architecture) |
[Agents](#agent-roster) | [Data Contracts](#data-contracts) | [Tech Stack](#tech-stack) | [Layout](#repository-layout) |
[Quick Start](#quick-start) | [Configuration](#configuration) | [API](#api-reference) |
[Fault Injection](#failure-scenarios-and-fault-injection) | [Observability](#observability) |
[Testing](#testing-and-evaluation) | [Security](#security-model) | [Limitations](#known-limitations) |
[Roadmap](#roadmap) | [Troubleshooting](#troubleshooting) | [Contributing](#contributing) | [License](#license-and-third-party-components)

---

## Overview

When a production service degrades, an on-call engineer has to jump between Grafana, Prometheus alerts, Loki logs,
Jaeger traces, recent deploys and old postmortems, all under time pressure.

Incident War Room automates the evidence-gathering and reasoning part of that workflow:

- **Parallel investigation** by six investigators over metrics, logs, traces, git history, past incidents and runbooks.
- **Evidence-first reasoning:** every finding is a typed `EvidenceCard`; hypotheses must cite evidence ids.
- **Adversarial review** by a skeptic stage, then **guarded remediation** behind a YAML policy and human approval.
- **Live dashboard** over WebSocket, plus demo services, fault injector and golden-incident evals in the same repo.

The whole stack runs locally with Docker Compose. No LLM key is required to try it.

---

## Project Status

`v0.1.0`: working end to end on a local stack. This is a portfolio-grade reference implementation, not a
hardened production service. Read the two sections below before relying on it.

### What is LLM-driven and what is deterministic

| Stage | Behaviour today |
|---|---|
| `triage` | LLM-assisted when a key is set; falls back to keyword rules |
| `hypothesis_generator` | LLM-assisted when a key is set; falls back to keyword rules |
| The 6 investigators | Deterministic Python: tool calls plus thresholds |
| `skeptic`, `ranker` | Deterministic scoring rules |
| `remediation_planner` | Template chosen by the top-ranked cause |
| `safety_checker` | Deterministic YAML policy engine (intentionally not an LLM) |
| `communicator`, `postmortem_writer` | Deterministic templates |

Without `OPENAI_API_KEY` or `GOOGLE_API_KEY` the full pipeline still completes using the rule-based paths.
See [Known Limitations](#known-limitations) for the gaps and [Roadmap](#roadmap) for how they will be closed.

---

## How It Works

1. An incident arrives through `POST /incidents` (or the Prometheus webhook `POST /alerts/prometheus`).
2. **Triage** assigns severity and picks investigators.
3. The selected investigators run **in parallel** and append `EvidenceCard`s to shared state.
4. **Hypothesis generator** proposes up to four candidate root causes that cite evidence ids.
5. **Skeptic** adds objections (no evidence, single-source, low reliability). **Ranker** rescores.
6. **Remediation planner** drafts an action, risk, blast radius and rollback plan.
7. **Safety checker** validates it against `safety.yaml` and forces human approval.
8. **Communicator** and **postmortem writer** run in parallel and finish the graph.
9. The incident waits in `awaiting_approval` until an operator approves or rejects it through the API or UI.

Ranking formula (see `agents/ranker.py`):

```text
adjusted = confidence*0.6 + avg_evidence_reliability*0.4
           + 0.08*min(distinct_sources, 3) - 0.12*skeptic_objections
clamped to [0.05, 0.99]
```

---

## Architecture

```mermaid
flowchart TD
    Alert([Incident alert]) --> Triage[Triage]

    subgraph Investigators["Parallel evidence gathering"]
        Triage --> Logs[Log analyst<br/>Loki]
        Triage --> Metrics[Metrics analyst<br/>Prometheus]
        Triage --> Traces[Trace analyst<br/>Jaeger]
        Triage --> Deploys[Deploy inspector<br/>git history]
        Triage --> Past[Past incident retriever<br/>Postgres]
        Triage --> Runbooks[Runbook retriever<br/>Postgres]
    end

    Logs & Metrics & Traces & Deploys & Past & Runbooks --> Hyp[Hypothesis generator]
    Hyp --> Skeptic[Skeptic]
    Skeptic --> Ranker[Ranker]
    Ranker --> Planner[Remediation planner]
    Planner --> Safety[Safety checker<br/>safety.yaml]
    Safety --> Comms[Communicator]
    Safety --> PM[Postmortem writer]
    Comms --> UI[React dashboard<br/>WebSocket]

    subgraph Target["System under investigation"]
        GW[gateway] --> ORD[orders]
        ORD --> INV[inventory]
        ORD --> PAY[payments]
    end

    Target -->|metrics| Prom[Prometheus]
    Target -->|JSON logs| Loki[Promtail to Loki]
    Target -->|OTLP traces| Jaeger[Jaeger]
    Prom & Loki & Jaeger --> Grafana[Grafana]
```

### Design principles

- **Typed shared state.** Fields written by parallel nodes (`evidence`, `comms`, `timeline`) use an `operator.add`
  reducer so concurrent writes merge instead of overwrite.
- **Graceful degradation.** Tool calls have timeouts and return empty results on failure; a dead backend never aborts a run.
- **Deterministic safety.** The remediation gate is a rule engine, not a model.
- **Injectable evidence.** Investigators merge fixtures from `alert_payload` with live data, which is how evals run offline.

---

## Agent Roster

All agents live in `agent/warroom_agent/agents/` and expose `run(state) -> partial state update`.

| # | Agent | Reads | Produces | LLM |
|---|---|---|---|---|
| 1 | `triage` | title, service, alert payload | severity, investigators to run | Optional |
| 2 | `log_analyst` | Loki plus `alert_payload.logs` | up to 5 log evidence cards | No |
| 3 | `metrics_analyst` | Prometheus RED plus `alert_payload.metrics` | cards for 5xx rate above 0, p95 above 0.5 s, RSS above 128 MB | No |
| 4 | `trace_analyst` | Jaeger plus `alert_payload.traces` | cards for traces with errors or max duration above 500 ms | No |
| 5 | `deploy_inspector` | `git log` for the service plus `alert_payload.deploys` | up to 3 change cards | No |
| 6 | `past_incident_retriever` | `past_incidents` table | up to 3 cards (keyword match) | No |
| 7 | `runbook_retriever` | `runbooks` table | runbook cards (keyword match) | No |
| 8 | `hypothesis_generator` | all evidence | up to 4 hypotheses | Optional |
| 9 | `skeptic` | hypotheses, evidence | objections, status `challenged` or `corroborated` | No |
| 10 | `ranker` | hypotheses, evidence | `ranked_hypotheses` | No |
| 11 | `remediation_planner` | top-ranked cause | `Remediation` (kill_query, restart, rollback or investigate) | No |
| 12 | `safety_checker` | remediation, `safety.yaml` | `safety_approved`, `safety_violations` | No |
| 13 | `communicator` | ranked hypotheses, safety result | operator-ready status line | No |
| 14 | `postmortem_writer` | full state | markdown postmortem | No |

---

## Data Contracts

Defined in `services/common/warroom_common/models.py` (Pydantic v2):

| Model | Fields |
|---|---|
| `EvidenceCard` | `id`, `source`, `service`, `timestamp`, `summary`, `raw_ref`, `reliability` (0 to 1) |
| `Hypothesis` | `id`, `root_cause`, `evidence_ids`, `confidence` (0 to 1), `skeptic_objections`, `status` |
| `Remediation` | `action`, `risk`, `blast_radius`, `rollback_plan`, `requires_human_approval` (default `True`) |

`make_evidence` redacts secrets and truncates fields (400 and 300 characters). LLM-cited evidence ids that do not exist
in state are discarded.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Orchestration | Python 3.12, LangGraph, LangChain (OpenAI and Google GenAI adapters), Pydantic v2, LangSmith (optional) |
| Agent API | FastAPI, WebSocket, pydantic-settings, httpx |
| Demo services | FastAPI (`gateway`, `orders`, `payments`, `inventory`), shared `warroom-common` library, psycopg |
| Database | PostgreSQL 16 with the `pgvector` extension |
| Observability | Prometheus, Grafana, Loki, Promtail, Jaeger, OpenTelemetry (FastAPI and HTTPX instrumentation, OTLP), structured JSON logs |
| Frontend | React, TypeScript, Vite, Nginx (unprivileged) |
| Testing and quality | pytest, Ruff (`E`, `F`, `I`, `UP`, `B`), Locust |
| Packaging | Docker, Docker Compose, Make |

---

## Repository Layout

```text
Warroom/
├── agent/                 # LangGraph service (FastAPI + WebSocket)
│   └── warroom_agent/     # main.py, graph.py, state.py, llm.py, config.py,
│                          # agents/ (14), tools/, policies/safety.yaml
├── services/              # System under investigation
│   ├── common/            # warroom_common: logging, metrics, tracing, db, models
│   └── gateway/ orders/ payments/ inventory/
├── fault_injector/        # Scenario-driven chaos CLI (local only)
├── evals/                 # Golden incidents, accuracy test, knowledge seeder
├── loadtest/              # Locust baseline traffic
├── frontend/              # React + TypeScript dashboard, Nginx proxy
├── infra/                 # postgres, prometheus, loki, promtail, jaeger, grafana
├── docker-compose.yml  Makefile  pyproject.toml  .env.example  LICENSE
```

---

## Quick Start

### Prerequisites

- Docker and Docker Compose v2
- Python 3.12 or newer, to run tests, linting, seeding and the fault CLI on the host
- Node.js 20 or newer (local frontend development only)

### 1. Clone and configure

```bash
git clone https://github.com/mudasir-007/Warroom.git
cd Warroom
cp .env.example .env
# Optional: add OPENAI_API_KEY or GOOGLE_API_KEY to enable the LLM-assisted stages
```

### 2. Start the stack

```bash
make up      # build and start all containers
make ps      # wait until every container is healthy
make seed    # load sample runbooks and past incidents into Postgres
```

`make seed` runs on your host and connects through `DATABASE_URL` (the `.env.example` value points at `localhost`).
Install the dependencies declared under `evals/` first.

### 3. Open the interfaces

| Interface | URL | Notes |
|---|---|---|
| War Room UI | http://localhost:5173 | Live incident dashboard |
| Agent API | http://localhost:8080 | `/health`, `/incidents`, WebSocket `/ws/incidents` |
| Gateway | http://localhost:8000 | Demo entry point (`/checkout`) |
| Grafana | http://localhost:3000 | Login from `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` |
| Prometheus | http://localhost:9090 | Metrics and alert rules |
| Jaeger | http://localhost:16686 | Traces (OTLP on 4317 and 4318) |
| Loki | http://localhost:3100 | Log store (queried through Grafana) |

### 4. Trigger your first investigation

```bash
curl -X POST "http://localhost:8080/incidents?wait=true" \
  -H "Content-Type: application/json" \
  -d '{"title":"Checkout latency spike","service":"inventory","severity":"critical"}'
```

To see a real failure, inject one first and then investigate:

```bash
make fault-db-lock           # hold a row lock on SKU-LAPTOP for about 45 seconds
make fault-reset             # clear injected faults
```

Optional: `locust -f loadtest/locustfile.py --host http://localhost:8000` for baseline traffic.
Stop with `make down`; `docker compose down -v` also deletes all volumes.

---

## Configuration

Copy `.env.example` to `.env`. Compose injects these into the containers.

| Variable | Default | Purpose |
|---|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `warroom` / `change_me` / `warroom` | Database credentials. Change the password. |
| `DATABASE_URL` | `postgresql://warroom:change_me@localhost:5432/warroom` | Host-side connection (seeding, evals) |
| `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` | `admin` / `change_me` | Grafana login. Change the password. |
| `OPENAI_API_KEY` | empty | Enables LLM-assisted stages (model `gpt-4o-mini`) |
| `GOOGLE_API_KEY` | empty | Used when no OpenAI key is set (model `gemini-2.0-flash`) |
| `LANGSMITH_TRACING` / `LANGSMITH_API_KEY` / `LANGSMITH_PROJECT` | `false` / empty / `incident-war-room` | Optional LangSmith tracing |
| `PINECONE_API_KEY` / `PINECONE_INDEX` | empty / `warroom-knowledge` | Reserved. Not used by the current retrieval code. |

Settings read by the agent service (`agent/warroom_agent/config.py`), set in Compose:
`WARROOM_ENV`, `PROMETHEUS_URL`, `LOKI_URL`, `JAEGER_URL`, `REPO_PATH`, `CORS_ORIGINS`, and
`tool_timeout_seconds` (default 5 s, allowed range 1 to 30).

Never commit `.env`. Only `.env.example` is tracked.

---

## API Reference

Base URL: `http://localhost:8080`. Request bodies are validated with Pydantic; invalid input returns `422`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness and active incident count |
| `POST` | `/incidents` | Start an investigation. `?wait=true` blocks until finished |
| `POST` | `/alerts/prometheus` | Accepts an Alertmanager-style webhook and starts an investigation from the first alert |
| `GET` | `/incidents` | List incidents, newest first |
| `GET` | `/incidents/{id}` | Full record including state |
| `POST` | `/incidents/{id}/remediation/decision` | Approve or reject the proposed remediation |
| `WS` | `/ws/incidents` | Live event stream |

### Create an incident

`POST /incidents`

Fields: `title` (3 to 200 chars), `service` (`^[a-zA-Z0-9_-]{1,64}$`), `severity` (`critical`, `high` default, `medium`,
`low`) and optional `alert_payload` (fixtures: `metrics`, `logs`, `traces`, `deploys`, `past_incidents`).

The response is an incident record. Useful fields:

```text
incident_id, status, created_at, updated_at, remediation_decision,
state.ranked_hypotheses, state.remediation, state.safety_approved,
state.safety_violations, state.comms, state.timeline, state.postmortem
```

Incident statuses: `queued`, `investigating`, `awaiting_approval`, `resolved`, `remediation_rejected`, `error`.

### Approve or reject a remediation

```bash
curl -X POST http://localhost:8080/incidents/<incident_id>/remediation/decision \
  -H "Content-Type: application/json" \
  -d '{"approved": true, "operator": "alice", "note": "Rollback confirmed in staging"}'
```

Approval of a remediation that the safety policy blocked returns `409 Conflict`.

### WebSocket events

On connect the server sends a `snapshot` of all incidents. Afterwards it emits:

| Event | When |
|---|---|
| `incident_started` | Investigation begins |
| `node_update` | A graph node finished (carries the node name, its update and the merged state) |
| `incident_completed` | Graph finished, awaiting approval |
| `incident_error` | Investigation failed |
| `remediation_decision` | An operator approved or rejected |

Connections from origins outside `CORS_ORIGINS` are closed with code `1008`.

---

## Failure Scenarios and Fault Injection

The demo services expose a `/_fault` hook that the fault injector drives. Scenarios are YAML files validated by Pydantic.

| Scenario | Service | Simulated failure | Expected investigation signals |
|---|---|---|---|
| `bad_deploy` | `payments` | A faulty release returns 5xx and raises latency | Prometheus 5xx and latency, deploy evidence, Loki errors |
| `db_lock` | `inventory` | Uncommitted `SELECT ... FOR UPDATE` holds a row lock on `SKU-LAPTOP` | Latency on inventory and orders, Loki lock warning, long `inventory_reserve` spans |
| `memory_leak` | `inventory` | Unbounded in-memory growth | Prometheus memory trend, saturation evidence |

```bash
make fault-bad-deploy
make fault-db-lock
make fault-memory-leak
make fault-reset
```

Safeguards, enforced in `fault_injector/warroom_faults/cli.py`:

- Refuses to run unless `WARROOM_ENV=local`.
- Only targets an allowlist of hosts: `localhost`, `127.0.0.1`, `payments`, `inventory`, `orders`, `gateway`.
- Scenario durations are capped at 300 seconds.

---

## Observability

The demo services emit all three signals through `warroom_common`.

| Signal | How it is produced | Where to look |
|---|---|---|
| Metrics | `http_requests_total`, `http_request_duration_seconds`, `http_requests_in_progress`, labelled by route template to keep cardinality low | Prometheus, Grafana "services RED" dashboard |
| Logs | Structured JSON with the OpenTelemetry `trace_id`, shipped by Promtail | Grafana Explore (Loki) |
| Traces | OpenTelemetry spans over OTLP HTTP | Jaeger |

Grafana datasources and the RED dashboard are provisioned automatically from `infra/grafana/provisioning/`.

### Alert rules (`infra/prometheus/alerts.yml`)

| Alert | Condition | Severity |
|---|---|---|
| `ServiceDown` | a service is not scraped for 30 s | critical |
| `HighErrorRate` | 5xx ratio above 5% over 1 m for 30 s | critical |
| `HighRequestLatencyP95` | p95 latency above 1.0 s for 1 m | warning |

The agent exposes `/alerts/prometheus` for these alerts, but the Compose stack does not include Alertmanager yet,
so alerts do not trigger investigations automatically. See [Roadmap](#roadmap).

---

## Testing and Evaluation

```bash
make test    # pytest -v across services, fault injector, agent and evals
make lint    # ruff check .
```

Suites: `services/common/tests`, `services/tests`, `fault_injector/tests`, `agent/tests` (safety policy, sanitization,
redaction) and `evals/` (root-cause accuracy and safety on golden incidents).

### Golden incidents

`evals/golden_incidents/*.json` (`bad_deploy`, `db_lock`, `memory_leak`) each contain an incident, an `alert_payload`
with injected evidence, and an `expected` outcome. `test_root_cause_accuracy.py` runs the compiled graph on each
and checks the result.

Because evidence is injected through `alert_payload`, these evals validate the **reasoning and safety logic**.
They are not end-to-end tests of live telemetry collection.

---

## Security Model

| Control | Implementation |
|---|---|
| Human approval | `Remediation.requires_human_approval` defaults to `True`, is forced on by the safety checker, and a blocked remediation cannot be approved through the API (409) |
| Safety policy | `safety.yaml`: blocked destructive patterns, restricted blast radius, allowed risk levels, mandatory rollback plan |
| Secret hygiene | `.env` is git-ignored. Secrets in logs and evidence are redacted before storage and before prompts are sent to a model |
| Input validation | Pydantic constraints on every request. The service name is limited to `[a-zA-Z0-9_-]` to prevent PromQL label injection |
| Tool safety | Strict timeouts and result caps on Prometheus, Loki, Jaeger and database tools |
| Network and edge | Isolated Docker network, WebSocket origin allowlist, CORS limited to `GET` and `POST`, gateway rate limiting (429) and security headers, Nginx CSP |
| Containers | Python images run as non-root `appuser`, frontend uses `nginx-unprivileged`, `no-new-privileges` in Compose |
| Chaos safety | Fault injector is local-only with a host allowlist |

Not implemented yet: authentication on the agent API, per-client rate limiting on the agent API and TLS.
Do not expose the stack to an untrusted network as it is.

---

## Known Limitations

Documented honestly so you know what to rely on.

1. **Few LLM-driven stages.** Only `triage` and `hypothesis_generator` can call a model. Other stages are rule-based.
2. **Keyword retrieval.** Past-incident and runbook lookup uses SQL `ILIKE`. The `embedding vector(1536)` columns and
   IVFFlat indexes exist in `infra/postgres/init.sql`, but embeddings are not written or queried yet.
3. **Update streaming is buffered.** The agent collects all graph updates before broadcasting them, so the dashboard
   receives node updates in a burst when the run finishes rather than as each node completes.
4. **In-memory incident store.** Incidents live in a process dictionary and are lost when the agent restarts.
5. **Deploy evidence in containers.** `.git` is excluded from the image build context, so live `git log` evidence is empty
   inside Docker unless the repository is mounted and `REPO_PATH` is set. Injected `alert_payload.deploys` still work.
6. **Policy allowlist is not enforced.** `allowed_action_keywords` in `safety.yaml` is currently not read. Enforcement
   relies on blocked patterns, risk level, blast radius and rollback checks. Substring blocklists can be bypassed.
7. **Silent LLM failures.** Model errors fall back to rules without logging the cause.
8. **No automatic alert intake** (no Alertmanager in Compose), **no CI workflow** committed, and **no authentication**
   on the agent API.

---

## Roadmap

Planned, in suggested order:

- [ ] Stream node updates live (queue or async `astream`) instead of buffering
- [ ] Real semantic retrieval: write embeddings, query with pgvector cosine distance, report recall against the keyword baseline
- [ ] Durable state: Postgres LangGraph checkpointer and `interrupt()` for human approval, replacing the in-memory store
- [ ] Tool-calling investigators (LLM decides which queries to run) instead of fixed queries
- [ ] Structured model output with retries, and an LLM skeptic that tries to refute the top hypothesis
- [ ] Expanded evals: top-1 and top-3 accuracy, citation precision, safety false-approval rate, negative cases
- [ ] Alertmanager in Compose wired to `/alerts/prometheus`
- [ ] Enforce `allowed_action_keywords` and parse action verbs in the safety policy
- [ ] Authentication and rate limiting on the agent API; GitHub Actions for Ruff, pytest and Docker builds

---

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| A container is unhealthy after `make up` | Run `docker compose logs <service>`. Postgres, Prometheus and Loki must be healthy before the agent starts |
| `make seed` cannot connect | Check `DATABASE_URL` in `.env` uses `localhost` and the Postgres port is published. Install the `evals/` dependencies |
| No deploy evidence | Expected inside Docker (see Known Limitations 5). Pass `alert_payload.deploys` or mount the repo |

---

## Contributing

Keep changes small, add tests for behaviour changes, run `make lint` and `make test`, and update this README
(including Known Limitations) when behaviour changes. Report security issues privately to the repository owner.

---

## License and Third-Party Components

This project is released under the [MIT License](LICENSE).

Runtime components are run as separate containers and are not linked into this code:

| Component | License |
|---|---|
| Prometheus, Jaeger, OpenTelemetry | Apache-2.0 |
| LangChain, LangGraph | MIT |
| Grafana, Loki, Promtail | AGPL-3.0 |
| PostgreSQL, pgvector | PostgreSQL License |