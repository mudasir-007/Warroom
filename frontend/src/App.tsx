import { CommsFeed } from "./components/CommsFeed";
import { DebatePanel } from "./components/DebatePanel";
import { EvidenceFeed } from "./components/EvidenceFeed";
import { HypothesisBoard } from "./components/HypothesisBoard";
import { IncidentHeader } from "./components/IncidentHeader";
import { RemediationCard } from "./components/RemediationCard";
import { useWarRoomStore } from "./store";

export default function App() {
  const {
    incidents,
    activeIncident,
    wsStatus,
    error,
    setSelectedId,
    triggerIncident,
    decideRemediation,
  } = useWarRoomStore();

  return (
    <div className="warroom-shell">
      <IncidentHeader
        incidents={incidents}
        activeIncident={activeIncident}
        wsStatus={wsStatus}
        onSelectIncident={setSelectedId}
        onTriggerIncident={triggerIncident}
      />

      {error && (
        <div role="alert" className="card badge-critical">
          {error}
        </div>
      )}

      {!activeIncident ? (
        <main className="panel">
          <h1 style={{ marginTop: 0 }}>No Active Incidents</h1>
          <p style={{ color: "var(--muted)" }}>
            Trigger a simulated investigation above or send an alert webhook to{" "}
            <code>POST /alerts/prometheus</code> to watch the 14-agent War Room pipeline live.
          </p>
        </main>
      ) : (
        <main className="dashboard-grid">
          <EvidenceFeed evidence={activeIncident.state.evidence} />
          <HypothesisBoard
            ranked={activeIncident.state.ranked_hypotheses}
            candidates={activeIncident.state.hypotheses}
          />
          <RemediationCard
            incidentId={activeIncident.incident_id}
            remediation={activeIncident.state.remediation}
            safetyApproved={activeIncident.state.safety_approved}
            safetyViolations={activeIncident.state.safety_violations}
            decision={activeIncident.remediation_decision}
            onDecide={decideRemediation}
          />
          <DebatePanel
            hypotheses={
              activeIncident.state.ranked_hypotheses.length > 0
                ? activeIncident.state.ranked_hypotheses
                : activeIncident.state.hypotheses
            }
            timeline={activeIncident.state.timeline}
          />
          <CommsFeed
            comms={activeIncident.state.comms}
            postmortem={activeIncident.state.postmortem}
          />
        </main>
      )}
    </div>
  );
}
