import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import { supportDetailsFrom, type SupportDetails } from "../components/SupportReference";
import type { AppRoute } from "../routes/routes";
import type { CDLCaseSyncEnvelope } from "../types";

export type ArchivedCasesLoadStatus = "loading" | "loaded" | "failed" | "unavailable";

interface ArchiveLoad {
  status: ArchivedCasesLoadStatus;
  support?: SupportDetails;
}

interface ArchiveList extends Omit<ArchiveLoad, "status"> {
  status: ArchivedCasesLoadStatus | "idle";
  rows: CDLCaseSyncEnvelope[];
  cursor: string | null;
}

const emptyList: ArchiveList = { status: "idle", rows: [], cursor: null };

function hasArchiveError(error: unknown, code: string): boolean {
  return error instanceof ApiError && error.status === 404 &&
    !!error.body && typeof error.body === "object" && "error" in error.body && error.body.error === code;
}

async function readLegacyArchive(apiClient: ApiClient): Promise<CDLCaseSyncEnvelope[] | null> {
  try {
    const rows = (await apiClient.syncSince()).filter((item) => item.sync.deletedAt);
    // A redacted sync tombstone has no patient identifier and is insufficient for an archive view.
    if (rows.some((item) => !item.record.patientIdentifier)) return null;
    return rows.sort((a, b) =>
      (b.sync.deletedAt ?? "").localeCompare(a.sync.deletedAt ?? "") ||
      b.sync.stableId.localeCompare(a.sync.stableId)
    );
  } catch (error) {
    if (hasArchiveError(error, "not_found")) return null;
    throw error;
  }
}

export function useArchivedCases(
  apiClient: ApiClient,
  route: AppRoute,
  canArchive: boolean,
  canAccessArchive: () => boolean
) {
  const inArchive = route.name === "archived" || route.name === "archived-detail";
  const detailRoute = route.name === "archived-detail" ? route : null;
  const [list, setList] = useState(emptyList);
  const [detail, setDetail] = useState<(ArchiveLoad & { route: AppRoute; item: CDLCaseSyncEnvelope | null }) | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [detailReload, setDetailReload] = useState(0);
  const listRequest = useRef<object | null>(null);
  const detailRequest = useRef<{ id: string } | null>(null);
  const listRows = useRef(list.rows);
  // Writes that settle during a list read take precedence over its older snapshot.
  const listChanges = useRef(new Map<string, CDLCaseSyncEnvelope | null>());

  useLayoutEffect(() => {
    listRows.current = list.rows;
  }, [list.rows]);

  useLayoutEffect(() => {
    setUnavailable(false);
  }, [apiClient, canArchive]);

  useLayoutEffect(() => {
    listRows.current = emptyList.rows;
    setList(emptyList);
    setDetail(null);
    // Leaving the archive shows its nav entry again, so the next visit probes the routes.
    if (!inArchive) setUnavailable(false);
    return () => {
      listRequest.current = null;
      listChanges.current.clear();
    };
  }, [apiClient, canArchive, inArchive]);

  const loadList = useCallback(async (cursor?: string) => {
    if (!canArchive || !canAccessArchive() || listRequest.current) return;
    const request = {};
    listRequest.current = request;
    listChanges.current.clear();
    const isCurrent = () => listRequest.current === request && canAccessArchive();
    setList((current) => ({ ...current, status: "loading", support: undefined }));
    try {
      let rows: CDLCaseSyncEnvelope[];
      let nextCursor: string | null;
      let append = cursor !== undefined;
      try {
        const page = await apiClient.listArchivedCases(cursor);
        rows = page.data;
        nextCursor = page.nextCursor;
      } catch (error) {
        if (!hasArchiveError(error, "not_found")) throw error;
        if (!isCurrent()) return;
        const legacy = await readLegacyArchive(apiClient);
        if (!isCurrent()) return;
        if (legacy === null) {
          setUnavailable(true);
          setList({ ...emptyList, status: "unavailable" });
          return;
        }
        rows = legacy;
        nextCursor = null;
        append = false;
      }
      if (!isCurrent()) return;
      const changes = new Map(listChanges.current);
      setUnavailable(false);
      setList((current) => {
        const merged = new Map((append ? current.rows : []).map((item) => [item.record.id, item]));
        for (const row of rows) {
          const id = row.record.id;
          const currentRow = changes.has(id) ? changes.get(id) : row;
          if (currentRow && !merged.has(id)) merged.set(id, currentRow);
        }
        return { status: "loaded", rows: [...merged.values()], cursor: nextCursor };
      });
    } catch (error) {
      if (!isCurrent()) return;
      setList((current) => ({ ...current, status: "failed", support: supportDetailsFrom(error) }));
    } finally {
      if (listRequest.current === request) listRequest.current = null;
    }
  }, [apiClient, canAccessArchive, canArchive]);

  useEffect(() => {
    if (route.name === "archived" && list.status === "idle") void loadList();
  }, [list.status, loadList, route.name]);

  useLayoutEffect(() => {
    if (!detailRoute || !canArchive || !canAccessArchive()) return;
    const { id } = detailRoute;
    const listed = listRows.current.find((row) => row.record.id === id);
    if (listed) {
      setDetail({ route: detailRoute, item: listed, status: "loaded" });
      return;
    }
    const request = { id };
    detailRequest.current = request;
    const isCurrent = () => detailRequest.current === request && canAccessArchive();
    setDetail({ route: detailRoute, item: null, status: "loading" });
    void (async () => {
      try {
        let item: CDLCaseSyncEnvelope | null;
        try {
          item = await apiClient.getArchivedCase(id);
        } catch (error) {
          if (hasArchiveError(error, "archived_case_not_found")) {
            item = null;
          } else {
            if (!hasArchiveError(error, "not_found")) throw error;
            if (!isCurrent()) return;
            const legacy = await readLegacyArchive(apiClient);
            if (!isCurrent()) return;
            if (legacy === null) {
              setUnavailable(true);
              setDetail({ route: detailRoute, item: null, status: "unavailable" });
              return;
            }
            item = legacy.find((row) => row.record.id === id) ?? null;
          }
        }
        if (!isCurrent()) return;
        setUnavailable(false);
        setDetail({ route: detailRoute, item, status: "loaded" });
      } catch (error) {
        if (!isCurrent()) return;
        setDetail({ route: detailRoute, item: null, status: "failed", support: supportDetailsFrom(error) });
      }
    })();
    return () => {
      if (detailRequest.current === request) detailRequest.current = null;
    };
  }, [apiClient, canAccessArchive, canArchive, detailReload, detailRoute]);

  function updateArchiveRow(id: string, item: CDLCaseSyncEnvelope | null) {
    if (!inArchive) return;
    if (listRequest.current) listChanges.current.set(id, item);
    if (detailRequest.current?.id === id) detailRequest.current = null;
    setList((current) => ({
      ...current,
      rows: current.rows.flatMap((row) => row.record.id !== id ? [row] : item ? [item] : [])
    }));
    setDetail((current) => current?.route.name === "archived-detail" && current.route.id === id
      ? { route: current.route, status: "loaded", item }
      : current
    );
  }

  const cursor = list.cursor;
  return {
    list,
    detail: detail?.route === detailRoute ? detail : null,
    unavailable,
    showOlder: cursor === null ? undefined : () => void loadList(cursor),
    retryList: () => void loadList(),
    retryDetail: () => setDetailReload((value) => value + 1),
    updateArchiveRow
  };
}
