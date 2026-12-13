import { create } from "zustand";
import { Conflict409Error, warroomApi } from "../api/client";
import { connectWarRoomSocket, type WsConnectionStatus } from "../api/ws";
import { buildDemoReplayMessages, createDemoSnapshot } from "../data/demo";
import { ENV } from "../lib/env";
import type {
  FaultTriggerResponse,
  HealthResponse,
  IncidentRecord,
  IncidentState,
  RemediationDecisionPayload,
  SandboxStatusResponse,
  TrafficResult,
  TriggerIncidentPayload,
  WsMessage,
} from "../types/incident";

export type ThemeMode = "dark" | "light";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: "info" | "ok" | "warning" | "error";
}

interface WarRoomStoreState {
  incidentsById: Record<string, IncidentRecord>;
  incidentOrder: string[];
  replayNodeByIncident: Record<string, string | undefined>;
  selectedIncidentId: string | null;

  health: HealthResponse | null;
  sandboxStatus: SandboxStatusResponse | null;
  lastTraffic: TrafficResult | null;
  lastFault: FaultTriggerResponse | null;
  sandboxBusy: boolean;

  wsStatus: WsConnectionStatus;
  wsReason: string | null;
  initialLoading: boolean;
  lastError: string | null;

  theme: ThemeMode;
  commandPaletteOpen: boolean;
  newIncidentModalOpen: boolean;
  toasts: ToastItem[];

  initialize: () => () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setNewIncidentModalOpen: (open: boolean) => void;
  setSelectedIncidentId: (id: string | null) => void;
  addToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;

  applyWsMessage: (msg: WsMessage) => void;
  refreshHealth: () => Promise<void>;
  refreshIncidents: () => Promise<void>;
  refreshSandboxStatus: () => Promise<void>;
  fetchIncidentById: (id: string) => Promise<IncidentRecord | null>;
  triggerIncident: (payload: TriggerIncidentPayload) => Promise<IncidentRecord | null>;
  decideRemediation: (
    incidentId: string,
    payload: RemediationDecisionPayload
  ) => Promise<{ ok: boolean; conflict409?: string; error?: string }>;
  sendSandboxTraffic: () => Promise<void>;
  triggerSandboxFault: (
    scenario: "bad_deploy" | "db_lock" | "memory_leak" | "reset",
    triggerInvestigation: boolean
  ) => Promise<FaultTriggerResponse | null>;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const saved =
    typeof window.localStorage?.getItem === "function"
      ? window.localStorage.getItem("warroom-theme")
      : null;
  if (saved === "light" || saved === "dark") return saved;
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return "dark";
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
}

const emptyRecord = (incidentId: string, state: IncidentState): IncidentRecord => ({
  incident_id: incidentId,
  status: "investigating",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  remediation_decision: null,
  execution_result: null,
  state,
});

function sortOrderByNewest(byId: Record<string, IncidentRecord>): string[] {
  return Object.values(byId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((item) => item.incident_id);
}

// Staggered replay queue per incident so buffered node bursts animate smoothly in the UI
const replayQueues = new Map<string, WsMessage[]>();
const replayTimers = new Map<string, number>();

export function reduceWsMessage(
  incidentsById: Record<string, IncidentRecord>,
  msg: WsMessage
): Record<string, IncidentRecord> {
  if (msg.type === "snapshot") {
    const next: Record<string, IncidentRecord> = { ...incidentsById };
    for (const item of msg.incidents) {
      next[item.incident_id] = item;
    }
    return next;
  }

  if (msg.type === "incident_started") {
    const existing = incidentsById[msg.incident_id];
    return {
      ...incidentsById,
      [msg.incident_id]: {
        ...(existing ?? emptyRecord(msg.incident_id, msg.state)),
        status: "investigating",
        state: msg.state,
        updated_at: new Date().toISOString(),
      },
    };
  }

  if (msg.type === "node_update") {
    const existing = incidentsById[msg.incident_id];
    return {
      ...incidentsById,
      [msg.incident_id]: {
        ...(existing ?? emptyRecord(msg.incident_id, msg.state)),
        status: "investigating",
        last_node: msg.node,
        state: msg.state,
        updated_at: new Date().toISOString(),
      },
    };
  }

  if (msg.type === "incident_completed") {
    const existing = incidentsById[msg.incident_id];
    return {
      ...incidentsById,
      [msg.incident_id]: {
        ...(existing ?? emptyRecord(msg.incident_id, msg.state)),
        status: existing?.remediation_decision ? existing.status : "awaiting_approval",
        state: msg.state,
        updated_at: new Date().toISOString(),
      },
    };
  }

  if (msg.type === "incident_error") {
    const existing = incidentsById[msg.incident_id];
    if (!existing) return incidentsById;
    return {
      ...incidentsById,
      [msg.incident_id]: {
        ...existing,
        status: "error",
        error: msg.error,
        updated_at: new Date().toISOString(),
      },
    };
  }

  if (msg.type === "remediation_decision") {
    const existing = incidentsById[msg.incident_id];
    if (!existing) return incidentsById;
    return {
      ...incidentsById,
      [msg.incident_id]: {
        ...existing,
        status: msg.status,
        remediation_decision: msg.decision,
        execution_result: msg.execution_result ?? existing.execution_result,
        updated_at: new Date().toISOString(),
      },
    };
  }

  return incidentsById;
}

export const useWarRoomStore = create<WarRoomStoreState>((set, get) => {
  const initialTheme = getInitialTheme();
  applyThemeToDocument(initialTheme);

  const enqueueStaggeredUpdate = (msg: WsMessage) => {
    if (msg.type !== "node_update" && msg.type !== "incident_completed") {
      get().applyWsMessage(msg);
      return;
    }

    const id = msg.incident_id;
    const queue = replayQueues.get(id) ?? [];
    queue.push(msg);
    replayQueues.set(id, queue);

    if (replayTimers.has(id)) return;

    const drainNext = () => {
      const q = replayQueues.get(id);
      if (!q || q.length === 0) {
        replayTimers.delete(id);
        return;
      }
      const nextMsg = q.shift()!;
      get().applyWsMessage(nextMsg);
      if (q.length > 0) {
        const timer = window.setTimeout(drainNext, 160);
        replayTimers.set(id, timer);
      } else {
        replayTimers.delete(id);
      }
    };

    drainNext();
  };

  return {
    incidentsById: {},
    incidentOrder: [],
    replayNodeByIncident: {},
    selectedIncidentId: null,

    health: null,
    sandboxStatus: null,
    lastTraffic: null,
    lastFault: null,
    sandboxBusy: false,

    wsStatus: ENV.demoMode ? "demo" : "connecting",
    wsReason: null,
    initialLoading: !ENV.demoMode,
    lastError: null,

    theme: initialTheme,
    commandPaletteOpen: false,
    newIncidentModalOpen: false,
    toasts: [],

    setTheme: (theme) => {
      applyThemeToDocument(theme);
      if (typeof window.localStorage?.setItem === "function") {
        window.localStorage.setItem("warroom-theme", theme);
      }
      set({ theme });
    },

    toggleTheme: () => {
      const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
      get().setTheme(next);
    },

    setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
    setNewIncidentModalOpen: (open) => set({ newIncidentModalOpen: open }),
    setSelectedIncidentId: (id) => set({ selectedIncidentId: id }),

    addToast: (toast) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 5000);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    applyWsMessage: (msg) => {
      set((state) => {
        const nextById = reduceWsMessage(state.incidentsById, msg);
        const nextOrder = sortOrderByNewest(nextById);
        const nextReplay = { ...state.replayNodeByIncident };

        if (msg.type === "node_update") {
          nextReplay[msg.incident_id] = msg.node;
        } else if (msg.type === "incident_completed" || msg.type === "incident_error") {
          nextReplay[msg.incident_id] = undefined;
        }

        return {
          incidentsById: nextById,
          incidentOrder: nextOrder,
          replayNodeByIncident: nextReplay,
          selectedIncidentId: state.selectedIncidentId ?? nextOrder[0] ?? null,
          initialLoading: false,
        };
      });

      if (msg.type === "incident_error") {
        get().addToast({
          title: `Investigation error (${msg.incident_id})`,
          description: msg.error,
          tone: "error",
        });
      }
    },

    refreshHealth: async () => {
      if (ENV.demoMode) {
        const count = get().incidentOrder.length;
        set({
          health: {
            status: "ok",
            service: "warroom-agent (demo)",
            environment: "demo",
            active_incidents: count,
            llm_providers: {
              groq: { configured: true, state: "CLOSED", failures: 0 },
              gemini: { configured: true, state: "CLOSED", failures: 0 },
              openai: { configured: false, state: "CLOSED", failures: 0 },
            },
          },
        });
        return;
      }
      try {
        const health = await warroomApi.getHealth();
        set({ health });
      } catch (err) {
        set({
          health: null,
          lastError: err instanceof Error ? err.message : "Agent health unreachable",
        });
      }
    },

    refreshIncidents: async () => {
      if (ENV.demoMode) {
        const demoItems = createDemoSnapshot();
        get().applyWsMessage({ type: "snapshot", incidents: demoItems });
        return;
      }
      try {
        const res = await warroomApi.listIncidents();
        get().applyWsMessage({ type: "snapshot", incidents: res.incidents ?? [] });
        set({ lastError: null, initialLoading: false });
      } catch (err) {
        set({
          initialLoading: false,
          lastError: err instanceof Error ? err.message : "Failed to load incidents",
        });
      }
    },

    refreshSandboxStatus: async () => {
      if (ENV.demoMode) {
        set({
          sandboxStatus: {
            environment: "demo",
            services: {
              gateway: { status: "ok", http_status: 200, latency_ms: 14.2 },
              orders: { status: "ok", http_status: 200, latency_ms: 18.7 },
              inventory: { status: "ok", http_status: 200, latency_ms: 16.4 },
              payments: { status: "ok", http_status: 200, latency_ms: 19.1 },
            },
            observability: {
              postgres: { status: "ok" },
              prometheus: { status: "ok", http_status: 200, latency_ms: 8.4 },
              loki: { status: "ok", http_status: 200, latency_ms: 9.2 },
              jaeger: { status: "ok", http_status: 200, latency_ms: 11.0 },
            },
            inventory: [
              { sku: "SKU-LAPTOP", name: "Developer Workstation", stock: 492 },
              { sku: "SKU-MONITOR", name: "4K Ultrawide Monitor", stock: 500 },
              { sku: "SKU-KEYBOARD", name: "Mechanical Keyboard", stock: 1000 },
            ],
            llm_providers: {
              groq: { configured: true, state: "CLOSED", failures: 0 },
              gemini: { configured: true, state: "CLOSED", failures: 0 },
              openai: { configured: false, state: "CLOSED", failures: 0 },
            },
          },
        });
        return;
      }
      try {
        const sandboxStatus = await warroomApi.getSandboxStatus();
        set({ sandboxStatus });
      } catch {
        // Non-blocking when sandbox endpoints are disabled
      }
    },

    fetchIncidentById: async (id) => {
      const existing = get().incidentsById[id];
      if (existing) return existing;
      if (ENV.demoMode) return null;
      try {
        const rec = await warroomApi.getIncident(id);
        get().applyWsMessage({ type: "snapshot", incidents: [rec] });
        return rec;
      } catch {
        return null;
      }
    },

    triggerIncident: async (payload) => {
      if (ENV.demoMode) {
        const id = `inc-demo-${Math.floor(1000 + Math.random() * 8999)}`;
        const messages = buildDemoReplayMessages(id, payload.title, payload.service, payload.severity);
        messages.forEach((msg, index) => {
          window.setTimeout(() => enqueueStaggeredUpdate(msg), index * 180);
        });
        const created = emptyRecord(id, {
          incident_id: id,
          title: payload.title,
          service: payload.service,
          severity: payload.severity,
          selected_investigators: [],
          evidence: [],
          hypotheses: [],
          ranked_hypotheses: [],
          remediation: null,
          safety_approved: false,
          safety_violations: [],
          comms: [],
          postmortem: "",
          timeline: [],
        });
        get().addToast({
          title: `Demo drill started (${id})`,
          description: "Replaying 14-agent pipeline events.",
          tone: "info",
        });
        return created;
      }

      try {
        const created = await warroomApi.createIncident(payload);
        set((state) => {
          const nextById = { ...state.incidentsById, [created.incident_id]: created };
          return {
            incidentsById: nextById,
            incidentOrder: sortOrderByNewest(nextById),
            selectedIncidentId: created.incident_id,
          };
        });
        get().addToast({
          title: `Investigation dispatched (${created.incident_id})`,
          description: `${payload.severity.toUpperCase()} on ${payload.service}`,
          tone: "info",
        });
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to create incident";
        get().addToast({ title: "Dispatch failed", description: msg, tone: "error" });
        return null;
      }
    },

    decideRemediation: async (incidentId, payload) => {
      if (ENV.demoMode) {
        const target = get().incidentsById[incidentId];
        if (!target) return { ok: false, error: "Incident not found" };
        if (payload.approved && !target.state.safety_approved) {
          const conflictMsg = "Cannot approve remediation blocked by safety policy.";
          get().addToast({
            title: "409 Conflict — Policy Blocked",
            description: conflictMsg,
            tone: "warning",
          });
          return { ok: false, conflict409: conflictMsg };
        }
        const decision = {
          approved: payload.approved,
          operator: payload.operator,
          note: payload.note,
          decided_at: new Date().toISOString(),
        };
        const status = payload.approved ? "resolved" : "remediation_rejected";
        get().applyWsMessage({
          type: "remediation_decision",
          incident_id: incidentId,
          decision,
          execution_result: payload.approved
            ? {
                executed: true,
                actions_taken: [`Executed demo remediation on ${target.state.service}`],
                verified_at: new Date().toISOString(),
              }
            : null,
          status,
        });
        get().addToast({
          title: payload.approved ? "Remediation approved" : "Remediation rejected",
          description: `Recorded by ${payload.operator}`,
          tone: payload.approved ? "ok" : "warning",
        });
        return { ok: true };
      }

      try {
        const updated = await warroomApi.decideRemediation(incidentId, payload);
        set((state) => ({
          incidentsById: { ...state.incidentsById, [incidentId]: updated },
        }));
        get().addToast({
          title: payload.approved ? "Remediation approved" : "Remediation rejected",
          description: `${incidentId} marked ${updated.status}`,
          tone: payload.approved ? "ok" : "warning",
        });
        void get().refreshSandboxStatus();
        return { ok: true };
      } catch (err) {
        if (err instanceof Conflict409Error) {
          get().addToast({
            title: "409 Conflict — Safety Policy Block",
            description: err.detail,
            tone: "error",
          });
          return { ok: false, conflict409: err.detail };
        }
        const msg = err instanceof Error ? err.message : "Failed to submit decision";
        get().addToast({ title: "Decision error", description: msg, tone: "error" });
        return { ok: false, error: msg };
      }
    },

    sendSandboxTraffic: async () => {
      set({ sandboxBusy: true });
      try {
        const res = ENV.demoMode
          ? { total: 6, succeeded: 6, failed: 0, avg_latency_ms: 48.3, sample_errors: [] }
          : await warroomApi.sendSandboxTraffic(6);
        set({ lastTraffic: res });
        get().addToast({
          title: "Traffic burst completed",
          description: `${res.succeeded}/${res.total} succeeded (avg ${res.avg_latency_ms} ms)`,
          tone: res.failed > 0 ? "warning" : "ok",
        });
        void get().refreshSandboxStatus();
      } catch (err) {
        get().addToast({
          title: "Traffic burst failed",
          description: err instanceof Error ? err.message : "Request error",
          tone: "error",
        });
      } finally {
        set({ sandboxBusy: false });
      }
    },

    triggerSandboxFault: async (scenario, triggerInvestigation) => {
      set({ sandboxBusy: true });
      try {
        if (ENV.demoMode) {
          const fakeResp: FaultTriggerResponse = {
            scenario,
            status: scenario === "reset" ? "cleared" : "injected",
            traffic:
              scenario === "reset"
                ? null
                : { total: 6, succeeded: 2, failed: 4, avg_latency_ms: 682.1, sample_errors: ["HTTP 502"] },
          };
          if (triggerInvestigation && scenario !== "reset") {
            const inc = await get().triggerIncident({
              title: `Live fault (${scenario})`,
              service: scenario === "bad_deploy" ? "payments" : "inventory",
              severity: "critical",
            });
            fakeResp.incident = inc;
          }
          set({ lastFault: fakeResp, lastTraffic: fakeResp.traffic ?? get().lastTraffic });
          return fakeResp;
        }

        const res = await warroomApi.triggerSandboxFault(scenario, triggerInvestigation);
        set((state) => {
          const nextById = res.incident
            ? { ...state.incidentsById, [res.incident.incident_id]: res.incident }
            : state.incidentsById;
          return {
            lastFault: res,
            lastTraffic: res.traffic ?? state.lastTraffic,
            incidentsById: nextById,
            incidentOrder: res.incident ? sortOrderByNewest(nextById) : state.incidentOrder,
            selectedIncidentId: res.incident?.incident_id ?? state.selectedIncidentId,
          };
        });
        get().addToast({
          title: scenario === "reset" ? "Sandbox faults cleared" : `Fault injected: ${scenario}`,
          description: res.incident ? `Investigation ${res.incident.incident_id} started` : undefined,
          tone: scenario === "reset" ? "ok" : "warning",
        });
        void get().refreshSandboxStatus();
        return res;
      } catch (err) {
        get().addToast({
          title: "Fault action failed",
          description: err instanceof Error ? err.message : "Request error",
          tone: "error",
        });
        return null;
      } finally {
        set({ sandboxBusy: false });
      }
    },

    initialize: () => {
      void get().refreshHealth();
      void get().refreshIncidents();
      void get().refreshSandboxStatus();

      if (ENV.demoMode) {
        set({ wsStatus: "demo", wsReason: "Running in offline Demo Mode (VITE_DEMO_MODE=true)" });
        return () => {
          replayTimers.forEach((timer) => window.clearTimeout(timer));
          replayTimers.clear();
          replayQueues.clear();
        };
      }

      const disconnectWs = connectWarRoomSocket({
        onMessage: enqueueStaggeredUpdate,
        onStatusChange: (status, reason) => {
          set({ wsStatus: status, wsReason: reason ?? null });
          if (status === "rejected_origin") {
            get().addToast({
              title: "WebSocket Origin Rejected (1008)",
              description: reason,
              tone: "error",
            });
          }
        },
      });

      const healthInterval = window.setInterval(() => {
        void get().refreshHealth();
      }, 20_000);

      return () => {
        disconnectWs();
        window.clearInterval(healthInterval);
        replayTimers.forEach((timer) => window.clearTimeout(timer));
        replayTimers.clear();
        replayQueues.clear();
      };
    },
  };
});
