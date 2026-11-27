# Incident War Room

> Multi-agent AI system that investigates production outages: 13 LangGraph agents analyze logs, metrics, traces and deploys to find the root cause, then draft the postmortem.

**Status:** under active development. The project structure is in place and the build is going step by step (see the [Roadmap](#roadmap)).

---

## What it does

When a service in a microservices system crashes or degrades, an on-call engineer normally has to jump between dashboards, logs, traces and deploy history to work out what went wrong. Incident War Room automates that investigation.

A team of specialist agents is triggered by an incident. Each one looks at a different signal, they propose and challenge root-cause hypotheses, and the system ends with a ranked root cause, a safe remediation suggestion and a written postmortem.

To demonstrate it end to end, the repo includes a small microservice app and a **fault injector** that breaks it on purpose (bad deploy, DB lock, memory leak), so the agents have real incidents to solve.

## Architecture (planned)

```mermaid
flowchart TD
    A[Incident alert] --> B[Triage]
    B --> C1[Log Analyst]
    B --> C2[Metrics Analyst]
    B --> C3[Trace Analyst]
    B --> C4[Deploy Inspector]
    B --> C5[Past Incident Retriever]
    B --> C6[Runbook Retriever]
    C1 & C2 & C3 & C4 & C5 & C6 --> D[Hypothesis Generator]
    D --> E[Skeptic]
    E --> F[Ranker]
    F --> G[Safety Checker]
    G --> H[Communicator]
    G --> I[Postmortem Writer]
    H --> J[Live dashboard]
```

### The 13 agents

| Agent | Role |
|---|---|
| `triage` | Classifies the incident and decides which investigators to run |
| `log_analyst` | Searches service logs for errors and anomalies |
| `metrics_analyst` | Reads metrics for spikes, saturation and regressions |
| `trace_analyst` | Follows distributed traces to find slow or failing hops |
| `deploy_inspector` | Checks recent deploys and config changes |
| `past_incident_retriever` | Finds similar past incidents |
| `runbook_retriever` | Retrieves relevant runbook steps |
| `hypothesis_generator` | Proposes candidate root causes from all evidence |
| `skeptic` | Challenges each hypothesis and looks for contradicting evidence |
| `ranker` | Scores and ranks the surviving hypotheses |
| `safety_checker` | Validates suggested remediations against safety policies |
| `communicator` | Sends clear status updates for humans |
| `postmortem_writer` | Drafts the final postmortem |

## Repository layout

```
.
├── agent/               # LangGraph multi-agent system
│   └── warroom_agent/
│       ├── agents/      #   the 13 agents
│       ├── policies/    #   remediation safety policies
│       ├── tools/       #   tools the agents can call
│       ├── graph.py     #   workflow definition
│       ├── state.py     #   shared incident state
│       └── main.py      #   entry point
├── services/            # Demo microservices
│   ├── common/          #   shared logging, tracing and models
│   ├── gateway/
│   ├── orders/
│   ├── payments/
│   └── inventory/
├── fault_injector/      # Breaks the demo app on purpose
│   └── scenarios/       #   bad_deploy, db_lock, memory_leak
├── infra/               # Observability and data stack
│   ├── prometheus/
│   ├── loki/
│   ├── promtail/
│   ├── jaeger/
│   └── postgres/
├── loadtest/            # Baseline traffic generator
├── evals/               # Root-cause accuracy tests
│   └── golden_incidents/
├── frontend/            # React dashboard (WebSocket live updates)
├── docker-compose.yml
├── .env.example
└── pyproject.toml
```

## Tech stack

- **Agents:** Python, LangGraph, LangChain, LangSmith (tracing and debugging)
- **Observability:** Prometheus (metrics), Loki + Promtail (logs), Jaeger (traces)
- **Data:** PostgreSQL, Pinecone (vector search for past incidents and runbooks)
- **Frontend:** React, TypeScript, Vite, WebSockets
- **Infra:** Docker Compose

## Getting started

> Setup commands will be filled in as each part is built. The basics:

```bash
git clone https://github.com/mudasir-007/Warroom.git
cd Warroom
cp .env.example .env     # then add your own keys
docker compose up -d
```

Never commit `.env`. Only `.env.example` belongs in the repo.

## Demo scenarios

| Scenario | What gets broken |
|---|---|
| `bad_deploy` | A faulty release degrades a service |
| `db_lock` | A long-held database lock blocks requests |
| `memory_leak` | A service slowly leaks memory until it fails |

## Evaluation

`evals/` holds a set of golden incidents with known root causes. The test suite measures how often the agents find the correct root cause.

## Roadmap

- [ ] Project scaffold, docker-compose, env example
- [ ] Observability stack (Prometheus, Loki, Promtail, Jaeger, Postgres)
- [ ] Demo microservices (gateway, orders, payments, inventory)
- [ ] Shared logging, tracing and models package
- [ ] Load test traffic generator
- [ ] Fault injector scenarios
- [ ] Shared incident state and LangGraph workflow
- [ ] Triage agent and tools
- [ ] Investigator agents (logs, metrics, traces, deploys)
- [ ] Retriever agents (past incidents, runbooks)
- [ ] Hypothesis, skeptic and ranker agents
- [ ] Safety checker, communicator and postmortem writer
- [ ] React dashboard with live updates
- [ ] Golden incidents and accuracy evals
- [ ] LangSmith tracing

## License

TBD