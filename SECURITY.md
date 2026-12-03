# Security Policy

## Supported Versions

Incident War Room is currently under active development (`0.1.0`). Security fixes are applied directly to the `main` branch.

| Version | Supported          |
| ------- | ------------------ |
| `main`  | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security vulnerability, **do not open a public GitHub issue**. Instead, please report it privately to the project maintainers with:

- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Affected files, services, or configuration

We will acknowledge receipt within 48 hours and work with you on remediation and disclosure.

## Security Architecture & Controls

Because Incident War Room connects an autonomous multi-agent system to observability data, deployment metadata, and remediation workflows, the following controls are foundational to the design:

1. **Human-in-the-Loop Remediation (`Safety Gate`)**
   - `Remediation.requires_human_approval` defaults to `True` in `warroom_common.models`.
   - Proposed actions are evaluated by `safety_checker` against `agent/warroom_agent/policies/safety.yaml` (blast-radius limits, prohibited destructive actions, mandatory rollback plans) before surfacing to operators.
2. **Secrets & Credential Hygiene**
   - Never commit `.env`, API keys, database credentials, or tokens. Only `.env.example` belongs in version control.
   - All services read configuration from environment variables and fail closed when required secrets are missing.
3. **Log & Prompt Sanitization**
   - Structured JSON logging (`warroom_common.logging`) and agent evidence cards must avoid leaking bearer tokens, passwords, or PII into Loki logs, LangSmith traces, or LLM prompts.
4. **Network & Container Hardening**
   - Microservices (`gateway`, `orders`, `payments`, `inventory`) and observability endpoints (Prometheus, Grafana, Loki, Jaeger) should run on isolated internal Docker networks with only required ports exposed locally.
   - Containers should run as non-root users with pinned base image versions and minimal runtime dependencies.
5. **Fault Injection Isolation**
   - `fault_injector/` scenarios (`bad_deploy`, `db_lock`, `memory_leak`) are strictly for local/staging sandbox environments and must never target production infrastructure.
