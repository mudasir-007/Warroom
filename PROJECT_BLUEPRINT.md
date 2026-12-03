# Project Blueprint & End-to-End Execution Roadmap

> **Complete architectural structure, build sequence, security design, and phase-by-phase completion plan for Incident War Room — from initial scaffold to production readiness.**
>
> All completed steps and verification runs are recorded in [`BUILD_LOG.md`](BUILD_LOG.md).

---

## 1. Execution Philosophy

To build a production-grade multi-agent platform reliably without circular dependencies, each layer is built and verified **bottom-up**:

1. **Governance & Contracts First** — Repository structure, documentation, licensing, security policy, shared schemas (`warroom_common`), and database schemas (`init.sql`) establish clear interfaces before services or agents are written.
2. **Observability Before Chaos** — Metrics (**Prometheus**), unified dashboards (**Grafana**), structured logs (**Loki + Promtail**), and distributed traces (**Jaeger + OpenTelemetry**) must be live before microservices or fault injectors run, so every failure produces real telemetry.
3. **Simulated Production Before AI** — All four microservices (`gateway`, `orders`, `payments`, `inventory`), synthetic load (`locustfile.py`), and fault scenarios (`fault_injector/`) must work deterministically so the AI agents investigate authentic signals.
4. **Deterministic Tools Before Reasoning Agents** — Agent tools (`prometheus.py`, `loki.py`, `jaeger.py`, `git_deploys.py`, `vector_search.py`) are tested independently before wiring the 14 LangGraph agents and `safety.yaml` policy gates.
5. **Continuous Verification & Evals** — Golden incident benchmarks (`evals/`), security checks, and CI/CD validate accuracy and safety regressions on every change.

---

## 2. End-to-End Build Sequence

```mermaid
flowchart LR
    P0[Phase 0<br/>Docs, License,<br/>Security, Log] --> P1[Phase 1<br/>Postgres + pgvector<br/>& warroom-common]
    P1 --> P2[Phase 2<br/>Prometheus, Grafana,<br/>Loki, Jaeger]
    P2 --> P3[Phase 3<br/>Microservices<br/>payments/orders/inv/gw]
    P3 --> P4[Phase 4<br/>Loadtest &<br/>Fault Injector]
    P4 --> P5[Phase 5<br/>Tools, 14 Agents,<br/>LangGraph & Safety]
    P5 --> P6[Phase 6<br/>React + WebSocket<br/>War Room UI]
    P6 --> P7[Phase 7<br/>Golden Evals &<br/>Security Hardening]
    P7 --> P8[Phase 8<br/>CI/CD & Release<br/>Readiness]
```

---

## 3. Complete Target Project Structure (Full Build)

Status tags: `[done]` = implemented, `[in-progress]` = partially implemented, `[todo]` = upcoming phase.

```text
warroom/
├── README.md                                  # [done] Project overview, architecture & quickstart
├── PROJECT_BLUEPRINT.md                       # [done] Complete build blueprint & execution roadmap
├── BUILD_LOG.md                               # [done] Continuous append-only engineering trace
├── LICENSE                                    # [done] MIT License
├── SECURITY.md                                # [done] Vulnerability reporting & security controls
├── pyproject.toml                             # [done] Root Python >=3.12, Ruff & Pytest config
├── docker-compose.yml                         # [in-progress] Step 1 Postgres; expanding per phase
├── .env.example                               # [done] Environment template (secrets never committed)
├── .gitignore                                 # [done] Git ignore rules
│
├── .github/                                   # [todo - Phase 8]
│   └── workflows/
│       └── ci.yml                             # Ruff, Pytest, Frontend build, Compose & security scan
│
├── infra/                                     # Observability & persistence stack
│   ├── postgres/
│   │   └── init.sql                           # [done] pgvector + runbooks, past_incidents, orders, payments
│   ├── prometheus/
│   │   ├── prometheus.yml                     # [todo - Phase 2] Scrape targets for services & agent
│   │   └── alerts.yml                         # [todo - Phase 2] High error-rate, latency, OOM alert rules
│   ├── grafana/                               # [todo - Phase 2]
│   │   └── provisioning/
│   │       ├── datasources/
│   │       │   └── datasources.yml            # Prometheus, Loki, Jaeger auto-provisioning
│   │       └── dashboards/
│   │           ├── dashboards.yml             # Dashboard provider config
│   │           ├── services-red.json          # Request rate, Errors, Duration (RED) dashboard
│   │           └── warroom-overview.json      # Postgres, containers & agent investigation KPIs
│   ├── loki/
│   │   └── loki-config.yml                    # [todo - Phase 2] Log ingestion & retention
│   ├── promtail/
│   │   └── promtail-config.yml                # [todo - Phase 2] Docker JSON log parsing & labels
│   └── jaeger/
│       └── config.yml                         # [todo - Phase 2] OTLP receiver (4317/4318) & sampling
│
├── services/                                  # Simulated production microservices
│   ├── common/                                # [in-progress - Phase 1] Shared warroom-common package
│   │   ├── pyproject.toml                     # [done]
│   │   └── warroom_common/
│   │       ├── __init__.py                    # [done]
│   │       ├── logging.py                     # [done] Structured JSONFormatter
│   │       ├── models.py                      # [done] EvidenceCard, Hypothesis, Remediation
│   │       ├── tracing.py                     # [done] OpenTelemetry + FastAPI OTLP setup
│   │       └── metrics.py                     # [todo - Phase 1] Prometheus /metrics instrumentation
│   ├── payments/                              # [in-progress - Phase 3]
│   │   ├── Dockerfile                         # [done]
│   │   └── main.py                            # [in-progress] /health, /charge (+ DB & fault hooks)
│   ├── orders/                                # [todo - Phase 3]
│   │   ├── Dockerfile
│   │   └── main.py                            # Order lifecycle, Postgres txns, calls payments & inventory
│   ├── inventory/                             # [todo - Phase 3]
│   │   ├── Dockerfile
│   │   └── main.py                            # Stock reservation + controlled lock/memory leak targets
│   └── gateway/                               # [todo - Phase 3]
│       ├── Dockerfile
│       └── main.py                            # Public API edge, rate limiting, trace/correlation headers
│
├── loadtest/                                  # [todo - Phase 4]
│   └── locustfile.py                          # Baseline checkout/browse load generator
│
├── fault_injector/                            # [todo - Phase 4]
│   ├── pyproject.toml
│   ├── warroom_faults/                        # CLI & scenario runner (sandbox-only guardrails)
│   │   ├── __init__.py
│   │   └── cli.py
│   └── scenarios/
│       ├── bad_deploy.yaml                    # Faulty release / config regression
│       ├── db_lock.yaml                       # Postgres row/table lock contention
│       └── memory_leak.yaml                   # Gradual memory exhaustion
│
├── agent/                                     # [todo - Phase 5] LangGraph multi-agent core
│   ├── pyproject.toml
│   ├── Dockerfile
│   └── warroom_agent/
│       ├── __init__.py
│       ├── config.py                          # Pydantic Settings + secret validation
│       ├── state.py                           # IncidentState TypedDict / Pydantic state
│       ├── graph.py                           # LangGraph nodes, fan-out/fan-in & safety edges
│       ├── main.py                            # FastAPI + WebSocket server & alert webhook
│       ├── policies/
│       │   └── safety.yaml                    # Allowed/denied actions, blast radius, approval rules
│       ├── tools/
│       │   ├── prometheus.py                  # PromQL client with query validation & timeouts
│       │   ├── loki.py                        # LogQL client with bounded time windows
│       │   ├── jaeger.py                      # Trace search & critical-path extraction
│       │   ├── git_deploys.py                 # Recent commit/release diff reader
│       │   └── vector_search.py               # pgvector / Pinecone knowledge retrieval
│       └── agents/                            # 14 specialized LangGraph nodes
│           ├── triage.py
│           ├── log_analyst.py
│           ├── metrics_analyst.py
│           ├── trace_analyst.py
│           ├── deploy_inspector.py
│           ├── past_incident_retriever.py
│           ├── runbook_retriever.py
│           ├── hypothesis_generator.py
│           ├── skeptic.py
│           ├── ranker.py
│           ├── remediation_planner.py
│           ├── safety_checker.py
│           ├── communicator.py
│           └── postmortem_writer.py
│
├── frontend/                                  # [todo - Phase 6] Live War Room UI
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── store.ts
│       ├── ws.ts
│       └── components/
│           ├── IncidentHeader.tsx
│           ├── EvidenceFeed.tsx
│           ├── HypothesisBoard.tsx
│           ├── DebatePanel.tsx
│           ├── RemediationCard.tsx
│           └── CommsFeed.tsx
│
└── evals/                                     # [todo - Phase 7]
    ├── pyproject.toml
    ├── seed_knowledge.py                      # Embeds runbooks & past_incidents into pgvector
    ├── test_root_cause_accuracy.py            # End-to-end root-cause & safety-gate assertions
    └── golden_incidents/                      # Known-answer incident snapshots
        ├── bad_deploy.json
        ├── db_lock.json
        └── memory_leak.json
```

---

## 4. Phase-by-Phase Execution Plan

### Phase 0 — Foundation, Governance & Traceability `[Done]`
* **Goal:** Establish production documentation, open-source licensing, security controls, and continuous build logging.
* **Deliverables:** `README.md`, `PROJECT_BLUEPRINT.md`, `BUILD_LOG.md`, `LICENSE` (MIT), `SECURITY.md`, `pyproject.toml`, `.env.example`, `.gitignore`.
* **Exit Criteria:** Repository structure, security boundaries, and logging discipline are documented and committed.

### Phase 1 — Persistence & Shared Library `[In Progress]`
* **Goal:** Stand up PostgreSQL + `pgvector` and finish shared telemetry/model primitives so all services behave uniformly.
* **What Already Exists:** `docker-compose.yml` (Postgres 16), `infra/postgres/init.sql`, `warroom_common` (`models.py`, `logging.py`, `tracing.py`), `services/payments/main.py`.
* **Remaining Work:**
  * Add Prometheus client instrumentation (`services/common/warroom_common/metrics.py`) exposing request count, error rate, and latency histograms on `/metrics`.
  * Verify `docker compose up -d` starts Postgres cleanly and `init.sql` applies without errors.

### Phase 2 — Observability Stack (Prometheus, Grafana, Loki, Jaeger) `[Next]`
* **Goal:** Full observability pipeline running in `docker-compose.yml` with zero manual UI setup required.
* **Step-by-Step Build:**
  1. Configure `infra/prometheus/prometheus.yml` and `alerts.yml` to scrape all microservices and trigger incident webhooks.
  2. Configure `infra/loki/loki-config.yml` and `infra/promtail/promtail-config.yml` to parse structured JSON logs from Docker containers.
  3. Add Jaeger (`all-in-one` with OTLP HTTP `:4318` and UI `:16686`).
  4. Configure `infra/grafana/provisioning/` so **Grafana** (`:3000`) boots with **Prometheus**, **Loki**, and **Jaeger** pre-linked as datasources plus pre-built RED & system health dashboards.
  5. Isolate services onto dedicated Docker networks (`warroom-net`), add healthchecks, and pin image tags.
* **Exit Criteria:** Grafana displays live scraped metrics, JSON logs, and distributed traces from `payments`.

### Phase 3 — Demo Microservices (`payments`, `orders`, `inventory`, `gateway`)
* **Goal:** Realistic 4-service checkout flow with Postgres transactions, inter-service HTTP calls, and OTel trace propagation.
* **Step-by-Step Build:**
  1. Complete `payments` (persist payments to Postgres, expose `/metrics`, support deterministic fault flags).
  2. Build `inventory` (stock check/reserve endpoints, controllable lock/memory-leak hooks for chaos testing).
  3. Build `orders` (orchestrates `inventory` + `payments` inside DB transactions).
  4. Build `gateway` (single public ingress, input validation, rate limiting, correlation ID injection, security headers).
  5. Harden all service `Dockerfile`s (non-root user, slim Python 3.12 image, pinned dependencies).
* **Exit Criteria:** End-to-end order checkout through `gateway` produces connected Jaeger traces, Prometheus metrics, and Loki logs across all 4 services.

### Phase 4 — Synthetic Load & Fault Injection
* **Goal:** Generate realistic baseline traffic and reproducible outages on demand.
* **Step-by-Step Build:**
  1. Implement `loadtest/locustfile.py` simulating normal traffic (browse, checkout, payment).
  2. Implement `fault_injector/` CLI and YAML scenarios:
     * `bad_deploy.yaml` — injects failing release / bad config causing 5xx spike.
     * `db_lock.yaml` — triggers long-held Postgres transaction lock causing latency timeouts.
     * `memory_leak.yaml` — allocates retained memory in a target service causing saturation/OOM.
  3. Enforce strict environment guard (`WARROOM_ENV=local`) so fault injection refuses to run outside local/staging sandboxes.
* **Exit Criteria:** Running a scenario visibly triggers Prometheus alerts and Grafana anomalies within 60 seconds.

### Phase 5 — Multi-Agent LangGraph System & Safety Engine
* **Goal:** Build the 14-agent investigation, debate, and safety-checked remediation pipeline.
* **Step-by-Step Build:**
  1. Implement `state.py` (`IncidentState`) and `config.py` (validated env config).
  2. Implement read-only investigation tools (`prometheus.py`, `loki.py`, `jaeger.py`, `git_deploys.py`, `vector_search.py`) with strict timeouts, query sanitization, and bounded result sizes.
  3. Implement `triage` and the 6 parallel investigators (`log_analyst`, `metrics_analyst`, `trace_analyst`, `deploy_inspector`, `past_incident_retriever`, `runbook_retriever`), emitting typed `EvidenceCard`s.
  4. Implement `hypothesis_generator`, `skeptic`, and `ranker` for adversarial root-cause scoring.
  5. Implement `remediation_planner` and `safety_checker` backed by `policies/safety.yaml` (enforcing `requires_human_approval=True` and blocking destructive commands).
  6. Implement `communicator`, `postmortem_writer`, `graph.py` (LangGraph routing + LangSmith tracing), and `main.py` (FastAPI + WebSocket stream).
* **Exit Criteria:** Triggering an alert on any injected fault produces a ranked root cause, skepticism critique, policy-checked remediation, WebSocket events, and a markdown postmortem.

### Phase 6 — Live War Room Dashboard (`frontend/`)
* **Goal:** Real-time operator UI for watching agent investigations and approving remediations.
* **Step-by-Step Build:**
  1. Initialize Vite + React + TypeScript dependencies (`package.json`, `tsconfig.json`, `vite.config.ts`).
  2. Build WebSocket client (`ws.ts`) with reconnect/backoff and state store (`store.ts`).
  3. Build `IncidentHeader`, `EvidenceFeed`, `HypothesisBoard`, `DebatePanel`, `RemediationCard` (explicit human Approve/Reject workflow), and `CommsFeed`.
* **Exit Criteria:** Operators can watch live agent evidence, inspect the Skeptic vs. Hypothesis debate, and approve/reject remediations in the browser.

### Phase 7 — Golden Incidents, Evals & Security Hardening
* **Goal:** Quantify root-cause accuracy and verify production security posture.
* **Step-by-Step Build:**
  1. Seed `runbooks` and `past_incidents` into PostgreSQL `pgvector` (`evals/seed_knowledge.py`).
  2. Create `evals/golden_incidents/` fixtures and `test_root_cause_accuracy.py` verifying root-cause accuracy, evidence citation validity, and `safety_checker` rejection of unsafe actions.
  3. Run security checks: secret redaction in logs/prompts, dependency vulnerability audit, non-root Docker verification.
* **Exit Criteria:** `pytest` eval suite passes target accuracy threshold and zero unsafe remediations pass `safety_checker`.

### Phase 8 — CI/CD & Production Release Readiness
* **Goal:** Automated quality, security, and build gates on every push/PR.
* **Deliverables:** `.github/workflows/ci.yml` running `ruff check .`, `pytest`, frontend `npm run build`, `docker compose config` validation, and vulnerability scanning.
* **Exit Criteria:** Green CI pipeline on `main` and tagged `v0.1.0` release.

---

## 5. Production-Grade Definition of Done

Before any phase is marked complete in [`BUILD_LOG.md`](BUILD_LOG.md), it must satisfy:

- **Observability:** Structured JSON logs, Prometheus `/metrics`, OpenTelemetry spans, and Grafana visibility where applicable.
- **Security:** Zero committed secrets, validated inputs, least-privilege containers/networks, and human-in-the-loop enforcement on destructive actions (per [`SECURITY.md`](SECURITY.md)).
- **Code Quality:** Passes `ruff check .` with zero warnings and includes unit/integration tests for new logic.
- **Traceability:** Every created/modified file and verification command is logged in [`BUILD_LOG.md`](BUILD_LOG.md).
