import type { Hypothesis, TimelineEvent } from "../types";

interface Props {
  hypotheses: Hypothesis[];
  timeline: TimelineEvent[];
}

export function DebatePanel({ hypotheses, timeline }: Props) {
  return (
    <section className="panel area-debate" aria-label="Skeptic Debate and Timeline">
      <h2 className="panel-title">
        <span>Skeptic Debate & Agent Timeline</span>
        <span className="badge">{timeline.length} events</span>
      </h2>
      <div className="scroll-feed">
        {hypotheses.map((hyp) => (
          <article key={hyp.id} className="card">
            <div className="header-meta" style={{ marginBlockEnd: "0.35rem" }}>
              <span className="badge badge-accent">{hyp.id}</span>
              <span className={`badge ${hyp.skeptic_objections.length > 0 ? "badge-high" : "badge-ok"}`}>
                {hyp.skeptic_objections.length > 0
                  ? `${hyp.skeptic_objections.length} objection(s)`
                  : "Corroborated"}
              </span>
            </div>
            <p style={{ margin: "0 0 0.35rem 0", fontWeight: 600 }}>{hyp.root_cause}</p>
            {hyp.skeptic_objections.length > 0 && (
              <ul style={{ margin: 0, paddingInlineStart: "1.2rem", color: "#fde68a" }}>
                {hyp.skeptic_objections.map((obj, idx) => (
                  <li key={idx}>{obj}</li>
                ))}
              </ul>
            )}
          </article>
        ))}

        {timeline.map((ev, idx) => (
          <div key={idx} className="card" style={{ paddingBlock: "0.5rem" }}>
            <div className="header-meta" style={{ justifyContent: "space-between" }}>
              <span className="badge">{ev.agent}</span>
              <small style={{ color: "var(--muted)" }}>{ev.timestamp}</small>
            </div>
            <p style={{ margin: "0.25rem 0 0 0", fontSize: "0.86rem" }}>{ev.message}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
