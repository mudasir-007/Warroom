import { ENV } from "../lib/env";
import type { WsMessage } from "../types/incident";

export type WsConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "rejected_origin"
  | "demo";

export interface WarRoomSocketOptions {
  onMessage: (msg: WsMessage) => void;
  onStatusChange: (status: WsConnectionStatus, reason?: string) => void;
}

export function connectWarRoomSocket(options: WarRoomSocketOptions): () => void {
  let socket: WebSocket | null = null;
  let closedByCaller = false;
  let attempt = 0;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closedByCaller) return;
    options.onStatusChange(attempt === 0 ? "connecting" : "reconnecting");
    socket = new WebSocket(ENV.wsUrl);

    socket.onopen = () => {
      attempt = 0;
      options.onStatusChange("connected");
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as WsMessage;
        if (parsed && typeof parsed.type === "string") {
          options.onMessage(parsed);
        }
      } catch {
        // Ignore malformed WebSocket frames safely
      }
    };

    socket.onclose = (event: CloseEvent) => {
      if (closedByCaller) return;
      if (event.code === 1008) {
        options.onStatusChange(
          "rejected_origin",
          "WebSocket closed with code 1008: origin not in backend CORS_ORIGINS allowlist."
        );
        return;
      }
      const delayMs = Math.min(1000 * 2 ** attempt, 15000);
      attempt += 1;
      options.onStatusChange("reconnecting");
      reconnectTimer = window.setTimeout(connect, delayMs);
    };

    socket.onerror = () => {
      socket?.close();
    };
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    socket?.close();
  };
}
