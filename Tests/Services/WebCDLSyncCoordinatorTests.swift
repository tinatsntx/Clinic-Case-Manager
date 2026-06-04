import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncCoordinatorTests: XCTestCase {
    func testDisabledCoordinatorReturnsWithoutNetwork() async throws {
        let client = FakeWebCDLSyncClient()
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: false,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [makeSyntheticCase()])

        XCTAssertEqual(summary.status, .disabled)
        XCTAssertEqual(client.pullRequests.count, 0)
        XCTAssertEqual(client.pushRequests.count, 0)
        XCTAssertEqual(store.load(), .empty)
    }

    func testEnabledCoordinatorPullsPushesAndStoresSummary() async throws {
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: makeSyntheticCase(id: 1),
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeDate(15) }
        )

        let summary = try await coordinator.syncNow(localCases: [makeSyntheticCase(id: 1)])

        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(summary.pulledCases, 0)
        XCTAssertEqual(summary.pulledTombstones, 0)
        XCTAssertEqual(summary.localCasesScanned, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.unchangedLocalCasesNotSent, 0)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.lastCursor, "pull-cursor")
        XCTAssertEqual(client.pullRequests.first?.sinceCursor, nil)
        XCTAssertEqual(client.pushRequests.first?.baseCursor, "pull-cursor")
        XCTAssertEqual(client.pushRequests.first?.changes.first?.stableId.uuidString.lowercased(), "00000000-0000-0000-0000-000000000001")
        XCTAssertEqual(store.load().lastPullCursor, "pull-cursor")
        XCTAssertEqual(store.load().perCaseServerSyncVersion["00000000-0000-0000-0000-000000000001"], 4)
        XCTAssertEqual(store.load().perCaseLastSyncedAt["00000000-0000-0000-0000-000000000001"], makeDate(4))
        XCTAssertNotNil(store.load().perCaseProjectionFingerprint["00000000-0000-0000-0000-000000000001"])
        XCTAssertNotNil(store.load().perCaseLocalOnlyFingerprint["00000000-0000-0000-0000-000000000001"])
        XCTAssertNil(store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.dirtySince)
        XCTAssertNil(store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.pendingOperation)
        XCTAssertEqual(
            store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
    }

    func testSyncDropsOverlongToothFromOutboundPayloadWithoutMutatingLocalCase() async throws {
        let overlongTooth = String(repeating: "synthetic-tooth-value-", count: 3)
        let localRow = makeSyntheticCase(id: 1)
        localRow.tooth = "  \(overlongTooth)  "
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeDate(15) }
        )

        let summary = try await coordinator.syncNow(localCases: [localRow])
        let pushedRecord = try XCTUnwrap(client.pushRequests.first?.changes.first?.caseRecord?.record)

        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertNil(pushedRecord.tooth)
        XCTAssertEqual(localRow.tooth, "  \(overlongTooth)  ")
    }

    func testSyncAdvancesCursorPastAcceptedOwnPushEchoes() async throws {
        let pushedRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeDate(13),
                nextCursor: "after-own-push",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: pushedRow, sourceDeviceId: "iphone-device-id", syncVersion: 4, baseSyncVersion: 3)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: pushedRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: pushedRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [pushedRow])

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "pull-cursor"])
        XCTAssertEqual(summary.lastCursor, "after-own-push")
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(store.load().lastPullCursor, "after-own-push")
    }

    func testSyncDoesNotPushWhenInitialPullHasMorePages() async throws {
        let localRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "after-first-page",
            hasMore: true,
            cases: [],
            tombstones: []
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: localRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [localRow])

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertNil(summary.lastCursor)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testSyncKeepsCursorWhenFollowUpPullHasMorePages() async throws {
        let pushedRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeDate(13),
                nextCursor: "after-own-push-first-page",
                hasMore: true,
                cases: [WebCDLCaseSyncEnvelope(row: pushedRow, sourceDeviceId: "iphone-device-id", syncVersion: 4, baseSyncVersion: 3)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: pushedRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: pushedRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [pushedRow])

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "pull-cursor"])
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertNil(summary.lastCursor)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testSyncKeepsCursorWhenFollowUpPullFindsServerChanges() async throws {
        let pushedRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeDate(13),
                nextCursor: "after-server-change",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: makeSyntheticCase(id: 2), sourceDeviceId: "server", syncVersion: 1, baseSyncVersion: 0)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: pushedRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: pushedRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [pushedRow])

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "pull-cursor"])
        XCTAssertNil(summary.lastCursor)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testSyncKeepsCursorWhenSameCaseFollowUpHasNewerVersion() async throws {
        let pushedRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeDate(13),
                nextCursor: "after-newer-same-case",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: pushedRow, sourceDeviceId: "web", syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: pushedRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: pushedRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [pushedRow])

        XCTAssertNil(summary.lastCursor)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testSyncAdvancesCursorOnlyWhenNoPulledChangesArePendingApply() async throws {
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "pull-cursor",
            hasMore: false,
            cases: [],
            tombstones: []
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [])

        XCTAssertEqual(summary.lastCursor, "pull-cursor")
        XCTAssertEqual(store.load().lastPullCursor, "pull-cursor")
    }

    func testSyncAdvancesCursorWhenPulledChangesAreAlreadyAppliedNoops() async throws {
        let localRow = makeSyntheticCase(id: 1)
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "pull-cursor",
            hasMore: false,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: localRow,
                    sourceDeviceId: "web",
                    syncVersion: 4,
                    baseSyncVersion: 3
                )
            ],
            tombstones: []
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localRow.id.uuidString.lowercased(): 4],
            perCaseLastSyncedAt: [localRow.id.uuidString.lowercased(): localRow.updatedAt],
            perCaseProjectionFingerprint: [
                localRow.id.uuidString.lowercased(): WebCDLSyncProjection.fingerprint(
                    for: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-local-client-id",
                        syncVersion: 4,
                        baseSyncVersion: 4
                    ).record
                )
            ]
        ))
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [localRow])

        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.localCasesScanned, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(summary.unchangedLocalCasesNotSent, 1)
        XCTAssertEqual(summary.lastCursor, "pull-cursor")
        XCTAssertEqual(client.pushRequests.first?.changes.count, 0)
        XCTAssertEqual(store.load().lastPullCursor, "pull-cursor")
    }

    func testSyncDoesNotAdvanceCursorForTrackedAbsentTombstonePendingCleanup() async throws {
        let deletedId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "pull-cursor",
            hasMore: false,
            cases: [],
            tombstones: [
                WebCDLSyncTombstone(
                    stableId: deletedId,
                    syncVersion: 7,
                    updatedAt: makeDate(7),
                    deletedAt: makeDate(7)
                )
            ]
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(6),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [deletedId.uuidString.lowercased(): 6],
            perCaseLastSyncedAt: [deletedId.uuidString.lowercased(): makeDate(6)]
        ))
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [])

        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertNil(summary.lastCursor)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testSyncDoesNotAdvanceCursorWhenPushConflictsRemain() async throws {
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "pull-cursor",
            hasMore: false,
            cases: [],
            tombstones: []
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [],
            conflicts: [
                WebCDLSyncConflict(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                    operation: .upsert,
                    reason: "backend_newer",
                    serverSyncVersion: 4,
                    clientBaseSyncVersion: 3,
                    conflictingFields: ["status"],
                    serverRecord: WebCDLCaseSyncEnvelope(
                        row: makeSyntheticCase(id: 1),
                        sourceDeviceId: "server",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    ),
                    attemptedRecord: nil
                )
            ],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(localCases: [makeSyntheticCase(id: 1)])

        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertNil(summary.lastCursor)
        XCTAssertNil(store.load().lastPullCursor)
        XCTAssertEqual(store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.pendingOperation, .upsert)
        XCTAssertEqual(store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.lastErrorReason, "backend_newer")
        XCTAssertEqual(store.load().changeLedger["00000000-0000-0000-0000-000000000001"]?.conflictState, .conflicted)
    }

    func testCoordinatorSkipsAlreadySyncedRowsBeforeApplyingBatchLimit() async throws {
        let client = FakeWebCDLSyncClient()
        let syncedRow = makeSyntheticCase(id: 1)
        let changedRow = makeSyntheticCase(id: 2)
        let queuedRow = makeSyntheticCase(id: 3)
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [
                syncedRow.id.uuidString.lowercased(): 4,
                changedRow.id.uuidString.lowercased(): 5
            ],
            perCaseLastSyncedAt: [
                syncedRow.id.uuidString.lowercased(): syncedRow.updatedAt,
                changedRow.id.uuidString.lowercased(): makeDate(3)
            ],
            perCaseProjectionFingerprint: [
                syncedRow.id.uuidString.lowercased(): WebCDLSyncProjection.fingerprint(
                    for: WebCDLCaseSyncEnvelope(
                        row: syncedRow,
                        sourceDeviceId: "iphone-local-client-id",
                        syncVersion: 4,
                        baseSyncVersion: 4
                    ).record
                )
            ]
        )
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            maxPushChangesPerRequest: 2
        )

        let changes = coordinator.makePushChanges(
            localCases: [syncedRow, changedRow, queuedRow],
            state: state
        )

        XCTAssertEqual(changes.map { $0.stableId.uuidString.lowercased() }, [
            "00000000-0000-0000-0000-000000000002",
            "00000000-0000-0000-0000-000000000003"
        ])
        XCTAssertEqual(changes.first?.baseSyncVersion, 5)
        XCTAssertEqual(changes.last?.baseSyncVersion, 0)
    }

    func testCoordinatorRequiresCompleteLocalSnapshotBeforeArchivingMissingRows() async throws {
        let deletedId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [deletedId.uuidString.lowercased(): 6],
            perCaseLastSyncedAt: [deletedId.uuidString.lowercased(): makeDate(7)]
        )
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: FakeWebCDLSyncClient()
        )

        let incompleteChanges = coordinator.makePushChanges(localCases: [], state: state)
        let completeSnapshotChanges = coordinator.makePushChanges(
            localCases: [],
            state: state,
            localCasesAreCompleteSnapshot: true
        )

        XCTAssertTrue(incompleteChanges.isEmpty)
        XCTAssertEqual(completeSnapshotChanges.count, 1)
        XCTAssertEqual(completeSnapshotChanges.first?.stableId, deletedId)
        XCTAssertEqual(completeSnapshotChanges.first?.operation, .archive)
        XCTAssertEqual(completeSnapshotChanges.first?.baseSyncVersion, 6)
        XCTAssertEqual(completeSnapshotChanges.first?.clientUpdatedAt, makeDate(7))
        XCTAssertNil(completeSnapshotChanges.first?.caseRecord)
    }

    func testTrackedPendingSyncPushesOnlyDueLedgerRetryWithoutFullSnapshotArchive() async throws {
        let retryRow = makeSyntheticCase(id: 1)
        let unsentFreshRow = makeSyntheticCase(id: 2)
        let missingId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let retryKey = retryRow.id.uuidString.lowercased()
        let freshKey = unsentFreshRow.id.uuidString.lowercased()
        let missingKey = missingId.uuidString.lowercased()
        let store = makeStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [retryKey: 4, missingKey: 6],
            perCaseLastSyncedAt: [missingKey: makeDate(7)],
            changeLedger: [
                retryKey: WebCDLSyncChangeLedgerEntry(
                    stableId: retryRow.id,
                    dirtySince: makeDate(9),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeDate(10),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                ),
                freshKey: WebCDLSyncChangeLedgerEntry(
                    stableId: unsentFreshRow.id,
                    dirtySince: makeDate(9),
                    pendingOperation: .upsert
                )
            ]
        ))
        let client = FakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeDate(12),
                nextCursor: "tracked-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeDate(13),
                nextCursor: "tracked-after-push",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: retryRow, sourceDeviceId: "iphone-device-id", syncVersion: 7, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: retryRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 7,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: retryRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 7,
                        baseSyncVersion: 4
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeDate(15) }
        )

        let summary = try await coordinator.syncTrackedPendingChanges(localCasesByStableId: [
            retryKey: retryRow
        ])

        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [retryRow.id])
        let pushedStableIds = client.pushRequests.first?.changes.map(\.stableId) ?? []
        XCTAssertFalse(pushedStableIds.contains(missingId))
        XCTAssertEqual(store.load().changeLedger[freshKey]?.pendingOperation, .upsert)
        XCTAssertNil(store.load().changeLedger[retryKey]?.pendingOperation)
    }

    func testTrackedPendingSyncDefersPushWhenServerWorkAppears() async throws {
        let retryRow = makeSyntheticCase(id: 1)
        let retryKey = retryRow.id.uuidString.lowercased()
        let store = makeStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before",
            lastSuccessfulSyncAt: makeDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [retryKey: 4],
            changeLedger: [
                retryKey: WebCDLSyncChangeLedgerEntry(
                    stableId: retryRow.id,
                    dirtySince: makeDate(9),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeDate(10),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                )
            ]
        ))
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "server-work",
            hasMore: false,
            cases: [WebCDLCaseSyncEnvelope(row: makeSyntheticCase(id: 2), sourceDeviceId: "web", syncVersion: 3, baseSyncVersion: 2)],
            tombstones: []
        )
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makeDate(15) }
        )

        let summary = try await coordinator.syncTrackedPendingChanges(localCasesByStableId: [
            retryKey: retryRow
        ])

        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.pendingSummary.pulledChangesNeedingApply, 1)
        XCTAssertEqual(store.load().pendingItems.first?.reason, "server_change_before_background_upload")
        XCTAssertEqual(store.load().lastPullCursor, "before")
    }

    func testAcceptedArchiveClearsLocalSidecarState() async throws {
        let deletedId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "pull-cursor",
            hasMore: false,
            cases: [],
            tombstones: []
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeDate(14),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: deletedId,
                    operation: .archive,
                    status: "archived",
                    syncVersion: 7,
                    caseRecord: nil,
                    tombstone: WebCDLSyncTombstone(
                        stableId: deletedId,
                        syncVersion: 7,
                        updatedAt: makeDate(14),
                        deletedAt: makeDate(14)
                    )
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeStateStore()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [deletedId.uuidString.lowercased(): 6],
            perCaseLastSyncedAt: [deletedId.uuidString.lowercased(): makeDate(7)],
            perCaseProjectionFingerprint: [deletedId.uuidString.lowercased(): "old-fingerprint"],
            perCaseLocalOnlyFingerprint: [deletedId.uuidString.lowercased(): "old-local-only-fingerprint"]
        )
        try store.save(state)
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await coordinator.syncNow(
            localCases: [],
            localCasesAreCompleteSnapshot: true
        )

        XCTAssertEqual(summary.accepted, 1)
        XCTAssertTrue(store.load().perCaseServerSyncVersion.isEmpty)
        XCTAssertTrue(store.load().perCaseLastSyncedAt.isEmpty)
        XCTAssertTrue(store.load().perCaseProjectionFingerprint.isEmpty)
        XCTAssertTrue(store.load().perCaseLocalOnlyFingerprint.isEmpty)
    }

    func testCoordinatorSkipsRowsThatCannotSatisfyBackendContract() async throws {
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: FakeWebCDLSyncClient()
        )
        let valid = makeSyntheticCase(id: 1)
        let invalid = makeSyntheticCase(id: 2, patientId: "UNKNOWN")

        let changes = coordinator.makePushChanges(localCases: [invalid, valid], state: .empty)

        XCTAssertEqual(changes.map { $0.stableId }, [valid.id])
    }

    func testCoordinatorCanonicalizesLegacyCaseValuesBeforePushing() async throws {
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: FakeWebCDLSyncClient()
        )
        let legacy = makeSyntheticCase(
            id: 1,
            patientId: " SYNTHETIC, S0001 ",
            direction: " outgoing ",
            status: "AT CDL",
            priority: "Routine"
        )

        let change = try XCTUnwrap(coordinator.makePushChanges(localCases: [legacy], state: .empty).first)

        XCTAssertEqual(change.caseRecord?.record.direction, "Outgoing")
        XCTAssertEqual(change.caseRecord?.record.status, "at-CDL")
        XCTAssertEqual(change.caseRecord?.record.patientIdentifier, "SYNTHETIC, S0001")
        XCTAssertEqual(change.caseRecord?.record.priority, "routine")
    }

    func testCoordinatorStillSkipsUnsupportedLocalContractValues() async throws {
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: FakeWebCDLSyncClient()
        )
        let unsupported = makeSyntheticCase(id: 1, status: "received")

        let changes = coordinator.makePushChanges(localCases: [unsupported], state: .empty)

        XCTAssertTrue(changes.isEmpty)
    }

    func testPreviewPullsAndPreparesLocalChangesWithoutPush() async throws {
        let client = FakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makeDate(12),
            nextCursor: "preview-cursor",
            hasMore: false,
            cases: [],
            tombstones: []
        )
        let store = makeStateStore()
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makeDate(16) }
        )

        let summary = try await coordinator.previewSync(localCases: [makeSyntheticCase()])

        XCTAssertEqual(summary.status, .previewed)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.localCasesScanned, 1)
        XCTAssertEqual(summary.unchangedLocalCasesNotSent, 0)
        XCTAssertEqual(client.pullRequests.count, 1)
        XCTAssertEqual(client.pushRequests.count, 0)
        XCTAssertNil(summary.lastCursor)
        XCTAssertNil(store.load().lastPullCursor)
    }

    func testProjectionUsesStateVersionAndExcludesLocalOnlyFields() throws {
        let row = makeSyntheticCase(
            notes: "Synthetic note that must not sync.",
            rxInstructionsRaw: "Synthetic raw OCR that must not sync.",
            chartingNotesRaw: "Synthetic charting text that must not sync.",
            attachments: ["synthetic-photo.jpg"],
            handoffNote: "Synthetic handoff note that must not sync.",
            handoffProofAttachments: ["synthetic-proof.jpg"]
        )
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeDate(9),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [row.id.uuidString.lowercased(): 7],
            perCaseLastSyncedAt: [row.id.uuidString.lowercased(): makeDate(6)]
        )
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: FakeWebCDLSyncClient()
        )

        let change = try XCTUnwrap(coordinator.makePushChanges(localCases: [row], state: state).first)
        let data = try WebCDLSyncCoding.makeEncoder().encode(change)
        let json = String(data: data, encoding: .utf8) ?? ""

        XCTAssertEqual(change.baseSyncVersion, 7)
        XCTAssertEqual(change.caseRecord?.sync.sourceDeviceId, "iphone-device-id")
        XCTAssertEqual(change.caseRecord?.sync.lastSyncedAt, makeDate(6))
        XCTAssertTrue(json.contains("\"completedAt\":null"))
        XCTAssertTrue(json.contains("\"receivedFromCdlAt\":null"))
        XCTAssertTrue(json.contains("\"deletedAt\":null"))
        XCTAssertTrue(json.contains("\"updatedByUserId\":null"))
        XCTAssertTrue(json.contains("\"conflict\":null"))
        XCTAssertFalse(json.contains("attachments"))
        XCTAssertFalse(json.contains("synthetic-photo.jpg"))
        XCTAssertFalse(json.contains("notes"))
        XCTAssertFalse(json.contains("rxInstructionsRaw"))
        XCTAssertFalse(json.contains("chartingNotesRaw"))
        XCTAssertFalse(json.contains("handoffNote"))
        XCTAssertFalse(json.contains("synthetic-proof.jpg"))
    }

    private func makeStateStore() -> WebCDLSyncStateStore {
        let suiteName = "WebCDLSyncCoordinatorTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName) ?? .standard
        defaults.removePersistentDomain(forName: suiteName)
        return WebCDLSyncStateStore(defaults: defaults, key: "state")
    }
}

private final class FakeWebCDLSyncClient: WebCDLSyncClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pullResponse = WebCDLSyncPullResponse(
        serverTime: makeDate(1),
        nextCursor: nil,
        hasMore: false,
        cases: [],
        tombstones: []
    )
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeDate(2),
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
        return pullResponse
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        pushRequests.append(request)
        return pushResponse
    }
}

private func makeSyntheticCase(
    id: Int = 1,
    patientId: String = "SYNTHETIC, S0001",
    direction: String = "Outgoing",
    status: String = "at-CDL",
    priority: String = "routine",
    notes: String? = nil,
    rxInstructionsRaw: String? = nil,
    chartingNotesRaw: String? = nil,
    attachments: [String]? = nil,
    handoffNote: String? = nil,
    handoffProofAttachments: [String]? = nil
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeDate(1),
        direction: direction,
        status: status,
        provider: "Synthetic Provider",
        patientId: patientId,
        caseType: "Crown",
        priority: priority,
        sentToCdlAt: makeDate(2),
        receivedFromCdlAt: nil,
        completedAt: nil,
        notes: notes,
        labName: nil,
        docCaseId: "SYN-\(id)",
        product: "Synthetic Product",
        tooth: "12",
        shade: "A1",
        requestedReturnDate: makeDate(3),
        rxInstructionsRaw: rxInstructionsRaw,
        chartingNotesRaw: chartingNotesRaw,
        attachments: attachments,
        handoffNote: handoffNote,
        handoffProofAttachments: handoffProofAttachments,
        createdAt: makeDate(0),
        updatedAt: makeDate(4)
    )
}

private func makeDate(_ hour: Int) -> Date {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
    return calendar.date(from: DateComponents(year: 2026, month: 5, day: 29, hour: hour)) ?? Date()
}
