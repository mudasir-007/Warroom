import { ChevronDown, ChevronRight, Database } from "lucide-react";
import { useMemo, useState } from "react";
import { cn, formatExactUtc, formatPercent, formatRelativeTime } from "../../lib/format";
import type { EvidenceCard } from "../../types/incident";
import { VirtualList } from "../shared/VirtualList";

interface Props {
  evidence: EvidenceCard[];
  highlightedId: string | null;
}

const SOURCE_LABELS: Record<string, string> = {
  prometheus: "Metrics",
  loki: "Logs",
  jaeger: "Traces",
  git_deploys: "Deploys",
  past_incidents: "Past Incidents",
  runbooks: "Runbooks",
};

export function EvidenceBoard({ evidence, highlightedId }: Props) {
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [expandedRefs, setExpandedRefs] = useState<Record<string, boolean>>({});

  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of evidence) {
      counts.set(card.source, (counts.get(card.source) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [evidence]);

  const filtered = useMemo(() => {
    if (sourceFilter === "all") return evidence;
    return evidence.filter((e) => e.source === sourceFilter);
  }, [evidence, sourceFilter]);

  const toggleExpand = (id: string) => {
    setExpandedRefs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="surface" aria-label="Evidence Board">
      <div className="panel-header">
        <h2 className="panel-title">
          <Database size={14} aria-hidden="true" />
          Evidence Board
          <span className="badge mono">{evidence.length}</span>
        </h2>
      </div>

      <div className="filter-bar">
        <button
          type="button"
          className={cn("filter-chip", sourceFilter === "all" && "active")}
          onClick={() => setSourceFilter("all")}
        >
          All ({evidence.length})
        </button>
        {sources.map(([src, count]) => (
          <button
            key={src}
            type="button"
            className={cn("filter-chip", sourceFilter === src && "active")}
            onClick={() => setSourceFilter(src)}
          >
            {SOURCE_LABELS[src] ?? src} ({count})
          </button>
        ))}
      </div>

      <div className="panel-body">
        {filtered.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Awaiting telemetry evidence from metrics, logs, traces, deploys, and knowledge base.
          </div>
        ) : (
          <VirtualList
            items={filtered}
            estimateRowHeight={104}
            maxHeight={440}
            getKey={(card) => card.id}
            renderRow={(card) => {
              const isExpanded = !!expandedRefs[card.id];
              const isHighlighted = highlightedId === card.id;
              return (
                <article
                  id={`evidence-${card.id}`}
                  className={cn("evidence-card", isHighlighted && "highlighted")}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      <span className="badge badge-medium">{SOURCE_LABELS[card.source] ?? card.source}</span>
                      <span className="badge mono">{card.service}</span>
                      <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {card.id}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="badge badge-ok mono">{formatPercent(card.reliability)} rel</span>
                      <span
                        className="mono"
                        style={{ fontSize: 11, color: "var(--text-muted)" }}
                        title={formatExactUtc(card.timestamp)}
                      >
                        {formatRelativeTime(card.timestamp)}
                      </span>
                    </div>
                  </div>

                  <p style={{ margin: "0 0 6px", fontSize: 13 }}>{card.summary}</p>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => toggleExpand(card.id)}
                    aria-expanded={isExpanded}
                    style={{ height: 22, padding: "0 6px", fontSize: 11 }}
                  >
                    {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    raw_ref
                  </button>

                  {isExpanded && (
                    <pre
                      className="mono"
                      style={{
                        margin: "6px 0 0",
                        padding: "6px 8px",
                        fontSize: 11,
                        borderRadius: "var(--radius-xs)",
                        background: "var(--bg-canvas)",
                        border: "1px solid var(--border-subtle)",
                        overflowX: "auto",
                      }}
                    >
                      {card.raw_ref}
                    </pre>
                  )}
                </article>
              );
            }}
          />
        )}
      </div>
    </section>
  );
}
