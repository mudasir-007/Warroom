import { ExternalLink, RefreshCw, Server } from "lucide-react";
import { ENV } from "../lib/env";
import { useWarRoomStore } from "../stores/warroomStore";

const formatHostLabel = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const CONSOLES = [
  {
    name: "Grafana Dashboards",
    url: `${ENV.grafanaUrl}/d/warroom-services-red`,
    host: formatHostLabel(ENV.grafanaUrl),
    detail: "Service RED metrics (Prometheus) + Live Application & Agent Logs (Loki).",
  },
  {
    name: "Prometheus Metrics & Rules",
    url: `${ENV.prometheusUrl}/alerts`,
    host: formatHostLabel(ENV.prometheusUrl),
    detail: "PromQL query UI, active scrape targets, and alert rules.",
  },
  {
    name: "Jaeger Distributed Tracing",
    url: ENV.jaegerUrl,
    host: formatHostLabel(ENV.jaegerUrl),
    detail: "End-to-end OTLP request spans across gateway, orders, inventory, payments, and agent.",
  },
  {
    name: "Alertmanager",
    url: ENV.alertmanagerUrl,
    host: formatHostLabel(ENV.alertmanagerUrl),
    detail: "Routes firing Prometheus alerts directly into POST /alerts/prometheus.",
  },
];

export default function SystemPage() {
  const health = useWarRoomStore((s) => s.health);
  const sandboxStatus = useWarRoomStore((s) => s.sandboxStatus);
  const wsStatus = useWarRoomStore((s) => s.wsStatus);
  const wsReason = useWarRoomStore((s) => s.wsReason);
  const refreshHealth = useWarRoomStore((s) => s.refreshHealth);
  const refreshSandboxStatus = useWarRoomStore((s) => s.refreshSandboxStatus);

  const providers = health?.llm_providers ?? sandboxStatus?.llm_providers ?? {};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>System & Observability Stack</h1>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Live backend connectivity, LLM provider circuits, and observability consoles.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void refreshHealth();
            void refreshSandboxStatus();
          }}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* External Consoles */}
      <section
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 10 }}
        aria-label="Observability console links"
      >
        {CONSOLES.map((item) => (
          <a
            key={item.name}
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="surface panel-body"
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 8,
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, minWidth: 0 }}>
              <strong style={{ fontSize: 14 }}>{item.name}</strong>
              <span
                className="badge mono"
                style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {item.host}
                <ExternalLink size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{item.detail}</div>
          </a>
        ))}
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
        <section className="surface">
          <div className="panel-header">
            <h2 className="panel-title">
              <Server size={14} aria-hidden="true" />
              Health Endpoint Payload
            </h2>
            <span className={`badge ${health?.status === "ok" ? "badge-ok" : "badge-critical"}`}>
              WS: {wsStatus}
            </span>
          </div>
          <div className="panel-body">
            {wsReason && (
              <div style={{ marginBottom: 8, fontSize: 12, color: "var(--sev-high-text)" }}>{wsReason}</div>
            )}
            <pre className="md-code-block" style={{ margin: 0 }}>
              <code>{JSON.stringify(health ?? { status: "unreachable" }, null, 2)}</code>
            </pre>
          </div>
        </section>

        <section className="surface">
          <div className="panel-header">
            <h2 className="panel-title">LLM Failover & Infra Probes</h2>
          </div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {Object.entries(providers).map(([name, info]) => (
              <div
                key={name}
                className="surface-elevated"
                style={{ padding: "8px 10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}
              >
                <div>
                  <strong className="mono">{name.toUpperCase()}</strong>
                  <span style={{ marginLeft: 8, fontSize: 12, color: "var(--text-muted)" }}>
                    {info.configured ? `failures=${info.failures}` : "not configured"}
                  </span>
                </div>
                <span className={`badge ${!info.configured ? "badge-low" : info.state === "CLOSED" ? "badge-ok" : "badge-critical"}`}>
                  {info.configured ? info.state : "SKIPPED"}
                </span>
              </div>
            ))}

            {sandboxStatus &&
              Object.entries(sandboxStatus.observability).map(([name, probe]) => (
                <div
                  key={name}
                  className="surface-elevated"
                  style={{ padding: "8px 10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}
                >
                  <span className="mono">{name}</span>
                  <span className={`badge ${probe.status === "ok" ? "badge-ok" : "badge-critical"}`}>
                    {probe.status}
                  </span>
                </div>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
