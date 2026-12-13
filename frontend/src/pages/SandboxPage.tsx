import { Activity, Flame, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useWarRoomStore } from "../stores/warroomStore";

const probeBadge = (status?: string) =>
  status === "ok" ? "badge-ok" : status === "degraded" ? "badge-high" : "badge-critical";

export default function SandboxPage() {
  const navigate = useNavigate();
  const sandboxStatus = useWarRoomStore((s) => s.sandboxStatus);
  const sandboxBusy = useWarRoomStore((s) => s.sandboxBusy);
  const lastTraffic = useWarRoomStore((s) => s.lastTraffic);
  const lastFault = useWarRoomStore((s) => s.lastFault);
  const refreshSandboxStatus = useWarRoomStore((s) => s.refreshSandboxStatus);
  const sendSandboxTraffic = useWarRoomStore((s) => s.sendSandboxTraffic);
  const triggerSandboxFault = useWarRoomStore((s) => s.triggerSandboxFault);

  const handleFault = async (scenario: "bad_deploy" | "db_lock" | "memory_leak" | "reset", investigate: boolean) => {
    const res = await triggerSandboxFault(scenario, investigate);
    if (res?.incident?.incident_id) {
      navigate(`/incidents/${res.incident.incident_id}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Sandbox & Chaos Lab</h1>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Generate real traffic through <code className="mono">gateway</code> and inject faults into live microservices.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => void refreshSandboxStatus()} disabled={sandboxBusy}>
          <RefreshCw size={14} aria-hidden="true" />
          Refresh Probes
        </button>
      </div>

      {/* Microservice Probes */}
      <section className="surface">
        <div className="panel-header">
          <h2 className="panel-title">
            <Activity size={14} aria-hidden="true" />
            Target Microservices
          </h2>
          <span className="badge mono">{sandboxStatus?.environment ?? "local"}</span>
        </div>
        <div
          className="panel-body"
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}
        >
          {!sandboxStatus ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>Loading service probes...</div>
          ) : (
            Object.entries(sandboxStatus.services).map(([name, probe]) => (
              <div
                key={name}
                className="surface-elevated"
                style={{ padding: 12, display: "flex", alignItems: "center", justifyContent: "space-between" }}
              >
                <div>
                  <div className="mono" style={{ fontWeight: 600, fontSize: 13 }}>
                    {name}
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {probe.latency_ms != null ? `${probe.latency_ms} ms` : probe.error || "offline"}
                  </div>
                </div>
                <span className={`badge ${probeBadge(probe.status)}`}>{probe.status}</span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Chaos Controls */}
      <section className="surface">
        <div className="panel-header">
          <h2 className="panel-title">
            <Flame size={14} aria-hidden="true" />
            Live Traffic & Fault Injection
          </h2>
        </div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={sandboxBusy} onClick={() => void sendSandboxTraffic()}>
              <Send size={13} aria-hidden="true" />
              Send 6 Checkout Requests
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={sandboxBusy}
              onClick={() => void handleFault("bad_deploy", true)}
            >
              Bad Deploy (payments) + Investigate
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={sandboxBusy}
              onClick={() => void handleFault("db_lock", true)}
            >
              DB Row Lock (inventory) + Investigate
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={sandboxBusy}
              onClick={() => void handleFault("memory_leak", true)}
            >
              Memory Leak (inventory) + Investigate
            </button>
            <button
              type="button"
              className="btn"
              disabled={sandboxBusy}
              onClick={() => void handleFault("reset", false)}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset All Faults
            </button>
          </div>

          {lastTraffic && (
            <div className="surface-elevated" style={{ padding: 10, fontSize: 12.5 }}>
              <strong>Last Traffic Burst:</strong>{" "}
              <span className="mono">
                {lastTraffic.succeeded}/{lastTraffic.total} ok · avg {lastTraffic.avg_latency_ms} ms
              </span>
              {lastTraffic.sample_errors.length > 0 && (
                <ul className="mono" style={{ margin: "6px 0 0", paddingLeft: 18, color: "var(--sev-critical-text)", fontSize: 11.5 }}>
                  {lastTraffic.sample_errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {lastFault && (
            <div className="surface-elevated" style={{ padding: 10, fontSize: 12.5 }}>
              <strong>Last Fault Action:</strong> <span className="mono">{lastFault.scenario}</span>
              {lastFault.incident && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ marginLeft: 10 }}
                  onClick={() => navigate(`/incidents/${lastFault.incident!.incident_id}`)}
                >
                  Open {lastFault.incident.incident_id}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Inventory Stock */}
      <section className="surface">
        <div className="panel-header">
          <h2 className="panel-title">PostgreSQL Inventory Table</h2>
          <span className="badge mono">{sandboxStatus?.inventory.length ?? 0} SKUs</span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Stock</th>
              </tr>
            </thead>
            <tbody>
              {!sandboxStatus || sandboxStatus.inventory.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ color: "var(--text-muted)" }}>
                    No inventory rows fetched.
                  </td>
                </tr>
              ) : (
                sandboxStatus.inventory.map((item) => (
                  <tr key={item.sku} style={{ cursor: "default" }}>
                    <td className="mono">{item.sku}</td>
                    <td>{item.name}</td>
                    <td>
                      <span className="badge badge-ok mono">{item.stock}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
