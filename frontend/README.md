# Incident War Room — Operator Console (`frontend/`)

React 18 + TypeScript + Vite operations console for **Incident War Room**, served behind unprivileged Nginx with strict Content Security Policy (zero external CDNs, zero remote fonts, zero inline scripts).

## Architecture

- **Feature-based layout (`src/`):**
  - `api/` — Typed REST client (`Conflict409Error` + `ApiError`) and WebSocket manager (exponential backoff, `snapshot` reconciliation, `1008` origin rejection reporting).
  - `stores/warroomStore.ts` — Normalized Zustand incident store with a staggered `node_update` replay queue (animates buffered bursts smoothly while passing through live streamed updates), persistent theme selection (`dark` / `light` respecting `prefers-color-scheme`), toast queue, and `VITE_DEMO_MODE` support.
  - `pages/` — Route-split views (`CommandCenterPage`, `WarRoomPage`, `NewIncidentPage`, `SandboxPage`, `AgentsPage`, `SystemPage`, `NotFoundPage`).
  - `components/warroom/` — `PipelineTopology` (14-agent fan-out/fan-in graph with clickable node output inspector), `HypothesesPanel` (evidence citation jump + deterministic score breakdown), `EvidenceBoard` (source filtering, expandable `raw_ref`, virtualization), `RemediationPanel` (safety policy gate + confirmation dialog + explicit `409 Conflict` handling), `CommsAndPostmortem` (`SafeMarkdown` pure-React renderer + `.md` export), and `TimelinePanel`.
  - `components/layout/` — Collapsible `Sidebar`, `Topbar`, `CommandPalette` (`Cmd/Ctrl + K`), and `ToastViewport`.

## Design Tokens

Defined in `src/styles/tokens.css`:
- Neutral dark/light surfaces (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `1px` borders `--border-subtle`/`--border-default`).
- Single accent (`--accent`) and semantic severity/status colors (`--sev-critical`, `--sev-high`, `--sev-medium`, `--sev-low`, `--status-ok`).
- Self-hosted `@fontsource/inter` and `@fontsource/jetbrains-mono` with `tabular-nums`.

## Commands

```bash
npm run dev        # Start Vite dev server on :5173 (proxies /api and /ws to :8080)
npm run typecheck  # Strict TypeScript check
npm run lint       # ESLint (zero `any`)
npm run test       # Vitest + Testing Library
npm run build      # Production build
```

## Offline Demo Mode

Run the full UI standalone without the backend or LLM keys:

```bash
VITE_DEMO_MODE=true npm run dev
```

Demo mode seeds two realistic recorded incidents (including a `safety.yaml`-blocked remediation to exercise the `409 Conflict` gate) and replays a 14-agent pipeline investigation through the same WebSocket event shapes.
