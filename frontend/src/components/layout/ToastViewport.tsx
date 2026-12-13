import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useWarRoomStore } from "../../stores/warroomStore";

export function ToastViewport() {
  const toasts = useWarRoomStore((s) => s.toasts);
  const dismiss = useWarRoomStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-viewport" aria-live="polite" aria-label="Notifications">
      {toasts.map((toast) => {
        const icon =
          toast.tone === "ok" ? (
            <CheckCircle2 size={16} color="var(--status-ok)" />
          ) : toast.tone === "warning" ? (
            <AlertTriangle size={16} color="var(--sev-high)" />
          ) : toast.tone === "error" ? (
            <XCircle size={16} color="var(--sev-critical)" />
          ) : (
            <Info size={16} color="var(--accent)" />
          );

        return (
          <div key={toast.id} className="toast-card" role="status">
            <div style={{ display: "flex", gap: 9, alignItems: "flex-start", minWidth: 0 }}>
              <span style={{ marginTop: 2, flexShrink: 0 }}>{icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{toast.title}</div>
                {toast.description && (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                    {toast.description}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
