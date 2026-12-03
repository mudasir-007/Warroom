import { useState } from "react";
import type { Remediation, RemediationDecision } from "../types";

interface Props {
  incidentId: string;
  remediation: Remediation | null;
  safetyApproved: boolean;
  safetyViolations: string[];
  decision: RemediationDecision | null;
  onDecide: (incidentId: string, approved: boolean, operator: string, note: string) => Promise<void>;
}

export function RemediationCard({
  incidentId,
  remediation,
  safetyApproved,
  safetyViolations,
  decision,
  onDecide,
}: Props) {
  const [operator, setOperator] = useState("oncall-sre");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submitDecision = async (approved: boolean) => {
    if (!operator.trim()) return;
    setSubmitting(true);
    try {
      await onDecide(incidentId, approved, operator.trim(), note.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="panel area-remediation" aria-label="Remediation and Safety Gate">
      <h2 className="panel-title">
        <span>Remediation & Safety Gate</span>
        <span className={`badge ${safetyApproved ? "badge-ok" : "badge-critical"}`}>
          {remediation ? (safetyApproved ? "Policy Passed" : "Policy Blocked") : "Pending"}
        </span>
      </h2>

      {!remediation ? (
        <p className="card">Awaiting Remediation Planner & Safety Checker...</p>
      ) : (
        <div className="card">
          <p style={{ margin: "0 0 0.5rem 0", fontWeight: 600 }}>{remediation.action}</p>
          <div className="header-meta" style={{ marginBlockEnd: "0.5rem" }}>
            <span className="badge badge-high">Risk: {remediation.risk}</span>
            <span className="badge">Blast: {remediation.blast_radius}</span>
            {remediation.requires_human_approval && (
              <span className="badge badge-accent">Human Approval Required</span>
            )}
          </div>
          <p style={{ margin: "0 0 0.5rem 0", fontSize: "0.86rem", color: "var(--muted)" }}>
            <strong>Rollback:</strong> {remediation.rollback_plan}
          </p>

          {safetyViolations.length > 0 && (
            <ul style={{ margin: "0 0 0.75rem 0", paddingInlineStart: "1.2rem", color: "#fecaca" }}>
              {safetyViolations.map((v, i) => (
                <li key={i}>{v}</li>
              ))}
            </ul>
          )}

          {decision ? (
            <div className={`badge ${decision.approved ? "badge-ok" : "badge-critical"}`}>
              {decision.approved ? "APPROVED" : "REJECTED"} by {decision.operator}
              {decision.note ? ` — ${decision.note}` : ""}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <input
                className="input"
                aria-label="Operator name"
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
                placeholder="Operator handle"
              />
              <input
                className="input"
                aria-label="Approval note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional sign-off note..."
              />
              <div className="header-actions">
                <button
                  type="button"
                  className="btn btn-approve"
                  disabled={!safetyApproved || submitting}
                  onClick={() => submitDecision(true)}
                >
                  Approve Remediation
                </button>
                <button
                  type="button"
                  className="btn btn-reject"
                  disabled={submitting}
                  onClick={() => submitDecision(false)}
                >
                  Reject
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
