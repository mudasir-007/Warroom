import { AlertTriangle, CheckCircle2, Circle, Cpu, Loader2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { AGENT_BY_ID, INVESTIGATOR_IDS } from "../../data/agents";
import { cn, formatExactUtc, formatRelativeTime } from "../../lib/format";
import type { IncidentRecord } from "../../types/incident";

interface Props {
  incident: IncidentRecord;
  activeNode?: string;
}

type NodeStatus = "pending" | "running" | "done" | "skipped" | "error";

export function PipelineTopology({ incident, activeNode }: Props) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const timelineByAgent = useMemo(() => {
    const map = new Map<string, { timestamp: string; message: string }>();
    for (const ev of incident.state.timeline) {
      map.set(ev.agent, { timestamp: ev.timestamp, message: ev.message });
    }
    return map;
  }, [incident.state.timeline]);

  const selectedInvestigators = new Set(incident.state.selected_investigators);
  const currentRunning = activeNode ?? (incident.status === "investigating" ? incident.last_node : undefined);

  const getNodeStatus = (id: string): NodeStatus => {
    if (timelineByAgent.has(id)) return "done";
    if (currentRunning === id) return "running";
    if (incident.status === "error" && incident.last_node === id) return "error";
    if (
      INVESTIGATOR_IDS.includes(id) &&
      selectedInvestigators.size > 0 &&
      !selectedInvestigators.has(id)
    ) {
      return "skipped";
    }
    return "pending";
  };

  const renderNodeButton = (id: string) => {
    const meta = AGENT_BY_ID.get(id);
    if (!meta) return null;
    const status = getNodeStatus(id);
    const ev = timelineByAgent.get(id);

    const icon =
      status === "done" ? (
        <CheckCircle2 size={13} color="var(--status-ok)" aria-hidden="true" />
      ) : status === "running" ? (
        <Loader2 size={13} color="var(--accent)" aria-hidden="true" />
      ) : status === "error" ? (
        <AlertTriangle size={13} color="var(--sev-critical)" aria-hidden="true" />
      ) : (
        <Circle size={12} color="var(--text-muted)" aria-hidden="true" />
      );

    return (
      <button
        key={id}
        type="button"
        onClick={() => setSelectedNodeId((prev) => (prev === id ? null : id))}
        className={cn(
          "pipeline-node",
          status === "done" && "node-done",
          status === "running" && "node-running",
          status === "error" && "node-error",
          status === "skipped" && "node-skipped",
          selectedNodeId === id && "selected"
        )}
        aria-pressed={selectedNodeId === id}
      >
        <div className="pipeline-node-head">
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {meta.name}
          </span>
          {icon}
        </div>
        <div className="pipeline-node-sub">
          {ev ? ev.message : status === "skipped" ? "skipped by triage" : meta.llmMode}
        </div>
      </button>
    );
  };

  const inspectedMeta = selectedNodeId ? AGENT_BY_ID.get(selectedNodeId) : null;
  const inspectedEvent = selectedNodeId ? timelineByAgent.get(selectedNodeId) : undefined;

  return (
    <section className="surface" aria-label="14-agent investigation pipeline">
      <div className="panel-header">
        <h2 className="panel-title">
          <Cpu size={14} aria-hidden="true" />
          14-Agent LangGraph Topology
        </h2>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Click any node to inspect inputs & output
        </span>
      </div>

      <div className="panel-body">
        <div className="pipeline-flow">
          <div className="pipeline-stage-col">
            <div className="pipeline-stage-label">
              <span>1. Intake</span>
            </div>
            {renderNodeButton("triage")}
          </div>

          <div className="pipeline-stage-col">
            <div className="pipeline-stage-label">
              <span>2. Parallel Fan-Out</span>
              <span className="mono">{incident.state.evidence.length} cards</span>
            </div>
            <div className="pipeline-parallel-grid">
              {INVESTIGATOR_IDS.map((id) => renderNodeButton(id))}
            </div>
          </div>

          <div className="pipeline-stage-col">
            <div className="pipeline-stage-label">
              <span>3. Reason & Critique</span>
            </div>
            {renderNodeButton("hypothesis_generator")}
            {renderNodeButton("skeptic")}
            {renderNodeButton("ranker")}
          </div>

          <div className="pipeline-stage-col">
            <div className="pipeline-stage-label">
              <span>4. Plan & Guard</span>
            </div>
            {renderNodeButton("remediation_planner")}
            {renderNodeButton("safety_checker")}
          </div>

          <div className="pipeline-stage-col">
            <div className="pipeline-stage-label">
              <span>5. Parallel Output</span>
            </div>
            {renderNodeButton("communicator")}
            {renderNodeButton("postmortem_writer")}
          </div>
        </div>

        {inspectedMeta && (
          <div
            className="surface-elevated"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <strong style={{ fontSize: 13 }}>{inspectedMeta.name}</strong>
                <span className="badge mono">{inspectedMeta.id}</span>
                <span className={cn("badge", inspectedMeta.llmMode === "LLM-optional" ? "badge-medium" : "")}>
                  {inspectedMeta.llmMode}
                </span>
                {inspectedEvent && (
                  <span
                    className="mono"
                    style={{ fontSize: 11, color: "var(--text-muted)" }}
                    title={formatExactUtc(inspectedEvent.timestamp)}
                  >
                    {formatRelativeTime(inspectedEvent.timestamp)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                <strong>Reads:</strong> {inspectedMeta.reads} · <strong>Produces:</strong>{" "}
                {inspectedMeta.produces}
              </div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>
                <strong>Recorded output:</strong>{" "}
                <span className="mono">
                  {inspectedEvent ? inspectedEvent.message : "No execution output recorded yet."}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={() => setSelectedNodeId(null)}
              aria-label="Close node inspector"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
