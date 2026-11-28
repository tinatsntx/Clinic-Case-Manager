import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncConflictResolutionServiceTests: XCTestCase {
    func testReviewItemsExposeSafeReasonFieldsAndActions() throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local, fieldNames: ["status", "receivedFromCdlAt"]))

        let items = try WebCDLSyncConflictResolutionService.reviewItems(in: context, stateStore: store)

        XCTAssertEqual(items.count, 1)
        XCTAssertEqual(items.first?.caseDisplayLabel, "SYNTHETIC, S0001 - Crown")
        XCTAssertEqual(items.first?.rawReason, "local_changes_pending")
        XCTAssertEqual(items.first?.reason, "Web and iPhone both changed this case")
        XCTAssertEqual(items.first?.fieldNamesChanged, ["received date", "status"])
        XCTAssertEqual(items.first?.serverSyncVersion, 5)
        XCTAssertEqual(items.first?.localKnownSyncVersion, 4)
        XCTAssertEqual(items.first?.availableActions, [.useIPhoneVersion, .useWebVersion, .leaveUnresolved])
    }

    func testReviewItemsExposeInvalidCaseRecordFieldWithoutRawValues() throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var state = invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10))
        state.pendingItems = [
            WebCDLSyncPendingItem.rejectedPush(WebCDLSyncRejectedChange(
                stableId: local.id,
                operation: "upsert",
                error: "invalid_case_record_product"
            ))
        ]
        try store.save(state)

        let items = try WebCDLSyncConflictResolutionService.reviewItems(in: context, stateStore: store)

        XCTAssertEqual(items.count, 1)
        XCTAssertEqual(items.first?.rawReason, "invalid_case_record_product")
        XCTAssertEqual(items.first?.reason, "Invalid iPhone case product")
        XCTAssertEqual(items.first?.fieldNamesChanged, ["product"])
        XCTAssertEqual(items.first?.caseDisplayLabel, "SYNTHETIC, S0001 - Crown")
    }

    func testUnverifiedResolutionCannotPullOrChangeAPendingConflict() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        let original = conflictState(for: local)
        try store.save(original)
        let client = ConflictResolutionFakeClient()
        let service = WebCDLSyncConflictResolutionService(
            clientId: "synthetic-account", client: client, stateStore: store
        )

        let automatic = try await service.resolveAutomaticallyByLatestUpdate(in: context)
        XCTAssertEqual(automatic.attempted, 0)
        XCTAssertEqual(automatic.pendingItemsRemaining, 1)
        for choice in [WebCDLSyncConflictResolutionChoice.useWebVersion, .useIPhoneVersion] {
            do {
                _ = try await service.resolve(choice, stableId: local.id, in: context)
                XCTFail("Unverified conflict resolution should throw")
            } catch is WebCDLSyncConflictAuthorizationError {}
        }
        XCTAssertTrue(client.pullRequests.isEmpty)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(local.status, "rework")
        XCTAssertEqual(store.load(), original)
    }

    func testLeaveUnresolvedKeepsConflictPendingWithoutNetwork() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let client = ConflictResolutionFakeClient()
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.leaveUnresolved, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .leftUnresolved)
        XCTAssertEqual(result.pendingItemsRemaining, 1)
        XCTAssertTrue(client.pullRequests.isEmpty)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().pendingItems.count, 1)
    }

    func testUseIPhoneVersionPushesSingleCaseWithLatestServerVersionAndClearsConflict() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var baseline = conflictState(for: local)
        baseline.feedEpoch = "synthetic-confirmed"
        try store.save(baseline)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [WebCDLSyncPullResponse(
            serverTime: makeConflictResolutionDate(18), nextCursor: "synthetic-preflight",
            hasMore: false, cases: [], tombstones: [], feedEpoch: "synthetic-confirmed"
        )]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingIPhone)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.baseFeedEpoch, "synthetic-confirmed")
        XCTAssertEqual(client.pushRequests.first?.changes.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.stableId, local.id)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 5)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.status, "rework")
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict"])
        XCTAssertNil(client.pullRequests.first?.stableIds)
        let state = store.load()
        XCTAssertTrue(state.pendingItems.isEmpty)
        XCTAssertEqual(state.lastPullCursor, "before-conflict")
        XCTAssertEqual(state.perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
        XCTAssertEqual(
            state.changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(state.lastSyncSummary?.conflictsResolved, 1)
        XCTAssertEqual(state.lastSyncSummary?.resolvedUsingIPhone, 1)
    }

    func testUseIPhoneVersionStopsAfterNewEpochAndKeepsTheSelectedChange() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var before = conflictState(for: local)
        before.feedEpoch = "synthetic-old"
        try store.save(before)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = ["synthetic-unverified", "synthetic-full"].map { cursor in
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(20), nextCursor: cursor, hasMore: false,
                cases: cursor == "synthetic-full" ? [
                    envelope(for: makeConflictResolutionCase(id: 1, status: "at-CDL"), syncVersion: 4, baseSyncVersion: 4)
                ] : [],
                tombstones: [], feedEpoch: "synthetic-new"
            )
        }
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .needsFreshPull)
        XCTAssertTrue(result.replayedFeed)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict", nil])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().pendingItems, before.pendingItems)
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
        XCTAssertEqual(store.load().feedEpoch, "synthetic-new")
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-full")
    }

    func testUseIPhoneVersionRetriesRejectedLocalInsertWithBaseZero() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.product = String(repeating: "synthetic-product-value-", count: 10)
        context.insert(local)
        try context.save()
        let key = local.id.uuidString.lowercased()
        let store = makeConflictResolutionStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-conflict",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: local.id,
                    dirtySince: makeConflictResolutionDate(10),
                    lastKnownLocalUpdatedAt: local.updatedAt,
                    lastKnownServerSyncVersion: nil,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeConflictResolutionDate(11),
                    lastErrorReason: "invalid_case_record",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: local.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))
        let client = ConflictResolutionFakeClient()
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "inserted",
                    syncVersion: 1,
                    caseRecord: envelope(for: local, syncVersion: 1, baseSyncVersion: 0),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingIPhone)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.product)
        XCTAssertEqual(local.product, String(repeating: "synthetic-product-value-", count: 10))
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 1)
    }

    func testUseIPhoneVersionKeepsNewConflictPending() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        let client = ConflictResolutionFakeClient()
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20),
            accepted: [],
            conflicts: [
                WebCDLSyncConflict(
                    stableId: local.id,
                    operation: .upsert,
                    reason: "backend_newer",
                    serverSyncVersion: 6,
                    clientBaseSyncVersion: 5,
                    conflictingFields: ["status"],
                    serverRecord: envelope(for: server, syncVersion: 6, baseSyncVersion: 5),
                    attemptedRecord: envelope(for: local, syncVersion: 5, baseSyncVersion: 5)
                )
            ],
            rejected: [],
            nextCursor: nil
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .newConflict("backend_newer"))
        XCTAssertEqual(store.load().pendingItems.count, 1)
        XCTAssertEqual(store.load().pendingItems.first?.reason, "backend_newer")
        XCTAssertEqual(store.load().lastPullCursor, "before-conflict")
        XCTAssertEqual(store.load().changeLedger[local.id.uuidString.lowercased()]?.conflictState, .conflicted)
    }

    func testUseIPhoneVersionRequiresNewReviewWhenHeldServerVersionChanges() async throws {
        let server = envelope(
            for: makeConflictResolutionCase(id: 1, status: "completed"), syncVersion: 6, baseSyncVersion: 5
        )
        try await assertHeldVersionRequiresNewReview(
            cases: [server], tombstones: [], expectedReason: "rebaseline_version_needs_review",
            expectedOperation: .upsert, expectedFields: []
        )
    }

    func testUseIPhoneVersionRequiresNewReviewWhenHeldCaseIsArchived() async throws {
        let row = makeConflictResolutionCase(id: 1, status: "rework")
        let archivedAt = makeConflictResolutionDate(20)
        let tombstone = WebCDLSyncTombstone(
            stableId: row.id, syncVersion: 6, updatedAt: archivedAt, deletedAt: archivedAt
        )
        try await assertHeldVersionRequiresNewReview(
            cases: [], tombstones: [tombstone], expectedReason: "server_archive_waiting_for_local_review",
            expectedOperation: .archive, expectedFields: ["deletedAt"]
        )
    }

    func testUseIPhoneVersionOnUnchangedHeldArchiveKeepsPendingReview() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var before = conflictState(for: local)
        before.feedEpoch = "synthetic-restored"
        before.rebaselineReviewStableIds = [local.id]
        before.pendingItems[0].operation = .archive
        before.pendingItems[0].reason = "server_archive_waiting_for_local_review"
        before.pendingItems[0].fieldNamesChanged = ["deletedAt"]
        try store.save(before)
        let client = ConflictResolutionFakeClient()
        let archivedAt = makeConflictResolutionDate(20)
        let pull = WebCDLSyncPullResponse(
            serverTime: archivedAt, nextCursor: "targeted", hasMore: false, cases: [],
            tombstones: [WebCDLSyncTombstone(
                stableId: local.id, syncVersion: 5, updatedAt: archivedAt, deletedAt: archivedAt
            )],
            feedEpoch: "synthetic-restored"
        )
        client.pullResponses = [pull, pull]
        let service = makeConflictResolutionService(client: client, store: store)

        for _ in 0..<2 {
            let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)
            XCTAssertEqual(result.outcome, .archivedOnWeb)
            XCTAssertTrue(result.message.contains("Use Web Version"))
            XCTAssertEqual(result.conflicts, 0)
        }

        let after = store.load()
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(after.pendingItems, before.pendingItems)
        XCTAssertEqual(after.changeLedger, before.changeLedger)
        XCTAssertEqual(after.lastPullCursor, before.lastPullCursor)
    }

    func testUseIPhoneVersionKeepsReviewedVersionAndRejectionForHeldCase() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var before = conflictState(for: local)
        before.feedEpoch = "synthetic-restored"
        before.rebaselineReviewStableIds = [local.id]
        let rejected = WebCDLSyncRejectedChange(
            stableId: local.id, operation: "upsert", error: "invalid_case_record_tooth"
        )
        // Older builds dropped the reviewed version from the pending item on rejection.
        before.pendingItems = [.rejectedPush(rejected)]
        try store.save(before)
        let client = ConflictResolutionFakeClient()
        let server = envelope(
            for: makeConflictResolutionCase(id: 1, status: "completed"), syncVersion: 5, baseSyncVersion: 4
        )
        let pull = WebCDLSyncPullResponse(
            serverTime: makeConflictResolutionDate(20), nextCursor: "targeted", hasMore: false,
            cases: [server], tombstones: [], feedEpoch: "synthetic-restored"
        )
        client.pullResponses = [pull, pull]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20), accepted: [], conflicts: [],
            rejected: [rejected], nextCursor: nil, feedEpoch: "synthetic-restored"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        for _ in 0..<2 {
            let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)
            XCTAssertEqual(result.outcome, .rejected(rejected.error))
            XCTAssertEqual(store.load().pendingItems, [.rejectedPush(rejected, serverSyncVersion: 5)])
        }

        XCTAssertEqual(client.pushRequests.count, 2)
        XCTAssertEqual(client.pushRequests.flatMap(\.changes).map(\.baseSyncVersion), [5, 5])
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [local.id])
        XCTAssertEqual(store.load().lastPullCursor, before.lastPullCursor)
    }

    private func assertHeldVersionRequiresNewReview(
        cases: [WebCDLCaseSyncEnvelope],
        tombstones: [WebCDLSyncTombstone],
        expectedReason: String,
        expectedOperation: WebCDLSyncOperation,
        expectedFields: [String]
    ) async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var before = conflictState(for: local)
        before.feedEpoch = "synthetic-restored"
        before.rebaselineReviewStableIds = [local.id]
        before.pendingItems[0].reason = "rebaseline_version_needs_review"
        try store.save(before)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [WebCDLSyncPullResponse(
            serverTime: makeConflictResolutionDate(20), nextCursor: "targeted", hasMore: false,
            cases: cases, tombstones: tombstones, feedEpoch: "synthetic-restored"
        )]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .newConflict(expectedReason))
        XCTAssertEqual(result.conflicts, 1)
        XCTAssertEqual(client.pullRequests.first?.stableIds, [local.id])
        XCTAssertTrue(client.pushRequests.isEmpty)
        let after = store.load()
        XCTAssertEqual(after.pendingItems, [WebCDLSyncPendingItem(
            stableId: local.id, operation: expectedOperation, reason: expectedReason,
            serverSyncVersion: 6, localBaseSyncVersion: 4, fieldNamesChanged: expectedFields
        )])
        XCTAssertEqual(after.rebaselineReviewStableIds, [local.id])
        XCTAssertEqual(after.lastPullCursor, before.lastPullCursor)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.status), ["rework"])
    }

    func testUseIPhoneVersionResendsMissingCaseAtBaseZeroWhenWebCopyReappears() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var before = conflictState(for: local)
        before.feedEpoch = "synthetic-restored"
        before.rebaselineReviewStableIds = [local.id]
        before.pendingItems[0].reason = "server_missing_after_rebaseline"
        before.pendingItems[0].serverSyncVersion = nil
        try store.save(before)
        let server = envelope(
            for: makeConflictResolutionCase(id: 1, status: "completed"), syncVersion: 1, baseSyncVersion: 0
        )
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [WebCDLSyncPullResponse(
            serverTime: makeConflictResolutionDate(20), nextCursor: nil, hasMore: false,
            cases: [server], tombstones: [], feedEpoch: "synthetic-restored"
        )]
        let conflict = WebCDLSyncConflict(
            stableId: local.id, operation: .upsert, reason: "sync_version_mismatch",
            serverSyncVersion: 1, clientBaseSyncVersion: 0, conflictingFields: ["status"],
            serverRecord: server, attemptedRecord: envelope(for: local, syncVersion: 0, baseSyncVersion: 0)
        )
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20), accepted: [], conflicts: [conflict],
            rejected: [], nextCursor: nil, feedEpoch: "synthetic-restored"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .newConflict("sync_version_mismatch"))
        XCTAssertEqual(client.pullRequests.first?.stableIds, [local.id])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.sync.baseSyncVersion, 0)
        XCTAssertEqual(store.load().pendingItems, [.pushConflict(conflict)])
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [local.id])
        XCTAssertEqual(store.load().lastPullCursor, before.lastPullCursor)
        XCTAssertEqual(local.status, "rework")
    }

    func testUseIPhoneVersionDoesNotAdvanceCursorWhenOtherReviewItemsRemain() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        let other = makeConflictResolutionCase(id: 2, status: "at-CDL")
        context.insert(local)
        context.insert(other)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var state = conflictState(for: local)
        state.pendingItems.append(WebCDLSyncPendingItem(
            stableId: other.id,
            operation: .upsert,
            reason: "local_changes_pending",
            serverSyncVersion: 8,
            localBaseSyncVersion: 7,
            fieldNamesChanged: ["status"]
        ))
        state.changeLedger[other.id.uuidString.lowercased()] = WebCDLSyncChangeLedgerEntry(
            stableId: other.id,
            dirtySince: makeConflictResolutionDate(11),
            lastKnownLocalUpdatedAt: other.updatedAt,
            lastKnownServerSyncVersion: 8,
            pendingOperation: .upsert,
            lastAttemptedAt: makeConflictResolutionDate(12),
            lastErrorReason: "local_changes_pending",
            conflictState: .conflicted
        )
        try store.save(state)
        let client = ConflictResolutionFakeClient()
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(20),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useIPhoneVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingIPhone)
        let savedState = store.load()
        XCTAssertEqual(savedState.pendingItems.map(\.stableId), [other.id])
        XCTAssertEqual(savedState.lastPullCursor, "before-conflict")
    }

    func testUseWebVersionAppliesFreshPulledServerCaseAndClearsConflict() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework", notes: "Keep iPhone-only note.")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useWebVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingWeb)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [Optional("before-conflict")])
        XCTAssertEqual(client.pullRequests.first?.stableIds, [local.id])
        XCTAssertTrue(client.pushRequests.isEmpty)
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.first?.status, "completed")
        XCTAssertEqual(rows.first?.notes, "Keep iPhone-only note.")
        let state = store.load()
        XCTAssertTrue(state.pendingItems.isEmpty)
        XCTAssertEqual(state.lastPullCursor, "before-conflict")
        XCTAssertEqual(state.perCaseServerSyncVersion[local.id.uuidString.lowercased()], 5)
        XCTAssertEqual(
            state.changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(state.lastSyncSummary?.resolvedUsingWeb, 1)
    }

    func testUseWebVersionClearsRejectedInvalidCaseRecordWithTargetedPull() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL", notes: "Keep iPhone-only note.")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var state = invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10))
        state.pendingItems = [
            WebCDLSyncPendingItem.rejectedPush(WebCDLSyncRejectedChange(
                stableId: local.id,
                operation: "upsert",
                error: "invalid_case_record"
            ))
        ]
        state.changeLedger[local.id.uuidString.lowercased()]?.lastErrorReason = "invalid_case_record"
        try store.save(state)
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(20),
                nextCursor: "before-conflict",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useWebVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingWeb)
        XCTAssertEqual(client.pullRequests.first?.stableIds, [local.id])
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(
            store.load().changeLedger[local.id.uuidString.lowercased()]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "completed")
    }

    func testUseWebVersionRequiresFreshPullWhenServerPayloadUnavailable() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useWebVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .needsFreshPull)
        XCTAssertEqual(store.load().pendingItems.count, 1)
        XCTAssertEqual(store.load().lastPullCursor, "before-conflict")
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "rework")
    }

    func testUseWebVersionAppliesTombstoneWithoutHardDeletingBackend() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var state = conflictState(for: local)
        state.pendingItems = [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .archive,
                reason: "server_archive_waiting_for_local_review",
                serverSyncVersion: 5,
                localBaseSyncVersion: 4
            )
        ]
        try store.save(state)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [],
                tombstones: [
                    WebCDLSyncTombstone(
                        stableId: local.id,
                        syncVersion: 5,
                        updatedAt: makeConflictResolutionDate(20),
                        deletedAt: makeConflictResolutionDate(20)
                    )
                ]
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolve(.useWebVersion, stableId: local.id, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingWeb)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "before-conflict")
        XCTAssertNil(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()])
        XCTAssertTrue(client.pushRequests.isEmpty)
    }

    func testAutomaticResolutionPushesIPhoneVersionWhenLocalTimestampIsNewer() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        server.updatedAt = makeConflictResolutionDate(20)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(21),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(31),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.resolvedUsingWeb, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict", "before-conflict"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.status, "rework")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionFindsConflictedServerCaseOnLaterPullPage() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let unrelated = makeConflictResolutionCase(id: 2, status: "at-CDL")
        unrelated.updatedAt = makeConflictResolutionDate(20)
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        server.updatedAt = makeConflictResolutionDate(20)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(21),
                nextCursor: "page-two",
                hasMore: true,
                cases: [envelope(for: unrelated, syncVersion: 2, baseSyncVersion: 1)],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(22),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(31),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.resolvedUsingWeb, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict", "page-two", "before-conflict"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.status, "rework")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionAppliesWebVersionWhenServerTimestampIsNewer() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        local.updatedAt = makeConflictResolutionDate(10)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        server.updatedAt = makeConflictResolutionDate(20)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(21),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 0)
        XCTAssertEqual(result.resolvedUsingWeb, 1)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [Optional("before-conflict")])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "completed")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    // A genuine both-sides-changed conflict (reason == "local_changes_pending") on a
    // timestamp tie is kept for human review even when the server source is "web".
    // Source-attribution tie-breaking is intentionally not applied to these items:
    // the equal timestamps make the winner ambiguous, and the user's local edit
    // deserves explicit review rather than silent discard.
    func testAutomaticResolutionSkipsLocalChangesPendingConflictWhenTimestampsTieEvenIfServerSourceIsWeb() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        local.updatedAt = makeConflictResolutionDate(20)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        server.updatedAt = makeConflictResolutionDate(20)
        var serverEnvelope = envelope(for: server, syncVersion: 5, baseSyncVersion: 4)
        serverEnvelope.sync.updateSource = "web"
        serverEnvelope.sync.sourceDeviceId = nil
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(21),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolved, 0)
        XCTAssertEqual(result.skipped, 1)
        XCTAssertEqual(result.pendingItemsRemaining, 1)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "rework")
        XCTAssertFalse(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionRetriesSafeInvalidToothRejectionWhenLocalTimestampIsNewer() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10)))
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(31),
                nextCursor: "after-empty-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(32),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.resolvedUsingWeb, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 3)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.dropFirst().first?.stableIds, [local.id])
        XCTAssertNil(client.pullRequests.last?.stableIds)
        XCTAssertEqual(client.pushRequests.count, 1)
        let pushedRecord = client.pushRequests.first?.changes.first?.caseRecord?.record
        XCTAssertNil(pushedRecord?.tooth)
        XCTAssertEqual(local.tooth, String(repeating: "synthetic-tooth-value-", count: 3))
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionRetriesGenericInvalidCaseRecordAfterProjectionNormalization() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.product = String(repeating: "synthetic-product-value-", count: 10)
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let key = local.id.uuidString.lowercased()
        let store = makeConflictResolutionStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-conflict",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: local.id,
                    dirtySince: makeConflictResolutionDate(10),
                    lastKnownLocalUpdatedAt: local.updatedAt,
                    lastKnownServerSyncVersion: nil,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeConflictResolutionDate(11),
                    lastErrorReason: "invalid_case_record",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: local.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(31),
                nextCursor: "after-empty-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(32),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "inserted",
                    syncVersion: 1,
                    caseRecord: envelope(for: local, syncVersion: 1, baseSyncVersion: 0),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.resolvedUsingWeb, 0)
        XCTAssertEqual(result.skipped, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 3)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.dropFirst().first?.stableIds, [local.id])
        XCTAssertNil(client.pullRequests.last?.stableIds)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.product)
        XCTAssertEqual(local.product, String(repeating: "synthetic-product-value-", count: 10))
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionRetriesRepairableInvalidCaseRecordPendingItemWithoutLedger() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.product = String(repeating: "synthetic-product-value-", count: 10)
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-conflict",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [:],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: local.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(31),
                nextCursor: "after-empty-cursor-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(32),
                nextCursor: "before-conflict",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(33),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "inserted",
                    syncVersion: 1,
                    caseRecord: envelope(for: local, syncVersion: 1, baseSyncVersion: 0),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.skipped, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 3)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.dropFirst().first?.stableIds, [local.id])
        XCTAssertNil(client.pullRequests.last?.stableIds)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.product)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionUsesTargetedPullWhenPendingCaseIsNotOnCursorPage() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "rework")
        local.updatedAt = makeConflictResolutionDate(10)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(conflictState(for: local))
        let server = makeConflictResolutionCase(id: 1, status: "completed")
        server.updatedAt = makeConflictResolutionDate(20)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(21),
                nextCursor: "after-empty-cursor-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(22),
                nextCursor: "before-conflict",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 0)
        XCTAssertEqual(result.resolvedUsingWeb, 1)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 2)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.last?.stableIds, [local.id])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "completed")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionRetriesSafeInvalidToothRejectionWhenTimestampTies() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        local.updatedAt = makeConflictResolutionDate(10)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10)))
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(11),
                nextCursor: "after-empty-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(12),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.skipped, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 3)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.dropFirst().first?.stableIds, [local.id])
        XCTAssertNil(client.pullRequests.last?.stableIds)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.tooth)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionRetriesSafeInvalidToothRejectionWhenFreshServerTimestampTies() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "at-CDL")
        local.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        local.updatedAt = makeConflictResolutionDate(10)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        try store.save(invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10)))
        let server = makeConflictResolutionCase(id: 1, status: "at-CDL")
        server.updatedAt = makeConflictResolutionDate(10)
        let client = ConflictResolutionFakeClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeConflictResolutionDate(11),
                nextCursor: "after-fresh-pull",
                hasMore: false,
                cases: [envelope(for: server, syncVersion: 5, baseSyncVersion: 4)],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeConflictResolutionDate(12),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: local.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 6,
                    caseRecord: envelope(for: local, syncVersion: 6, baseSyncVersion: 5),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "after-resolution"
        )
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolvedUsingIPhone, 1)
        XCTAssertEqual(result.skipped, 0)
        XCTAssertEqual(result.pendingItemsRemaining, 0)
        XCTAssertEqual(client.pullRequests.count, 2)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.tooth)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    func testAutomaticResolutionDoesNotAutoRetryInvalidRequiredFieldProjection() async throws {
        let container = try makeConflictResolutionContainer()
        let context = ModelContext(container)
        let local = makeConflictResolutionCase(id: 1, status: "not-a-valid-status")
        local.updatedAt = makeConflictResolutionDate(30)
        context.insert(local)
        try context.save()
        let store = makeConflictResolutionStateStore()
        var state = invalidToothRejectedState(for: local, lastSyncedAt: makeConflictResolutionDate(10))
        state.pendingItems = [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "invalid_case_record_status",
                serverSyncVersion: nil,
                localBaseSyncVersion: nil
            )
        ]
        state.changeLedger[local.id.uuidString.lowercased()]?.lastErrorReason = "invalid_case_record_status"
        try store.save(state)
        let client = ConflictResolutionFakeClient()
        let service = makeConflictResolutionService(client: client, store: store)

        let result = try await service.resolveAutomaticallyByLatestUpdate(in: context)

        XCTAssertEqual(result.resolved, 0)
        XCTAssertEqual(result.skipped, 1)
        XCTAssertEqual(result.pendingItemsRemaining, 1)
        XCTAssertEqual(client.pullRequests.count, 2)
        XCTAssertNil(client.pullRequests.first?.stableIds)
        XCTAssertEqual(client.pullRequests.last?.stableIds, [local.id])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().pendingItems.first?.reason, "invalid_case_record_status")
    }
}

private final class ConflictResolutionFakeClient: WebCDLSyncClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeConflictResolutionDate(2),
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
            serverTime: makeConflictResolutionDate(1),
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

@MainActor
private func makeConflictResolutionService(
    client: ConflictResolutionFakeClient,
    store: WebCDLSyncStateStore
) -> WebCDLSyncConflictResolutionService {
    WebCDLSyncConflictResolutionService(
        clientId: "synthetic-account",
        sourceDeviceId: "iphone-device-under-test",
        client: client,
        stateStore: store,
        now: { makeConflictResolutionDate(30) },
        canApplyConflictResolution: { true }
    )
}

private func conflictState(
    for local: CDLCaseLog,
    fieldNames: [String] = ["status"]
) -> WebCDLSyncState {
    let key = local.id.uuidString.lowercased()
    let original = makeConflictResolutionCase(id: 1, status: "at-CDL")
    let originalEnvelope = envelope(for: original, syncVersion: 4, baseSyncVersion: 4)
    return WebCDLSyncState(
        lastPullCursor: "before-conflict",
        lastSuccessfulSyncAt: makeConflictResolutionDate(10),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: 4],
        perCaseLastSyncedAt: [key: makeConflictResolutionDate(10)],
        perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
        perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)],
        changeLedger: [
            key: WebCDLSyncChangeLedgerEntry(
                stableId: local.id,
                dirtySince: makeConflictResolutionDate(11),
                lastKnownLocalUpdatedAt: local.updatedAt,
                lastKnownServerSyncVersion: 5,
                pendingOperation: .upsert,
                lastAttemptedAt: makeConflictResolutionDate(12),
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
                fieldNamesChanged: fieldNames
            )
        ]
    )
}

private func invalidToothRejectedState(
    for local: CDLCaseLog,
    lastSyncedAt: Date
) -> WebCDLSyncState {
    let key = local.id.uuidString.lowercased()
    let original = makeConflictResolutionCase(id: 1, status: "at-CDL")
    let originalEnvelope = envelope(for: original, syncVersion: 4, baseSyncVersion: 4)
    return WebCDLSyncState(
        lastPullCursor: "before-conflict",
        lastSuccessfulSyncAt: makeConflictResolutionDate(10),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: 5],
        perCaseLastSyncedAt: [key: lastSyncedAt],
        perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
        perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)],
        changeLedger: [
            key: WebCDLSyncChangeLedgerEntry(
                stableId: local.id,
                dirtySince: makeConflictResolutionDate(11),
                lastKnownLocalUpdatedAt: local.updatedAt,
                lastKnownServerSyncVersion: 5,
                pendingOperation: .upsert,
                lastAttemptedAt: makeConflictResolutionDate(12),
                lastErrorReason: "invalid_case_record_tooth",
                conflictState: .rejected,
                retryCount: 1
            )
        ],
        pendingItems: [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "invalid_case_record_tooth",
                serverSyncVersion: nil,
                localBaseSyncVersion: nil
            )
        ]
    )
}

private func makeConflictResolutionContainer() throws -> ModelContainer {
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

private func makeConflictResolutionStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncConflictResolutionServiceTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func envelope(
    for row: CDLCaseLog,
    syncVersion: Int,
    baseSyncVersion: Int
) -> WebCDLCaseSyncEnvelope {
    WebCDLCaseSyncEnvelope(
        row: row,
        sourceDeviceId: "web",
        syncVersion: syncVersion,
        baseSyncVersion: baseSyncVersion,
        lastSyncedAt: makeConflictResolutionDate(10)
    )
}

private func makeConflictResolutionCase(
    id: Int,
    status: String,
    notes: String? = nil
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeConflictResolutionDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeConflictResolutionDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeConflictResolutionDate(5) : nil,
        notes: notes,
        label: "Synthetic label",
        digitalCase: true,
        deliveryMode: "pickup",
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeConflictResolutionDate(6),
        needsReview: false,
        attachments: ["local-photo.jpg"],
        createdAt: makeConflictResolutionDate(3),
        updatedAt: makeConflictResolutionDate(4)
    )
}

private func makeConflictResolutionDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
