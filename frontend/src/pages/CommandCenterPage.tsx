import { ArrowUpDown, Play, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SeverityBadge, StatusBadge } from "../components/shared/Badges";
import { Skeleton } from "../components/shared/Skeleton";
import { DRILL_PRESETS } from "../data/demo";
import { formatExactUtc, formatPercent, formatRelativeTime } from "../lib/format";
import { useWarRoomStore } from "../stores/warroomStore";

const SEVERITY_WEIGHT: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export default function CommandCenterPage() {
  const navigate = useNavigate();
  const incidentOrder = useWarRoomStore((s) => s.incidentOrder);
  const incidentsById = useWarRoomStore((s) => s.incidentsById);
  const initialLoading = useWarRoomStore((s) => s.initialLoading);
  const health = useWarRoomStore((s) => s.health);
  const wsStatus = useWarRoomStore((s) => s.wsStatus);
  const refreshIncidents = useWarRoomStore((s) => s.refreshIncidents);
  const triggerIncident = useWarRoomStore((s) => s.triggerIncident);
  const setNewIncidentOpen = useWarRoomStore((s) => s.setNewIncidentModalOpen);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "severity" | "confidence">("newest");

  const incidents = useMemo(
    () => incidentOrder.map((id) => incidentsById[id]).filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [incidentOrder, incidentsById]
  );

  const services = useMemo(
    () => Array.from(new Set(incidents.map((i) => i.state.service))).sort(),
    [incidents]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = incidents.filter((inc) => {
      if (statusFilter !== "all" && inc.status !== statusFilter) return false;
      if (severityFilter !== "all" && inc.state.severity !== severityFilter) return false;
      if (serviceFilter !== "all" && inc.state.service !== serviceFilter) return false;
      if (!q) return true;
      const topHyp = inc.state.ranked_hypotheses[0]?.root_cause ?? "";
      return (
        inc.incident_id.toLowerCase().includes(q) ||
        inc.state.title.toLowerCase().includes(q) ||
        inc.state.service.toLowerCase().includes(q) ||
        topHyp.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "severity") {
        return (SEVERITY_WEIGHT[b.state.severity] ?? 0) - (SEVERITY_WEIGHT[a.state.severity] ?? 0);
      }
      if (sortBy === "confidence") {
        const ca = a.state.ranked_hypotheses[0]?.confidence ?? 0;
        const cb = b.state.ranked_hypotheses[0]?.confidence ?? 0;
        return cb - ca;
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [incidents, search, severityFilter, serviceFilter, sortBy, statusFilter]);

  const activeCount = incidents.filter((i) =>
    ["queued", "investigating", "awaiting_approval"].includes(i.status)
  ).length;
  const awaitingCount = incidents.filter((i) => i.status === "awaiting_approval").length;

  const startQuickDrill = async () => {
    const preset = DRILL_PRESETS[0];
    const created = await triggerIncident({
      title: preset.title,
      service: preset.service,
      severity: preset.severity,
      alert_payload: preset.alertPayload,
    });
    if (created) navigate(`/incidents/${created.incident_id}`);
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Command Center
          </h1>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            Live microservice outage investigations, safety gates, and postmortems.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn" onClick={() => void refreshIncidents()}>
            <RefreshCw size={14} aria-hidden="true" />
            Sync
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setNewIncidentOpen(true)}>
            <Play size={14} aria-hidden="true" />
            Start Investigation
          </button>
        </div>
      </div>

      {/* System Health Strip */}
      <section className="health-strip" aria-label="System health overview">
        <div className="surface stat-tile">
          <span className="stat-label">Agent API</span>
          <span className="stat-value">
            <span
              className={`status-dot ${health?.status === "ok" ? "pulse" : ""}`}
              style={{ color: health?.status === "ok" ? "var(--status-ok)" : "var(--sev-critical)" }}
            />
            {health?.status === "ok" ? "Reachable" : "Offline"}
          </span>
        </div>
        <div className="surface stat-tile">
          <span className="stat-label">WebSocket Stream</span>
          <span className="stat-value">
            <span
              className="status-dot"
              style={{
                color:
                  wsStatus === "connected" || wsStatus === "demo"
                    ? "var(--status-ok)"
                    : wsStatus === "reconnecting" || wsStatus === "connecting"
                      ? "var(--sev-high)"
                      : "var(--sev-critical)",
              }}
            />
            {wsStatus === "demo" ? "Demo Replay" : wsStatus}
          </span>
        </div>
        <div className="surface stat-tile">
          <span className="stat-label">Active Incidents</span>
          <span className="stat-value mono">{activeCount}</span>
        </div>
        <div className="surface stat-tile">
          <span className="stat-label">Awaiting Sign-Off</span>
          <span className="stat-value mono" style={{ color: awaitingCount > 0 ? "var(--sev-high-text)" : "inherit" }}>
            {awaitingCount}
          </span>
        </div>
      </section>

      {/* Incidents Table */}
      <section className="surface" aria-label="Incidents feed">
        <div className="filter-bar">
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: "absolute", left: 10, top: 9 }}
              aria-hidden="true"
            />
            <input
              className="input"
              style={{ paddingLeft: 30 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search id, title, service, root cause..."
              aria-label="Search incidents"
            />
          </div>

          <select
            className="select"
            style={{ width: "auto" }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="investigating">Investigating</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="resolved">Resolved</option>
            <option value="remediation_rejected">Rejected</option>
            <option value="error">Error</option>
          </select>

          <select
            className="select"
            style={{ width: "auto" }}
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter by severity"
          >
            <option value="all">All severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            className="select"
            style={{ width: "auto" }}
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            aria-label="Filter by service"
          >
            <option value="all">All services</option>
            {services.map((svc) => (
              <option key={svc} value={svc}>
                {svc}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn"
            style={{ marginLeft: "auto" }}
            onClick={() =>
              setSortBy((prev) =>
                prev === "newest" ? "severity" : prev === "severity" ? "confidence" : "newest"
              )
            }
          >
            <ArrowUpDown size={13} aria-hidden="true" />
            Sort: {sortBy}
          </button>
        </div>

        {initialLoading && incidents.length === 0 ? (
          <div className="panel-body" style={{ display: "grid", gap: 10 }}>
            <Skeleton height={36} />
            <Skeleton height={36} />
            <Skeleton height={36} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="panel-body" style={{ padding: "40px 20px", textAlign: "center" }}>
            <ShieldAlert size={28} color="var(--text-muted)" style={{ marginBottom: 8 }} aria-hidden="true" />
            <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>
              {incidents.length === 0 ? "No incidents recorded" : "No incidents match current filters"}
            </h2>
            <p style={{ margin: "0 auto 14px", maxWidth: 440, fontSize: 13, color: "var(--text-secondary)" }}>
              {incidents.length === 0
                ? "Run a pre-configured microservice outage drill or inject a real fault in Sandbox & Chaos to watch the 14-agent War Room pipeline."
                : "Adjust search text or status/severity filters to view recorded incidents."}
            </p>
            <div style={{ display: "inline-flex", gap: 8 }}>
              {incidents.length === 0 ? (
                <button type="button" className="btn btn-primary" onClick={() => void startQuickDrill()}>
                  <Play size={14} aria-hidden="true" />
                  Start a drill
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setSeverityFilter("all");
                    setServiceFilter("all");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Service</th>
                  <th>Top Root-Cause Hypothesis</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((inc) => {
                  const top = inc.state.ranked_hypotheses[0] ?? inc.state.hypotheses[0];
                  return (
                    <tr
                      key={inc.incident_id}
                      onClick={() => navigate(`/incidents/${inc.incident_id}`)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigate(`/incidents/${inc.incident_id}`);
                        }
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{inc.state.title}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {inc.incident_id}
                        </div>
                      </td>
                      <td>
                        <SeverityBadge severity={inc.state.severity} />
                      </td>
                      <td>
                        <StatusBadge status={inc.status} />
                      </td>
                      <td>
                        <span className="badge mono">{inc.state.service}</span>
                      </td>
                      <td style={{ maxWidth: 440 }}>
                        {top ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span className="badge badge-medium mono">{formatPercent(top.confidence)}</span>
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                fontSize: 12.5,
                              }}
                            >
                              {top.root_cause}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Investigating...</span>
                        )}
                      </td>
                      <td className="mono" style={{ fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" }} title={formatExactUtc(inc.created_at)}>
                        {formatRelativeTime(inc.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
