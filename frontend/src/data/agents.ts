export interface AgentMeta {
  id: string;
  name: string;
  stage: "triage" | "investigator" | "reasoning" | "action" | "output";
  reads: string;
  produces: string;
  llmMode: "LLM-optional" | "Deterministic";
  sourceKey?: string;
}

export const AGENT_ROSTER: AgentMeta[] = [
  {
    id: "triage",
    name: "Triage",
    stage: "triage",
    reads: "title, service, alert_payload",
    produces: "severity classification & selected investigators",
    llmMode: "LLM-optional",
  },
  {
    id: "log_analyst",
    name: "Log Analyst",
    stage: "investigator",
    reads: "Loki logs + alert_payload.logs",
    produces: "up to 5 log EvidenceCards",
    llmMode: "Deterministic",
    sourceKey: "loki",
  },
  {
    id: "metrics_analyst",
    name: "Metrics Analyst",
    stage: "investigator",
    reads: "Prometheus RED/RSS + alert_payload.metrics",
    produces: "EvidenceCards for 5xx > 0, p95 > 0.5s, RSS > 128 MB",
    llmMode: "Deterministic",
    sourceKey: "prometheus",
  },
  {
    id: "trace_analyst",
    name: "Trace Analyst",
    stage: "investigator",
    reads: "Jaeger spans + alert_payload.traces",
    produces: "EvidenceCards for error traces or duration > 500 ms",
    llmMode: "Deterministic",
    sourceKey: "jaeger",
  },
  {
    id: "deploy_inspector",
    name: "Deploy Inspector",
    stage: "investigator",
    reads: "git log for service + alert_payload.deploys",
    produces: "up to 3 recent change EvidenceCards",
    llmMode: "Deterministic",
    sourceKey: "git_deploys",
  },
  {
    id: "past_incident_retriever",
    name: "Past Incident Retriever",
    stage: "investigator",
    reads: "Postgres past_incidents + alert_payload",
    produces: "up to 3 historical incident EvidenceCards",
    llmMode: "Deterministic",
    sourceKey: "past_incidents",
  },
  {
    id: "runbook_retriever",
    name: "Runbook Retriever",
    stage: "investigator",
    reads: "Postgres runbooks table",
    produces: "matching operational runbook EvidenceCards",
    llmMode: "Deterministic",
    sourceKey: "runbooks",
  },
  {
    id: "hypothesis_generator",
    name: "Hypothesis Generator",
    stage: "reasoning",
    reads: "all gathered EvidenceCards",
    produces: "up to 4 candidate Hypotheses citing evidence IDs",
    llmMode: "LLM-optional",
  },
  {
    id: "skeptic",
    name: "Skeptic",
    stage: "reasoning",
    reads: "hypotheses & supporting evidence",
    produces: "objections & challenged / corroborated status",
    llmMode: "Deterministic",
  },
  {
    id: "ranker",
    name: "Ranker",
    stage: "reasoning",
    reads: "hypotheses, evidence reliability, skeptic objections",
    produces: "scored & ordered ranked_hypotheses",
    llmMode: "Deterministic",
  },
  {
    id: "remediation_planner",
    name: "Remediation Planner",
    stage: "action",
    reads: "top-ranked hypothesis & service",
    produces: "Remediation (action, risk, blast_radius, rollback_plan)",
    llmMode: "Deterministic",
  },
  {
    id: "safety_checker",
    name: "Safety Checker",
    stage: "action",
    reads: "remediation & policies/safety.yaml",
    produces: "safety_approved, safety_violations, forced HITL gate",
    llmMode: "Deterministic",
  },
  {
    id: "communicator",
    name: "Communicator",
    stage: "output",
    reads: "ranked hypotheses & safety verdict",
    produces: "operator-ready status lines in comms",
    llmMode: "Deterministic",
  },
  {
    id: "postmortem_writer",
    name: "Postmortem Writer",
    stage: "output",
    reads: "full incident state & timeline",
    produces: "structured Markdown postmortem",
    llmMode: "Deterministic",
  },
];

export const INVESTIGATOR_IDS = AGENT_ROSTER.filter((a) => a.stage === "investigator").map((a) => a.id);

export const AGENT_BY_ID = new Map(AGENT_ROSTER.map((a) => [a.id, a]));
