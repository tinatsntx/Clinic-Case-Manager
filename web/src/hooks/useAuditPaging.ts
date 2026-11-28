import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import { staffFailure, type StaffFailure } from "../components/SupportReference";
import type { AppRoute } from "../routes/routes";
import type { AuditEvent, Session } from "../types";

type AuditRoute = Extract<AppRoute, { name: "detail" | "edit" | "archived-detail" | "sync-review" }>;

interface AuditState {
  route: AuditRoute;
  session: Session;
  client: ApiClient;
  rows: AuditEvent[];
  nextCursor: string | null;
  error: StaffFailure | null;
  loadingOlder: boolean;
  requestedOlder: boolean;
}

function pagingRejected(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const body = error.body;
  return !!body && typeof body === "object" && "error" in body && body.error === "validation_failed";
}

export function useAuditPaging(
  apiClient: ApiClient,
  route: AppRoute,
  session: Session,
  ownsAuditScope: (route: AuditRoute, session: Session) => boolean
) {
  const [state, setState] = useState<AuditState | null>(null);
  const latest = useRef<AuditState | null>(null);
  const activeClient = useRef<ApiClient | null>(null);
  useLayoutEffect(() => {
    activeClient.current = apiClient;
    return () => {
      activeClient.current = null;
      latest.current = null;
    };
  }, [apiClient, route, session]);

  const load = useCallback(async (
    target: AuditRoute,
    owner: Session,
    { cursor, preserveOlder = false }: { cursor?: string; preserveOlder?: boolean } = {}
  ) => {
    const ownsRequest = () => activeClient.current === apiClient && ownsAuditScope(target, owner);
    if (!ownsRequest()) return;
    const last = latest.current;
    const previous = last?.route === target && last.session === owner ? last : null;
    if (cursor !== undefined && (previous?.nextCursor !== cursor || previous.loadingOlder)) return;
    // Background case refreshes must not collapse history the user has expanded.
    if (preserveOlder && previous?.requestedOlder) return;

    const started: AuditState = {
      route: target,
      session: owner,
      client: apiClient,
      rows: previous?.rows ?? [],
      nextCursor: cursor ?? null,
      error: null,
      loadingOlder: cursor !== undefined,
      requestedOlder: cursor !== undefined
    };
    const commit = (next: AuditState) => {
      latest.current = next;
      setState(next);
    };
    commit(started);
    const isCurrent = () => ownsRequest() && latest.current === started;
    const conflicts = target.name === "sync-review";
    let restarted = false;
    try {
      let page;
      try {
        const paging = cursor === undefined ? {} : { cursor };
        page = conflicts
          ? await apiClient.listSyncConflictAudit(cursor)
          : await apiClient.auditForCase(target.id, paging);
      } catch (error) {
        if (!pagingRejected(error) || (conflicts && cursor === undefined)) throw error;
        if (!isCurrent()) return;
        restarted = true;
        page = conflicts ? await apiClient.listSyncConflictAudit() : await apiClient.auditForCase(target.id);
      }
      if (!isCurrent()) return;
      commit({
        ...started,
        rows: started.loadingOlder && !restarted ? [...started.rows, ...page.data] : page.data,
        nextCursor: restarted ? null : page.nextCursor ?? null,
        loadingOlder: false
      });
    } catch (error) {
      if (!isCurrent()) return;
      const message = started.loadingOlder
        ? conflicts ? "Could not load older sync conflicts." : "Could not load older activity."
        : conflicts ? "Could not load recorded sync conflicts from the backend." : "Could not load activity. Case data is still available.";
      commit({
        ...started,
        rows: started.loadingOlder || target.name === "archived-detail" ? started.rows : [],
        nextCursor: restarted ? null : started.nextCursor,
        error: staffFailure(message, error),
        loadingOlder: false
      });
    }
  }, [apiClient, ownsAuditScope]);

  const visible = state?.session === session && state.route === route && state.client === apiClient ? state : null;
  const cursor = visible?.nextCursor;
  return {
    rows: visible?.rows ?? [],
    error: visible?.error ?? null,
    loadingOlder: visible?.loadingOlder ?? false,
    showOlder: visible && cursor != null ? () => void load(visible.route, session, { cursor }) : undefined,
    load
  };
}
