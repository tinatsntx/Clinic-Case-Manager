import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import { staffFailure, type StaffFailure } from "../components/SupportReference";
import type { AppRoute } from "../routes/routes";
import type { AuditEvent, Role } from "../types";

type AuditRoute = Extract<AppRoute, { name: "detail" | "edit" | "archived-detail" | "sync-review" }>;

interface AuditState {
  route: AuditRoute;
  role: Role;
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
  role: Role,
  getAuditRole: (route: AuditRoute) => Role | null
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
  }, [apiClient, route, role]);

  const load = useCallback(async (
    target: AuditRoute,
    { cursor, preserveOlder = false }: { cursor?: string; preserveOlder?: boolean } = {}
  ) => {
    const ownerRole = getAuditRole(target);
    if (activeClient.current !== apiClient || ownerRole === null) return;
    const last = latest.current;
    const previous = last?.route === target && last.role === ownerRole && last.client === apiClient ? last : null;
    if (cursor !== undefined && (previous?.nextCursor !== cursor || previous.loadingOlder)) return;
    if (preserveOlder && previous?.loadingOlder) return;
    const expanded = preserveOlder && previous?.requestedOlder ? previous : null;

    const started: AuditState = {
      route: target,
      role: ownerRole,
      client: apiClient,
      rows: previous?.rows ?? [],
      nextCursor: cursor ?? expanded?.nextCursor ?? null,
      error: expanded?.error ?? null,
      loadingOlder: cursor !== undefined,
      requestedOlder: cursor !== undefined || expanded !== null
    };
    const commit = (next: AuditState) => {
      latest.current = next;
      setState(next);
    };
    commit(started);
    const isCurrent = () => activeClient.current === apiClient && latest.current === started &&
      getAuditRole(target) === ownerRole;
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
      let rows = page.data;
      if (started.loadingOlder && !restarted) {
        const loadedIds = new Set(started.rows.map((event) => event.id));
        rows = [...started.rows, ...page.data.filter((event) => !loadedIds.has(event.id))];
      }
      let nextCursor = restarted ? null : page.nextCursor ?? null;
      let keptExpanded = false;
      if (expanded && nextCursor !== null) {
        const newestIds = new Set(page.data.map((event) => event.id));
        // An overlap proves the loaded range is continuous. Otherwise start again
        // at the new first page so the next request can fill the gap.
        if (expanded.rows.some((event) => newestIds.has(event.id))) {
          rows = [...page.data, ...expanded.rows.filter((event) => !newestIds.has(event.id))];
          nextCursor = expanded.nextCursor;
          keptExpanded = true;
        }
      }
      commit({
        ...started,
        rows,
        nextCursor,
        error: null,
        requestedOlder: !restarted && (started.loadingOlder || keptExpanded),
        loadingOlder: false
      });
    } catch (error) {
      if (!isCurrent()) return;
      const message = started.loadingOlder
        ? conflicts ? "Could not load older sync conflicts." : "Could not load older activity."
        : conflicts ? "Could not load recorded sync conflicts from the backend." : "Could not load activity. Case data is still available.";
      commit({
        ...started,
        rows: started.loadingOlder || expanded !== null || target.name === "archived-detail" ? started.rows : [],
        nextCursor: restarted ? null : started.nextCursor,
        error: staffFailure(message, error),
        requestedOlder: !restarted && started.requestedOlder,
        loadingOlder: false
      });
    }
  }, [apiClient, getAuditRole]);

  const visible = state?.role === role && state.route === route && state.client === apiClient ? state : null;
  const cursor = visible?.nextCursor;
  return {
    rows: visible?.rows ?? [],
    error: visible?.error ?? null,
    loadingOlder: visible?.loadingOlder ?? false,
    showOlder: visible && cursor != null ? () => void load(visible.route, { cursor }) : undefined,
    load
  };
}
