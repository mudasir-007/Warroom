import { ArrowRight, Bot, FlaskConical, LayoutList, Moon, Plus, Search, Server, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useWarRoomStore } from "../../stores/warroomStore";

interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  section: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useWarRoomStore((s) => s.commandPaletteOpen);
  const setOpen = useWarRoomStore((s) => s.setCommandPaletteOpen);
  const setNewIncidentOpen = useWarRoomStore((s) => s.setNewIncidentModalOpen);
  const toggleTheme = useWarRoomStore((s) => s.toggleTheme);
  const theme = useWarRoomStore((s) => s.theme);
  const incidentOrder = useWarRoomStore((s) => s.incidentOrder);
  const incidentsById = useWarRoomStore((s) => s.incidentsById);

  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const base: PaletteAction[] = [
      {
        id: "new-incident",
        label: "Trigger New Incident or Drill",
        hint: "Shortcut: C",
        section: "Actions",
        run: () => {
          setOpen(false);
          setNewIncidentOpen(true);
        },
      },
      {
        id: "toggle-theme",
        label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`,
        hint: "Appearance",
        section: "Actions",
        run: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      {
        id: "nav-home",
        label: "Go to Command Center",
        hint: "/",
        section: "Navigation",
        run: () => {
          navigate("/");
          setOpen(false);
        },
      },
      {
        id: "nav-sandbox",
        label: "Go to Sandbox & Chaos Lab",
        hint: "/sandbox",
        section: "Navigation",
        run: () => {
          navigate("/sandbox");
          setOpen(false);
        },
      },
      {
        id: "nav-agents",
        label: "Go to 14-Agent Roster",
        hint: "/agents",
        section: "Navigation",
        run: () => {
          navigate("/agents");
          setOpen(false);
        },
      },
      {
        id: "nav-system",
        label: "Go to System & Observability Stack",
        hint: "/system",
        section: "Navigation",
        run: () => {
          navigate("/system");
          setOpen(false);
        },
      },
    ];

    const incidentActions: PaletteAction[] = incidentOrder.slice(0, 12).map((id) => {
      const inc = incidentsById[id];
      return {
        id: `inc-${id}`,
        label: `${id} — ${inc?.state.title ?? "Incident"}`,
        hint: `${inc?.state.service ?? ""} · ${inc?.status ?? ""}`,
        section: "Incidents",
        run: () => {
          navigate(`/incidents/${id}`);
          setOpen(false);
        },
      };
    });

    return [...base, ...incidentActions];
  }, [incidentOrder, incidentsById, navigate, setNewIncidentOpen, setOpen, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q) ||
        a.section.toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!open) return null;

  const pickIcon = (action: PaletteAction) => {
    if (action.id === "new-incident") return <Plus size={14} />;
    if (action.id === "toggle-theme") return theme === "dark" ? <Sun size={14} /> : <Moon size={14} />;
    if (action.id === "nav-home") return <LayoutList size={14} />;
    if (action.id === "nav-sandbox") return <FlaskConical size={14} />;
    if (action.id === "nav-agents") return <Bot size={14} />;
    if (action.id === "nav-system") return <Server size={14} />;
    return <ArrowRight size={14} />;
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="modal-card" style={{ maxWidth: 560 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <Search size={15} color="var(--text-muted)" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => Math.max(0, prev - 1));
              } else if (e.key === "Enter" && filtered[activeIndex]) {
                e.preventDefault();
                filtered[activeIndex].run();
              }
            }}
            placeholder="Jump to incident, page, or action..."
            aria-label="Command palette search"
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              outline: "none",
              fontSize: 14,
            }}
          />
          <span className="kbd">ESC</span>
        </div>

        <div style={{ maxHeight: 360, overflowY: "auto", padding: 6 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 18, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              No matching commands or incidents.
            </div>
          ) : (
            filtered.map((action, idx) => (
              <button
                key={action.id}
                type="button"
                onClick={action.run}
                onMouseEnter={() => setActiveIndex(idx)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  background: idx === activeIndex ? "var(--accent-soft)" : "transparent",
                  color: idx === activeIndex ? "var(--text-primary)" : "var(--text-secondary)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  {pickIcon(action)}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {action.label}
                  </span>
                </span>
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                  {action.hint}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
