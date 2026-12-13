import { AlertOctagon, CheckCircle2, Lock, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { formatExactUtc, formatRelativeTime } from "../../lib/format";
import { useWarRoomStore } from "../../stores/warroomStore";
import type { ExecutionResult, Remediation, RemediationDecision } from "../../types/incident";

interface Props {
  incidentId: string;
  remediation: Remediation | null;
  safetyApproved: boolean;
  safetyViolations: string[];
  decision: RemediationDecision | null;
  executionResult?: ExecutionResult | null;
}

export function RemediationPanel({
  incidentId,
  remediation,
  safetyApproved,
  safetyViolations,
  decision,
  executionResult,
}: Props) {
  const decideRemediation = useWarRoomStore((s) => s.decideRemediation);

  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | null>(null);
  const [operator, setOperator] = useState("oncall-sre");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [conflict409, setConflict409] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (!pendingAction || !operator.trim()) return;
    setSubmitting(true);
    setConflict409(null);
    try {
      const res = await decideRemediation(incidentId, {
        approved: pendingAction === "approve",
        operator: operator.trim(),
        note: note.trim(),
      });
      if (res.conflict409) {
        setConflict409(res.conflict409);
      }
      if (res.ok || res.conflict409) {
        setPendingAction(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="surface" aria-label="Remediation and Safety Gate">
      <div className="panel-header">
        <h2 className="panel-title">
          <ShieldCheck size={14} aria-hidden="true" />
          Remediation & Safety Gate
        </h2>
        {remediation ? (
          <span className={`badge ${safetyApproved ? "badge-ok" : "badge-critical"}`}>
            {safetyApproved ? "Policy Passed" : "Policy Blocked"}
          </span>
        ) : (
          <span className="badge">Pending</span>
        )}
      </div>

      <div className="panel-body">
        {!remediation ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Awaiting remediation planner and deterministic safety check (`safety.yaml`).
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="surface-elevated" style={{ padding: 12 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>{remediation.action}</div>
              <div className="chip-row" style={{ marginBottom: 8 }}>
                <span className="badge badge-high">Risk: {remediation.risk}</span>
                <span className="badge mono">Blast: {remediation.blast_radius}</span>
                {remediation.requires_human_approval && (
                  <span className="badge badge-medium">
                    <Lock size={11} aria-hidden="true" />
                    Human Approval Required
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                <strong>Rollback plan:</strong> {remediation.rollback_plan || "None provided"}
              </div>
            </div>

            {safetyViolations.length > 0 && (
              <div
                role="alert"
                style={{
                  padding: 10,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--sev-critical-soft)",
                  border: "1px solid rgba(239, 68, 68, 0.35)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12, color: "var(--sev-critical-text)", marginBottom: 4 }}>
                  <AlertOctagon size={14} aria-hidden="true" />
                  Blocked by safety.yaml policy
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--sev-critical-text)" }}>
                  {safetyViolations.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            )}

            {conflict409 && (
              <div
                role="alert"
                style={{
                  padding: 10,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--sev-critical-soft)",
                  border: "1px solid var(--sev-critical)",
                  fontSize: 12.5,
                  color: "var(--sev-critical-text)",
                }}
              >
                <strong>HTTP 409 Conflict:</strong> {conflict409}
              </div>
            )}

            {decision ? (
              <div
                className="surface-elevated"
                style={{
                  padding: 10,
                  borderColor: decision.approved ? "rgba(16, 185, 129, 0.45)" : "rgba(239, 68, 68, 0.45)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className={`badge ${decision.approved ? "badge-ok" : "badge-critical"}`}>
                    <CheckCircle2 size={12} aria-hidden="true" />
                    {decision.approved ? "APPROVED" : "REJECTED"} by {decision.operator}
                  </span>
                  <span
                    className="mono"
                    style={{ fontSize: 11, color: "var(--text-muted)" }}
                    title={formatExactUtc(decision.decided_at)}
                  >
                    {formatRelativeTime(decision.decided_at)}
                  </span>
                </div>
                {decision.note && (
                  <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {decision.note}
                  </p>
                )}
                {executionResult && (
                  <div className="mono" style={{ marginTop: 6, fontSize: 11.5, color: "var(--status-ok-text)" }}>
                    {executionResult.executed && executionResult.actions_taken?.length
                      ? `Executed: ${executionResult.actions_taken.join("; ")}`
                      : executionResult.message}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ok"
                  disabled={!safetyApproved}
                  onClick={() => setPendingAction("approve")}
                  title={!safetyApproved ? "Disabled: blocked by safety policy" : "Approve remediation"}
                >
                  Approve Remediation
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setPendingAction("reject")}
                >
                  Reject
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {pendingAction && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm remediation decision"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingAction(null);
          }}
        >
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="panel-header">
              <h3 className="panel-title">
                {pendingAction === "approve" ? "Confirm Remediation Approval" : "Confirm Remediation Rejection"}
              </h3>
              <button
                type="button"
                className="btn btn-icon btn-sm"
                onClick={() => setPendingAction(null)}
                aria-label="Close confirmation dialog"
              >
                <X size={14} />
              </button>
            </div>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                {pendingAction === "approve"
                  ? "This records operator sign-off and executes safe sandbox remediation if running locally."
                  : "This rejects the proposed remediation and leaves the incident in remediation_rejected state."}
              </p>
              <div>
                <label htmlFor="decision-operator" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Operator Handle
                </label>
                <input
                  id="decision-operator"
                  className="input"
                  value={operator}
                  onChange={(e) => setOperator(e.target.value)}
                  placeholder="oncall-sre"
                />
              </div>
              <div>
                <label htmlFor="decision-note" style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Sign-off Note
                </label>
                <input
                  id="decision-note"
                  className="input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional justification..."
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={() => setPendingAction(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={`btn ${pendingAction === "approve" ? "btn-ok" : "btn-danger"}`}
                  disabled={submitting || !operator.trim()}
                  onClick={handleConfirm}
                >
                  {submitting
                    ? "Submitting..."
                    : pendingAction === "approve"
                      ? "Confirm Approval"
                      : "Confirm Rejection"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
