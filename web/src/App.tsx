import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, createApiClient, type ApiClient } from "./api/client";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { Shell } from "./components/Shell";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { CaseListPage } from "./pages/CaseListPage";
import { CaseDetailPage } from "./pages/CaseDetailPage";
import { CaseFormPage } from "./pages/CaseFormPage";
import type { AppRoute } from "./routes/routes";
import type { AuditEvent, CDLCaseSyncEnvelope, ConflictResponse, HealthResponse, Session } from "./types";
import "./styles/app.css";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:8788";
const devAuthEnabled = import.meta.env.VITE_DEV_AUTH_ENABLED !== "false";

function isConflict(body: unknown): body is ConflictResponse {
  return typeof body === "object" && body !== null && (body as ConflictResponse).code === "sync_conflict";
}

function AppContent({ providedApiClient }: { providedApiClient?: ApiClient }) {
  const { session, canEdit } = useAuth();
  const [route, setRoute] = useState<AppRoute>({ name: "dashboard" });
  const [cases, setCases] = useState<CDLCaseSyncEnvelope[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [selectedCase, setSelectedCase] = useState<CDLCaseSyncEnvelope | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [conflict, setConflict] = useState<ConflictResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  const apiClient = useMemo(
    () =>
      providedApiClient ??
      createApiClient({
        baseUrl: apiBaseUrl,
        getSession: () => session,
        devAuthEnabled
      }),
    [providedApiClient, session]
  );

  const refresh = useCallback(async () => {
    if (!session) return;
    setError(null);
    try {
      const [healthResult, caseResult] = await Promise.all([apiClient.health(), apiClient.listCases()]);
      setHealth(healthResult);
      setCases(caseResult);
      setStale(false);
    } catch {
      setHealth(null);
      setStale(true);
      setError("Backend unavailable. Showing the last loaded view if one exists.");
    }
  }, [apiClient, session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    async function loadSelected(id: string) {
      try {
        const [item, audit] = await Promise.all([apiClient.getCase(id), apiClient.auditForCase(id)]);
        setSelectedCase(item);
        setAuditEvents(audit);
      } catch {
        setError("Unable to load that case from the backend.");
      }
    }
    if (route.name === "detail" || route.name === "edit") {
      void loadSelected(route.id);
    } else {
      setSelectedCase(null);
      setAuditEvents([]);
      setConflict(null);
    }
  }, [apiClient, route]);

  if (!session) {
    return <LoginPage devAuthEnabled={devAuthEnabled} />;
  }

  async function saveCase(payload: CDLCaseSyncEnvelope) {
    setConflict(null);
    try {
      const saved = selectedCase ? await apiClient.updateCase(payload.record.id, payload) : await apiClient.createCase(payload);
      await refresh();
      setRoute({ name: "detail", id: saved.record.id });
    } catch (err) {
      if (err instanceof ApiError && isConflict(err.body)) {
        setConflict(err.body);
        return;
      }
      setError("Save failed. The backend did not accept the case.");
    }
  }

  async function archiveCase(id: string) {
    try {
      await apiClient.deleteCase(id);
      await refresh();
      setRoute({ name: "cases" });
    } catch {
      setError("Archive failed. Check your role and backend connection.");
    }
  }

  let page: React.ReactNode;
  if (route.name === "dashboard") {
    page = <DashboardPage cases={cases} health={health} stale={stale} onOpenCase={(id) => setRoute({ name: "detail", id })} />;
  } else if (route.name === "cases") {
    page = <CaseListPage cases={cases} onOpenCase={(id) => setRoute({ name: "detail", id })} />;
  } else if (route.name === "new") {
    page = <CaseFormPage conflict={conflict} onSubmit={saveCase} onCancel={() => setRoute({ name: "cases" })} />;
  } else if (route.name === "edit") {
    page = selectedCase ? (
      <CaseFormPage existing={selectedCase} conflict={conflict} onSubmit={saveCase} onCancel={() => setRoute({ name: "detail", id: selectedCase.record.id })} />
    ) : (
      <div className="empty-state">Loading case...</div>
    );
  } else {
    page = selectedCase ? (
      <CaseDetailPage
        item={selectedCase}
        auditEvents={auditEvents}
        onEdit={() => setRoute({ name: "edit", id: selectedCase.record.id })}
        onArchive={() => archiveCase(selectedCase.record.id)}
      />
    ) : (
      <div className="empty-state">Loading case...</div>
    );
  }

  return (
    <Shell route={route} setRoute={setRoute} onRefresh={refresh} canCreate={canEdit}>
      {error ? <div className="error-banner">{error}</div> : null}
      {page}
    </Shell>
  );
}

export default function App({ apiClient, initialSession }: { apiClient?: ApiClient; initialSession?: Session | null }) {
  return (
    <AuthProvider initialSession={initialSession}>
      <AppContent providedApiClient={apiClient} />
    </AuthProvider>
  );
}
