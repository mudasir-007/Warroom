import { Calculator, ChevronDown, ChevronRight, GitBranch, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { formatPercent } from "../../lib/format";
import { computeScoreBreakdown } from "../../lib/ranking";
import type { EvidenceCard, Hypothesis } from "../../types/incident";

interface Props {
  ranked: Hypothesis[];
  candidates: Hypothesis[];
  evidence: EvidenceCard[];
  onJumpToEvidence: (evidenceId: string) => void;
}

export function HypothesesPanel({ ranked, candidates, evidence, onJumpToEvidence }: Props) {
  const [openBreakdown, setOpenBreakdown] = useState<Record<string, boolean>>({});
  const items = ranked.length > 0 ? ranked : candidates;
  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  return (
    <section className="surface" aria-label="Root-Cause Hypotheses">
      <div className="panel-header">
        <h2 className="panel-title">
          <GitBranch size={14} aria-hidden="true" />
          Ranked Root-Cause Hypotheses
          <span className="badge mono">{items.length}</span>
        </h2>
      </div>

      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {items.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Waiting for hypothesis generator, skeptic, and ranker stages.
          </div>
        ) : (
          items.map((hyp, idx) => {
            const pct = Math.round(hyp.confidence * 100);
            const hasObjections = hyp.skeptic_objections.length > 0;
            const breakdown = computeScoreBreakdown(hyp, evidence, candidateMap.get(hyp.id));
            const isOpen = !!openBreakdown[hyp.id];

            return (
              <article key={hyp.id} className="surface-elevated" style={{ padding: 12 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="badge badge-medium mono">#{idx + 1}</span>
                    <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {hyp.id}
                    </span>
                    <span className={`badge ${hasObjections ? "badge-high" : "badge-ok"}`}>
                      {hasObjections ? (
                        <>
                          <ShieldAlert size={11} aria-hidden="true" />
                          Challenged ({hyp.skeptic_objections.length})
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={11} aria-hidden="true" />
                          Corroborated
                        </>
                      )}
                    </span>
                  </div>
                  <strong className="mono" style={{ fontSize: 15 }}>
                    {formatPercent(hyp.confidence)}
                  </strong>
                </div>

                <div
                  className="confidence-track"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Hypothesis ${idx + 1} confidence`}
                >
                  <div className="confidence-fill" style={{ width: `${pct}%` }} />
                </div>

                <p style={{ margin: "6px 0 8px", fontSize: 13.5, fontWeight: 500 }}>{hyp.root_cause}</p>

                <div className="chip-row" style={{ marginBottom: 8 }}>
                  {hyp.evidence_ids.length === 0 ? (
                    <span className="badge badge-critical">No evidence cited</span>
                  ) : (
                    hyp.evidence_ids.map((eid) => (
                      <button
                        key={eid}
                        type="button"
                        className="filter-chip mono"
                        onClick={() => onJumpToEvidence(eid)}
                        title={`Jump to EvidenceCard ${eid}`}
                        style={{ fontSize: 11 }}
                      >
                        {eid}
                      </button>
                    ))
                  )}
                </div>

                {hasObjections && (
                  <ul
                    style={{
                      margin: "0 0 8px",
                      paddingLeft: 18,
                      color: "var(--sev-high-text)",
                      fontSize: 12,
                    }}
                  >
                    {hyp.skeptic_objections.map((obj, i) => (
                      <li key={i}>{obj}</li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setOpenBreakdown((prev) => ({ ...prev, [hyp.id]: !prev[hyp.id] }))}
                  aria-expanded={isOpen}
                  style={{ height: 24, fontSize: 11 }}
                >
                  {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <Calculator size={12} aria-hidden="true" />
                  Why this score
                </button>

                {isOpen && (
                  <div
                    className="mono"
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-canvas)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: 11.5,
                      display: "grid",
                      gap: 4,
                    }}
                  >
                    <div>
                      0.60 × base_confidence ({breakdown.baseConfidence.toFixed(2)}) ={" "}
                      <strong>+{breakdown.baseContribution.toFixed(3)}</strong>
                    </div>
                    <div>
                      0.40 × avg_reliability ({breakdown.avgReliability.toFixed(2)}) ={" "}
                      <strong>+{breakdown.reliabilityContribution.toFixed(3)}</strong>
                    </div>
                    <div>
                      0.08 × min(distinct_sources={breakdown.distinctSources.length}, 3) ={" "}
                      <strong>+{breakdown.sourceBonus.toFixed(3)}</strong>{" "}
                      <span style={{ color: "var(--text-muted)" }}>
                        ({breakdown.distinctSources.join(", ") || "none"})
                      </span>
                    </div>
                    <div>
                      0.12 × skeptic_objections ({breakdown.objectionsCount}) ={" "}
                      <strong style={{ color: breakdown.objectionPenalty > 0 ? "var(--sev-high-text)" : "inherit" }}>
                        −{breakdown.objectionPenalty.toFixed(3)}
                      </strong>
                    </div>
                    <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 4 }}>
                      Clamped [0.05, 0.99] = <strong>{breakdown.clampedFinal.toFixed(3)}</strong>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
