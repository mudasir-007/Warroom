import { Clock } from "lucide-react";
import { formatExactUtc, formatRelativeTime } from "../../lib/format";
import type { TimelineEvent } from "../../types/incident";
import { VirtualList } from "../shared/VirtualList";

export function TimelinePanel({ timeline }: { timeline: TimelineEvent[] }) {
  return (
    <section className="surface" aria-label="Investigation Timeline">
      <div className="panel-header">
        <h2 className="panel-title">
          <Clock size={14} aria-hidden="true" />
          Event Timeline
          <span className="badge mono">{timeline.length}</span>
        </h2>
      </div>
      <div className="panel-body">
        {timeline.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>No timeline events recorded yet.</div>
        ) : (
          <VirtualList
            items={timeline}
            estimateRowHeight={62}
            maxHeight={320}
            getKey={(ev, idx) => `${ev.agent}-${ev.timestamp}-${idx}`}
            renderRow={(ev) => (
              <div className="surface-elevated" style={{ padding: "8px 10px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className="badge mono">{ev.agent}</span>
                  <span
                    className="mono"
                    style={{ fontSize: 11, color: "var(--text-muted)" }}
                    title={formatExactUtc(ev.timestamp)}
                  >
                    {formatRelativeTime(ev.timestamp)}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>{ev.message}</div>
              </div>
            )}
          />
        )}
      </div>
    </section>
  );
}
