import { ChevronRight, Menu, Moon, Search, Sun, Wifi, WifiOff } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useWarRoomStore } from "../../stores/warroomStore";

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const location = useLocation();
  const wsStatus = useWarRoomStore((s) => s.wsStatus);
  const wsReason = useWarRoomStore((s) => s.wsReason);
  const theme = useWarRoomStore((s) => s.theme);
  const toggleTheme = useWarRoomStore((s) => s.toggleTheme);
  const setCommandPaletteOpen = useWarRoomStore((s) => s.setCommandPaletteOpen);
  const incidentsById = useWarRoomStore((s) => s.incidentsById);

  const segments = location.pathname.split("/").filter(Boolean);
  const pageTitle = (() => {
    if (segments.length === 0) return "Command Center";
    if (segments[0] === "incidents" && segments[1] === "new") return "New Incident";
    if (segments[0] === "incidents" && segments[1]) {
      const inc = incidentsById[segments[1]];
      return inc ? `${inc.incident_id}` : segments[1];
    }
    if (segments[0] === "sandbox") return "Sandbox & Chaos";
    if (segments[0] === "agents") return "Agents Roster";
    if (segments[0] === "system") return "System & Stack";
    return "Not Found";
  })();

  const wsBadge = (() => {
    if (wsStatus === "connected") return { label: "WS Live", cls: "badge-ok", ok: true };
    if (wsStatus === "demo") return { label: "Demo Mode", cls: "badge-accent", ok: true };
    if (wsStatus === "rejected_origin") return { label: "WS 1008 Origin", cls: "badge-critical", ok: false };
    if (wsStatus === "reconnecting" || wsStatus === "connecting") {
      return { label: "WS Connecting", cls: "badge-high", ok: false };
    }
    return { label: "WS Offline", cls: "badge-critical", ok: false };
  })();

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="btn btn-icon mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={16} />
        </button>

        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link to="/">War Room</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <strong>{pageTitle}</strong>
        </nav>
      </div>

      <div className="topbar-right">
        <span
          className={`badge ${wsBadge.cls}`}
          role="status"
          aria-live="polite"
          title={wsReason || `WebSocket state: ${wsStatus}`}
        >
          {wsBadge.ok ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}
          {wsBadge.label}
        </span>

        <button
          type="button"
          className="btn"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="Open command palette"
        >
          <Search size={14} aria-hidden="true" />
          <span>Search</span>
          <span className="kbd">⌘K</span>
        </button>

        <button
          type="button"
          className="btn btn-icon"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
