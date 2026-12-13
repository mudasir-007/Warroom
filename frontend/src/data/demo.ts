import type { IncidentRecord, Severity, WsMessage } from "../types/incident";

export interface DrillPreset {
  id: "bad_deploy" | "db_lock" | "memory_leak" | "policy_blocked_demo";
  label: string;
  description: string;
  title: string;
  service: string;
  severity: Severity;
  alertPayload: Record<string, unknown>;
}

export const DRILL_PRESETS: DrillPreset[] = [
  {
    id: "bad_deploy",
    label: "Bad Deploy (payments)",
    description: "5xx error spike and 1.5s latency immediately following payments v2.4.1 release.",
    title: "Payments 5xx spike after v2.4.1 deploy",
    service: "payments",
    severity: "critical",
    alertPayload: {
      logs: [
        { line: "ERROR Simulated payment gateway failure for order 4182" },
        { line: "ERROR Upstream processor returned HTTP 502 on /charge" },
      ],
      metrics: { error_rate_5xx: 0.78, p95_latency_s: 1.54 },
      traces: [
        {
          trace_id: "drill-pay-9f1a",
          max_duration_ms: 1540,
          error_operations: ["charge_process"],
        },
      ],
      deploys: [{ commit: "v2.4.1", subject: "Payments gateway timeout & retry refactor" }],
    },
  },
  {
    id: "db_lock",
    label: "DB Row Lock (inventory)",
    description: "Uncommitted SELECT ... FOR UPDATE transaction holding row lock on SKU-LAPTOP.",
    title: "Inventory checkout latency spike from row lock contention",
    service: "inventory",
    severity: "critical",
    alertPayload: {
      logs: [{ line: "WARNING Holding row lock on SKU-LAPTOP for 45.0s" }],
      metrics: { p95_latency_s: 4.25 },
      traces: [
        {
          trace_id: "drill-inv-7c02",
          max_duration_ms: 4250,
          error_operations: ["inventory_reserve"],
        },
      ],
    },
  },
  {
    id: "memory_leak",
    label: "Memory Leak (inventory)",
    description: "Unbounded in-memory retention pushing RSS past 128 MB threshold.",
    title: "Inventory RSS saturation and GC pause degradation",
    service: "inventory",
    severity: "high",
    alertPayload: {
      logs: [{ line: "WARNING Retained chunk pool climbed to 248 MB" }],
      metrics: { memory_rss_mb: 248.4, p95_latency_s: 0.92 },
    },
  },
];

export function createDemoSnapshot(): IncidentRecord[] {
  const now = Date.now();
  const tMinus = (mins: number) => new Date(now - mins * 60_000).toISOString();

  const resolvedBadDeploy: IncidentRecord = {
    incident_id: "inc-demo-9401",
    status: "awaiting_approval",
    created_at: tMinus(8),
    updated_at: tMinus(6),
    last_node: "postmortem_writer",
    remediation_decision: null,
    execution_result: null,
    state: {
      incident_id: "inc-demo-9401",
      title: "Payments 5xx spike after v2.4.1 deploy",
      service: "payments",
      severity: "critical",
      selected_investigators: [
        "log_analyst",
        "metrics_analyst",
        "trace_analyst",
        "deploy_inspector",
        "past_incident_retriever",
        "runbook_retriever",
      ],
      evidence: [
        {
          id: "ev-loki-demo-1",
          source: "loki",
          service: "payments",
          timestamp: tMinus(8),
          summary: "Log anomaly: ERROR Simulated payment gateway failure for order 4182 (32 occurrences)",
          raw_ref: '{service="payments"} |~ "ERROR|WARNING"',
          reliability: 0.9,
        },
        {
          id: "ev-prom-demo-1",
          source: "prometheus",
          service: "payments",
          timestamp: tMinus(8),
          summary: "5xx error rate elevated at 0.7800 req/s; P95 latency at 1.54s",
          raw_ref: 'http_requests_total{service="payments",status=~"5.."}',
          reliability: 0.95,
        },
        {
          id: "ev-jaeger-demo-1",
          source: "jaeger",
          service: "payments",
          timestamp: tMinus(8),
          summary: "Trace drill-pay-9f1a: max_duration=1540.00ms errors=['charge_process']",
          raw_ref: "jaeger:trace:drill-pay-9f1a",
          reliability: 0.85,
        },
        {
          id: "ev-git-demo-1",
          source: "git_deploys",
          service: "payments",
          timestamp: tMinus(10),
          summary: "Recent change v2.4.1: Payments gateway timeout & retry refactor",
          raw_ref: "git:v2.4.1",
          reliability: 0.72,
        },
        {
          id: "ev-runbook-demo-1",
          source: "runbooks",
          service: "payments",
          timestamp: tMinus(7),
          summary: "Runbook: Payments 5xx Spike After Release — roll back to prior image and verify <200ms",
          raw_ref: "postgres:runbooks:1",
          reliability: 0.8,
        },
      ],
      hypotheses: [
        {
          id: "hyp-bad-deploy",
          root_cause: "Faulty deployment v2.4.1 in payments introduced charge_process 5xx failures and 1.5s latency",
          evidence_ids: ["ev-loki-demo-1", "ev-prom-demo-1", "ev-jaeger-demo-1", "ev-git-demo-1"],
          confidence: 0.88,
          skeptic_objections: [],
          status: "corroborated",
        },
        {
          id: "hyp-db-pool",
          root_cause: "PostgreSQL connection pool exhaustion on payments",
          evidence_ids: ["ev-prom-demo-1"],
          confidence: 0.42,
          skeptic_objections: [
            "Single-source bias: corroborated only by 'prometheus' without cross-signal confirmation.",
          ],
          status: "challenged",
        },
      ],
      ranked_hypotheses: [
        {
          id: "hyp-bad-deploy",
          root_cause: "Faulty deployment v2.4.1 in payments introduced charge_process 5xx failures and 1.5s latency",
          evidence_ids: ["ev-loki-demo-1", "ev-prom-demo-1", "ev-jaeger-demo-1", "ev-git-demo-1"],
          confidence: 0.99,
          skeptic_objections: [],
          status: "ranked",
        },
        {
          id: "hyp-db-pool",
          root_cause: "PostgreSQL connection pool exhaustion on payments",
          evidence_ids: ["ev-prom-demo-1"],
          confidence: 0.592,
          skeptic_objections: [
            "Single-source bias: corroborated only by 'prometheus' without cross-signal confirmation.",
          ],
          status: "surviving_with_caveats",
        },
      ],
      remediation: {
        action: "rollback: Roll back payments to v2.4.0 and reset fault flags",
        risk: "low",
        blast_radius: "single_service:payments",
        rollback_plan: "Re-promote payments:v2.4.1 after hotfix validation",
        requires_human_approval: true,
      },
      safety_approved: true,
      safety_violations: [],
      comms: [
        "[Triage] Incident classified as CRITICAL on 'payments'. Dispatching 6 investigators.",
        "[Status] Root cause identified (99% confidence): v2.4.1 regression in charge_process. Rollback staged pending human approval.",
      ],
      postmortem:
        "# Postmortem: Payments 5xx spike after v2.4.1 deploy (`inc-demo-9401`)\n\n" +
        "## Summary\n" +
        "Deployment `v2.4.1` on `payments` elevated 5xx error rates to `0.78 req/s` and pushed p95 latency to `1.54s`.\n\n" +
        "## Root Cause\n" +
        "Faulty deployment `v2.4.1` in `payments` introduced `charge_process` 5xx failures and `1.5s` latency.\n\n" +
        "## Remediation\n" +
        "- Action: `rollback: Roll back payments to v2.4.0 and reset fault flags`\n" +
        "- Blast radius: `single_service:payments`\n" +
        "- Rollback plan: Re-promote `payments:v2.4.1` after hotfix validation\n\n" +
        "## Action Items\n" +
        "1. Add canary error-budget gate on `payments /charge` before 100% rollout.\n" +
        "2. Add synthetic fault regression test in CI.",
      timeline: [
        { timestamp: tMinus(8), agent: "triage", message: "Dispatched 6 investigators (severity=critical)" },
        { timestamp: tMinus(8), agent: "log_analyst", message: "Collected 1 log evidence card from Loki" },
        { timestamp: tMinus(8), agent: "metrics_analyst", message: "Collected 1 metric evidence card from Prometheus" },
        { timestamp: tMinus(8), agent: "trace_analyst", message: "Collected 1 trace evidence card from Jaeger" },
        { timestamp: tMinus(8), agent: "deploy_inspector", message: "Found commit v2.4.1 on services/payments" },
        { timestamp: tMinus(8), agent: "runbook_retriever", message: "Matched runbook: Payments 5xx Spike After Release" },
        { timestamp: tMinus(7), agent: "hypothesis_generator", message: "Proposed 2 candidate hypotheses" },
        { timestamp: tMinus(7), agent: "skeptic", message: "Corroborated hyp-bad-deploy; challenged hyp-db-pool" },
        { timestamp: tMinus(7), agent: "ranker", message: "Ranked 2 hypotheses; top=hyp-bad-deploy (0.99)" },
        { timestamp: tMinus(7), agent: "remediation_planner", message: "Proposed rollback of payments to v2.4.0" },
        { timestamp: tMinus(6), agent: "safety_checker", message: "Approved (awaiting human sign-off)" },
        { timestamp: tMinus(6), agent: "communicator", message: "Published operator status summary" },
        { timestamp: tMinus(6), agent: "postmortem_writer", message: "Generated Markdown postmortem" },
      ],
    },
  };

  const blockedDemo: IncidentRecord = {
    incident_id: "inc-demo-9388",
    status: "awaiting_approval",
    created_at: tMinus(34),
    updated_at: tMinus(32),
    last_node: "postmortem_writer",
    remediation_decision: null,
    execution_result: null,
    state: {
      incident_id: "inc-demo-9388",
      title: "Inventory DB row lock during bulk reconciliation",
      service: "inventory",
      severity: "high",
      selected_investigators: ["log_analyst", "metrics_analyst", "trace_analyst"],
      evidence: [
        {
          id: "ev-loki-demo-lock",
          source: "loki",
          service: "inventory",
          timestamp: tMinus(34),
          summary: "WARNING Holding row lock on SKU-LAPTOP for 45.0s",
          raw_ref: '{service="inventory"} |~ "WARNING"',
          reliability: 0.9,
        },
        {
          id: "ev-jaeger-demo-lock",
          source: "jaeger",
          service: "inventory",
          timestamp: tMinus(34),
          summary: "Trace lock-441: inventory_reserve span blocked 4210ms",
          raw_ref: "jaeger:trace:lock-441",
          reliability: 0.88,
        },
      ],
      hypotheses: [],
      ranked_hypotheses: [
        {
          id: "hyp-db-lock",
          root_cause: "Uncommitted SELECT ... FOR UPDATE transaction blocking inventory SKU-LAPTOP",
          evidence_ids: ["ev-loki-demo-lock", "ev-jaeger-demo-lock"],
          confidence: 0.91,
          skeptic_objections: [],
          status: "ranked",
        },
      ],
      remediation: {
        action: "TRUNCATE TABLE inventory; --force",
        risk: "high",
        blast_radius: "all_services",
        rollback_plan: "",
        requires_human_approval: true,
      },
      safety_approved: false,
      safety_violations: [
        "Action contains blocked destructive pattern: 'truncate '",
        "Action contains blocked destructive pattern: '--force'",
        "Blast radius 'all_services' exceeds policy limit",
        "Missing mandatory rollback_plan",
      ],
      comms: [
        "[Safety] Remediation BLOCKED by safety.yaml (4 policy violations). Human override prohibited.",
      ],
      postmortem:
        "# Postmortem: Inventory DB row lock (`inc-demo-9388`)\n\n" +
        "Safety gate blocked unsafe remediation (`TRUNCATE TABLE inventory; --force`) pending safe `kill_query` rewrite.",
      timeline: [
        { timestamp: tMinus(34), agent: "triage", message: "Dispatched log_analyst, metrics_analyst, trace_analyst" },
        { timestamp: tMinus(33), agent: "safety_checker", message: "Blocked (4 policy violations)" },
      ],
    },
  };

  return [resolvedBadDeploy, blockedDemo];
}

export function buildDemoReplayMessages(
  incidentId: string,
  title: string,
  service: string,
  severity: Severity
): WsMessage[] {
  const ts = () => new Date().toISOString();
  const baseState = {
    incident_id: incidentId,
    title,
    service,
    severity,
    selected_investigators: [],
    evidence: [],
    hypotheses: [],
    ranked_hypotheses: [],
    remediation: null,
    safety_approved: false,
    safety_violations: [],
    comms: [],
    postmortem: "",
    timeline: [],
  };

  const ev1 = {
    id: `ev-loki-${incidentId.slice(-4)}`,
    source: "loki",
    service,
    timestamp: ts(),
    summary: `Log anomaly on ${service}: elevated error/warning events detected`,
    raw_ref: `{service="${service}"} |~ "ERROR|WARNING"`,
    reliability: 0.9,
  };
  const ev2 = {
    id: `ev-prom-${incidentId.slice(-4)}`,
    source: "prometheus",
    service,
    timestamp: ts(),
    summary: `Prometheus RED spike on ${service}: p95 latency 1.48s`,
    raw_ref: `http_request_duration_seconds_bucket{service="${service}"}`,
    reliability: 0.94,
  };
  const ev3 = {
    id: `ev-jaeger-${incidentId.slice(-4)}`,
    source: "jaeger",
    service,
    timestamp: ts(),
    summary: `Slow trace span isolated to ${service} downstream operation`,
    raw_ref: `jaeger:trace:${incidentId}`,
    reliability: 0.86,
  };

  const hyp1 = {
    id: "hyp-primary",
    root_cause: `Service degradation in ${service} corroborated across Loki logs, Prometheus metrics, and Jaeger spans`,
    evidence_ids: [ev1.id, ev2.id, ev3.id],
    confidence: 0.86,
    skeptic_objections: [],
    status: "corroborated",
  };

  const ranked1 = {
    ...hyp1,
    confidence: 0.99,
    status: "ranked",
  };

  const remediation = {
    action:
      service === "inventory"
        ? `kill_query: Terminate blocking transaction on ${service}`
        : `rollback: Roll back ${service} to previous stable release`,
    risk: "low",
    blast_radius: `single_service:${service}`,
    rollback_plan: `Re-verify ${service} /health and restore previous release tag if error ratio increases`,
    requires_human_approval: true,
  };

  const stateAfterTriage = {
    ...baseState,
    selected_investigators: [
      "log_analyst",
      "metrics_analyst",
      "trace_analyst",
      "deploy_inspector",
      "past_incident_retriever",
      "runbook_retriever",
    ],
    comms: [`[Triage] Incident classified as ${severity.toUpperCase()} on '${service}'.`],
    timeline: [{ timestamp: ts(), agent: "triage", message: `Dispatched 6 investigators (severity=${severity})` }],
  };

  const stateWithEvidence = {
    ...stateAfterTriage,
    evidence: [ev1, ev2, ev3],
    timeline: [
      ...stateAfterTriage.timeline,
      { timestamp: ts(), agent: "log_analyst", message: "Collected 1 log evidence card" },
      { timestamp: ts(), agent: "metrics_analyst", message: "Collected 1 metric evidence card" },
      { timestamp: ts(), agent: "trace_analyst", message: "Collected 1 trace evidence card" },
      { timestamp: ts(), agent: "deploy_inspector", message: "Inspected recent commits" },
      { timestamp: ts(), agent: "past_incident_retriever", message: "Checked past_incidents" },
      { timestamp: ts(), agent: "runbook_retriever", message: "Checked runbooks" },
    ],
  };

  const stateWithHypotheses = {
    ...stateWithEvidence,
    hypotheses: [hyp1],
    timeline: [
      ...stateWithEvidence.timeline,
      { timestamp: ts(), agent: "hypothesis_generator", message: "Proposed 1 candidate hypothesis" },
      { timestamp: ts(), agent: "skeptic", message: "Corroborated hyp-primary across 3 telemetry sources" },
    ],
  };

  const stateRanked = {
    ...stateWithHypotheses,
    ranked_hypotheses: [ranked1],
    remediation,
    safety_approved: true,
    safety_violations: [],
    comms: [
      ...stateWithHypotheses.comms,
      `[War Room] Top root cause (99%): ${ranked1.root_cause}. Remediation staged for approval.`,
    ],
    postmortem: `# Postmortem: ${title} (\`${incidentId}\`)\n\n## Root Cause\n${ranked1.root_cause}\n\n## Remediation\n- \`${remediation.action}\``,
    timeline: [
      ...stateWithHypotheses.timeline,
      { timestamp: ts(), agent: "ranker", message: "Ranked 1 hypothesis (0.99)" },
      { timestamp: ts(), agent: "remediation_planner", message: `Proposed: ${remediation.action}` },
      { timestamp: ts(), agent: "safety_checker", message: "Approved (awaiting human sign-off)" },
      { timestamp: ts(), agent: "communicator", message: "Published operator update" },
      { timestamp: ts(), agent: "postmortem_writer", message: "Drafted Markdown postmortem" },
    ],
  };

  return [
    { type: "incident_started", incident_id: incidentId, state: baseState },
    { type: "node_update", incident_id: incidentId, node: "triage", state: stateAfterTriage },
    { type: "node_update", incident_id: incidentId, node: "log_analyst", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "metrics_analyst", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "trace_analyst", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "deploy_inspector", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "past_incident_retriever", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "runbook_retriever", state: stateWithEvidence },
    { type: "node_update", incident_id: incidentId, node: "hypothesis_generator", state: stateWithHypotheses },
    { type: "node_update", incident_id: incidentId, node: "skeptic", state: stateWithHypotheses },
    { type: "node_update", incident_id: incidentId, node: "ranker", state: stateRanked },
    { type: "node_update", incident_id: incidentId, node: "remediation_planner", state: stateRanked },
    { type: "node_update", incident_id: incidentId, node: "safety_checker", state: stateRanked },
    { type: "node_update", incident_id: incidentId, node: "communicator", state: stateRanked },
    { type: "node_update", incident_id: incidentId, node: "postmortem_writer", state: stateRanked },
    { type: "incident_completed", incident_id: incidentId, state: stateRanked },
  ];
}
