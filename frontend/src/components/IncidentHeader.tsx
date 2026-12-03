import { useState, type FormEvent } from "react";
import type { TriggerIncidentInput } from "../store";
import type { IncidentRecord } from "../types";
import type { WsStatus } from "../ws";

interface Props {
  incidents: IncidentRecord[];
  activeIncident: IncidentRecord | null;
  wsStatus: WsStatus;
  onSelectIncident: (id: string) => void;
  onTriggerIncident: (input: TriggerIncidentInput) => Promise<void>;
}

const SERVICE_DEMO_PAYLOADS: Record<string, Record<string, unknown>> = {
  payments: {
    logs: [{ line: "ERROR Simulated payment gateway failure" }],
    metrics: { error_rate_5xx: 0.75, p95_latency_s: 1.5 },
    traces: [{ trace_id: "demo-pay-01", max_duration_ms: 1520, error_operations: ["charge_process"] }],
    deploys: [{ commit: "v2.4.1", subject: "Payments gateway timeout update" }],
  },
  inventory: {
    logs: [{ line: "WARNING Holding row lock on SKU-LAPTOP for 45.0s" }],
    metrics: { p95_latency_s: 4.2 },
    traces: [{ trace_id: "demo-inv-01", max_duration_ms: 4200, error_operations: ["inventory_reserve"] }],
  },
  orders: {
    logs: [{ line: "ERROR Payment failed for order; releasing inventory" }],
    metrics: { error_rate_5xx: 0.45, p95_latency_s: 2.1 },
    traces: [{ trace_id: "demo-ord-01", max_duration_ms: 2100, error_operations: ["order_create"] }],
  },
  gateway: {
    logs: [{ line: "ERROR Downstream service unavailable" }],
    metrics: { error_rate_5xx: 0.55, p95_latency_s: 1.8 },
    traces: [{ trace_id: "demo-gw-01", max_duration_ms: 1800, error_operations: ["POST /checkout"] }],
  },
};

export function IncidentHeader({
  incidents,
  activeIncident,
  wsStatus,
  onSelectIncident,
  onTriggerIncident,
}: Props) {
  const [title, setTitle] = useState("Payments 5xx spike after v2.4.1 deploy");
  const [service, setService] = useState("payments");
  const [submitting, setSubmitting] = useState(false);

  const handleTrigger = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onTriggerIncident({
        title: title.trim(),
        service,
        severity: "critical",
        alert_payload: SERVICE_DEMO_PAYLOADS[service] ?? SERVICE_DEMO_PAYLOADS.gateway,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const severity = activeIncident?.state.severity ?? "high";
  const sevClass =
    severity === "critical" ? "badge-critical" : severity === "high" ? "badge-high" : "badge-accent";
  const wsClass = wsStatus === "connected" ? "badge-ok" : "badge-high";

  return (
    <header className="incident-header">
      <div className="header-meta">
        <strong>Incident War Room</strong>
        <span className={`badge ${wsClass}`}>WS: {wsStatus}</span>
        {activeIncident && (
          <>
            <span className={`badge ${sevClass}`}>{severity.toUpperCase()}</span>
            <span className="badge badge-accent">{activeIncident.state.service}</span>
            <span className="badge">{activeIncident.status}</span>
          </>
        )}
        {incidents.length > 1 && (
          <select
            className="input"
            aria-label="Select incident"
            value={activeIncident?.incident_id ?? ""}
            onChange={(e) => onSelectIncident(e.target.value)}
          >
            {incidents.map((inc) => (
              <option key={inc.incident_id} value={inc.incident_id}>
                {inc.incident_id} — {inc.state.title}
              </option>
            ))}
          </select>
        )}
      </div>

      <form className="header-actions" onSubmit={handleTrigger}>
        <input
          className="input"
          aria-label="Incident title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Incident summary..."
        />
        <select
          className="input"
          aria-label="Target service"
          value={service}
          onChange={(e) => setService(e.target.value)}
        >
          <option value="payments">payments</option>
          <option value="inventory">inventory</option>
          <option value="orders">orders</option>
          <option value="gateway">gateway</option>
        </select>
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? "Dispatching..." : "Trigger Investigation"}
        </button>
      </form>
    </header>
  );
}
