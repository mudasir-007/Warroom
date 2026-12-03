export interface EvidenceCard {
  id: string;
  source: string;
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

export interface IncidentState {
  incident_id: string;
  title: string;
  service: string;
  severity: "critical" | "high" | "medium" | "low";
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
  status: string;
  created_at: string;
  updated_at: string;
  last_node?: string;
  error?: string;
  remediation_decision: RemediationDecision | null;
  state: IncidentState;
}

export type WsMessage =
  | { type: "snapshot"; incidents: IncidentRecord[] }
  | { type: "incident_started"; incident_id: string; state: IncidentState }
  | { type: "node_update"; incident_id: string; node: string; state: IncidentState }
  | { type: "incident_completed"; incident_id: string; state: IncidentState }
  | { type: "incident_error"; incident_id: string; error: string }
  | {
      type: "remediation_decision";
      incident_id: string;
      decision: RemediationDecision;
      status: string;
    };
