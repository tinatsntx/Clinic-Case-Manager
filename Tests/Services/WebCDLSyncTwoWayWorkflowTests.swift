import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncTwoWayWorkflowTests: XCTestCase {
    func testDisabledWorkflowReturnsWithoutNetworkOrMutation() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let client = TwoWayFakeWebCDLSyncClient()
        let store = makeTwoWayStateStore()
        let recorder = CapturingImprovementEventRecorder()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: false,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            improvementRecorder: recorder,
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(summary.status, .disabled)
        XCTAssertTrue(client.pullRequests.isEmpty)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertEqual(store.load(), .empty)
        XCTAssertTrue(recorder.events.isEmpty)
    }

    func testWorkflowFailureEmitsOneControlledSyncFailureWithoutRequestData() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullError = WebCDLSyncError.networkUnavailable
        let recorder = CapturingImprovementEventRecorder()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: makeTwoWayStateStore(),
            now: { makeTwoWayDate(23) },
            improvementRecorder: recorder,
            canApplyConflictResolution: { true }
        )

        do {
            _ = try await workflow.sync(in: context)
            XCTFail("Expected sync to fail")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .networkUnavailable)
        }

        XCTAssertEqual(recorder.events.count, 1)
        XCTAssertEqual(recorder.events.first?.eventType, .syncFailed)
        XCTAssertEqual(recorder.events.first?.errorCode, .network)
        XCTAssertNil(recorder.events.first?.fieldKey)
        XCTAssertNil(recorder.events.first?.count)
    }

    func testWorkflowAllowsOrdinaryServerInsertWithoutConflictPermission() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let insertedRow = makeTwoWayCase(id: 1, status: "intake")
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-server-insert",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: insertedRow,
                        sourceDeviceId: "web",
                        syncVersion: 1,
                        baseSyncVersion: 0
                    )
                ],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-empty-check",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(22),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeTwoWayStateStore()
        let recorder = CapturingImprovementEventRecorder()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(23) },
            improvementRecorder: recorder
        )

        let summary = try await workflow.sync(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "after-server-insert"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pushRequests.first?.changes.isEmpty ?? false)
        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.lastCursor, "after-empty-check")
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.patientId, "SYNTHETIC, S0001")
        XCTAssertEqual(store.load().lastPullCursor, "after-empty-check")
        XCTAssertEqual(recorder.events.map(\.eventType), [.syncSucceeded])
        XCTAssertEqual(recorder.events.first?.workflow, .sync)
        XCTAssertEqual(recorder.events.first?.stage, .transport)
    }

    func testDeniedArchiveRestoresSameVersionWithoutPendingReviewOrEcho() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let missing = makeTwoWayCase(id: 41)
        let key = missing.id.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "baseline"
        state.perCaseServerSyncVersion[key] = 6
        try store.save(state)

        let client = TwoWayFakeWebCDLSyncClient()
        client.pushResponseHandler = { request in
            WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(20),
                accepted: [],
                conflicts: [],
                rejected: request.changes.filter { $0.operation == .archive }.map {
                    WebCDLSyncRejectedChange(stableId: $0.stableId, operation: "archive", error: "insufficient_role")
                },
                nextCursor: nil
            )
        }
        client.targetedPullHandler = { _ in
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "targeted-cursor-must-not-be-used",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: missing, sourceDeviceId: "web", syncVersion: 6, baseSyncVersion: 6)],
                tombstones: []
            )
        }
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "sample-iphone",
            client: client,
            stateStore: store,
            improvementRecorder: CapturingImprovementEventRecorder(),
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context, localCasesAreCompleteSnapshot: true)

        XCTAssertEqual(client.pushRequests.flatMap(\.changes).map(\.operation), [.archive])
        XCTAssertEqual(client.pullRequests.compactMap(\.stableIds), [[missing.id]])
        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.pendingSummary.pushRejected, 0)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(store.load().lastPullCursor, "baseline")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertTrue(store.load().pendingArchiveRestores.isEmpty)
        XCTAssertNil(store.load().changeLedger[key]?.pendingOperation)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [missing.id])

        _ = try await workflow.sync(in: context, localCasesAreCompleteSnapshot: true)

        XCTAssertEqual(client.pushRequests.flatMap(\.changes).map(\.operation), [.archive])
        XCTAssertEqual(client.pullRequests.compactMap(\.stableIds), [[missing.id]])
    }

    func testRequestLevelForbiddenKeepsArchiveQueuedAfterStateReload() throws {
        let queuedArchive = makeTwoWayCase(id: 44).id
        let key = queuedArchive.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.changeLedger[key] = WebCDLSyncChangeLedgerEntry(
            stableId: queuedArchive,
            pendingOperation: .archive
        )
        WebCDLSyncChangeLedger.markFailureForPendingChanges(
            in: &state,
            category: .insufficientRole,
            reason: "insufficient_role",
            at: makeTwoWayDate(20)
        )
        try store.save(state)

        let reloaded = store.load()
        let entry = try XCTUnwrap(reloaded.changeLedger[key])
        XCTAssertEqual(entry.pendingOperation, .archive)
        XCTAssertEqual(entry.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(entry.lastRetryCategory, .insufficientRole)
        XCTAssertTrue(reloaded.pendingArchiveRestores.isEmpty)
    }

    func testLegacyArchiveDenialDoesNotRegenerateWhenTargetedPullFails() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let missing = makeTwoWayCase(id: 42)
        let key = missing.id.uuidString.lowercased()
        let archivedByAdmin = makeTwoWayCase(id: 43)
        let archivedKey = archivedByAdmin.id.uuidString.lowercased()
        context.insert(archivedByAdmin)
        try context.save()
        let originalRecord = WebCDLCaseSyncEnvelope.Record(row: archivedByAdmin)
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "baseline"
        state.perCaseServerSyncVersion = [key: 6, archivedKey: 6]
        state.perCaseProjectionFingerprint[archivedKey] = WebCDLSyncProjection.fingerprint(for: originalRecord)
        state.perCaseLocalOnlyFingerprint[archivedKey] = WebCDLSyncLocalOnlyProjection.fingerprint(for: archivedByAdmin)
        state.pendingItems = [.rejectedPush(
            WebCDLSyncRejectedChange(stableId: missing.id, operation: "archive", error: "insufficient_role")
        )]
        state.changeLedger[key] = WebCDLSyncChangeLedgerEntry(
            stableId: missing.id,
            pendingOperation: .archive,
            lastErrorReason: "insufficient_role",
            conflictState: .rejected
        )
        try store.save(state)

        let client = TwoWayFakeWebCDLSyncClient()
        client.targetedPullHandler = { _ in throw URLError(.notConnectedToInternet) }
        client.pullResponses = [WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(21),
            nextCursor: "after-admin-archive",
            hasMore: false,
            cases: [],
            tombstones: [WebCDLSyncTombstone(
                stableId: archivedByAdmin.id,
                syncVersion: 7,
                updatedAt: makeTwoWayDate(21),
                deletedAt: makeTwoWayDate(21)
            )]
        )]
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "sample-iphone",
            client: client,
            stateStore: store,
            improvementRecorder: CapturingImprovementEventRecorder(),
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context, localCasesAreCompleteSnapshot: true)

        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().pendingArchiveRestores, [missing.id])
        XCTAssertNil(store.load().changeLedger[key])
        XCTAssertEqual(store.load().lastPullCursor, "after-admin-archive")
        XCTAssertTrue(client.pushRequests.flatMap(\.changes).isEmpty)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)

        client.targetedPullHandler = { _ in
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: nil,
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(row: missing, sourceDeviceId: "web", syncVersion: 6, baseSyncVersion: 6)],
                tombstones: []
            )
        }
        _ = try await workflow.sync(in: context, localCasesAreCompleteSnapshot: true)

        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [missing.id])
        XCTAssertEqual(client.pullRequests.compactMap(\.stableIds), [[missing.id], [missing.id]])
        XCTAssertTrue(client.pushRequests.flatMap(\.changes).isEmpty)
        XCTAssertTrue(store.load().pendingArchiveRestores.isEmpty)
    }

    func testWorkflowAppliesServerArchiveBeforePushCycleAndDoesNotEchoItBack() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        context.insert(local)
        try context.save()
        let localKey = local.id.uuidString.lowercased()
        let localEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localKey: 6],
            perCaseLastSyncedAt: [localKey: makeTwoWayDate(6)],
            perCaseProjectionFingerprint: [localKey: WebCDLSyncProjection.fingerprint(for: localEnvelope.record)],
            perCaseLocalOnlyFingerprint: [localKey: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)]
        ))
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-server-archive",
                hasMore: false,
                cases: [],
                tombstones: [
                    WebCDLSyncTombstone(
                        stableId: local.id,
                        syncVersion: 7,
                        updatedAt: makeTwoWayDate(7),
                        deletedAt: makeTwoWayDate(7)
                    )
                ]
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-empty-check",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(22),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(23) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context, localCasesAreCompleteSnapshot: true)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-pull", "after-server-archive"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pushRequests.first?.changes.isEmpty ?? false)
        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.lastCursor, "after-empty-check")
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertNil(store.load().perCaseServerSyncVersion[localKey])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[localKey])
        XCTAssertNil(store.load().perCaseLocalOnlyFingerprint[localKey])
    }

    func testWorkflowSkipsPushWhenPulledTombstoneConflictsWithLocalEdit() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        context.insert(local)
        try context.save()
        let localKey = local.id.uuidString.lowercased()
        let localEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localKey: 6],
            perCaseLastSyncedAt: [localKey: makeTwoWayDate(6)],
            perCaseProjectionFingerprint: [localKey: WebCDLSyncProjection.fingerprint(for: localEnvelope.record)],
            perCaseLocalOnlyFingerprint: [localKey: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)]
        ))
        local.status = "rework"
        try context.save()
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-pull",
                hasMore: false,
                cases: [],
                tombstones: [
                    WebCDLSyncTombstone(
                        stableId: local.id,
                        syncVersion: 7,
                        updatedAt: makeTwoWayDate(7),
                        deletedAt: makeTwoWayDate(7)
                    )
                ]
            )
        ]
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(23) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-pull", "before-pull"])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.pulledTombstones, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.pendingSummary.conflictingPulledChanges, 1)
        XCTAssertEqual(summary.lastCursor, "before-pull")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().pendingItems, [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .archive,
                reason: "local_changes_pending",
                serverSyncVersion: 7,
                localBaseSyncVersion: 6
            )
        ])
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [local.id])
    }

    func testWorkflowAutomaticallyResolvesPostPushConflictUsingNewerIPhoneVersion() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        local.updatedAt = makeTwoWayDate(10)
        context.insert(local)
        try context.save()
        let localKey = local.id.uuidString.lowercased()
        let originalEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localKey: 6],
            perCaseLastSyncedAt: [localKey: makeTwoWayDate(6)],
            perCaseProjectionFingerprint: [localKey: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
            perCaseLocalOnlyFingerprint: [localKey: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)]
        ))
        local.status = "rework"
        local.updatedAt = makeTwoWayDate(30)
        try context.save()
        let server = makeTwoWayCase(id: 9, status: "web-review")
        server.updatedAt = makeTwoWayDate(20)
        let serverEnvelope = WebCDLCaseSyncEnvelope(
            row: server,
            sourceDeviceId: "web",
            syncVersion: 7,
            baseSyncVersion: 6
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-push-base",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: "after-conflict-snapshot",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            )
        ]
        var pushCall = 0
        client.pushResponseHandler = { request in
            pushCall += 1
            if pushCall == 1 {
                return WebCDLSyncPushResponse(
                    serverTime: makeTwoWayDate(23),
                    accepted: [],
                    conflicts: [
                        WebCDLSyncConflict(
                            stableId: local.id,
                            operation: .upsert,
                            reason: "server_version_conflict",
                            serverSyncVersion: 7,
                            clientBaseSyncVersion: 6,
                            conflictingFields: ["status"],
                            serverRecord: serverEnvelope,
                            attemptedRecord: request.changes.first?.caseRecord
                        )
                    ],
                    rejected: [],
                    nextCursor: nil
                )
            }

            let accepted = request.changes.map { change in
                var envelope = change.caseRecord
                if var acceptedEnvelope = envelope {
                    acceptedEnvelope.sync.syncVersion = 8
                    acceptedEnvelope.sync.baseSyncVersion = change.baseSyncVersion
                    envelope = acceptedEnvelope
                }
                return WebCDLSyncAcceptedChange(
                    stableId: change.stableId,
                    operation: change.operation,
                    status: "updated",
                    syncVersion: 8,
                    caseRecord: envelope,
                    tombstone: nil
                )
            }
            return WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(24),
                accepted: accepted,
                conflicts: [],
                rejected: [],
                nextCursor: "after-auto-iphone-resolution"
            )
        }
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(25) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-pull", "after-clean-pull", "after-clean-pull", "after-clean-pull"]
        )
        XCTAssertEqual(client.pushRequests.count, 2)
        XCTAssertEqual(client.pushRequests[0].changes.map(\.stableId), [local.id])
        XCTAssertEqual(client.pushRequests[1].changes.map(\.stableId), [local.id])
        XCTAssertEqual(client.pushRequests[1].changes.first?.caseRecord?.record.status, "rework")
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "rework")
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertEqual(summary.conflictsResolved, 1)
        XCTAssertEqual(summary.resolvedUsingIPhone, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-pull")
    }

    func testWorkflowAutomaticallyResolvesPreexistingPendingConflictUsingNewerIPhoneVersion() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        local.updatedAt = makeTwoWayDate(10)
        context.insert(local)
        try context.save()
        let originalEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(makeTwoWayPreexistingConflictState(for: local, originalEnvelope: originalEnvelope))
        local.status = "rework"
        local.updatedAt = makeTwoWayDate(30)
        try context.save()
        let server = makeTwoWayCase(id: 9, status: "web-review")
        server.updatedAt = makeTwoWayDate(20)
        let serverEnvelope = WebCDLCaseSyncEnvelope(
            row: server,
            sourceDeviceId: "web",
            syncVersion: 7,
            baseSyncVersion: 6
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-conflict-snapshot",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(31),
                nextCursor: "before-conflict",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(32),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponseHandler = { request in
            let accepted = request.changes.map { change in
                var envelope = change.caseRecord
                if var acceptedEnvelope = envelope {
                    acceptedEnvelope.sync.syncVersion = 8
                    acceptedEnvelope.sync.baseSyncVersion = change.baseSyncVersion
                    envelope = acceptedEnvelope
                }
                return WebCDLSyncAcceptedChange(
                    stableId: change.stableId,
                    operation: change.operation,
                    status: "updated",
                    syncVersion: 8,
                    caseRecord: envelope,
                    tombstone: nil
                )
            }
            return WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(33),
                accepted: accepted,
                conflicts: [],
                rejected: [],
                nextCursor: "after-auto-iphone-resolution"
            )
        }
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(34) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-conflict", "before-conflict", "before-conflict", "after-clean-pull"]
        )
        XCTAssertEqual(client.pushRequests.count, 2)
        XCTAssertEqual(client.pushRequests[0].changes.map(\.stableId), [local.id])
        XCTAssertEqual(client.pushRequests[0].changes.first?.caseRecord?.record.status, "rework")
        XCTAssertTrue(client.pushRequests[1].changes.isEmpty)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "rework")
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.conflictsResolved, 1)
        XCTAssertEqual(summary.resolvedUsingIPhone, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-pull")
    }

    func testWorkflowKeepsPreexistingPendingConflictWhenTimestampsTie() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        local.updatedAt = makeTwoWayDate(10)
        context.insert(local)
        try context.save()
        let originalEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(makeTwoWayPreexistingConflictState(for: local, originalEnvelope: originalEnvelope))
        local.status = "rework"
        local.updatedAt = makeTwoWayDate(30)
        try context.save()
        let server = makeTwoWayCase(id: 9, status: "web-review")
        server.updatedAt = makeTwoWayDate(30)
        let serverEnvelope = WebCDLCaseSyncEnvelope(
            row: server,
            sourceDeviceId: nil,
            syncVersion: 7,
            baseSyncVersion: 6
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-conflict-snapshot",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            )
        ]
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(34) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["before-conflict"])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.conflictsResolved, 0)
        XCTAssertEqual(summary.resolvedUsingIPhone, 0)
        XCTAssertEqual(summary.resolvedUsingWeb, 0)
        XCTAssertEqual(store.load().pendingItems, [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "server_version_conflict",
                serverSyncVersion: 7,
                localBaseSyncVersion: 6,
                fieldNamesChanged: ["status"]
            )
        ])
        XCTAssertEqual(store.load().lastPullCursor, "before-conflict")
    }

    func testWorkflowLeavesAmbiguousPostPushConflictPendingWhenTimestampsTie() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        local.updatedAt = makeTwoWayDate(10)
        context.insert(local)
        try context.save()
        let localKey = local.id.uuidString.lowercased()
        let originalEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localKey: 6],
            perCaseLastSyncedAt: [localKey: makeTwoWayDate(6)],
            perCaseProjectionFingerprint: [localKey: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
            perCaseLocalOnlyFingerprint: [localKey: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)]
        ))
        local.status = "rework"
        local.updatedAt = makeTwoWayDate(30)
        try context.save()
        let server = makeTwoWayCase(id: 9, status: "web-review")
        server.updatedAt = makeTwoWayDate(30)
        let serverEnvelope = WebCDLCaseSyncEnvelope(
            row: server,
            sourceDeviceId: nil,
            syncVersion: 7,
            baseSyncVersion: 6
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-push-base",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: "after-conflict-snapshot",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            )
        ]
        client.pushResponseHandler = { request in
            WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(23),
                accepted: [],
                conflicts: [
                    WebCDLSyncConflict(
                        stableId: local.id,
                        operation: .upsert,
                        reason: "server_version_conflict",
                        serverSyncVersion: 7,
                        clientBaseSyncVersion: 6,
                        conflictingFields: ["status"],
                        serverRecord: serverEnvelope,
                        attemptedRecord: request.changes.first?.caseRecord
                    )
                ],
                rejected: [],
                nextCursor: nil
            )
        }
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(25) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-pull", "after-clean-pull", "after-clean-pull"]
        )
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertEqual(summary.conflictsResolved, 0)
        XCTAssertEqual(summary.resolvedUsingIPhone, 0)
        XCTAssertEqual(summary.resolvedUsingWeb, 0)
        XCTAssertEqual(store.load().pendingItems, [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "server_version_conflict",
                serverSyncVersion: 7,
                localBaseSyncVersion: 6,
                fieldNamesChanged: ["status"]
            )
        ])
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-pull")
    }

    func testWorkflowAutomaticallyAppliesNewerWebConflictAndContinuesSync() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let local = makeTwoWayCase(id: 9, status: "at-CDL")
        local.updatedAt = makeTwoWayDate(10)
        context.insert(local)
        try context.save()
        let localKey = local.id.uuidString.lowercased()
        let originalEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [localKey: 6],
            perCaseLastSyncedAt: [localKey: makeTwoWayDate(6)],
            perCaseProjectionFingerprint: [localKey: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
            perCaseLocalOnlyFingerprint: [localKey: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)]
        ))
        local.status = "rework"
        local.updatedAt = makeTwoWayDate(10)
        try context.save()
        let server = makeTwoWayCase(id: 9, status: "completed")
        server.updatedAt = makeTwoWayDate(20)
        let serverEnvelope = WebCDLCaseSyncEnvelope(
            row: server,
            sourceDeviceId: "web",
            syncVersion: 7,
            baseSyncVersion: 6
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-web-update",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-web-update",
                hasMore: false,
                cases: [serverEnvelope],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: "after-auto-resolution",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(23),
                nextCursor: "after-clean-push-check",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(24),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(25) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-pull", "before-pull", "before-pull", "after-auto-resolution"]
        )
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pushRequests.first?.changes.isEmpty ?? false)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.status, "completed")
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.conflictsResolved, 1)
        XCTAssertEqual(summary.resolvedUsingWeb, 1)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-push-check")
    }

    func testWorkflowSkipsPushWhenPrePushPullFindsPendingServerChange() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let localRow = makeTwoWayCase(id: 1, status: "at-CDL")
        let serverRow = makeTwoWayCase(id: 2, status: "intake")
        context.insert(localRow)
        try context.save()
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-server-change",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: serverRow,
                        sourceDeviceId: "web",
                        syncVersion: 2,
                        baseSyncVersion: 1
                    )
                ],
                tombstones: []
            )
        ]
        let store = makeTwoWayStateStore()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(24) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "after-clean-pull"])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.lastCursor, "after-clean-pull")
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-pull")
    }

    func testWorkflowDrainsMorePullPagesBeforePush() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let localRow = makeTwoWayCase(id: 1, status: "at-CDL")
        let serverRow = makeTwoWayCase(id: 2, status: "intake")
        let secondServerRow = makeTwoWayCase(id: 3, status: "received")
        context.insert(localRow)
        try context.save()
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-first-page",
                hasMore: true,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: serverRow,
                        sourceDeviceId: "web",
                        syncVersion: 2,
                        baseSyncVersion: 1
                    )
                ],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-second-page",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: secondServerRow,
                        sourceDeviceId: "web",
                        syncVersion: 3,
                        baseSyncVersion: 2
                    )
                ],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: "after-clean-push-check",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let store = makeTwoWayStateStore()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(24) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "after-first-page", "after-second-page"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [localRow.id])
        XCTAssertEqual(summary.pulledCases, 2)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.lastCursor, "after-clean-push-check")
        XCTAssertEqual(rows.map(\.patientId).sorted(), ["SYNTHETIC, S0001", "SYNTHETIC, S0002", "SYNTHETIC, S0003"])
        XCTAssertEqual(store.load().lastPullCursor, "after-clean-push-check")
    }

    func testWorkflowPushesLocalChangesAfterCleanPullAndAdvancesPastOwnEcho() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let localRow = makeTwoWayCase(id: 1, status: "at-CDL")
        context.insert(localRow)
        try context.save()
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-push-base",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(23),
                nextCursor: "after-own-echo",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-id",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    )
                ],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(22),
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
        let store = makeTwoWayStateStore()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(24) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "after-clean-pull", "after-push-base"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.baseCursor, "after-push-base")
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [localRow.id])
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.lastCursor, "after-own-echo")
        XCTAssertEqual(store.load().lastPullCursor, "after-own-echo")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[localRow.id.uuidString.lowercased()], 4)
        XCTAssertEqual(store.load().lastSyncSummary, summary)
    }

    func testWorkflowDrainsMultipleLocalPushBatchesInOneSync() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let localRows = [
            makeTwoWayCase(id: 1, status: "at-CDL"),
            makeTwoWayCase(id: 2, status: "intake"),
            makeTwoWayCase(id: 3, status: "rework")
        ]
        for row in localRows {
            context.insert(row)
        }
        try context.save()
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20),
                nextCursor: "after-clean-pull",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-first-batch",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22),
                nextCursor: "after-first-batch",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(23),
                nextCursor: "after-second-batch",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        var nextSyncVersion = 10
        client.pushResponseHandler = { request in
            let accepted = request.changes.map { change in
                nextSyncVersion += 1
                var envelope = change.caseRecord
                if var acceptedEnvelope = envelope {
                    acceptedEnvelope.sync.syncVersion = nextSyncVersion
                    acceptedEnvelope.sync.baseSyncVersion = change.baseSyncVersion
                    envelope = acceptedEnvelope
                }
                return WebCDLSyncAcceptedChange(
                    stableId: change.stableId,
                    operation: change.operation,
                    status: "updated",
                    syncVersion: nextSyncVersion,
                    caseRecord: envelope,
                    tombstone: nil
                )
            }
            return WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(TimeInterval(nextSyncVersion)),
                accepted: accepted,
                conflicts: [],
                rejected: [],
                nextCursor: "push-cursor"
            )
        }
        let store = makeTwoWayStateStore()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(30) },
            maxPushChangesPerRequest: 2,
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(client.pushRequests.map(\.changes.count), [2, 1])
        let pushedStableIds = client.pushRequests.flatMap { $0.changes.map(\.stableId) }
        XCTAssertEqual(pushedStableIds.count, localRows.count)
        XCTAssertEqual(Set(pushedStableIds), Set(localRows.map(\.id)))
        XCTAssertEqual(summary.preparedLocalChanges, 3)
        XCTAssertEqual(summary.accepted, 3)
        XCTAssertEqual(summary.localCasesScanned, 3)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.lastCursor, "after-second-batch")
        let state = store.load()
        XCTAssertEqual(state.lastPullCursor, "after-second-batch")
        for row in localRows {
            XCTAssertNotNil(state.perCaseServerSyncVersion[row.id.uuidString.lowercased()])
        }
    }

    func testWorkflowRecoversLegacyToothValidationRejectBeforePendingReviewGate() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let overlongTooth = String(repeating: "synthetic-tooth-value-", count: 3)
        let localRow = makeTwoWayCase(id: 1)
        localRow.tooth = "  \(overlongTooth)  "
        context.insert(localRow)
        try context.save()

        let key = localRow.id.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeTwoWayDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: localRow.id,
                    dirtySince: makeTwoWayDate(4),
                    lastKnownLocalUpdatedAt: makeTwoWayDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeTwoWayDate(5),
                    lastErrorReason: "invalid_case_record_tooth",
                    conflictState: .rejected,
                    retryCount: 2
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: localRow.id,
                    operation: .upsert,
                    reason: "invalid_case_record_tooth",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))
        let client = TwoWayFakeWebCDLSyncClient()
        client.pushResponseHandler = { request in
            WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(20),
                accepted: request.changes.map { change in
                    var envelope = change.caseRecord
                    envelope?.sync.syncVersion = 5
                    return WebCDLSyncAcceptedChange(
                        stableId: change.stableId,
                        operation: change.operation,
                        status: "updated",
                        syncVersion: 5,
                        caseRecord: envelope,
                        tombstone: nil
                    )
                },
                conflicts: [],
                rejected: [],
                nextCursor: "after-recovered-push"
            )
        }
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(30) },
            canApplyConflictResolution: { true }
        )

        let summary = try await workflow.sync(in: context)
        let pushedRecord = try XCTUnwrap(client.pushRequests.first?.changes.first?.caseRecord?.record)
        let state = store.load()

        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertNil(pushedRecord.tooth)
        XCTAssertEqual(localRow.tooth, "  \(overlongTooth)  ")
        XCTAssertTrue(state.pendingItems.isEmpty)
        XCTAssertNil(state.changeLedger[key]?.pendingOperation)
        XCTAssertEqual(
            state.changeLedger[key]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertNil(state.changeLedger[key]?.lastErrorReason)
    }

    func testPushCursorResetRunsFullPullBeforeAnyFurtherUpload() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let row = makeTwoWayCase(id: 201, status: "at-CDL")
        context.insert(row)
        try context.save()
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-saved"
        state.feedEpoch = "synthetic-old"
        try store.save(state)
        let client = TwoWayFakeWebCDLSyncClient()
        client.pushError = WebCDLSyncError.cursorReset
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(10), nextCursor: "synthetic-before-push", hasMore: false,
                cases: [], tombstones: [], feedEpoch: "synthetic-old"
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(11), nextCursor: "synthetic-push-base", hasMore: false,
                cases: [], tombstones: [], feedEpoch: "synthetic-old"
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(12), nextCursor: "synthetic-recovered", hasMore: false,
                cases: [], tombstones: [], feedEpoch: "synthetic-new"
            )
        ]
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })

        _ = try await workflow.sync(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), ["synthetic-saved", "synthetic-before-push", nil])
        XCTAssertTrue(client.pullRequests.allSatisfy { $0.stableIds == nil })
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.baseFeedEpoch, "synthetic-old")
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [row.id])
        XCTAssertEqual(store.load().changeLedger[row.id.uuidString.lowercased()]?.pendingOperation, .upsert)
        XCTAssertEqual(store.load().feedEpoch, "synthetic-new")
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-recovered")
    }

    func testMissingRestoredCaseCanBeResentAtBaseZeroThenSyncNormally() async throws {
        try await exerciseMissingRestoredCaseResolution(.useIPhoneVersion)
    }

    func testMissingRestoredCaseRequiresLocalArchiveConfirmationThenSyncsNormally() async throws {
        try await exerciseMissingRestoredCaseResolution(.useWebVersion)
    }

    private func exerciseMissingRestoredCaseResolution(_ choice: WebCDLSyncConflictResolutionChoice) async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let row = makeTwoWayCase(id: 202, status: "at-CDL")
        context.insert(row)
        try context.save()
        let stableId = row.id
        let key = stableId.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-old"
        state.feedEpoch = "synthetic-old"
        state.perCaseServerSyncVersion[key] = 6
        // An earlier pending item for the same ID should acquire the missing-case actions.
        state.pendingItems = [
            WebCDLSyncPendingItem(
                stableId: stableId, operation: .upsert, reason: "server_version_conflict",
                serverSyncVersion: 7, localBaseSyncVersion: 6
            )
        ]
        state.beginRebaseline(epoch: "synthetic-restored")
        try store.save(state)
        let client = TwoWayFakeWebCDLSyncClient()
        let emptyFeed = WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(20), nextCursor: "synthetic-restored", hasMore: false,
            cases: [], tombstones: [], feedEpoch: "synthetic-restored"
        )
        client.pullResponses = [emptyFeed]
        client.targetedPullHandler = { ids in
            XCTAssertEqual(ids, [stableId])
            return emptyFeed
        }
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        _ = try await workflow.sync(in: context)
        XCTAssertEqual(store.load().pendingItems.map(\.reason), ["server_missing_after_rebaseline"])
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [stableId])

        let resolver = WebCDLSyncConflictResolutionService(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        if choice == .useIPhoneVersion {
            client.pushResponse = WebCDLSyncPushResponse(
                serverTime: makeTwoWayDate(21), accepted: [recoveryAcceptance(for: row, version: 1, base: 0)],
                conflicts: [], rejected: [], nextCursor: "synthetic-push", feedEpoch: "synthetic-restored"
            )
            let result = try await resolver.resolve(choice, stableId: stableId, in: context)
            XCTAssertEqual(result.outcome, .resolvedUsingIPhone)
            XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
            XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.sync.stableId, stableId)
            XCTAssertEqual(client.pushRequests.first?.baseFeedEpoch, "synthetic-restored")
            XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 1)
        } else {
            let unconfirmed = try await resolver.resolve(choice, stableId: stableId, in: context)
            XCTAssertEqual(unconfirmed.outcome, .needsFreshPull)
            XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [stableId])
            XCTAssertEqual(store.load().rebaselineReviewStableIds, [stableId])
            client.activeCaseFound = true
            let fenced = try await resolver.resolve(
                choice, stableId: stableId, in: context, confirmedMissingCaseArchive: true
            )
            XCTAssertEqual(fenced.outcome, .needsFreshPull)
            XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [stableId])
            XCTAssertEqual(store.load().rebaselineReviewStableIds, [stableId])
            XCTAssertEqual(client.activeCaseLookups, [stableId])

            client.activeCaseLookupError = WebCDLSyncError.syncDisabled
            let unverified = try await resolver.resolve(
                choice, stableId: stableId, in: context, confirmedMissingCaseArchive: true
            )
            XCTAssertEqual(unverified.outcome, .needsFreshPull)
            XCTAssertEqual(
                unverified.message, "Could not verify whether the case is active on the web. Refresh from web and try again."
            )
            XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.id), [stableId])
            XCTAssertEqual(store.load().rebaselineReviewStableIds, [stableId])
            XCTAssertEqual(store.load().pendingItems.map(\.reason), ["server_missing_after_rebaseline"])
            XCTAssertEqual(client.activeCaseLookups, [stableId, stableId])

            client.activeCaseLookupError = nil
            client.activeCaseFound = false
            let confirmed = try await resolver.resolve(
                choice, stableId: stableId, in: context, confirmedMissingCaseArchive: true
            )
            XCTAssertEqual(confirmed.outcome, .resolvedUsingWeb)
            XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
            XCTAssertNil(store.load().perCaseServerSyncVersion[key])
            XCTAssertNil(store.load().changeLedger[key])
            XCTAssertTrue(client.pushRequests.isEmpty)
        }

        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
        XCTAssertFalse(store.load().rebaselinePending)
        try await assertNormalSyncAfterRecovery(in: context, store: store, client: client, workflow: workflow)
    }

    func testRestoredVersionWithLocalEditsCanResolveUsingIPhoneAndResumeSync() async throws {
        try await exerciseRestoredVersionWithLocalEdits(.useIPhoneVersion)
    }

    func testRestoredVersionWithLocalEditsCanResolveUsingWebAndResumeSync() async throws {
        try await exerciseRestoredVersionWithLocalEdits(.useWebVersion)
    }

    private func exerciseRestoredVersionWithLocalEdits(_ choice: WebCDLSyncConflictResolutionChoice) async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let row = makeTwoWayCase(id: 209)
        let key = row.id.uuidString.lowercased()
        let baseline = WebCDLCaseSyncEnvelope(
            row: row, sourceDeviceId: nil, syncVersion: 6, baseSyncVersion: 5
        )
        context.insert(row)
        try context.save()

        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-old"
        state.feedEpoch = "synthetic-old"
        state.perCaseServerSyncVersion[key] = 6
        state.perCaseProjectionFingerprint[key] = WebCDLSyncProjection.fingerprint(for: baseline.record)
        state.beginRebaseline(epoch: "synthetic-restored")
        try store.save(state)

        row.status = "completed"
        row.shade = "B2"
        row.notes = "Fictional phone-only note"
        row.updatedAt = makeTwoWayDate(19)
        try context.save()

        let serverRow = makeTwoWayCase(id: 209, status: "intake")
        let restored = WebCDLCaseSyncEnvelope(
            row: serverRow, sourceDeviceId: nil, syncVersion: 2, baseSyncVersion: 1
        )
        let page = WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(20), nextCursor: "synthetic-replayed", hasMore: false,
            cases: [restored], tombstones: [], feedEpoch: "synthetic-restored"
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [page]
        client.targetedPullHandler = { ids in
            XCTAssertEqual(ids, [row.id])
            return page
        }
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })

        _ = try await workflow.sync(in: context)
        let held = store.load()
        XCTAssertFalse(held.rebaselinePending)
        XCTAssertEqual(held.rebaselineReviewStableIds, [row.id])
        XCTAssertEqual(held.pendingItems.first?.reason, "server_restored")
        XCTAssertEqual(held.pendingItems.first?.serverSyncVersion, 2)
        XCTAssertEqual(held.perCaseServerSyncVersion[key], 6)
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.shade, "B2")
        XCTAssertTrue(client.pushRequests.isEmpty)

        _ = try await workflow.sync(in: context)
        XCTAssertEqual(store.load().pendingItems, held.pendingItems)
        XCTAssertTrue(client.pushRequests.isEmpty)

        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(21), accepted: [recoveryAcceptance(for: row, version: 3, base: 2)],
            conflicts: [], rejected: [], nextCursor: "synthetic-push", feedEpoch: "synthetic-restored"
        )
        let resolver = WebCDLSyncConflictResolutionService(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        let resolution = try await resolver.resolve(choice, stableId: row.id, in: context)
        let resolved = store.load()
        if choice == .useIPhoneVersion {
            XCTAssertEqual(resolution.outcome, .resolvedUsingIPhone)
            XCTAssertEqual(client.pushRequests.first?.baseFeedEpoch, "synthetic-restored")
            XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 2)
            XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.status, "completed")
            XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.shade, "B2")
            XCTAssertEqual(row.status, "completed")
            XCTAssertEqual(resolved.perCaseServerSyncVersion[key], 3)
            XCTAssertEqual(resolved.changeLedger[key]?.lastKnownServerSyncVersion, 3)
        } else {
            XCTAssertEqual(resolution.outcome, .resolvedUsingWeb)
            XCTAssertTrue(client.pushRequests.isEmpty)
            XCTAssertEqual(row.status, "intake")
            XCTAssertEqual(row.shade, "A2")
            XCTAssertEqual(resolved.perCaseServerSyncVersion[key], 2)
            XCTAssertEqual(resolved.changeLedger[key]?.lastKnownServerSyncVersion, 2)
        }
        XCTAssertEqual(row.notes, "Fictional phone-only note")
        XCTAssertEqual(resolved.lastPullCursor, "synthetic-replayed")
        XCTAssertTrue(resolved.rebaselineReviewStableIds.isEmpty)
        XCTAssertTrue(resolved.pendingItems.isEmpty)
        try await assertNormalSyncAfterRecovery(in: context, store: store, client: client, workflow: workflow)
    }

    func testRestoredActiveCaseCanResolveUsingQueuedIPhoneArchive() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let serverRow = makeTwoWayCase(id: 210, status: "intake")
        let stableId = serverRow.id
        let key = stableId.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.feedEpoch = "synthetic-old"
        state.perCaseServerSyncVersion[key] = 6
        state.changeLedger[key] = WebCDLSyncChangeLedgerEntry(
            stableId: stableId, lastKnownServerSyncVersion: 6, pendingOperation: .archive
        )
        state.beginRebaseline(epoch: "synthetic-restored")
        try store.save(state)

        let restored = WebCDLCaseSyncEnvelope(
            row: serverRow, sourceDeviceId: nil, syncVersion: 2, baseSyncVersion: 1
        )
        let page = WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(20), nextCursor: "synthetic-replayed", hasMore: false,
            cases: [restored], tombstones: [], feedEpoch: "synthetic-restored"
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [page]
        client.targetedPullHandler = { _ in page }
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        _ = try await workflow.sync(in: context)
        XCTAssertEqual(store.load().pendingItems.first?.reason, "server_restored")
        XCTAssertTrue(client.pushRequests.isEmpty)

        let archiveTime = makeTwoWayDate(21)
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: archiveTime, accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: stableId, operation: .archive, status: "archived", syncVersion: 3,
                    caseRecord: nil, tombstone: WebCDLSyncTombstone(
                        stableId: stableId, syncVersion: 3, updatedAt: archiveTime, deletedAt: archiveTime
                    )
                )
            ],
            conflicts: [], rejected: [], nextCursor: "synthetic-archive", feedEpoch: "synthetic-restored"
        )
        let resolver = WebCDLSyncConflictResolutionService(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        let result = try await resolver.resolve(.useIPhoneVersion, stableId: stableId, in: context)

        XCTAssertEqual(result.outcome, .resolvedUsingIPhone)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.operation, .archive)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 2)
        XCTAssertNil(store.load().perCaseServerSyncVersion[key])
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        XCTAssertTrue(store.load().rebaselineReviewStableIds.isEmpty)
    }

    func testUseIPhoneResolvesHeldConflictDuringReplayAndNormalSyncResumes() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let row = makeTwoWayCase(id: 203, status: "at-CDL")
        context.insert(row)
        try context.save()
        let key = row.id.uuidString.lowercased()
        var state = WebCDLSyncState.empty
        state.feedEpoch = "synthetic-old"
        state.perCaseServerSyncVersion[key] = 6
        state.beginRebaseline(epoch: "synthetic-restored")
        let store = makeTwoWayStateStore()
        try store.save(state)
        let restored = WebCDLCaseSyncEnvelope(
            row: makeTwoWayCase(id: 203, status: "intake"), sourceDeviceId: nil,
            syncVersion: 2, baseSyncVersion: 1
        )
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20), nextCursor: "synthetic-page-two", hasMore: true,
                cases: [restored], tombstones: [], feedEpoch: "synthetic-restored"
            ),
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21), nextCursor: "synthetic-complete", hasMore: false,
                cases: [], tombstones: [], feedEpoch: "synthetic-restored"
            )
        ]
        client.targetedPullHandler = { ids in
            XCTAssertEqual(ids, [restored.sync.stableId])
            return WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(20), nextCursor: nil, hasMore: false,
                cases: [restored], tombstones: [], feedEpoch: "synthetic-restored"
            )
        }
        let replay = WebCDLSyncPullApplyWorkflow(
            clientId: "synthetic", client: client, stateStore: store, maxPullPagesPerRun: 1
        )
        _ = try await replay.applyPulledChanges(in: context)
        XCTAssertTrue(store.load().rebaselinePending)
        XCTAssertEqual(store.load().rebaselineCursor, "synthetic-page-two")
        XCTAssertEqual(store.load().rebaselineReviewStableIds, [row.id])
        XCTAssertEqual(row.status, "at-CDL")
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(20), accepted: [recoveryAcceptance(for: row, version: 3, base: 2)],
            conflicts: [], rejected: [], nextCursor: "synthetic-push", feedEpoch: "synthetic-restored"
        )

        let resolver = WebCDLSyncConflictResolutionService(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        let resolution = try await resolver.resolve(.useIPhoneVersion, stableId: row.id, in: context)
        XCTAssertEqual(resolution.outcome, .resolvedUsingIPhone)
        XCTAssertEqual(client.pushRequests.first?.baseFeedEpoch, "synthetic-restored")
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 2)

        _ = try await replay.applyPulledChanges(in: context)
        XCTAssertFalse(store.load().rebaselinePending)
        XCTAssertEqual(store.load().feedEpoch, "synthetic-restored")
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-complete")
        XCTAssertTrue(store.load().pendingItems.isEmpty)
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })
        try await assertNormalSyncAfterRecovery(in: context, store: store, client: client, workflow: workflow)
    }

    func testAcceptedPushIsRecordedBeforeReplayingResponseEpoch() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let row = makeTwoWayCase(id: 204, status: "at-CDL")
        context.insert(row)
        try context.save()
        let store = makeTwoWayStateStore()
        let client = TwoWayFakeWebCDLSyncClient()
        let accepted = recoveryAcceptance(for: row, version: 1, base: 0)
        let echo = try XCTUnwrap(accepted.caseRecord)
        let legacyPull = WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(20), nextCursor: "synthetic-legacy", hasMore: false,
            cases: [], tombstones: []
        )
        client.pullResponses = [
            legacyPull, legacyPull,
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(22), nextCursor: "synthetic-replayed", hasMore: false,
                cases: [echo], tombstones: [], feedEpoch: "synthetic-restored"
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(21), accepted: [accepted], conflicts: [], rejected: [],
            nextCursor: "synthetic-push", feedEpoch: "synthetic-restored"
        )
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })

        let result = try await workflow.sync(in: context)

        XCTAssertTrue(result.replayedFeed)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertNil(client.pushRequests.first?.baseFeedEpoch)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "synthetic-legacy", nil])
        let key = row.id.uuidString.lowercased()
        XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 1)
        XCTAssertNil(store.load().changeLedger[key]?.pendingOperation)
        XCTAssertFalse(store.load().rebaselinePending)
        XCTAssertTrue(store.load().pendingItems.isEmpty)
    }

    private func assertNormalSyncAfterRecovery(
        in context: ModelContext,
        store: WebCDLSyncStateStore,
        client: TwoWayFakeWebCDLSyncClient,
        workflow: WebCDLSyncTwoWayWorkflow
    ) async throws {
        let local = makeTwoWayCase(id: 205, status: "at-CDL")
        context.insert(local)
        try context.save()
        let web = makeTwoWayCase(id: 206, status: "intake")
        let localAcceptance = recoveryAcceptance(for: local, version: 1, base: 0)
        let webCase = try XCTUnwrap(recoveryAcceptance(for: web, version: 1, base: 0).caseRecord)
        let pull = WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(23), nextCursor: "synthetic-incremental", hasMore: false,
            cases: [webCase], tombstones: [], feedEpoch: "synthetic-restored"
        )
        var empty = pull
        empty.cases = []
        var echo = pull
        echo.cases = [try XCTUnwrap(localAcceptance.caseRecord)]
        echo.nextCursor = "synthetic-incremental-echo"
        client.pullResponses = [pull, empty, echo]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeTwoWayDate(24), accepted: [localAcceptance], conflicts: [], rejected: [],
            nextCursor: "synthetic-new-push", feedEpoch: "synthetic-restored"
        )
        let previousPushCount = client.pushRequests.count

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(summary.pulledCases, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(client.pushRequests.count, previousPushCount + 1)
        XCTAssertEqual(client.pushRequests.last?.changes.map(\.stableId), [local.id])
        XCTAssertEqual(store.load().lastPullCursor, "synthetic-incremental-echo")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 1)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).contains { $0.id == web.id })
    }

    private func recoveryAcceptance(for row: CDLCaseLog, version: Int, base: Int) -> WebCDLSyncAcceptedChange {
        WebCDLSyncAcceptedChange(
            stableId: row.id, operation: .upsert, status: "updated", syncVersion: version,
            caseRecord: WebCDLCaseSyncEnvelope(
                row: row, sourceDeviceId: "synthetic", syncVersion: version, baseSyncVersion: base
            ),
            tombstone: nil
        )
    }

    func testLegacyPrePushPullOmitsEpochWithoutForgettingConfirmedEpoch() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let store = makeTwoWayStateStore()
        var state = WebCDLSyncState.empty
        state.lastPullCursor = "synthetic-saved"
        state.feedEpoch = "synthetic-confirmed"
        try store.save(state)
        let client = TwoWayFakeWebCDLSyncClient()
        let workflow = WebCDLSyncTwoWayWorkflow(clientId: "synthetic", client: client, stateStore: store, canApplyConflictResolution: { true })

        _ = try await workflow.sync(in: context)

        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertNil(client.pushRequests.first?.baseFeedEpoch)
        XCTAssertEqual(store.load().feedEpoch, "synthetic-confirmed")
    }

}

private final class TwoWayFakeWebCDLSyncClient: WebCDLSyncClienting, WebCDLActiveCaseLookupClienting {
    var activeCaseFound = false
    var activeCaseLookupError: Error?
    var activeCaseLookups: [UUID] = []
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pullError: Error?
    var pushError: Error?
    var targetedPullHandler: (([UUID]) throws -> WebCDLSyncPullResponse)?
    var pushResponseHandler: ((WebCDLSyncPushRequest) -> WebCDLSyncPushResponse)?
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeTwoWayDate(1),
        accepted: [],
        conflicts: [],
        rejected: [],
        nextCursor: nil
    )

    func activeCaseExists(_ stableId: UUID) async throws -> Bool {
        activeCaseLookups.append(stableId)
        if let activeCaseLookupError { throw activeCaseLookupError }
        return activeCaseFound
    }

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        pullRequests.append(request)
        if let pullError { throw pullError }
        if let stableIds = request.stableIds, let targetedPullHandler {
            return try targetedPullHandler(stableIds)
        }
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return WebCDLSyncPullResponse(
            serverTime: makeTwoWayDate(1),
            nextCursor: request.sinceCursor,
            hasMore: false,
            cases: [],
            tombstones: []
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        pushRequests.append(request)
        if let pushError { throw pushError }
        if let pushResponseHandler {
            return pushResponseHandler(request)
        }
        return pushResponse
    }
}

private func makeTwoWayPreexistingConflictState(
    for local: CDLCaseLog,
    originalEnvelope: WebCDLCaseSyncEnvelope
) -> WebCDLSyncState {
    let key = local.id.uuidString.lowercased()
    return WebCDLSyncState(
        lastPullCursor: "before-conflict",
        lastSuccessfulSyncAt: makeTwoWayDate(8),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: 6],
        perCaseLastSyncedAt: [key: makeTwoWayDate(6)],
        perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: originalEnvelope.record)],
        perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: local)],
        changeLedger: [
            key: WebCDLSyncChangeLedgerEntry(
                stableId: local.id,
                dirtySince: makeTwoWayDate(11),
                lastKnownLocalUpdatedAt: local.updatedAt,
                lastKnownServerSyncVersion: 7,
                pendingOperation: .upsert,
                lastAttemptedAt: makeTwoWayDate(12),
                lastErrorReason: "server_version_conflict",
                conflictState: .conflicted
            )
        ],
        pendingItems: [
            WebCDLSyncPendingItem(
                stableId: local.id,
                operation: .upsert,
                reason: "server_version_conflict",
                serverSyncVersion: 7,
                localBaseSyncVersion: 6,
                fieldNamesChanged: ["status"]
            )
        ]
    )
}

private func makeTwoWayContainer() throws -> ModelContainer {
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

private func makeTwoWayStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncTwoWayWorkflowTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func makeTwoWayCase(
    id: Int,
    status: String = "at-CDL"
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeTwoWayDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeTwoWayDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeTwoWayDate(5) : nil,
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeTwoWayDate(6),
        needsReview: false,
        createdAt: makeTwoWayDate(3),
        updatedAt: makeTwoWayDate(4)
    )
}

private func makeTwoWayDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
