import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncResolutionCommandServiceTests: XCTestCase {

    // MARK: - use-iphone applies local-wins path

    func testUseIPhoneCommandAppliesLocalWinsAndClearsPendingItem() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local.id.uuidString.lowercased(),
                choice: "use-iphone",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: "synthetic-user-1"
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        conflictClient.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeResolutionCommandDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: resolutionCommandEnvelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )

        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 1)
        XCTAssertEqual(summary.skipped, 0)
        XCTAssertEqual(summary.stale, 0)
        XCTAssertEqual(conflictClient.pushRequests.count, 1)
        XCTAssertEqual(conflictClient.pushRequests.first?.changes.first?.stableId, local.id)
        XCTAssertEqual(conflictClient.pushRequests.first?.changes.first?.baseSyncVersion, 5)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
        XCTAssertEqual(
            store.load().changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(commandClient.acknowledgedStableIds, [local.id.uuidString.lowercased()])
    }

    func testQueuedUseIPhoneCommandSurvivesReplayAndAcknowledgesAfterResolution() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let key = local.id.uuidString.lowercased()
        let store = makeResolutionCommandStateStore()
        var state = resolutionCommandConflictState(for: local)
        state.feedEpoch = "synthetic-old"
        try store.save(state)

        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse.requests = [
            WebCDLPendingReviewResolutionRequest(
                stableId: key, choice: "use-iphone", requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: "synthetic-user"
            )
        ]
        let client = ResolutionCommandFakeConflictClient()
        let restored = resolutionCommandEnvelope(
            for: makeResolutionCommandCase(id: 1, status: "at-CDL"), syncVersion: 2, baseSyncVersion: 1
        )
        let replay = WebCDLSyncPullResponse(
            serverTime: makeResolutionCommandDate(20), nextCursor: "synthetic-restored", hasMore: false,
            cases: [restored], tombstones: [], feedEpoch: "synthetic-restored"
        )
        client.pullResponses = [replay, replay, replay]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeResolutionCommandDate(21),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id, operation: .upsert, status: "updated", syncVersion: 3,
                    caseRecord: resolutionCommandEnvelope(for: local, syncVersion: 3, baseSyncVersion: 2),
                    tombstone: nil
                )
            ],
            conflicts: [], rejected: [], nextCursor: "synthetic-push", feedEpoch: "synthetic-restored"
        )
        let service = makeResolutionCommandService(commandClient: commandClient, conflictClient: client, store: store)

        let first = try await service.applyResolutionCommands(in: context)
        XCTAssertEqual(first.applied, 0)
        XCTAssertTrue(commandClient.acknowledgedStableIds.isEmpty)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertFalse(store.load().rebaselinePending)
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [local.id])

        let second = try await service.applyResolutionCommands(in: context)
        XCTAssertEqual(second.applied, 1)
        XCTAssertEqual(commandClient.acknowledgedStableIds, [key])
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict", nil, "synthetic-restored"])
        XCTAssertEqual(client.pullRequests.last?.stableIds, [local.id])
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 2)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
    }

    // MARK: - use-web applies server-wins path

    func testUseWebCommandAppliesServerWinsAndClearsPendingItem() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let server = makeResolutionCommandCase(id: 1, status: "completed")
        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local.id.uuidString.lowercased(),
                choice: "use-web",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: "synthetic-user-1"
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        conflictClient.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeResolutionCommandDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [resolutionCommandEnvelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]

        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 1)
        XCTAssertEqual(summary.skipped, 0)
        XCTAssertEqual(summary.stale, 0)
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.first?.status, "completed")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 5)
        XCTAssertEqual(commandClient.acknowledgedStableIds, [local.id.uuidString.lowercased()])
    }

    // MARK: - stale command (no matching pending item) acknowledged without action

    func testStaleCommandIsAcknowledgedWithoutApplyingResolution() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let store = makeResolutionCommandStateStore()
        // No pending items in the store
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-conflict",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))

        let staleId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!
        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: staleId.uuidString.lowercased(),
                choice: "use-iphone",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: nil
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 0)
        XCTAssertEqual(summary.skipped, 0)
        XCTAssertEqual(summary.stale, 1)
        XCTAssertTrue(conflictClient.pushRequests.isEmpty)
        XCTAssertTrue(conflictClient.pullRequests.isEmpty)
        XCTAssertEqual(commandClient.acknowledgedStableIds, [staleId.uuidString.lowercased()])
    }

    // MARK: - 404 fetch returns zero changes

    func testFetch404ReturnsZeroChangesAndDoesNotAcknowledge() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [])

        let conflictClient = ResolutionCommandFakeConflictClient()
        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 0)
        XCTAssertEqual(summary.skipped, 0)
        XCTAssertEqual(summary.stale, 0)
        XCTAssertTrue(conflictClient.pushRequests.isEmpty)
        XCTAssertTrue(conflictClient.pullRequests.isEmpty)
        XCTAssertTrue(commandClient.acknowledgedStableIds.isEmpty)
        // pending item untouched
        XCTAssertEqual(store.load().pendingItems.count, 1)
    }

    // MARK: - acknowledge called with exactly the processed ids

    func testAcknowledgeCalledWithExactlyProcessedIds() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local1 = makeResolutionCommandCase(id: 1, status: "rework")
        let local2 = makeResolutionCommandCase(id: 2, status: "at-CDL")
        context.insert(local1)
        context.insert(local2)
        try context.save()
        let store = makeResolutionCommandStateStore()
        var state = resolutionCommandConflictState(for: local1)
        state.pendingItems.append(WebCDLSyncPendingItem(
            stableId: local2.id,
            operation: .upsert,
            reason: "local_changes_pending",
            serverSyncVersion: 8,
            localBaseSyncVersion: 7,
            fieldNamesChanged: ["status"]
        ))
        state.changeLedger[local2.id.uuidString.lowercased()] = WebCDLSyncChangeLedgerEntry(
            stableId: local2.id,
            dirtySince: makeResolutionCommandDate(11),
            lastKnownLocalUpdatedAt: local2.updatedAt,
            lastKnownServerSyncVersion: 8,
            pendingOperation: .upsert,
            lastAttemptedAt: makeResolutionCommandDate(12),
            lastErrorReason: "local_changes_pending",
            conflictState: .conflicted
        )
        try store.save(state)

        let staleId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!
        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local1.id.uuidString.lowercased(),
                choice: "use-iphone",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: nil
            ),
            WebCDLPendingReviewResolutionRequest(
                stableId: local2.id.uuidString.lowercased(),
                choice: "leave-unresolved",
                requestedAt: "2026-01-01T00:00:01.000Z",
                requestedByUserId: nil
            ),
            WebCDLPendingReviewResolutionRequest(
                stableId: staleId.uuidString.lowercased(),
                choice: "use-iphone",
                requestedAt: "2026-01-01T00:00:02.000Z",
                requestedByUserId: nil
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        conflictClient.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeResolutionCommandDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local1.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: resolutionCommandEnvelope(for: local1, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )

        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 1)
        XCTAssertEqual(summary.skipped, 1)
        XCTAssertEqual(summary.stale, 1)

        let expectedIds = Set([
            local1.id.uuidString.lowercased(),
            local2.id.uuidString.lowercased(),
            staleId.uuidString.lowercased()
        ])
        XCTAssertEqual(Set(commandClient.acknowledgedStableIds), expectedIds)
        XCTAssertEqual(commandClient.acknowledgeCallCount, 1)
    }

    // MARK: - leave-unresolved is skipped (not applied) but acknowledged

    func testLeaveUnresolvedCommandIsSkippedButAcknowledged() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local.id.uuidString.lowercased(),
                choice: "leave-unresolved",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: nil
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        let summary = try await service.applyResolutionCommands(in: context)

        XCTAssertEqual(summary.applied, 0)
        XCTAssertEqual(summary.skipped, 1)
        XCTAssertEqual(summary.stale, 0)
        XCTAssertTrue(conflictClient.pushRequests.isEmpty)
        XCTAssertTrue(conflictClient.pullRequests.isEmpty)
        XCTAssertEqual(commandClient.acknowledgedStableIds, [local.id.uuidString.lowercased()])
        XCTAssertEqual(store.load().pendingItems.count, 1)
    }

    // MARK: - use-iphone effects match existing manual-resolve test assertions

    func testUseIPhoneCommandMatchesManualResolveEffects() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local.id.uuidString.lowercased(),
                choice: "use-iphone",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: nil
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        conflictClient.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeResolutionCommandDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: resolutionCommandEnvelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )

        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        _ = try await service.applyResolutionCommands(in: context)

        let savedState = store.load()
        // Same effects as the existing testUseIPhoneVersionPushesSingleCaseWithLatestServerVersionAndClearsConflict
        XCTAssertTrue(savedState.pendingItems.isEmpty)
        XCTAssertEqual(savedState.lastPullCursor, "before-conflict")
        XCTAssertEqual(savedState.perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
        XCTAssertEqual(
            savedState.changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(savedState.lastSyncSummary?.conflictsResolved, 1)
        XCTAssertEqual(savedState.lastSyncSummary?.resolvedUsingIPhone, 1)
        XCTAssertEqual(conflictClient.pushRequests.first?.changes.first?.stableId, local.id)
        XCTAssertEqual(conflictClient.pushRequests.first?.changes.first?.baseSyncVersion, 5)
        XCTAssertEqual(conflictClient.pushRequests.first?.changes.first?.caseRecord?.record.status, "rework")
    }

    // MARK: - use-web effects match existing manual-resolve test assertions

    func testUseWebCommandMatchesManualResolveEffects() async throws {
        let container = try makeResolutionCommandContainer()
        let context = ModelContext(container)
        let local = makeResolutionCommandCase(id: 1, status: "rework", notes: "Keep iPhone-only note.")
        context.insert(local)
        try context.save()
        let store = makeResolutionCommandStateStore()
        try store.save(resolutionCommandConflictState(for: local))

        let server = makeResolutionCommandCase(id: 1, status: "completed")
        let commandClient = ResolutionCommandFakeCommandClient()
        commandClient.fetchResponse = WebCDLPendingReviewResolutionRequestsResponse(requests: [
            WebCDLPendingReviewResolutionRequest(
                stableId: local.id.uuidString.lowercased(),
                choice: "use-web",
                requestedAt: "2026-01-01T00:00:00.000Z",
                requestedByUserId: nil
            )
        ])

        let conflictClient = ResolutionCommandFakeConflictClient()
        conflictClient.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeResolutionCommandDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [resolutionCommandEnvelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]

        let service = makeResolutionCommandService(
            commandClient: commandClient,
            conflictClient: conflictClient,
            store: store
        )

        _ = try await service.applyResolutionCommands(in: context)

        let savedState = store.load()
        // Same effects as the existing testUseWebVersionAppliesFreshPulledServerCaseAndClearsConflict
        XCTAssertTrue(savedState.pendingItems.isEmpty)
        XCTAssertEqual(savedState.lastPullCursor, "before-conflict")
        XCTAssertEqual(savedState.perCaseServerSyncVersion[local.id.uuidString.lowercased()], 5)
        XCTAssertEqual(
            savedState.changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(savedState.lastSyncSummary?.resolvedUsingWeb, 1)
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.first?.status, "completed")
        XCTAssertEqual(rows.first?.notes, "Keep iPhone-only note.")
    }
}

// MARK: - Fake clients

private final class ResolutionCommandFakeCommandClient: WebCDLResolutionCommandClienting {
    var fetchResponse: WebCDLPendingReviewResolutionRequestsResponse = WebCDLPendingReviewResolutionRequestsResponse(
        requests: []
    )
    var fetchCallCount = 0
    var acknowledgedStableIds: [String] = []
    var acknowledgeCallCount = 0

    func fetchPendingReviewResolutionRequests() async throws -> WebCDLPendingReviewResolutionRequestsResponse {
        fetchCallCount += 1
        return fetchResponse
    }

    func acknowledgePendingReviewResolutionRequests(stableIds: [String]) async throws {
        acknowledgeCallCount += 1
        acknowledgedStableIds.append(contentsOf: stableIds)
    }
}

private final class ResolutionCommandFakeConflictClient: WebCDLSyncClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeResolutionCommandDate(2),
        accepted: [],
        conflicts: [],
        rejected: [],
        nextCursor: nil
    )

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        pullRequests.append(request)
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return WebCDLSyncPullResponse(
            serverTime: makeResolutionCommandDate(1),
            nextCursor: request.sinceCursor,
            hasMore: false,
            cases: [],
            tombstones: []
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        pushRequests.append(request)
        return pushResponse
    }
}

// MARK: - Service factory

@MainActor
private func makeResolutionCommandService(
    commandClient: ResolutionCommandFakeCommandClient,
    conflictClient: ResolutionCommandFakeConflictClient,
    store: WebCDLSyncStateStore
) -> WebCDLSyncResolutionCommandService {
    WebCDLSyncResolutionCommandService(
        clientId: "synthetic-account",
        sourceDeviceId: "iphone-device-under-test",
        resolutionClient: commandClient,
        conflictResolutionClient: conflictClient,
        stateStore: store,
        now: { makeResolutionCommandDate(30) },
        canApplyConflictResolution: { true }
    )
}

// MARK: - Helpers

private func makeResolutionCommandContainer() throws -> ModelContainer {
    try ModelContainer(
        for: Patient.self,
        CaseRecord.self,
        TaskItem.self,
        CaseNote.self,
        Appointment.self,
        CDLCaseLog.self,
        LabWorkLog.self,
        DoctorContact.self,
        DoctorDailyReportLog.self,
        OperationalAsset.self,
        configurations: ModelConfiguration(isStoredInMemoryOnly: true)
    )
}

private func makeResolutionCommandStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncResolutionCommandServiceTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func resolutionCommandEnvelope(
    for row: CDLCaseLog,
    syncVersion: Int,
    baseSyncVersion: Int
) -> WebCDLCaseSyncEnvelope {
    WebCDLCaseSyncEnvelope(
        row: row,
        sourceDeviceId: "web",
        syncVersion: syncVersion,
        baseSyncVersion: baseSyncVersion,
        lastSyncedAt: makeResolutionCommandDate(10)
    )
}

private func makeResolutionCommandCase(
    id: Int,
    status: String,
    notes: String? = nil
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeResolutionCommandDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeResolutionCommandDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeResolutionCommandDate(5) : nil,
        notes: notes,
        label: "Synthetic label",
        digitalCase: true,
        deliveryMode: "pickup",
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeResolutionCommandDate(6),
        needsReview: false,
        attachments: ["local-photo.jpg"],
        createdAt: makeResolutionCommandDate(3),
        updatedAt: makeResolutionCommandDate(4)
    )
}

private func makeResolutionCommandDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}

private func resolutionCommandConflictState(for local: CDLCaseLog) -> WebCDLSyncState {
    let key = local.id.uuidString.lowercased()
    let original = makeResolutionCommandCase(id: 1, status: "at-CDL")
    let originalEnvelope = resolutionCommandEnvelope(for: original, syncVersion: 4, baseSyncVersion: 4)
    return WebCDLSyncState(
        lastPullCursor: "before-conflict",
        lastSuccessfulSyncAt: makeResolutionCommandDate(10),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: 4],
        perCaseLastSyncedAt: [key: makeResolutionCommandDate(10)],
        perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
        perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)],
        changeLedger: [
            key: WebCDLSyncChangeLedgerEntry(
                stableId: local.id,
                dirtySince: makeResolutionCommandDate(11),
                lastKnownLocalUpdatedAt: local.updatedAt,
                lastKnownServerSyncVersion: 5,
                pendingOperation: .upsert,
                lastAttemptedAt: makeResolutionCommandDate(12),
                lastErrorReason: "local_changes_pending",
                conflictState: .conflicted
            )
        ],
        pendingItems: [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "local_changes_pending",
                serverSyncVersion: 5,
                localBaseSyncVersion: 4,
                fieldNamesChanged: ["status"]
            )
        ]
    )
}
