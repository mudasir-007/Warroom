import {
  Activity,
  Bot,
  FlaskConical,
  LayoutList,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Server,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "../../lib/format";
import { useWarRoomStore } from "../../stores/warroomStore";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const activeCount = useWarRoomStore(
    (s) =>
      s.incidentOrder.filter((id) => {
        const st = s.incidentsById[id]?.status;
        return st === "queued" || st === "investigating" || st === "awaiting_approval";
      }).length
  );
  const openNewIncident = useWarRoomStore((s) => s.setNewIncidentModalOpen);

  const navItems = [
    { to: "/", label: "Command Center", icon: LayoutList, badge: activeCount > 0 ? activeCount : undefined },
    { to: "/sandbox", label: "Sandbox & Chaos", icon: FlaskConical },
    { to: "/agents", label: "Agents Roster", icon: Bot, badge: 14 },
    { to: "/system", label: "System & Stack", icon: Server },
  ];

  return (
    <>
      <div
        className={cn("sidebar-backdrop", mobileOpen && "mobile-open")}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside className={cn("sidebar", mobileOpen && "mobile-open")} aria-label="Primary navigation">
        <div>
          <div className="sidebar-brand">
            <NavLink to="/" className="brand-mark" onClick={onCloseMobile}>
              <Activity size={18} color="var(--accent)" aria-hidden="true" />
              {!collapsed && <span>Incident War Room</span>}
            </NavLink>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>

          <div style={{ marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", justifyContent: collapsed ? "center" : "flex-start" }}
              onClick={() => {
                openNewIncident(true);
                onCloseMobile();
              }}
              title="Start new incident or drill (C)"
            >
              <Plus size={15} aria-hidden="true" />
              {!collapsed && (
                <>
                  <span>New Incident</span>
                  <span className="kbd" style={{ marginLeft: "auto", background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "transparent" }}>
                    C
                  </span>
                </>
              )}
            </button>
          </div>

          <nav className="sidebar-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/"}
                  onClick={onCloseMobile}
                  className={({ isActive }) => cn("nav-item", isActive && "active")}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  {!collapsed && <span>{item.label}</span>}
                  {!collapsed && item.badge !== undefined && (
                    <span className="nav-count">{item.badge}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          {!collapsed && (
            <div style={{ fontSize: 11, color: "var(--text-muted)", padding: "2px 6px" }}>
              <div>14-agent LangGraph SRE</div>
              <div className="mono">Cmd/Ctrl + K for actions</div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
