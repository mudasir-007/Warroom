import { Code2, Play, Sparkles, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { DRILL_PRESETS } from "../../data/demo";
import { buildTriggerPayload, validateIncidentForm } from "../../lib/validation";
import { useWarRoomStore } from "../../stores/warroomStore";
import type { Severity } from "../../types/incident";

interface IncidentFormProps {
  onSuccess: (incidentId: string) => void;
  onCancel?: () => void;
}

export function NewIncidentForm({ onSuccess, onCancel }: IncidentFormProps) {
  const triggerIncident = useWarRoomStore((s) => s.triggerIncident);

  const [title, setTitle] = useState("Payments 5xx spike after v2.4.1 deploy");
  const [service, setService] = useState("payments");
  const [severity, setSeverity] = useState<Severity>("critical");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [alertPayloadText, setAlertPayloadText] = useState(
    JSON.stringify(DRILL_PRESETS[0].alertPayload, null, 2)
  );
  const [errors, setErrors] = useState<{
    title?: string;
    service?: string;
    severity?: string;
    alertPayload?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);

  const applyPreset = (presetId: string) => {
    const preset = DRILL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTitle(preset.title);
    setService(preset.service);
    setSeverity(preset.severity);
    setAlertPayloadText(JSON.stringify(preset.alertPayload, null, 2));
    setErrors({});
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const check = validateIncidentForm({ title, service, severity, alertPayloadText });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const payload = buildTriggerPayload({
        title,
        service,
        severity,
        alertPayload: check.parsedPayload,
      });
      const created = await triggerIncident(payload);
      if (created) {
        onSuccess(created.incident_id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 6 }}>
          One-Click Drill Presets
        </div>
        <div className="chip-row">
          {DRILL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-sm"
              onClick={() => applyPreset(preset.id)}
              title={preset.description}
            >
              <Sparkles size={12} color="var(--accent)" aria-hidden="true" />
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setTitle("Investigate live service telemetry");
              setService("gateway");
              setSeverity("high");
              setAlertPayloadText("{}");
              setErrors({});
            }}
          >
            Live Telemetry (empty payload)
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="inc-title" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
          Incident Title <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>(3–200 chars)</span>
        </label>
        <input
          id="inc-title"
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Payments 5xx spike after v2.4.1 deploy"
        />
        {errors.title && (
          <div role="alert" style={{ color: "var(--sev-critical-text)", fontSize: 12, marginTop: 4 }}>
            {errors.title}
          </div>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label htmlFor="inc-service" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
            Service <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>([a-zA-Z0-9_-])</span>
          </label>
          <input
            id="inc-service"
            className="input mono"
            value={service}
            onChange={(e) => setService(e.target.value)}
            placeholder="payments"
          />
          {errors.service && (
            <div role="alert" style={{ color: "var(--sev-critical-text)", fontSize: 12, marginTop: 4 }}>
              {errors.service}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="inc-severity" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
            Severity
          </label>
          <select
            id="inc-severity"
            className="select"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity)}
          >
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          {errors.severity && (
            <div role="alert" style={{ color: "var(--sev-critical-text)", fontSize: 12, marginTop: 4 }}>
              {errors.severity}
            </div>
          )}
        </div>
      </div>

      <div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setShowAdvanced((v) => !v)}
          aria-expanded={showAdvanced}
        >
          <Code2 size={13} aria-hidden="true" />
          {showAdvanced ? "Hide alert_payload JSON" : "Advanced: Edit alert_payload JSON"}
        </button>

        {showAdvanced && (
          <div style={{ marginTop: 8 }}>
            <label htmlFor="inc-payload" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              Optional Fixture Payload (metrics, logs, traces, deploys, past_incidents)
            </label>
            <textarea
              id="inc-payload"
              className="textarea mono"
              style={{ minHeight: 150, fontSize: 12 }}
              value={alertPayloadText}
              onChange={(e) => setAlertPayloadText(e.target.value)}
            />
            {errors.alertPayload && (
              <div role="alert" style={{ color: "var(--sev-critical-text)", fontSize: 12, marginTop: 4 }}>
                {errors.alertPayload}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 6, borderTop: "1px solid var(--border-subtle)" }}>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          <Play size={14} aria-hidden="true" />
          {submitting ? "Dispatching..." : "Dispatch Investigation"}
        </button>
      </div>
    </form>
  );
}

export function NewIncidentModal({ onCreated }: { onCreated: (incidentId: string) => void }) {
  const open = useWarRoomStore((s) => s.newIncidentModalOpen);
  const setOpen = useWarRoomStore((s) => s.setNewIncidentModalOpen);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Dispatch new incident"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="modal-card">
        <div className="panel-header">
          <h2 className="panel-title">Dispatch Incident Investigation</h2>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={() => setOpen(false)}
            aria-label="Close modal"
          >
            <X size={14} />
          </button>
        </div>
        <div className="panel-body">
          <NewIncidentForm
            onCancel={() => setOpen(false)}
            onSuccess={(id) => {
              setOpen(false);
              onCreated(id);
            }}
          />
        </div>
      </div>
    </div>
  );
}
