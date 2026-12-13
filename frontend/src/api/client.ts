import { ENV } from "../lib/env";
import type {
  FaultTriggerResponse,
  HealthResponse,
  IncidentRecord,
  RemediationDecisionPayload,
  SandboxStatusResponse,
  TrafficResult,
  TriggerIncidentPayload,
} from "../types/incident";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export class Conflict409Error extends ApiError {
  constructor(detail: string) {
    super(409, detail);
    this.name = "Conflict409Error";
  }
}

async function parseErrorDetail(res: Response): Promise<string> {
  const raw = await res.text();
  if (!raw) return `HTTP ${res.status} ${res.statusText}`;
  try {
    const parsed = JSON.parse(raw) as { detail?: string };
    if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      return parsed.detail;
    }
  } catch {
    // Return raw text fallback
  }
  return raw;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ENV.apiBase}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    if (res.status === 409) {
      throw new Conflict409Error(detail);
    }
    throw new ApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export const warroomApi = {
  getHealth: () => requestJson<HealthResponse>("/health"),

  listIncidents: () => requestJson<{ incidents: IncidentRecord[] }>("/incidents"),

  getIncident: (incidentId: string) =>
    requestJson<IncidentRecord>(`/incidents/${encodeURIComponent(incidentId)}`),

  createIncident: (payload: TriggerIncidentPayload, wait = false) =>
    requestJson<IncidentRecord>(`/incidents${wait ? "?wait=true" : ""}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  decideRemediation: (incidentId: string, payload: RemediationDecisionPayload) =>
    requestJson<IncidentRecord>(`/incidents/${encodeURIComponent(incidentId)}/remediation/decision`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSandboxStatus: () => requestJson<SandboxStatusResponse>("/sandbox/status"),

  sendSandboxTraffic: (count = 6) =>
    requestJson<TrafficResult>("/sandbox/traffic", {
      method: "POST",
      body: JSON.stringify({ count, sku: "SKU-LAPTOP", quantity: 1, unit_price: 1299 }),
    }),

  triggerSandboxFault: (
    scenario: "bad_deploy" | "db_lock" | "memory_leak" | "reset",
    triggerInvestigation: boolean
  ) =>
    requestJson<FaultTriggerResponse>("/sandbox/fault", {
      method: "POST",
      body: JSON.stringify({
        scenario,
        generate_traffic: scenario !== "reset",
        traffic_count: 6,
        trigger_investigation: triggerInvestigation,
      }),
    }),
};
