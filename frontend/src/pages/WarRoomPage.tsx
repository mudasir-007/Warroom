import { ArrowLeft, PanelRightClose, PanelRightOpen, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { SeverityBadge, StatusBadge } from "../components/shared/Badges";
import { Skeleton } from "../components/shared/Skeleton";
import { CommsAndPostmortem } from "../components/warroom/CommsAndPostmortem";
import { EvidenceBoard } from "../components/warroom/EvidenceBoard";
import { HypothesesPanel } from "../components/warroom/HypothesesPanel";
import { PipelineTopology } from "../components/warroom/PipelineTopology";
import { RemediationPanel } from "../components/warroom/RemediationPanel";
import { TimelinePanel } from "../components/warroom/TimelinePanel";
import { formatElapsedDuration, formatExactUtc } from "../lib/format";
import { useWarRoomStore } from "../stores/warroomStore";

export default function WarRoomPage() {
  const { id } = useParams<{ id: string }>();
  const incident = useWarRoomStore((s) => (id ? s.incidentsById[id] : undefined));
  const replayNode = useWarRoomStore((s) => (id ? s.replayNodeByIncident[id] : undefined));
  const fetchIncidentById = useWarRoomStore((s) => s.fetchIncidentById);
  const setNewIncidentOpen = useWarRoomStore((s) => s.setNewIncidentModalOpen);

  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [highlightedEvidenceId, setHighlightedEvidenceId] = useState<string | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!id) return;
    if (incident) {
      setNotFound(false);
      return;
    }
    let active = true;
    setLoading(true);
    void fetchIncidentById(id).then((found) => {
      if (!active) return;
      setLoading(false);
      setNotFound(found === null);
    });
    return () => {
      active = false;
    };
  }, [fetchIncidentById, id, incident]);

  const isRunning = incident?.status === "queued" || incident?.status === "investigating";

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const handleJumpToEvidence = (evidenceId: string) => {
    setHighlightedEvidenceId(evidenceId);
    const el = document.getElementById(`evidence-${evidenceId}`);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    window.setTimeout(() => {
      setHighlightedEvidenceId((prev) => (prev === evidenceId ? null : prev));
    }, 2400);
  };

  if (loading && !incident) {
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <Skeleton height={68} />
        <Skeleton height={180} />
        <Skeleton height={320} />
      </div>
    );
  }

  if (notFound || !incident) {
    return (
      <div className="surface panel-body">
        <h1 style={{ marginTop: 0, fontSize: 18 }}>Incident Not Found</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 13 }}>
          No incident record exists for <code className="mono">{id}</code>.
        </p>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to="/" className="btn">
            <ArrowLeft size={14} aria-hidden="true" />
            Command Center
          </Link>
          <button type="button" className="btn btn-primary" onClick={() => setNewIncidentOpen(true)}>
            <Play size={14} aria-hidden="true" />
            New Investigation
          </button>
        </div>
      </div>
    );
  }

  const endTimestamp =
    incident.status === "resolved" || incident.status === "remediation_rejected"
      ? incident.updated_at
      : undefined;

  return (
    <div>
      {/* Sticky War Room Header */}
      <header className="surface warroom-sticky-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Link to="/" className="btn btn-sm" aria-label="Back to Command Center">
              <ArrowLeft size={13} aria-hidden="true" />
              All
            </Link>
            <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {incident.incident_id}
            </span>
            <SeverityBadge severity={incident.state.severity} />
            <StatusBadge status={incident.status} />
            <span className="badge mono">{incident.state.service}</span>
          </div>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {incident.state.title}
          </h1>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--text-muted)", fontWeight: 600 }}>
              Elapsed
            </div>
            <div
              className="mono"
              style={{ fontSize: 15, fontWeight: 600 }}
              title={`Started ${formatExactUtc(incident.created_at)}`}
            >
              {formatElapsedDuration(incident.created_at, endTimestamp, nowMs)}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setRailCollapsed((c) => !c)}
            aria-label={railCollapsed ? "Expand action rail" : "Collapse action rail"}
            title={railCollapsed ? "Expand action rail" : "Collapse action rail"}
          >
            {railCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
          </button>
        </div>
      </header>

      {incident.error && (
        <div
          role="alert"
          className="surface"
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderColor: "var(--sev-critical)",
            background: "var(--sev-critical-soft)",
            color: "var(--sev-critical-text)",
            fontSize: 13,
          }}
        >
          <strong>Pipeline Error:</strong> {incident.error}
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <PipelineTopology incident={incident} activeNode={replayNode} />
      </div>

      <div className={`warroom-workspace ${railCollapsed ? "rail-collapsed" : ""}`}>
        <div className="warroom-col">
          <HypothesesPanel
            ranked={incident.state.ranked_hypotheses}
            candidates={incident.state.hypotheses}
            evidence={incident.state.evidence}
            onJumpToEvidence={handleJumpToEvidence}
          />
          <EvidenceBoard
            evidence={incident.state.evidence}
            highlightedId={highlightedEvidenceId}
          />
          <CommsAndPostmortem
            incidentId={incident.incident_id}
            comms={incident.state.comms}
            postmortem={incident.state.postmortem}
          />
        </div>

        <aside className="warroom-col" aria-label="Remediation and timeline rail">
          {railCollapsed ? (
            <button
              type="button"
              className="btn"
              style={{ height: 42, padding: 0, justifyContent: "center" }}
              onClick={() => setRailCollapsed(false)}
              title="Expand remediation & timeline rail"
            >
              <PanelRightOpen size={16} />
            </button>
          ) : (
            <>
              <RemediationPanel
                incidentId={incident.incident_id}
                remediation={incident.state.remediation}
                safetyApproved={incident.state.safety_approved}
                safetyViolations={incident.state.safety_violations}
                decision={incident.remediation_decision}
                executionResult={incident.execution_result}
              />
              <TimelinePanel timeline={incident.state.timeline} />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
