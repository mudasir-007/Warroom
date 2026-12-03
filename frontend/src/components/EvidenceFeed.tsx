import type { EvidenceCard } from "../types";

interface Props {
  evidence: EvidenceCard[];
}

export function EvidenceFeed({ evidence }: Props) {
  return (
    <section className="panel area-evidence" aria-label="Evidence Feed">
      <h2 className="panel-title">
        <span>Evidence Feed</span>
        <span className="badge">{evidence.length}</span>
      </h2>
      <div className="scroll-feed">
        {evidence.length === 0 ? (
          <p className="card">Awaiting telemetry from Loki, Prometheus, Jaeger, and Git...</p>
        ) : (
          evidence.map((card) => (
            <article key={card.id} className="card">
              <div className="header-meta" style={{ marginBlockEnd: "0.35rem" }}>
                <span className="badge badge-accent">{card.source}</span>
                <span className="badge">{card.service}</span>
                <span className="badge badge-ok">{Math.round(card.reliability * 100)}% rel</span>
              </div>
              <p style={{ margin: "0 0 0.25rem 0", fontSize: "0.9rem" }}>{card.summary}</p>
              <small style={{ color: "var(--muted)" }}>{card.raw_ref}</small>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
