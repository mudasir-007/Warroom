const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, "");

export const ENV = {
  demoMode: import.meta.env.VITE_DEMO_MODE === "true",
  apiBase: trimTrailingSlash(import.meta.env.VITE_API_BASE || "/api"),
  wsUrl: (() => {
    if (import.meta.env.VITE_WS_URL) {
      return import.meta.env.VITE_WS_URL;
    }
    const apiBase = import.meta.env.VITE_API_BASE;
    if (apiBase && /^https?:\/\//i.test(apiBase)) {
      return `${trimTrailingSlash(apiBase).replace(/^http/i, "ws")}/ws/incidents`;
    }
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}/ws/incidents`;
  })(),
  grafanaUrl: trimTrailingSlash(import.meta.env.VITE_GRAFANA_URL || "http://localhost:3000"),
  prometheusUrl: trimTrailingSlash(import.meta.env.VITE_PROMETHEUS_URL || "http://localhost:9090"),
  jaegerUrl: trimTrailingSlash(import.meta.env.VITE_JAEGER_URL || "http://localhost:16686"),
  alertmanagerUrl: trimTrailingSlash(import.meta.env.VITE_ALERTMANAGER_URL || "http://localhost:9093"),
  gatewayUrl: trimTrailingSlash(import.meta.env.VITE_GATEWAY_URL || "http://localhost:8000"),
};
