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
            improvementRecorder: recorder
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
            improvementRecorder: recorder
        )

        do {
            _ = try await workflow.sync(in: context)
            XCTFail("Expected sync to fail")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .networkUnavailable)
        }

        XCTAssertEqual(recorder.events.map(\.eventType), [.workflowStarted, .syncFailed, .workflowAbandoned])
        XCTAssertEqual(recorder.events.filter { $0.eventType == .syncFailed }.count, 1)
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
        XCTAssertEqual(recorder.events[0].stage, .capture)
        XCTAssertEqual(recorder.events[1].errorCode, .network)
        XCTAssertEqual(recorder.events[2].stage, .transport)
        XCTAssertEqual(recorder.events[2].outcomeCode, .retryableFailure)
        XCTAssertEqual(recorder.events[2].errorCode, .network)
        XCTAssertTrue(recorder.events.allSatisfy { $0.workflow == .sync && $0.fieldKey == nil && $0.count == nil })
    }

    func testWorkflowLifecycleDurationUsesMonotonicUptimeNotWallClock() async throws {
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullError = WebCDLSyncError.networkUnavailable
        let recorder = CapturingImprovementEventRecorder()
        // Wall clock jumps forward 10 minutes between reads (e.g. a clock adjustment);
        // uptime advances only 2 seconds across the run.
        final class ReadCounter { var value = 0 }
        let wallClockReads = ReadCounter()
        let uptimeReads = ReadCounter()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            client: client,
            stateStore: makeTwoWayStateStore(),
            now: {
                wallClockReads.value += 1
                return makeTwoWayDate(23).addingTimeInterval(TimeInterval(wallClockReads.value) * 600)
            },
            improvementRecorder: recorder,
            improvementUptime: {
                uptimeReads.value += 1
                return uptimeReads.value == 1 ? 1_000 : 1_002
            }
        )

        do {
            _ = try await workflow.sync(in: context)
            XCTFail("Expected sync to fail")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .networkUnavailable)
        }

        let finish = try XCTUnwrap(recorder.events.last)
        XCTAssertEqual(finish.eventType, .workflowAbandoned)
        XCTAssertEqual(finish.durationBucket, .from1sTo5s)
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
    }

    func testWorkflowAppliesServerInsertBeforePushCycleAndDoesNotEchoItBack() async throws {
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
            improvementRecorder: recorder,
            improvementUptime: { 1_000 }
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
        XCTAssertEqual(recorder.events.map(\.eventType), [.workflowStarted, .syncSucceeded, .workflowCompleted])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
        XCTAssertTrue(recorder.events.allSatisfy { $0.workflow == .sync })
        XCTAssertEqual(recorder.events[0].stage, .capture)
        XCTAssertEqual(recorder.events[1].stage, .transport)
        XCTAssertEqual(recorder.events[2].stage, .transport)
        XCTAssertEqual(recorder.events[2].outcomeCode, .success)
        XCTAssertEqual(recorder.events[2].durationBucket, .under1s)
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
            now: { makeTwoWayDate(23) }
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
            now: { makeTwoWayDate(23) }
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
            now: { makeTwoWayDate(25) }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-pull", "after-clean-pull", "after-clean-pull"]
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
        XCTAssertEqual(store.load().lastPullCursor, "after-auto-iphone-resolution")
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
            now: { makeTwoWayDate(34) }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-conflict", "after-auto-iphone-resolution", "after-clean-pull"]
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
            now: { makeTwoWayDate(34) }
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

    func testPendingReviewSyncWithZeroConflictsCompletesAsPartialNotSuccess() async throws {
        // Same synthetic setup as the tie test above: a pre-existing pending conflict that
        // automatic resolution cannot settle, so push never runs and the summary has
        // zero conflicts but one change still pending review.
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
        let client = TwoWayFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeTwoWayDate(21),
                nextCursor: "after-conflict-snapshot",
                hasMore: false,
                cases: [WebCDLCaseSyncEnvelope(
                    row: server,
                    sourceDeviceId: nil,
                    syncVersion: 7,
                    baseSyncVersion: 6
                )],
                tombstones: []
            )
        ]
        let recorder = CapturingImprovementEventRecorder()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(34) },
            improvementRecorder: recorder,
            improvementUptime: { 1_000 }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(recorder.events.map(\.eventType), [.workflowStarted, .syncSucceeded, .workflowCompleted])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
        XCTAssertEqual(recorder.events.last?.stage, .transport)
        XCTAssertEqual(recorder.events.last?.outcomeCode, .partial)
    }

    func testLifecycleCompletionOutcomeIsSuccessOnlyForCleanSync() {
        func summary(
            status: WebCDLSyncSummary.Status = .synced,
            pendingApply: Int = 0,
            conflicts: Int = 0,
            rejected: Int = 0,
            pendingSummary: WebCDLSyncPendingSummary = .empty,
            retriablePending: Int = 0,
            nonRetriablePending: Int = 0
        ) -> WebCDLSyncSummary {
            WebCDLSyncSummary(
                status: status,
                pulledCases: 0,
                pulledTombstones: 0,
                pulledChangesPendingApply: pendingApply,
                preparedLocalChanges: 0,
                accepted: 0,
                conflicts: conflicts,
                rejected: rejected,
                pendingSummary: pendingSummary,
                retriablePending: retriablePending,
                nonRetriablePending: nonRetriablePending,
                lastCursor: nil,
                completedAt: nil
            )
        }
        var pushRejected = WebCDLSyncPendingSummary.empty
        pushRejected.pushRejected = 1
        var pushConflict = WebCDLSyncPendingSummary.empty
        pushConflict.pushConflicts = 1
        var needsApply = WebCDLSyncPendingSummary.empty
        needsApply.pulledChangesNeedingApply = 1

        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary()), .success)
        // Rejected changes with zero conflicts are not a full success.
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(rejected: 1)), .partial)
        XCTAssertEqual(
            WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(pendingSummary: pushRejected)),
            .partial
        )
        // Pending review / apply with zero conflicts is partial.
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(pendingApply: 1)), .partial)
        XCTAssertEqual(
            WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(pendingSummary: needsApply)),
            .partial
        )
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(conflicts: 1)), .partial)
        XCTAssertEqual(
            WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(pendingSummary: pushConflict)),
            .partial
        )
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(retriablePending: 1)), .partial)
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(nonRetriablePending: 1)), .partial)
        // Nothing ran: the caller abandons with not_measured instead of completing.
        XCTAssertNil(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(status: .disabled)))
        XCTAssertNil(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary(status: .previewed)))
    }

    func testSyncDeferredByRetryBackoffCompletesAsPartialNotSuccess() async throws {
        // A synthetic local change is waiting on retry backoff (next retry after `now`),
        // so the foreground sync skips it: zero conflicts/rejected, nothing pending apply,
        // but one change still waiting to retry. The final two-way summary must carry that
        // backlog and the run must complete as partial, not success.
        let container = try makeTwoWayContainer()
        let context = ModelContext(container)
        let waitingRow = makeTwoWayCase(id: 1, status: "at-CDL")
        context.insert(waitingRow)
        try context.save()
        let key = waitingRow.id.uuidString.lowercased()
        let store = makeTwoWayStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: waitingRow.id,
                    dirtySince: makeTwoWayDate(4),
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeTwoWayDate(10),
                    retryCount: 1,
                    nextRetryAfter: makeTwoWayDate(500),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        let client = TwoWayFakeWebCDLSyncClient()
        let recorder = CapturingImprovementEventRecorder()
        let workflow = WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "iphone-local-client-id",
            sourceDeviceId: "iphone-device-id",
            client: client,
            stateStore: store,
            now: { makeTwoWayDate(30) },
            honorRetryBackoff: true,
            improvementRecorder: recorder,
            improvementUptime: { 1_000 }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertTrue(client.pushRequests.flatMap(\.changes).isEmpty, "Waiting retry must be deferred")
        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(summary.rejected, 0)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(summary.retriablePending, 1)
        XCTAssertEqual(summary.nextRetryAt, makeTwoWayDate(500))
        XCTAssertEqual(store.load().lastSyncSummary?.retriablePending, 1)
        XCTAssertEqual(WebCDLSyncTwoWayWorkflow.lifecycleCompletionOutcome(for: summary), .partial)
        XCTAssertEqual(recorder.events.map(\.eventType), [.workflowStarted, .syncSucceeded, .workflowCompleted])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
        XCTAssertEqual(recorder.events.last?.outcomeCode, .partial)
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
            now: { makeTwoWayDate(25) }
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
            now: { makeTwoWayDate(25) }
        )

        let summary = try await workflow.sync(in: context)

        XCTAssertEqual(
            client.pullRequests.map(\.sinceCursor),
            ["before-pull", "before-pull", "after-web-update", "after-auto-resolution"]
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
            now: { makeTwoWayDate(24) }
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
            now: { makeTwoWayDate(24) }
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
            now: { makeTwoWayDate(24) }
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
            maxPushChangesPerRequest: 2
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
            now: { makeTwoWayDate(30) }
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
}

private final class TwoWayFakeWebCDLSyncClient: WebCDLSyncClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pullError: Error?
    var pushResponseHandler: ((WebCDLSyncPushRequest) -> WebCDLSyncPushResponse)?
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeTwoWayDate(1),
        accepted: [],
        conflicts: [],
        rejected: [],
        nextCursor: nil
    )

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        pullRequests.append(request)
        if let pullError { throw pullError }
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
