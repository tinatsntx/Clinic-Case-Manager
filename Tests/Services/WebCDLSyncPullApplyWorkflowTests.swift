import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncPullApplyWorkflowTests: XCTestCase {
    func testDisabledWorkflowReturnsWithoutNetworkOrLocalMutation() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let client = PullApplyFakeWebCDLSyncClient()
        let store = makePullApplyStateStore()
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: false,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(summary.status, .disabled)
        XCTAssertTrue(client.pullRequests.isEmpty)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertEqual(store.load(), .empty)
    }

    func testWorkflowAppliesPulledInsertAndAdvancesCursor() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: makePullApplyCase(id: 1, status: "intake"),
                    sourceDeviceId: "web",
                    syncVersion: 1,
                    baseSyncVersion: 0
                )
            ],
            tombstones: []
        )
        let store = makePullApplyStateStore()
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(client.pullRequests.first?.sinceCursor, nil)
        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.lastCursor, "after-pull")
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.patientId, "SYNTHETIC, S0001")
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertEqual(store.load().lastSyncSummary, summary)
        XCTAssertEqual(store.load().lastSuccessfulSyncAt, makePullApplyDate(21))
    }

    func testWorkflowDrainsSafePullPagesAndAdvancesToFinalCursor() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makePullApplyDate(20),
                nextCursor: "after-first-page",
                hasMore: true,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: makePullApplyCase(id: 1, status: "intake"),
                        sourceDeviceId: "web",
                        syncVersion: 1,
                        baseSyncVersion: 0
                    )
                ],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makePullApplyDate(22),
                nextCursor: "after-second-page",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: makePullApplyCase(id: 2, status: "at-CDL"),
                        sourceDeviceId: "web",
                        syncVersion: 2,
                        baseSyncVersion: 0
                    )
                ],
                tombstones: []
            )
        ]
        let store = makePullApplyStateStore()
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "after-first-page"])
        XCTAssertEqual(summary.pulledCases, 2)
        XCTAssertEqual(summary.accepted, 2)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.pendingSummary.additionalPullPages, 0)
        XCTAssertEqual(summary.lastCursor, "after-second-page")
        XCTAssertEqual(rows.map(\.patientId).sorted(), ["SYNTHETIC, S0001", "SYNTHETIC, S0002"])
        XCTAssertEqual(store.load().lastPullCursor, "after-second-page")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testWorkflowReportsPendingWhenPullPageLimitReached() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-first-page",
            hasMore: true,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: makePullApplyCase(id: 1, status: "intake"),
                    sourceDeviceId: "web",
                    syncVersion: 1,
                    baseSyncVersion: 0
                )
            ],
            tombstones: []
        )
        let store = makePullApplyStateStore()
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) },
            maxPullPagesPerRun: 1
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.pendingSummary.additionalPullPages, 1)
        XCTAssertEqual(summary.lastCursor, "after-first-page")
        XCTAssertEqual(store.load().lastPullCursor, "after-first-page")
        XCTAssertEqual(store.load().pendingItems, [.additionalPullPage()])
    }

    func testWorkflowReportsPendingWhenBackendHasMoreWithoutContinuationCursor() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: nil,
            hasMore: true,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: makePullApplyCase(id: 1, status: "intake"),
                    sourceDeviceId: "web",
                    syncVersion: 1,
                    baseSyncVersion: 0
                )
            ],
            tombstones: []
        )
        let store = makePullApplyStateStore()
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.pendingSummary.additionalPullPages, 1)
        XCTAssertNil(summary.lastCursor)
        XCTAssertEqual(store.load().pendingItems, [.additionalPullPage()])
    }

    func testWorkflowAppliesPulledUpdateAndPreservesLocalOnlyFields() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let existing = makePullApplyCase(id: 1, status: "at-CDL", notes: "Local-only note.")
        context.insert(existing)
        try context.save()
        let store = makePullApplyStateStore()
        try store.save(trackedPullApplyState(for: existing, syncVersion: 3, cursor: "before-pull"))
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: makePullApplyCase(id: 1, status: "completed"),
                    sourceDeviceId: "web",
                    syncVersion: 4,
                    baseSyncVersion: 3
                )
            ],
            tombstones: []
        )
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.status, "completed")
        XCTAssertEqual(rows.first?.notes, "Local-only note.")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[existing.id.uuidString.lowercased()], 4)
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
    }

    func testWorkflowPreservesStoredCursorWhenBackendOmitsNextCursor() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let store = makePullApplyStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makePullApplyDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: nil,
            hasMore: false,
            cases: [],
            tombstones: []
        )
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(client.pullRequests.first?.sinceCursor, "before-pull")
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.lastCursor, "before-pull")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().lastSyncSummary?.lastCursor, "before-pull")
    }

    func testWorkflowAppliesTrackedMissingTombstoneAndAdvancesCursor() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let deletedId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let store = makePullApplyStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makePullApplyDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [deletedId.uuidString.lowercased(): 6],
            perCaseLastSyncedAt: [deletedId.uuidString.lowercased(): makePullApplyDate(6)],
            perCaseProjectionFingerprint: [deletedId.uuidString.lowercased(): "old-fingerprint"]
        ))
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [],
            tombstones: [
                WebCDLSyncTombstone(
                    stableId: deletedId,
                    syncVersion: 7,
                    updatedAt: makePullApplyDate(7),
                    deletedAt: makePullApplyDate(7)
                )
            ]
        )
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.lastCursor, "after-pull")
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertNil(store.load().perCaseServerSyncVersion[deletedId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLastSyncedAt[deletedId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[deletedId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLocalOnlyFingerprint[deletedId.uuidString.lowercased()])
    }

    func testWorkflowKeepsCursorWhenLocalEditAppearsBeforeApply() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let existing = makePullApplyCase(id: 1, status: "at-CDL")
        context.insert(existing)
        try context.save()
        let store = makePullApplyStateStore()
        try store.save(trackedPullApplyState(for: existing, syncVersion: 3, cursor: "before-pull"))
        existing.status = "rework"
        try context.save()
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [
                WebCDLCaseSyncEnvelope(
                    row: makePullApplyCase(id: 1, status: "completed"),
                    sourceDeviceId: "web",
                    syncVersion: 4,
                    baseSyncVersion: 3
                )
            ],
            tombstones: []
        )
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(summary.accepted, 0)
        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(rows.first?.status, "rework")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[existing.id.uuidString.lowercased()], 3)
    }

    func testWorkflowReportsPendingArchiveReasonWhenLocalOnlyDataBlocksTombstone() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let existing = makePullApplyCase(id: 9, status: "at-CDL", notes: "iPhone-only note")
        context.insert(existing)
        try context.save()
        let store = makePullApplyStateStore()
        try store.save(trackedPullApplyState(for: existing, syncVersion: 6, cursor: "before-pull"))
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResponse = WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [],
            tombstones: [
                WebCDLSyncTombstone(
                    stableId: existing.id,
                    syncVersion: 7,
                    updatedAt: makePullApplyDate(7),
                    deletedAt: makePullApplyDate(7)
                )
            ]
        )
        let workflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makePullApplyDate(21) }
        )

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.pendingSummary.skippedArchives, 1)
        XCTAssertEqual(summary.pendingSummary.issueCount, 1)
        XCTAssertEqual(summary.rejected, 1)
        XCTAssertEqual(summary.lastCursor, "before-pull")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().pendingItems, [
            WebCDLSyncPendingItem(
                stableId: existing.id,
                operation: .archive,
                reason: "server_archive_waiting_for_local_review",
                serverSyncVersion: 7,
                localBaseSyncVersion: nil
            )
        ])
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [existing.id])
    }

    func testCursorResetReplaysUntargetedAndKeepsPendingWork() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let row = makePullApplyCase(id: 101)
        let key = row.id.uuidString.lowercased()
        let item = WebCDLSyncPendingItem(
            stableId: row.id, operation: .upsert, reason: "local_changes_pending",
            serverSyncVersion: nil, localBaseSyncVersion: nil
        )
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-expired"
        state.pendingItems = [item]
        state.changeLedger[key] = WebCDLSyncChangeLedgerEntry(stableId: row.id, pendingOperation: .upsert)
        let store = makePullApplyStateStore()
        try store.save(state)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResults = [.failure(.cursorReset), .success(recoveryPage(cursor: "synthetic-full"))]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        _ = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["synthetic-expired", nil])
        XCTAssertTrue(client.pullRequests.allSatisfy { $0.stableIds == nil })
        XCTAssertEqual(store.load().pendingItems, [item])
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
        XCTAssertEqual(store.load().changeLedger, state.changeLedger)
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-full")
        XCTAssertFalse(store.load().rebaselinePending)
        XCTAssertFalse(store.load().cursorResetAttempted)
    }

    func testRepeatedCursorResetStopsAcrossRunsUntilFullPullSucceeds() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let store = makePullApplyStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-expired"
        try store.save(state)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResults = Array(repeating: .failure(.cursorReset), count: 3)
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        for expectedRequestCount in [2, 3] {
            do {
                _ = try await workflow.applyPulledChanges(in: context)
                XCTFail("Expected cursor recovery to stop")
            } catch let error as WebCDLSyncError {
                XCTAssertEqual(error, .cursorReset)
            }
            XCTAssertEqual(client.pullRequests.count, expectedRequestCount)
            XCTAssertNil(store.load().lastPullCursor)
            XCTAssertTrue(store.load().cursorResetAttempted)
        }
        client.pullResults = [.success(recoveryPage(cursor: "synthetic-full"))]
        _ = try await workflow.applyPulledChanges(in: context)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["synthetic-expired", nil, nil, nil])
        XCTAssertFalse(store.load().cursorResetAttempted)
    }

    func testReplayNetworkFailureKeepsSavedCursorCleared() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let store = makePullApplyStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-expired"
        try store.save(state)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResults = [.failure(.cursorReset), .failure(.networkUnavailable)]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        do {
            _ = try await workflow.applyPulledChanges(in: context)
            XCTFail("Expected full pull to fail")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .networkUnavailable)
        }

        XCTAssertNil(store.load().lastPullCursor)
        XCTAssertTrue(store.load().rebaselinePending)
        XCTAssertTrue(store.load().cursorResetAttempted)
    }

    func testChangedEpochAndFirstSightWithSavedCursorRequireFullPull() async throws {
        for oldEpoch in [nil, "synthetic-old"] as [String?] {
            let container = try makePullApplyContainer()
            let context = ModelContext(container)
            let store = makePullApplyStateStore()
            var state = WebCDLSyncState.empty
            state.lastPullCursor = "synthetic-saved"
            state.feedEpoch = oldEpoch
            try store.save(state)
            let client = PullApplyFakeWebCDLSyncClient()
            client.pullResults = [
                .success(recoveryPage(cursor: "synthetic-ignored", epoch: "synthetic-new")),
                .success(recoveryPage(cursor: "synthetic-full", epoch: "synthetic-new"))
            ]
            let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

            _ = try await workflow.applyPulledChanges(in: context)

            XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["synthetic-saved", nil])
            XCTAssertEqual(store.load().lastPullCursor, "synthetic-full")
            XCTAssertEqual(store.load().feedEpoch, "synthetic-new")
            XCTAssertFalse(store.load().rebaselinePending)
        }
    }

    func testFirstEpochWithoutCursorConfirmsOnlyAfterFinalSafePage() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let store = makePullApplyStateStore()
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResults = [
            .success(recoveryPage(cursor: "synthetic-page-two", epoch: "synthetic-first", hasMore: true)),
            .success(recoveryPage(cursor: "synthetic-full", epoch: "synthetic-first"))
        ]
        let workflow = WebCDLSyncPullApplyWorkflow(
            clientId: "synthetic", client: client, stateStore: store, maxPullPagesPerRun: 1
        )

        _ = try await workflow.applyPulledChanges(in: context)
        XCTAssertNil(store.load().feedEpoch)
        XCTAssertNil(store.load().lastPullCursor)
        XCTAssertTrue(store.load().rebaselinePending)

        _ = try await workflow.applyPulledChanges(in: context)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "synthetic-page-two"])
        XCTAssertEqual(store.load().feedEpoch, "synthetic-first")
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-full")
        XCTAssertFalse(store.load().rebaselinePending)
    }

    func testReplayFinishesAcrossPagesWithRestoredVersionHeldForReview() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let row = makePullApplyCase(id: 102)
        context.insert(row)
        try context.save()
        let store = makePullApplyStateStore()
        var state = trackedPullApplyState(for: row, syncVersion: 6, cursor: "synthetic-old-cursor")
        state.feedEpoch = "synthetic-old"
        try store.save(state)
        row.status = "completed"
        try context.save()
        let client = PullApplyFakeWebCDLSyncClient()
        var unsafe = recoveryPage(cursor: "synthetic-next", epoch: "synthetic-new", hasMore: true)
        unsafe.cases = [WebCDLCaseSyncEnvelope(
            row: makePullApplyCase(id: 102, status: "intake"),
            sourceDeviceId: nil,
            syncVersion: 2,
            baseSyncVersion: 1
        )]
        client.pullResults = [
            .success(recoveryPage(cursor: "synthetic-ignore", epoch: "synthetic-new")),
            .success(unsafe),
            .success(recoveryPage(cursor: "synthetic-full", epoch: "synthetic-new"))
        ]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["synthetic-old-cursor", nil, "synthetic-next"])
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-full")
        XCTAssertEqual(store.load().feedEpoch, "synthetic-new")
        XCTAssertFalse(store.load().rebaselinePending)
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [row.id])
        XCTAssertEqual(store.load().pendingItems.first?.reason, "server_restored")
        XCTAssertEqual(store.load().perCaseServerSyncVersion, state.perCaseServerSyncVersion)
        XCTAssertEqual(row.status, "completed")
    }

    func testReplayAppliesLowerServerVersionAndPreservesPhoneOnlyEdits() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let row = makePullApplyCase(id: 104)
        context.insert(row)
        try context.save()
        let store = makePullApplyStateStore()
        let key = row.id.uuidString.lowercased()
        var state = trackedPullApplyState(for: row, syncVersion: 6, cursor: "synthetic-old")
        state.changeLedger[key] = WebCDLSyncChangeLedgerEntry(
            stableId: row.id, lastKnownServerSyncVersion: 6, pendingOperation: .upsert
        )
        state.beginRebaseline(epoch: "synthetic-restored")
        try store.save(state)
        row.notes = "Fictional note added on the phone"
        try context.save()

        let client = PullApplyFakeWebCDLSyncClient()
        var page = recoveryPage(cursor: "synthetic-restored", epoch: "synthetic-restored")
        page.cases = [WebCDLCaseSyncEnvelope(
            row: makePullApplyCase(id: 104, status: "intake"),
            sourceDeviceId: nil, syncVersion: 2, baseSyncVersion: 1
        )]
        client.pullResponses = [page]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        let summary = try await workflow.applyPulledChanges(in: context)

        let replayed = store.load()
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(row.status, "intake")
        XCTAssertEqual(row.notes, "Fictional note added on the phone")
        XCTAssertEqual(replayed.perCaseServerSyncVersion[key], 2)
        XCTAssertEqual(replayed.changeLedger[key]?.lastKnownServerSyncVersion, 2)
        XCTAssertNil(replayed.changeLedger[key]?.pendingOperation)
        XCTAssertEqual(replayed.feedEpoch, "synthetic-restored")
        XCTAssertFalse(replayed.rebaselinePending)
        XCTAssertTrue(replayed.pendingItems.isEmpty)

        page.nextCursor = "synthetic-followup"
        page.cases = [WebCDLCaseSyncEnvelope(
            row: makePullApplyCase(id: 104, status: "completed"),
            sourceDeviceId: nil, syncVersion: 3, baseSyncVersion: 2
        )]
        client.pullResponses = [page]
        let followup = try await workflow.applyPulledChanges(in: context)
        XCTAssertEqual(followup.accepted, 1)
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.notes, "Fictional note added on the phone")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 3)
    }

    func testReplayAppliesLowerTombstoneOnlyWhenItIsSafeToArchive() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let clean = makePullApplyCase(id: 105)
        let withNote = makePullApplyCase(id: 106, notes: "Fictional phone-only note")
        for row in [clean, withNote] { context.insert(row) }
        try context.save()
        let store = makePullApplyStateStore()
        var state = trackedPullApplyState(for: clean, syncVersion: 6, cursor: "synthetic-old")
        let noteState = trackedPullApplyState(for: withNote, syncVersion: 7, cursor: "synthetic-old")
        let cleanKey = clean.id.uuidString.lowercased()
        let noteKey = withNote.id.uuidString.lowercased()
        state.perCaseServerSyncVersion[noteKey] = noteState.perCaseServerSyncVersion[noteKey]
        state.perCaseProjectionFingerprint[noteKey] = noteState.perCaseProjectionFingerprint[noteKey]
        state.perCaseLocalOnlyFingerprint[noteKey] = noteState.perCaseLocalOnlyFingerprint[noteKey]
        state.beginRebaseline(epoch: "synthetic-restored")
        try store.save(state)

        let client = PullApplyFakeWebCDLSyncClient()
        var page = recoveryPage(cursor: "synthetic-restored", epoch: "synthetic-restored")
        page.tombstones = [clean.id, withNote.id].map {
            WebCDLSyncTombstone(
                stableId: $0, syncVersion: 2,
                updatedAt: makePullApplyDate(10), deletedAt: makePullApplyDate(10)
            )
        }
        client.pullResponses = [page]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [withNote.id])
        XCTAssertEqual(withNote.notes, "Fictional phone-only note")
        let replayed = store.load()
        XCTAssertNil(replayed.perCaseServerSyncVersion[cleanKey])
        XCTAssertEqual(replayed.perCaseServerSyncVersion[noteKey], 7)
        XCTAssertEqual(replayed.pendingItems.first?.reason, "server_restored")
        XCTAssertEqual(replayed.pendingItems.first?.stableId, withNote.id)
        XCTAssertEqual(replayed.pendingItems.first?.operation, .archive)
        XCTAssertFalse(replayed.rebaselinePending)
        let reviewItems = try WebCDLSyncConflictResolutionService.reviewItems(in: context, stateStore: store)
        XCTAssertEqual(reviewItems.first?.isRestoredArchive, true)

        let noteId = withNote.id
        page.tombstones.removeAll { $0.stableId != noteId }
        client.pullResponses = [page]
        let resolver = WebCDLSyncConflictResolutionService(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        let resolution = try await resolver.resolve(.useWebVersion, stableId: noteId, in: context)
        XCTAssertEqual(resolution.outcome, .resolvedUsingWeb)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
    }

    func testCaseMissingFromFullReplayStaysLocalAndRequiresReview() async throws {
        let container = try makePullApplyContainer()
        let context = ModelContext(container)
        let row = makePullApplyCase(id: 103)
        context.insert(row)
        try context.save()
        let store = makePullApplyStateStore()
        let state = trackedPullApplyState(for: row, syncVersion: 6, cursor: "synthetic-old")
        try store.save(state)
        let client = PullApplyFakeWebCDLSyncClient()
        client.pullResults = [.failure(.cursorReset), .success(recoveryPage(cursor: "synthetic-full"))]
        let workflow = WebCDLSyncPullApplyWorkflow(clientId: "synthetic", client: client, stateStore: store)

        let summary = try await workflow.applyPulledChanges(in: context)

        XCTAssertTrue(summary.replayedFeed)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(store.load().pendingItems.first?.reason, "server_missing_after_rebaseline")
        XCTAssertEqual(store.load().pendingItems.first?.stableId, row.id)
        XCTAssertEqual(store.load().perCaseServerSyncVersion, state.perCaseServerSyncVersion)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [row.id])
    }

    private func recoveryPage(
        cursor: String?, epoch: String? = nil, hasMore: Bool = false
    ) -> WebCDLSyncPullResponse {
        WebCDLSyncPullResponse(
            serverTime: makePullApplyDate(20), nextCursor: cursor, hasMore: hasMore,
            cases: [], tombstones: [], feedEpoch: epoch
        )
    }

}

private final class PullApplyFakeWebCDLSyncClient: WebCDLSyncClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pullResults: [Result<WebCDLSyncPullResponse, WebCDLSyncError>] = []
    var pullResponse = WebCDLSyncPullResponse(
        serverTime: makePullApplyDate(1),
        nextCursor: nil,
        hasMore: false,
        cases: [],
        tombstones: []
    )

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        pullRequests.append(request)
        if !pullResults.isEmpty {
            return try pullResults.removeFirst().get()
        }
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return pullResponse
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        XCTFail("Pull-apply workflow must not push local changes.")
        return WebCDLSyncPushResponse(
            serverTime: makePullApplyDate(1),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: nil
        )
    }
}

private func makePullApplyContainer() throws -> ModelContainer {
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

private func makePullApplyStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncPullApplyWorkflowTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func trackedPullApplyState(
    for row: CDLCaseLog,
    syncVersion: Int,
    cursor: String?
) -> WebCDLSyncState {
    let key = row.id.uuidString.lowercased()
    let envelope = WebCDLCaseSyncEnvelope(
        row: row,
        sourceDeviceId: nil,
        syncVersion: syncVersion,
        baseSyncVersion: syncVersion
    )
    return WebCDLSyncState(
        lastPullCursor: cursor,
        lastSuccessfulSyncAt: makePullApplyDate(8),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: syncVersion],
        perCaseLastSyncedAt: [key: row.updatedAt],
        perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: envelope.record)],
        perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: row)]
    )
}

private func makePullApplyCase(
    id: Int,
    status: String = "at-CDL",
    notes: String? = nil
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makePullApplyDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makePullApplyDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makePullApplyDate(5) : nil,
        notes: notes,
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makePullApplyDate(6),
        needsReview: false,
        createdAt: makePullApplyDate(3),
        updatedAt: makePullApplyDate(4)
    )
}

private func makePullApplyDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
