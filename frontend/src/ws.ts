import type { WsMessage } from "./types";

export type WsStatus = "connecting" | "connected" | "disconnected";

export interface WarRoomSocketOptions {
  onMessage: (msg: WsMessage) => void;
  onStatusChange: (status: WsStatus) => void;
}

export function connectWarRoomSocket(options: WarRoomSocketOptions): () => void {
  let socket: WebSocket | null = null;
  let closedByCaller = false;
  let attempt = 0;
  let reconnectTimer: number | null = null;

  const resolveWsUrl = (): string => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}/ws/incidents`;
  };

  const connect = () => {
    if (closedByCaller) return;
    options.onStatusChange("connecting");
    socket = new WebSocket(resolveWsUrl());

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
        // Ignore malformed frames
      }
    };

    socket.onclose = () => {
      if (closedByCaller) return;
      options.onStatusChange("disconnected");
      const delayMs = Math.min(1000 * 2 ** attempt, 15000);
      attempt += 1;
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
