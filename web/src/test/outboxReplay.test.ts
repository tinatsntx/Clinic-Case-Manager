/**
 * outboxReplay.test.ts
 *
 * Unit tests for replayQueued():
 *   - success path: items are removed and counted as sent
 *   - 409 conflict path: items are removed and counted as conflicts, or as
 *     already sent when the server holds the same stable id
 *   - network error path: replay stops; remaining items are kept
 */
import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../api/client";
import { OUTBOX_REPLAY_CREATE_TIMEOUT_MS, OutboxReplayStorageError, replayQueued, replaySummary } from "../offline/outboxReplay";
import type { CaseOutbox, QueuedEnvelope } from "../offline/caseOutbox";
import type { CDLCaseSyncEnvelope } from "../types";

// ── Helpers ────────────────────────────────────────────────────────────────

function makeSyntheticEnvelope(id: string): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-06-01T10:00:00.000Z",
      direction: "Outgoing",
      status: "intake",
      providerName: "Synthetic Provider Replay",
      patientIdentifier: "REPLAY, R0001",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: null,
      digitalCase: null,
      deliveryMode: null,
      product: null,
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: null,
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-06-01T10:00:00.000Z",
      updatedAt: "2026-06-01T10:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "web",
      sourceDeviceId: "chrome-web-app",
      updatedByUserId: "synthetic-operator",
      conflict: null
    }
  };
}

function makeQueuedItem(numericId: number, envelopeId: string): QueuedEnvelope {
  return {
    id: numericId,
    envelope: makeSyntheticEnvelope(envelopeId),
    queuedAt: "2026-06-01T10:00:00.000Z"
  };
}

function makeFakeOutbox(initialItems: QueuedEnvelope[], scopeKey = "synthetic-backend-synthetic-operator"): CaseOutbox {
  const items: QueuedEnvelope[] = [...initialItems];
  return {
    scopeKey,
    enqueue: vi.fn().mockResolvedValue(99),
    enqueueUpdate: vi.fn(),
    listUpdates: vi.fn(),
    changeUpdate: vi.fn(),
    changeCreate: vi.fn(async (id, status) => {
      const item = items.find((candidate) => candidate.id === id);
      if (!item || item.kind === "update" || status === "discard") return false;
      item.status = status;
      return true;
    }),
    // Return a snapshot copy so loop iterators are not affected by removes.
    listQueued: vi.fn().mockImplementation(async () => [...items]),
    remove: vi.fn().mockImplementation(async (id: number) => {
      const index = items.findIndex((item) => item.id === id);
      if (index !== -1) items.splice(index, 1);
    }),
    count: vi.fn().mockImplementation(async () => items.length)
  };
}

function makeFakeApiClient(createCase: (envelope: CDLCaseSyncEnvelope) => Promise<CDLCaseSyncEnvelope>) {
  return {
    health: vi.fn(),
    me: vi.fn(),
    listCases: vi.fn(),
    getCase: vi.fn(),
    createCase: vi.fn().mockImplementation(createCase),
    updateCase: vi.fn(),
    deleteCase: vi.fn(),
    unarchiveCase: vi.fn(),
    listArchivedCases: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    getArchivedCase: vi.fn().mockRejectedValue(new ApiError(404, { error: "archived_case_not_found" })),
    syncSince: vi.fn(),
    auditForCase: vi.fn(),
    listSyncConflictAudit: vi.fn(),
    getIphoneDashboardSnapshot: vi.fn(),
    listDoctorContacts: vi.fn(),
    listPendingReviews: vi.fn(),
    listPatients: vi.fn(),
    createPatient: vi.fn(),
    updatePatient: vi.fn(),
    deletePatient: vi.fn(),
    listTaskItems: vi.fn(),
    createTaskItem: vi.fn(),
    updateTaskItem: vi.fn(),
    deleteTaskItem: vi.fn(),
    listOperationalAssets: vi.fn(),
    dryRunIphoneBackup: vi.fn(),
    commitIphoneBackup: vi.fn(),
    createIphoneImportSession: vi.fn(),
    getIphoneImportSession: vi.fn(),
    cancelIphoneImportSession: vi.fn(),
    exportBackendData: vi.fn(),
    listCaseProofAccountScopes: vi.fn(),
    listCaseProofLabDirectoryEntries: vi.fn(),
    getCaseProofRuntimePosture: vi.fn(),
    getCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({ available: false, workspace: null }),
    createCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue({
      created: true,
      workspace: {
        workspaceId: "00000000-0000-4000-8000-00000000de00",
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    } as const),
    resetCaseProofSyntheticTrialWorkspace: vi.fn().mockResolvedValue(undefined),
    extractCaseFields: vi.fn(),
    aiExtractAvailable: vi.fn()
  };
}

// The backend's 409 for a create whose stable id it already stores.
function conflictWith(serverRecord: CDLCaseSyncEnvelope): ApiError {
  return new ApiError(409, {
    code: "sync_conflict",
    stableId: serverRecord.sync.stableId,
    conflictingFields: [],
    serverRecord
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("replayQueued", () => {
  it("success path: removes items and returns correct sent count", async () => {
    const items = [
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001001"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001002")
    ];
    const outbox = makeFakeOutbox(items);
    const apiClient = makeFakeApiClient((env) => Promise.resolve(env));

    const result = await replayQueued(apiClient, outbox);

    expect(result.sent).toBe(2);
    expect(result.conflicts).toBe(0);
    expect(result.remaining).toBe(0);
    expect(outbox.remove).toHaveBeenCalledTimes(2);
    expect(outbox.remove).toHaveBeenCalledWith(1);
    expect(outbox.remove).toHaveBeenCalledWith(2);
  });

  it("409 conflict path: keeps conflicting items for review and counts them separately", async () => {
    const items = [
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001001"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001002")
    ];
    const outbox = makeFakeOutbox(items);
    const apiClient = makeFakeApiClient(() =>
      Promise.reject(new ApiError(409, { code: "sync_conflict", conflictingFields: [] }))
    );

    const result = await replayQueued(apiClient, outbox);

    expect(result.sent).toBe(0);
    expect(result.conflicts).toBe(2);
    expect(result.remaining).toBe(2);
    expect(outbox.remove).not.toHaveBeenCalled();
    expect(await outbox.listQueued()).toEqual(items.map((item) => ({ ...item, status: "rejected" })));
  });

  it("keeps a create blocked by a redacted archived marker and replays the next item", async () => {
    const archived = makeQueuedItem(1, "00000000-0000-0000-0000-000000001001");
    const next = makeQueuedItem(2, "00000000-0000-0000-0000-000000001002");
    const outbox = makeFakeOutbox([archived, next]);
    const placeholderDate = "1970-01-01T00:00:00.000Z";
    const archivedAt = "2026-06-02T10:00:00.000Z";
    const marker: CDLCaseSyncEnvelope = {
      ...archived.envelope,
      record: {
        ...archived.envelope.record,
        caseDate: placeholderDate,
        providerName: "",
        patientIdentifier: "",
        caseType: "",
        labName: ""
      },
      sync: {
        ...archived.envelope.sync,
        syncVersion: 2,
        createdAt: placeholderDate,
        updatedAt: archivedAt,
        deletedAt: archivedAt,
        baseSyncVersion: null,
        sourceDeviceId: null,
        updatedByUserId: null
      }
    };
    const apiClient = makeFakeApiClient((envelope) => Promise.resolve(envelope));
    apiClient.createCase.mockRejectedValueOnce(new ApiError(409, {
      code: "sync_conflict",
      stableId: marker.sync.stableId,
      conflictingFields: ["deletedAt"],
      serverRecord: marker,
      attemptedRecord: marker
    }));

    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 1, alreadySent: 0, conflicts: 1, remaining: 1 });
    expect(apiClient.createCase).toHaveBeenCalledTimes(2);
    expect(apiClient.createCase).toHaveBeenNthCalledWith(2, next.envelope, { signal: expect.any(AbortSignal) });
    expect(outbox.remove).toHaveBeenCalledExactlyOnceWith(next.id);
    expect(await outbox.listQueued()).toEqual([{ ...archived, status: "rejected" }]);
  });

  it("network error path: stops replay and keeps remaining items in queue", async () => {
    const items = [
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001001"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001002"),
      makeQueuedItem(3, "00000000-0000-0000-0000-000000001003")
    ];
    const outbox = makeFakeOutbox(items);
    // First call succeeds; second throws a network TypeError; third should never be called.
    const createCase = vi.fn()
      .mockResolvedValueOnce(items[0]!.envelope)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(items[2]!.envelope);
    const apiClient = makeFakeApiClient(createCase);

    const result = await replayQueued(apiClient, outbox);

    expect(result.sent).toBe(1);
    expect(result.conflicts).toBe(0);
    // Item 1 removed, items 2 and 3 remain
    expect(result.remaining).toBe(2);
    expect(createCase).toHaveBeenCalledTimes(2);
    expect(outbox.remove).toHaveBeenCalledTimes(1);
    expect(outbox.remove).toHaveBeenCalledWith(1);
  });

  it("mixed path: success then conflict then network error stops", async () => {
    const items = [
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001001"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001002"),
      makeQueuedItem(3, "00000000-0000-0000-0000-000000001003")
    ];
    const outbox = makeFakeOutbox(items);
    const createCase = vi.fn()
      .mockResolvedValueOnce(items[0]!.envelope)
      .mockRejectedValueOnce(new ApiError(409, { code: "sync_conflict", conflictingFields: [] }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const apiClient = makeFakeApiClient(createCase);

    const result = await replayQueued(apiClient, outbox);

    expect(result.sent).toBe(1);
    expect(result.conflicts).toBe(1);
    expect(result.remaining).toBe(2);
    expect(outbox.remove).toHaveBeenCalledExactlyOnceWith(1);
    expect(await outbox.listQueued()).toEqual([{ ...items[1], status: "rejected" }, items[2]]);
  });

  it("surfaces a removal failure after a successful create instead of treating it as a create error", async () => {
    const items = [
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001001"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001002")
    ];
    const outbox = makeFakeOutbox(items);
    vi.mocked(outbox.remove).mockRejectedValueOnce(new Error("synthetic quota failure"));
    const apiClient = makeFakeApiClient((env) => Promise.resolve(env));

    const failure = await replayQueued(apiClient, outbox).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(OutboxReplayStorageError);
    expect((failure as Error).message).toMatch(/could not be removed from offline storage/);
    // The server accepted the create, so the partial result counts it as sent.
    expect((failure as OutboxReplayStorageError).partial).toEqual({ sent: 1, alreadySent: 0, conflicts: 0 });

    // The create was not retried and the next item was not sent; the
    // undeleted item keeps its stable id for an idempotent later replay.
    expect(apiClient.createCase).toHaveBeenCalledTimes(1);
    expect(await outbox.count()).toBe(2);
    expect((await outbox.listQueued())[0].envelope.sync.stableId).toBe("00000000-0000-0000-0000-000000001001");
  });

  it("a 409 whose server record is this stable id is already on the server, not a conflict", async () => {
    const onServer = "00000000-0000-0000-0000-000000001101";
    const deleted = "00000000-0000-0000-0000-000000001102";
    const other = "00000000-0000-0000-0000-000000001103";
    const outbox = makeFakeOutbox([
      makeQueuedItem(1, onServer),
      makeQueuedItem(2, deleted),
      makeQueuedItem(3, other)
    ]);
    const deletedRecord = makeSyntheticEnvelope(deleted);
    deletedRecord.sync.deletedAt = "2026-06-02T10:00:00.000Z";
    const createCase = vi.fn()
      .mockRejectedValueOnce(conflictWith(makeSyntheticEnvelope(onServer)))
      // A deleted server copy is not this case on the server: the user must check.
      .mockRejectedValueOnce(conflictWith(deletedRecord))
      .mockRejectedValueOnce(conflictWith(makeSyntheticEnvelope("00000000-0000-0000-0000-000000001199")));
    const apiClient = makeFakeApiClient(createCase);

    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 0, alreadySent: 1, conflicts: 2, remaining: 2 });
    expect(outbox.remove).toHaveBeenCalledExactlyOnceWith(1);
    expect(await outbox.listQueued()).toMatchObject([{ id: 2, status: "rejected" }, { id: 3, status: "rejected" }]);
  });

  it.each([
    ["missing", undefined],
    ["false", false],
    ["an empty string", ""]
  ])("a 409 whose server deletedAt is %s is a conflict, not already on the server", async (_label, deletedAt) => {
    const stableId = "00000000-0000-0000-0000-000000001171";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
    const { deletedAt: _omitted, ...sync } = makeSyntheticEnvelope(stableId).sync;
    const serverRecord = { ...makeSyntheticEnvelope(stableId), sync: deletedAt === undefined ? sync : { ...sync, deletedAt } };
    const malformed = new ApiError(409, { code: "sync_conflict", stableId, conflictingFields: [], serverRecord });
    const apiClient = makeFakeApiClient(() => Promise.reject(malformed));

    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 0, alreadySent: 0, conflicts: 1, remaining: 1 });
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["a record with a different id", { ...makeSyntheticEnvelope("00000000-0000-0000-0000-000000001179").record }]
  ])("a 409 whose server record object is %s is a conflict, not already on the server", async (_label, record) => {
    const stableId = "00000000-0000-0000-0000-000000001175";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
    const { record: _omitted, ...envelope } = makeSyntheticEnvelope(stableId);
    const serverRecord = record === undefined ? envelope : { ...envelope, record };
    const malformed = new ApiError(409, { code: "sync_conflict", stableId, conflictingFields: [], serverRecord });
    const apiClient = makeFakeApiClient(() => Promise.reject(malformed));

    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 0, alreadySent: 0, conflicts: 1, remaining: 1 });
    expect(outbox.changeCreate).toHaveBeenCalledWith(1, "rejected");
  });

  it("a 409 whose body is truncated JSON is a retained conflict, through the real client", async () => {
    const stableId = "00000000-0000-0000-0000-000000001181";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response('{"code":"sync_conflict","serverRec', { status: 409 })));
    try {
      const client = createApiClient({
        baseUrl: "https://backend.synthetic.invalid",
        devAuthEnabled: false,
        authMode: "token",
        getSession: () => null
      });
      const failure = await client.createCase(makeSyntheticEnvelope(stableId)).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({ status: 409, body: null });

      expect(await replayQueued(client, outbox)).toEqual({ sent: 0, alreadySent: 0, conflicts: 1, remaining: 1 });
      expect(outbox.changeCreate).toHaveBeenCalledWith(1, "rejected");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe("a response whose body stream fails after its headers", () => {
    const failingBodyResponse = (status: number) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"code":"sync_'));
            controller.error(new TypeError("synthetic interrupted body"));
          }
        }),
        { status, headers: { "Content-Type": "application/json" } }
      );
    const syntheticClient = () =>
      createApiClient({
        baseUrl: "https://backend.synthetic.invalid",
        devAuthEnabled: false,
        authMode: "token",
        getSession: () => null
      });

    it.each([409, 500])("keeps its %s status", async (status) => {
      vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => failingBodyResponse(status)));
      try {
        const failure = await syntheticClient().createCase(makeSyntheticEnvelope("00000000-0000-0000-0000-000000001185")).catch((error: unknown) => error);
        expect(failure).toBeInstanceOf(ApiError);
        expect(failure).toMatchObject({ status, body: null });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("is a retained conflict for a replayed 409", async () => {
      const stableId = "00000000-0000-0000-0000-000000001186";
      const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
      vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => failingBodyResponse(409)));
      try {
        expect(await replayQueued(syntheticClient(), outbox)).toEqual({ sent: 0, alreadySent: 0, conflicts: 1, remaining: 1 });
        expect(outbox.changeCreate).toHaveBeenCalledWith(1, "rejected");
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("still rejects with the read failure for a 2xx", async () => {
      vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => failingBodyResponse(201)));
      try {
        const failure = await syntheticClient().createCase(makeSyntheticEnvelope("00000000-0000-0000-0000-000000001187")).catch((error: unknown) => error);
        expect(failure).not.toBeInstanceOf(ApiError);
        expect(failure).toBeInstanceOf(TypeError);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  it("a 409 for this stable id whose server copy differs from the queued one is a conflict", async () => {
    // A corrected second offline save of the same form reuses the stable id;
    // the server keeps the first copy and lists the fields that differ.
    const stableId = "00000000-0000-0000-0000-000000001151";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId), makeQueuedItem(2, stableId)]);
    const differing = new ApiError(409, {
      code: "sync_conflict",
      stableId,
      conflictingFields: ["providerName"],
      serverRecord: makeSyntheticEnvelope(stableId)
    });
    const createCase = vi.fn()
      .mockResolvedValueOnce(makeSyntheticEnvelope(stableId))
      .mockRejectedValueOnce(differing);
    const apiClient = makeFakeApiClient(createCase);

    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 1, alreadySent: 0, conflicts: 1, remaining: 1 });
  });

  it("a create accepted before a removal failure is reported once, then as already on the server", async () => {
    const stableId = "00000000-0000-0000-0000-000000001201";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
    vi.mocked(outbox.remove).mockRejectedValueOnce(new Error("synthetic quota failure"));
    const createCase = vi.fn()
      .mockResolvedValueOnce(makeSyntheticEnvelope(stableId))
      .mockRejectedValue(conflictWith(makeSyntheticEnvelope(stableId)));
    const apiClient = makeFakeApiClient(createCase);

    const failure = await replayQueued(apiClient, outbox).catch((error: unknown) => error);
    expect((failure as OutboxReplayStorageError).partial).toEqual({ sent: 1, alreadySent: 0, conflicts: 0 });
    // The retry is not a second send and never asks the user to re-enter.
    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 0, alreadySent: 1, conflicts: 0, remaining: 0 });
    expect(createCase).toHaveBeenCalledTimes(2);
  });

  it("keeps confirmed counts when the final queue count fails", async () => {
    const outbox = makeFakeOutbox([
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001301"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001302")
    ]);
    vi.mocked(outbox.count).mockRejectedValueOnce(new Error("synthetic count failure"));
    const createCase = vi.fn()
      .mockResolvedValueOnce(makeSyntheticEnvelope("00000000-0000-0000-0000-000000001301"))
      .mockRejectedValueOnce(new ApiError(409, { code: "sync_conflict", conflictingFields: [] }));
    const apiClient = makeFakeApiClient(createCase);

    const failure = await replayQueued(apiClient, outbox).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(OutboxReplayStorageError);
    expect((failure as OutboxReplayStorageError).partial).toEqual({ sent: 1, alreadySent: 0, conflicts: 1 });
    expect(outbox.remove).toHaveBeenCalledOnce();
    expect(outbox.changeCreate).toHaveBeenCalledWith(2, "rejected");
  });

  it("joins a replay already running for the same outbox scope", async () => {
    const outbox = makeFakeOutbox([makeQueuedItem(1, "00000000-0000-0000-0000-000000001401")]);
    let finish!: (envelope: CDLCaseSyncEnvelope) => void;
    const createCase = vi.fn().mockImplementationOnce(() => new Promise<CDLCaseSyncEnvelope>((resolve) => { finish = resolve; }));
    const apiClient = makeFakeApiClient(createCase);

    const first = replayQueued(apiClient, outbox);
    const second = replayQueued(apiClient, outbox);
    await vi.waitFor(() => expect(createCase).toHaveBeenCalledTimes(1));
    finish(makeSyntheticEnvelope("00000000-0000-0000-0000-000000001401"));

    expect(await first).toEqual({ sent: 1, alreadySent: 0, conflicts: 0, remaining: 0 });
    expect(await second).toEqual({ sent: 1, alreadySent: 0, conflicts: 0, remaining: 0 });
    expect(createCase).toHaveBeenCalledTimes(1);
    // Once settled, a later replay starts fresh.
    expect(await replayQueued(apiClient, outbox)).toEqual({ sent: 0, alreadySent: 0, conflicts: 0, remaining: 0 });
  });

  it("a fresh owner for the same scope replays after a replay whose owner expired mid-create", async () => {
    const stableId = "00000000-0000-0000-0000-000000001451";
    const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
    let finish!: (envelope: CDLCaseSyncEnvelope) => void;
    const staleClient = makeFakeApiClient(() => new Promise<CDLCaseSyncEnvelope>((resolve) => { finish = resolve; }));
    const freshClient = makeFakeApiClient((env) => Promise.resolve(env));
    let staleCurrent = true;

    const stale = replayQueued(staleClient, outbox, () => staleCurrent);
    await vi.waitFor(() => expect(staleClient.createCase).toHaveBeenCalledTimes(1));
    staleCurrent = false;
    const fresh = replayQueued(freshClient, outbox, () => true);
    // Only one network replay runs per scope: the fresh one waits.
    expect(freshClient.createCase).not.toHaveBeenCalled();
    finish(makeSyntheticEnvelope(stableId));

    expect(await stale).toEqual({ sent: 0, alreadySent: 0, conflicts: 0, remaining: 1 });
    expect(await fresh).toEqual({ sent: 1, alreadySent: 0, conflicts: 0, remaining: 0 });
    expect(freshClient.createCase).toHaveBeenCalledTimes(1);
    expect(await outbox.count()).toBe(0);
  });

  it("a create that never settles times out, keeps the item queued and frees the replay", async () => {
    vi.useFakeTimers();
    try {
      const stableId = "00000000-0000-0000-0000-000000001501";
      const outbox = makeFakeOutbox([makeQueuedItem(1, stableId)]);
      let createSignal: AbortSignal | undefined;
      const createCase = vi.fn()
        .mockImplementationOnce((_payload: CDLCaseSyncEnvelope, init?: { signal?: AbortSignal }) => {
          createSignal = init?.signal;
          return new Promise<CDLCaseSyncEnvelope>(() => undefined);
        })
        .mockImplementation((payload: CDLCaseSyncEnvelope) => Promise.resolve(payload));
      const apiClient = makeFakeApiClient(createCase);

      const stalled = replayQueued(apiClient, outbox);
      expect(replayQueued(apiClient, outbox)).toBe(stalled);
      await vi.advanceTimersByTimeAsync(OUTBOX_REPLAY_CREATE_TIMEOUT_MS);

      expect(await stalled).toEqual({ sent: 0, alreadySent: 0, conflicts: 0, remaining: 1, retryableFailure: true });
      expect(createSignal?.aborted).toBe(true);
      expect(outbox.remove).not.toHaveBeenCalled();

      // A later reconnect starts a new replay instead of joining the stalled one.
      const next = replayQueued(apiClient, outbox);
      expect(next).not.toBe(stalled);
      expect(await next).toEqual({ sent: 1, alreadySent: 0, conflicts: 0, remaining: 0 });
      expect(createCase).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops before the next storage step or create once the replay is no longer current", async () => {
    const outbox = makeFakeOutbox([
      makeQueuedItem(1, "00000000-0000-0000-0000-000000001601"),
      makeQueuedItem(2, "00000000-0000-0000-0000-000000001602")
    ]);
    let current = true;
    const createCase = vi.fn().mockImplementation(async (payload: CDLCaseSyncEnvelope) => {
      current = false;
      return payload;
    });
    const apiClient = makeFakeApiClient(createCase);

    expect(await replayQueued(apiClient, outbox, () => current)).toEqual({ sent: 0, alreadySent: 0, conflicts: 0, remaining: 2 });
    expect(createCase).toHaveBeenCalledTimes(1);
    expect(outbox.remove).not.toHaveBeenCalled();
    expect(outbox.count).not.toHaveBeenCalled();
  });

  it("returns zeros when queue is empty", async () => {
    const outbox = makeFakeOutbox([]);
    const apiClient = makeFakeApiClient((env) => Promise.resolve(env));

    const result = await replayQueued(apiClient, outbox);

    expect(result.sent).toBe(0);
    expect(result.conflicts).toBe(0);
    expect(result.remaining).toBe(0);
    expect(apiClient.createCase).not.toHaveBeenCalled();
  });
});

describe("replaySummary", () => {
  it("reports sends, cases already on the server and conflicts separately", () => {
    expect(replaySummary({ sent: 1, alreadySent: 0, conflicts: 0 })).toBe("1 queued case sent");
    expect(replaySummary({ sent: 2, alreadySent: 1, conflicts: 0 })).toBe("2 queued cases sent; 1 already on the server");
    expect(replaySummary({ sent: 0, alreadySent: 3, conflicts: 0 })).toBe("3 already on the server");
    expect(replaySummary({ sent: 0, alreadySent: 0, conflicts: 2 })).toBe("2 queued new cases need review");
    expect(replaySummary({ sent: 0, alreadySent: 0, conflicts: 0 })).toBe("");
  });
});
