import type { Hypothesis } from "../types";

interface Props {
  ranked: Hypothesis[];
  candidates: Hypothesis[];
}

export function HypothesisBoard({ ranked, candidates }: Props) {
  const items = ranked.length > 0 ? ranked : candidates;

  return (
    <section className="panel area-hypotheses" aria-label="Hypothesis Board">
      <h2 className="panel-title">
        <span>Hypothesis Board</span>
        <span className="badge">{items.length}</span>
      </h2>
      <div className="scroll-feed">
        {items.length === 0 ? (
          <p className="card">No hypotheses generated yet.</p>
        ) : (
          items.map((hyp, index) => {
            const pct = Math.round(hyp.confidence * 100);
            return (
              <article key={hyp.id} className="card">
                <div className="header-meta" style={{ justifyContent: "space-between" }}>
                  <span className="badge badge-accent">#{index + 1}</span>
                  <span className="badge">{hyp.status}</span>
                  <strong>{pct}%</strong>
                </div>
                <div className="confidence-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="confidence-fill" style={{ inlineSize: `${pct}%` }} />
                </div>
                <p style={{ margin: "0 0 0.35rem 0", fontSize: "0.92rem" }}>{hyp.root_cause}</p>
                <small style={{ color: "var(--muted)" }}>
                  Evidence refs: {hyp.evidence_ids.length > 0 ? hyp.evidence_ids.join(", ") : "none"}
                </small>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
