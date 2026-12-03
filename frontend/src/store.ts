import { useEffect, useState } from "react";
import type { IncidentRecord, IncidentState, WsMessage } from "./types";
import { connectWarRoomSocket, type WsStatus } from "./ws";

export interface TriggerIncidentInput {
  title: string;
  service: string;
  severity: "critical" | "high" | "medium" | "low";
  alert_payload?: Record<string, unknown>;
}

const upsertIncident = (
  list: IncidentRecord[],
  incidentId: string,
  updater: (prev: IncidentRecord | undefined) => IncidentRecord
): IncidentRecord[] => {
  const index = list.findIndex((item) => item.incident_id === incidentId);
  if (index === -1) {
    return [updater(undefined), ...list];
  }
  const next = [...list];
  next[index] = updater(list[index]);
  return next;
};

const emptyRecord = (incidentId: string, state: IncidentState): IncidentRecord => ({
  incident_id: incidentId,
  status: "investigating",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  remediation_decision: null,
  state,
});

export function useWarRoomStore() {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleMessage = (msg: WsMessage) => {
      if (msg.type === "snapshot") {
        setIncidents(msg.incidents);
        if (msg.incidents.length > 0) {
          setSelectedId((prev) => prev ?? msg.incidents[0].incident_id);
        }
        return;
      }

      if (msg.type === "incident_started") {
        setIncidents((prev) =>
          upsertIncident(prev, msg.incident_id, () => emptyRecord(msg.incident_id, msg.state))
        );
        setSelectedId(msg.incident_id);
        return;
      }

      if (msg.type === "node_update") {
        setIncidents((prev) =>
          upsertIncident(prev, msg.incident_id, (existing) => ({
            ...(existing ?? emptyRecord(msg.incident_id, msg.state)),
            status: "investigating",
            last_node: msg.node,
            updated_at: new Date().toISOString(),
            state: msg.state,
          }))
        );
        return;
      }

      if (msg.type === "incident_completed") {
        setIncidents((prev) =>
          upsertIncident(prev, msg.incident_id, (existing) => ({
            ...(existing ?? emptyRecord(msg.incident_id, msg.state)),
            status: "awaiting_approval",
            updated_at: new Date().toISOString(),
            state: msg.state,
          }))
        );
        return;
      }

      if (msg.type === "remediation_decision") {
        setIncidents((prev) =>
          prev.map((item) =>
            item.incident_id === msg.incident_id
              ? {
                  ...item,
                  status: msg.status,
                  remediation_decision: msg.decision,
                  updated_at: new Date().toISOString(),
                }
              : item
          )
        );
        return;
      }

      if (msg.type === "incident_error") {
        setError(msg.error);
      }
    };

    const disconnect = connectWarRoomSocket({
      onMessage: handleMessage,
      onStatusChange: setWsStatus,
    });

    fetch("/api/incidents")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to fetch"))))
      .then((data: { incidents?: IncidentRecord[] }) => {
        if (Array.isArray(data.incidents) && data.incidents.length > 0) {
          setIncidents(data.incidents);
          setSelectedId((prev) => prev ?? data.incidents![0].incident_id);
        }
      })
      .catch(() => {
        // WebSocket snapshot handles initial load when available
      });

    return disconnect;
  }, []);

  const triggerIncident = async (input: TriggerIncidentInput) => {
    setError(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const detail = await res.text();
        setError(`Failed to trigger incident: ${detail}`);
        return;
      }
      const created = (await res.json()) as IncidentRecord;
      setIncidents((prev) => upsertIncident(prev, created.incident_id, () => created));
      setSelectedId(created.incident_id);
    } catch (err) {
      setError(`Network error triggering incident: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const decideRemediation = async (
    incidentId: string,
    approved: boolean,
    operator: string,
    note = ""
  ) => {
    setError(null);
    try {
      const res = await fetch(`/api/incidents/${incidentId}/remediation/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved, operator, note }),
      });
      if (!res.ok) {
        const detail = await res.text();
        setError(`Decision failed: ${detail}`);
        return;
      }
      const updated = (await res.json()) as IncidentRecord;
      setIncidents((prev) => upsertIncident(prev, incidentId, () => updated));
    } catch (err) {
      setError(`Network error submitting decision: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const activeIncident =
    incidents.find((item) => item.incident_id === selectedId) ?? incidents[0] ?? null;

  return {
    incidents,
    activeIncident,
    selectedId,
    setSelectedId,
    wsStatus,
    error,
    triggerIncident,
    decideRemediation,
  };
}
