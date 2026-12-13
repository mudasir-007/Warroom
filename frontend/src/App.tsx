import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { ErrorBoundary } from "./components/shared/ErrorBoundary";
import { Skeleton } from "./components/shared/Skeleton";
import { useWarRoomStore } from "./stores/warroomStore";

const CommandCenterPage = lazy(() => import("./pages/CommandCenterPage"));
const WarRoomPage = lazy(() => import("./pages/WarRoomPage"));
const NewIncidentPage = lazy(() => import("./pages/NewIncidentPage"));
const SandboxPage = lazy(() => import("./pages/SandboxPage"));
const AgentsPage = lazy(() => import("./pages/AgentsPage"));
const SystemPage = lazy(() => import("./pages/SystemPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

function PageFallback() {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <Skeleton height={48} />
      <Skeleton height={220} />
    </div>
  );
}

export default function App() {
  const initialize = useWarRoomStore((s) => s.initialize);

  useEffect(() => {
    const cleanup = initialize();
    return cleanup;
  }, [initialize]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppShell>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<CommandCenterPage />} />
              <Route path="/incidents/new" element={<NewIncidentPage />} />
              <Route path="/incidents/:id" element={<WarRoomPage />} />
              <Route path="/sandbox" element={<SandboxPage />} />
              <Route path="/agents" element={<AgentsPage />} />
              <Route path="/system" element={<SystemPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AppShell>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
