export type Severity = "critical" | "high" | "medium" | "low";

export type IncidentStatus =
  | "queued"
  | "investigating"
  | "awaiting_approval"
  | "resolved"
  | "remediation_rejected"
  | "error";

export type EvidenceSource =
  | "loki"
  | "prometheus"
  | "jaeger"
  | "git_deploys"
  | "past_incidents"
  | "runbooks"
  | string;

export interface EvidenceCard {
  id: string;
  source: EvidenceSource;
  service: string;
  timestamp: string;
  summary: string;
  raw_ref: string;
  reliability: number;
}

export interface Hypothesis {
  id: string;
  root_cause: string;
  evidence_ids: string[];
  confidence: number;
  skeptic_objections: string[];
  status: string;
}

export interface Remediation {
  action: string;
  risk: string;
  blast_radius: string;
  rollback_plan: string;
  requires_human_approval: boolean;
}

export interface TimelineEvent {
  timestamp: string;
  agent: string;
  message: string;
}

export interface RemediationDecision {
  approved: boolean;
  operator: string;
  note: string;
  decided_at: string;
}

export interface ExecutionResult {
  executed: boolean;
  actions_taken?: string[];
  verified_at?: string;
  message?: string;
}

export interface IncidentState {
  incident_id: string;
  title: string;
  service: string;
  severity: Severity;
  alert_payload?: Record<string, unknown>;
  selected_investigators: string[];
  evidence: EvidenceCard[];
  hypotheses: Hypothesis[];
  ranked_hypotheses: Hypothesis[];
  remediation: Remediation | null;
  safety_approved: boolean;
  safety_violations: string[];
  comms: string[];
  postmortem: string;
  timeline: TimelineEvent[];
}

export interface IncidentRecord {
  incident_id: string;
  status: IncidentStatus | string;
  created_at: string;
  updated_at: string;
  last_node?: string;
  error?: string;
  remediation_decision: RemediationDecision | null;
  execution_result?: ExecutionResult | null;
  state: IncidentState;
}

export interface TriggerIncidentPayload {
  title: string;
  service: string;
  severity: Severity;
  alert_payload?: Record<string, unknown>;
}

export interface RemediationDecisionPayload {
  approved: boolean;
  operator: string;
  note: string;
}

export interface ProviderCircuit {
  configured: boolean;
  state: "OPEN" | "CLOSED";
  failures: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  environment?: string;
  active_incidents: number;
  llm_providers?: Record<string, ProviderCircuit>;
}

export interface ServiceProbe {
  status: "ok" | "degraded" | "unreachable";
  http_status?: number | null;
  latency_ms?: number | null;
  error?: string;
}

export interface InventoryItem {
  sku: string;
  name: string;
  stock: number;
  updated_at?: string;
}

export interface SandboxStatusResponse {
  environment: string;
  services: Record<string, ServiceProbe>;
  observability: Record<string, ServiceProbe>;
  inventory: InventoryItem[];
  llm_providers: Record<string, ProviderCircuit>;
}

export interface TrafficResult {
  total: number;
  succeeded: number;
  failed: number;
  avg_latency_ms: number;
  sample_errors: string[];
}

export interface FaultTriggerResponse {
  scenario: string;
  status?: string;
  fault_response?: Record<string, unknown>;
  traffic?: TrafficResult | null;
  incident?: IncidentRecord | null;
}

export type WsMessage =
  | { type: "snapshot"; incidents: IncidentRecord[] }
  | { type: "incident_started"; incident_id: string; state: IncidentState }
  | {
      type: "node_update";
      incident_id: string;
      node: string;
      update?: Partial<IncidentState>;
      state: IncidentState;
    }
  | { type: "incident_completed"; incident_id: string; state: IncidentState }
  | { type: "incident_error"; incident_id: string; error: string }
  | {
      type: "remediation_decision";
      incident_id: string;
      decision: RemediationDecision;
      execution_result?: ExecutionResult | null;
      status: string;
    };
