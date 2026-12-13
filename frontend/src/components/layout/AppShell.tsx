import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useGlobalHotkeys } from "../../hooks/useHotkeys";
import { useWarRoomStore } from "../../stores/warroomStore";
import { cn } from "../../lib/format";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { ToastViewport } from "./ToastViewport";
import { Topbar } from "./Topbar";
import { NewIncidentModal } from "../warroom/NewIncidentModal";

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const setCommandPaletteOpen = useWarRoomStore((s) => s.setCommandPaletteOpen);
  const commandPaletteOpen = useWarRoomStore((s) => s.commandPaletteOpen);
  const setNewIncidentModalOpen = useWarRoomStore((s) => s.setNewIncidentModalOpen);
  const navigate = useNavigate();

  useGlobalHotkeys({
    onToggleCommandPalette: () => setCommandPaletteOpen(!commandPaletteOpen),
    onNewIncident: () => setNewIncidentModalOpen(true),
    onCloseOverlays: () => {
      setCommandPaletteOpen(false);
      setNewIncidentModalOpen(false);
      setMobileOpen(false);
    },
  });

  return (
    <div className={cn("app-shell", sidebarCollapsed && "sidebar-collapsed")}>
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="main-column">
        <Topbar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="page-container">{children}</main>
      </div>
      <CommandPalette />
      <NewIncidentModal onCreated={(id) => navigate(`/incidents/${id}`)} />
      <ToastViewport />
    </div>
  );
}
