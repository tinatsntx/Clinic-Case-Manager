import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncManualActionRunnerTests: XCTestCase {
    func testSuccessfulSyncClearsReferenceFromEarlierServerFailure() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let store = makeManualRunnerStateStore()
        defer { store.clear() }
        let emptyPull = #"{"serverTime":"2026-01-01T00:00:00Z","nextCursor":"synthetic-cursor","hasMore":false,"cases":[],"tombstones":[]}"#
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (500, #"{"failureCode":"cdl_sync_pull_failed"}"#),
            (200, emptyPull),
            (200, emptyPull),
            // Sync Now always pushes, even with no local changes.
            (200, #"{"serverTime":"2026-01-01T00:00:00Z","accepted":[],"conflicts":[],"rejected":[]}"#),
            (404, "{}"), // Clinic settings are disabled.
            (404, "{}"), // Authoritative contacts are disabled.
            (404, "{}"), // Patients are disabled.
            (404, "{}"), // Tasks are disabled.
            (404, "{}"), // Assets are disabled.
            (200, "{}"),
            (500, "{}")
        ])
        let requestId = "abcdef12-0000-4000-b000-000000000001"
        http.headers = ["X-Request-Id": requestId]
        let runner = WebCDLSyncManualActionRunner(
            isEnabled: true,
            backendURLString: WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: "synthetic-token",
            isPaused: false,
            completeSnapshotSyncApproved: true,
            deviceRecordPushEnabled: { true },
            sourceDeviceId: "iphone-synthetic",
            clientFactory: WebCDLSyncManualClientFactory(httpClient: http),
            stateStoreFactory: { _, _ in store },
            // The final resolution-requests fetch only runs for a verified conflict resolver.
            canApplyConflictResolution: { true }
        )

        do {
            _ = try await runner.syncNow(in: context)
            XCTFail("Expected the first sync to fail.")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .serverUnavailable)
        }
        XCTAssertEqual(store.supportReference()?.requestId, requestId)
        XCTAssertEqual(store.supportReference()?.failureCode, "cdl_sync_pull_failed")

        let summary = try await runner.syncNow(in: context)
        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(http.requests.last?.url?.path, "/v1/sync/pending-reviews/resolution-requests")
        XCTAssertNil(store.supportReference())
    }

    func testPreviewRefusesDisabledGateBeforeNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let runner = makeManualRunner(isEnabled: false, clientFactory: factory)

        do {
            _ = try await runner.preview(in: context)
            XCTFail("Expected disabled manual sync to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .disabled)
        }
        XCTAssertEqual(factory.makeClientCallCount, 0)
    }

    func testPreviewPullsAndStoresCountOnlySummaryWhenGateEnabled() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(makeManualRunnerCase(id: 1))
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "preview-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let factory = ManualRunnerFakeClientFactory(client: client)
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(clientFactory: factory, stateStore: store)

        let summary = try await runner.preview(in: context)

        XCTAssertEqual(summary.status, .previewed)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.pulledCases, 0)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().lastSyncSummary, summary)
    }

    func testPreviewTreatsLocalRowsAsCompleteSnapshotForArchives() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let archiveId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "preview-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let store = makeManualRunnerStateStore()
        try store.save(manualRunnerTrackedArchiveState(stableId: archiveId))
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.preview(in: context)

        XCTAssertEqual(summary.status, .previewed)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().lastSyncSummary, summary)
    }

    func testSyncNowRunsPullApplyThenPushWithStoredConnection() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        context.insert(localRow)
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "pull-apply-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(22),
                nextCursor: "after-own-echo",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    )
                ],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(23),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: localRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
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
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.syncNow(in: context)

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "pull-apply-cursor", "coordinator-cursor"])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.stableId, localRow.id)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.sync.sourceDeviceId, "iphone-device-under-test")
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.deviceId, "iphone-device-under-test")
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.counts.casesOpen, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(summary.lastCursor, "after-own-echo")
        XCTAssertEqual(store.load().lastPullCursor, "after-own-echo")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[localRow.id.uuidString.lowercased()], 4)
    }

    func testSyncNowSurfacesDashboardSnapshotUploadFailure() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        context.insert(localRow)
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "pull-apply-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(22),
                nextCursor: "after-own-echo",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 4,
                        baseSyncVersion: 3
                    )
                ],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(23),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: localRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 4,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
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
        client.dashboardSnapshotError = WebCDLSyncError.invalidResponse
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        do {
            _ = try await runner.syncNow(in: context)
            XCTFail("Expected dashboard snapshot upload failure to surface.")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .invalidResponse)
        }

        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(store.load().lastPullCursor, "after-own-echo")
    }

    func testSyncNowDoesNotSendUnchangedRowsAfterAcceptedLedgerState() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        context.insert(localRow)
        try context.save()
        let key = localRow.id.uuidString.lowercased()
        let syncedRecord = WebCDLCaseSyncEnvelope(
            row: localRow,
            sourceDeviceId: "iphone-device-under-test",
            syncVersion: 4,
            baseSyncVersion: 4,
            lastSyncedAt: localRow.updatedAt
        ).record
        let store = makeManualRunnerStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeManualRunnerDate(12),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            perCaseLastSyncedAt: [key: localRow.updatedAt],
            perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: syncedRecord)]
        ))
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "pull-apply-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.syncNow(in: context)

        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pushRequests.first?.changes.isEmpty ?? false)
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.counts.casesOpen, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.deviceId, "iphone-device-under-test")
        XCTAssertEqual(summary.localCasesScanned, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(summary.unchangedLocalCasesNotSent, 1)
        XCTAssertEqual(summary.accepted, 0)
        XCTAssertEqual(
            store.load().changeLedger[key]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertNil(store.load().changeLedger[key]?.pendingOperation)
    }

    func testRefreshFromServerOnlyPullsWithoutPushingLocalRows() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(makeManualRunnerCase(id: 1))
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "refresh-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.refreshFromServerOnly(in: context)

        XCTAssertEqual(summary.status, .synced)
        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "refresh-cursor")
    }

    func testRefreshFromServerOnlySurfacesDashboardSnapshotUploadFailure() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(makeManualRunnerCase(id: 1))
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "refresh-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.dashboardSnapshotError = WebCDLSyncError.invalidResponse
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        do {
            _ = try await runner.refreshFromServerOnly(in: context)
            XCTFail("Expected dashboard snapshot upload failure to surface.")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .invalidResponse)
        }

        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil])
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(store.load().lastPullCursor, "refresh-cursor")
    }

    func testRefreshFromServerOnlyRequiresApprovalBeforeNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            completeSnapshotSyncApproved: false,
            clientFactory: factory,
            authTokenProvider: tokenCounter.token
        )

        do {
            _ = try await runner.refreshFromServerOnly(in: context)
            XCTFail("Expected missing complete snapshot approval to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .missingCompleteSnapshotApproval)
        }

        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
    }

    func testUploadDashboardSnapshotSendsCountsWithoutPullingOrPushing() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(Patient(firstName: "Synthetic", lastName: "Patient"))
        context.insert(makeManualRunnerCase(id: 1))
        let completedCase = makeManualRunnerCase(id: 2)
        completedCase.status = " completed "
        context.insert(completedCase)
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        let factory = ManualRunnerFakeClientFactory(client: client)
        let runner = makeManualRunner(clientFactory: factory)

        try await runner.uploadDashboardSnapshot(in: context)

        XCTAssertTrue(client.pullRequests.isEmpty)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.deviceId, "iphone-device-under-test")
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.schemaVersion, 2)
        XCTAssertEqual(
            client.dashboardSnapshotRequests.first?.overdue?.policyVersion,
            WebCDLDashboardSnapshotOverdue.currentPolicyVersion
        )
        XCTAssertTrue(client.dashboardSnapshotRequests.first?.overdue?.caseStableIds.isEmpty == true)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.counts.patients, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.counts.casesOpen, 1)
    }

    func testUploadDashboardSnapshotFallsBackToLegacyCountOnlyContractForOlderBackend() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(makeManualRunnerCase(id: 1))
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.dashboardSnapshotErrors = [WebCDLDashboardSnapshotUploadError.unsupportedContract]
        let runner = makeManualRunner(clientFactory: ManualRunnerFakeClientFactory(client: client))

        try await runner.uploadDashboardSnapshot(in: context)

        XCTAssertEqual(client.dashboardSnapshotRequests.map(\.schemaVersion), [2, 1])
        XCTAssertNotNil(client.dashboardSnapshotRequests.first?.overdue)
        XCTAssertNil(client.dashboardSnapshotRequests.last?.overdue)
        XCTAssertEqual(
            client.dashboardSnapshotRequests.first?.counts,
            client.dashboardSnapshotRequests.last?.counts
        )
    }

    func testUploadDashboardSnapshotSurfacesBackendFailure() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.dashboardSnapshotError = WebCDLSyncError.invalidResponse
        let factory = ManualRunnerFakeClientFactory(client: client)
        let runner = makeManualRunner(clientFactory: factory)

        do {
            try await runner.uploadDashboardSnapshot(in: context)
            XCTFail("Expected dashboard snapshot upload failure to throw.")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .invalidResponse)
        }

        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
    }

    func testUploadDashboardSnapshotRequiresApprovalBeforeNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            completeSnapshotSyncApproved: false,
            clientFactory: factory,
            authTokenProvider: tokenCounter.token
        )

        do {
            try await runner.uploadDashboardSnapshot(in: context)
            XCTFail("Expected missing complete snapshot approval to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .missingCompleteSnapshotApproval)
        }

        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
    }

    func testSyncNowTreatsLocalRowsAsCompleteSnapshotForArchives() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let archiveId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "pull-apply-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(22),
                nextCursor: "after-archive-echo",
                hasMore: false,
                cases: [],
                tombstones: [
                    WebCDLSyncTombstone(
                        stableId: archiveId,
                        syncVersion: 7,
                        updatedAt: makeManualRunnerDate(23),
                        deletedAt: makeManualRunnerDate(23)
                    )
                ]
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(23),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: archiveId,
                    operation: .archive,
                    status: "archived",
                    syncVersion: 7,
                    caseRecord: nil,
                    tombstone: WebCDLSyncTombstone(
                        stableId: archiveId,
                        syncVersion: 7,
                        updatedAt: makeManualRunnerDate(23),
                        deletedAt: makeManualRunnerDate(23)
                    )
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "push-cursor"
        )
        let store = makeManualRunnerStateStore()
        try store.save(manualRunnerTrackedArchiveState(stableId: archiveId))
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.syncNow(in: context)

        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.operation, .archive)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.lastCursor, "after-archive-echo")
        XCTAssertNil(store.load().perCaseServerSyncVersion[archiveId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[archiveId.uuidString.lowercased()])
    }

    func testSyncNowRefusesPausedOrMissingToken() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let paused = makeManualRunner(isPaused: true, clientFactory: factory)
        let missingToken = makeManualRunner(token: " ", clientFactory: factory)

        do {
            _ = try await paused.syncNow(in: context)
            XCTFail("Expected paused manual sync to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .paused)
        }

        do {
            _ = try await missingToken.syncNow(in: context)
            XCTFail("Expected missing-token manual sync to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .missingAuthToken)
        }

        XCTAssertEqual(factory.makeClientCallCount, 0)
    }

    func testSyncNowRequiresCompleteSnapshotApprovalBeforeNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        context.insert(makeManualRunnerCase(id: 1))
        try context.save()
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            completeSnapshotSyncApproved: false,
            clientFactory: factory,
            authTokenProvider: tokenCounter.token
        )

        do {
            _ = try await runner.syncNow(in: context)
            XCTFail("Expected missing complete snapshot approval to throw.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .missingCompleteSnapshotApproval)
        }

        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
    }

    func testSyncNowRecordsRetryMetadataWhenPushFails() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        context.insert(localRow)
        try context.save()
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "pull-apply-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushError = WebCDLSyncError.serverUnavailable
        let store = makeManualRunnerStateStore()
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        do {
            _ = try await runner.syncNow(in: context)
            XCTFail("Expected push failure.")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .serverUnavailable)
        }

        let key = localRow.id.uuidString.lowercased()
        let entry = try XCTUnwrap(store.load().changeLedger[key])
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertEqual(entry.pendingOperation, .upsert)
        XCTAssertEqual(entry.retryCount, 1)
        XCTAssertEqual(entry.lastAttemptedAt, makeManualRunnerDate(30))
        XCTAssertEqual(entry.lastRetryCategory, .serverUnavailable)
        XCTAssertEqual(entry.lastRetryReason, WebCDLSyncRetryCategory.serverUnavailable.rawValue)
        XCTAssertEqual(entry.nextRetryAfter, makeManualRunnerDate(45))
    }

    func testRetryTrackedPendingChangesOnlyDoesNotScanOrPushFreshLocalRows() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let retryRow = makeManualRunnerCase(id: 1)
        let freshRow = makeManualRunnerCase(id: 2)
        context.insert(retryRow)
        context.insert(freshRow)
        try context.save()
        let retryKey = retryRow.id.uuidString.lowercased()
        let freshKey = freshRow.id.uuidString.lowercased()
        let store = makeManualRunnerStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeManualRunnerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [retryKey: 4],
            changeLedger: [
                retryKey: WebCDLSyncChangeLedgerEntry(
                    stableId: retryRow.id,
                    dirtySince: makeManualRunnerDate(11),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeManualRunnerDate(12),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                ),
                freshKey: WebCDLSyncChangeLedgerEntry(
                    stableId: freshRow.id,
                    dirtySince: makeManualRunnerDate(12),
                    pendingOperation: .upsert
                )
            ]
        ))
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "retry-pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "retry-follow-up",
                hasMore: false,
                cases: [
                    WebCDLCaseSyncEnvelope(
                        row: retryRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 5,
                        baseSyncVersion: 4
                    )
                ],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(22),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: retryRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 5,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: retryRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 5,
                        baseSyncVersion: 4
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "retry-push-cursor"
        )
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store
        )

        let summary = try await runner.retryTrackedPendingChangesOnly(in: context)

        XCTAssertEqual(summary.localCasesScanned, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [retryRow.id])
        XCTAssertEqual(store.load().changeLedger[freshKey]?.pendingOperation, .upsert)
        XCTAssertNil(store.load().changeLedger[retryKey]?.pendingOperation)
    }

    func testRetryTrackedPendingChangesOnlySkipsNoDueRetryWithoutTokenOrNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let store = makeManualRunnerStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeManualRunnerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            clientFactory: factory,
            stateStore: store,
            authTokenProvider: tokenCounter.token
        )

        let summary = try await runner.retryTrackedPendingChangesOnly(in: context)

        XCTAssertEqual(summary.preparedLocalChanges, 0)
        XCTAssertEqual(summary.retriablePending, 0)
        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
    }

    func testRetryTrackedPendingChangesOnlyDrainsRecoveredLegacyValidationReview() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        localRow.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        context.insert(localRow)
        try context.save()
        let key = localRow.id.uuidString.lowercased()
        let store = makeManualRunnerStateStore()
        let unresolvedId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-retry",
            lastSuccessfulSyncAt: makeManualRunnerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: localRow.id,
                    dirtySince: makeManualRunnerDate(11),
                    lastKnownLocalUpdatedAt: localRow.updatedAt,
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeManualRunnerDate(12),
                    lastErrorReason: "invalid_case_record_tooth",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: localRow.id,
                    operation: .upsert,
                    reason: "invalid_case_record_tooth",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                ),
                WebCDLSyncPendingItem(
                    stableId: unresolvedId,
                    operation: .upsert,
                    reason: "manual_review_required",
                    serverSyncVersion: 8,
                    localBaseSyncVersion: 7
                )
            ]
        ))
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(12),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: localRow.id,
                    operation: .upsert,
                    status: "updated",
                    syncVersion: 5,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 5,
                        baseSyncVersion: 4
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "retry-push-cursor"
        )
        let factory = ManualRunnerFakeClientFactory(client: client)
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            clientFactory: factory,
            stateStore: store,
            authTokenProvider: tokenCounter.token
        )

        let summary = try await runner.retryTrackedPendingChangesOnly(in: context)

        let state = store.load()
        XCTAssertEqual(summary.pulledChangesPendingApply, 1)
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(state.pendingItems.map(\.stableId), [unresolvedId])
        XCTAssertNil(state.changeLedger[key]?.pendingOperation)
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [localRow.id])
        XCTAssertEqual(client.dashboardSnapshotRequests.count, 1)
        XCTAssertEqual(client.dashboardSnapshotRequests.first?.counts.casesOpen, 1)
        XCTAssertEqual(factory.makeClientCallCount, 2)
        XCTAssertGreaterThan(tokenCounter.callCount, 0)
    }

    func testRetryTrackedPendingChangesOnlyDrainsRepairableInvalidCaseRecordWithoutLedger() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        localRow.product = String(repeating: "synthetic-product-value-", count: 10)
        context.insert(localRow)
        try context.save()
        let key = localRow.id.uuidString.lowercased()
        let store = makeManualRunnerStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-retry",
            lastSuccessfulSyncAt: makeManualRunnerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [:],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: localRow.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(20),
                nextCursor: "retry-pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makeManualRunnerDate(21),
                nextCursor: "retry-follow-up",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        client.pushResponse = WebCDLSyncPushResponse(
            serverTime: makeManualRunnerDate(22),
            accepted: [
                WebCDLSyncAcceptedChange(
                    stableId: localRow.id,
                    operation: .upsert,
                    status: "inserted",
                    syncVersion: 1,
                    caseRecord: WebCDLCaseSyncEnvelope(
                        row: localRow,
                        sourceDeviceId: "iphone-device-under-test",
                        syncVersion: 1,
                        baseSyncVersion: 0
                    ),
                    tombstone: nil
                )
            ],
            conflicts: [],
            rejected: [],
            nextCursor: "retry-push-cursor"
        )
        let factory = ManualRunnerFakeClientFactory(client: client)
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            clientFactory: factory,
            stateStore: store,
            authTokenProvider: tokenCounter.token
        )

        let summary = try await runner.retryTrackedPendingChangesOnly(in: context)

        let state = store.load()
        XCTAssertEqual(summary.preparedLocalChanges, 1)
        XCTAssertEqual(summary.accepted, 1)
        XCTAssertEqual(summary.pulledChangesPendingApply, 0)
        XCTAssertEqual(client.pushRequests.first?.changes.map(\.stableId), [localRow.id])
        XCTAssertEqual(client.pushRequests.first?.changes.first?.baseSyncVersion, 0)
        XCTAssertNil(client.pushRequests.first?.changes.first?.caseRecord?.record.product)
        XCTAssertTrue(state.pendingItems.isEmpty)
        XCTAssertNil(state.changeLedger[key]?.pendingOperation)
        XCTAssertEqual(state.perCaseServerSyncVersion[key], 1)
        XCTAssertEqual(factory.makeClientCallCount, 1)
        XCTAssertGreaterThan(tokenCounter.callCount, 0)
    }

    func testRetryTrackedPendingChangesOnlyRequiresSuccessfulBaselineBeforeNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let store = makeManualRunnerStateStore()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000077")!
        let key = rowId.uuidString.lowercased()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeManualRunnerDate(1),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeManualRunnerDate(2),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            clientFactory: factory,
            stateStore: store,
            authTokenProvider: tokenCounter.token
        )

        do {
            _ = try await runner.retryTrackedPendingChangesOnly(in: context)
            XCTFail("Expected retry-only sync to require a manual or foreground baseline first.")
        } catch let error as WebCDLSyncManualActionError {
            XCTAssertEqual(error, .requiresManualSyncBaseline)
        }

        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
        XCTAssertEqual(store.load().changeLedger[key]?.pendingOperation, .upsert)
    }

    func testLeaveUnresolvedConflictDoesNotRequireTokenApprovalOrNetwork() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let localRow = makeManualRunnerCase(id: 1)
        context.insert(localRow)
        try context.save()
        let key = localRow.id.uuidString.lowercased()
        let store = makeManualRunnerStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-conflict",
            lastSuccessfulSyncAt: makeManualRunnerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            perCaseLastSyncedAt: [key: makeManualRunnerDate(10)],
            perCaseProjectionFingerprint: [key: "previous-fingerprint"],
            perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: localRow)],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: localRow.id,
                    dirtySince: makeManualRunnerDate(11),
                    lastKnownLocalUpdatedAt: localRow.updatedAt,
                    lastKnownServerSyncVersion: 5,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeManualRunnerDate(12),
                    lastErrorReason: "local_changes_pending",
                    conflictState: .conflicted
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: localRow.id,
                    operation: .upsert,
                    reason: "local_changes_pending",
                    serverSyncVersion: 5,
                    localBaseSyncVersion: 4,
                    fieldNamesChanged: ["status"]
                )
            ]
        ))
        let factory = ManualRunnerFakeClientFactory(client: ManualRunnerFakeWebCDLSyncClient())
        let tokenCounter = ManualRunnerTokenRequestCounter()
        let runner = makeManualRunner(
            token: " ",
            completeSnapshotSyncApproved: false,
            clientFactory: factory,
            stateStore: store,
            authTokenProvider: tokenCounter.token
        )

        let result = try await runner.resolveConflict(.leaveUnresolved, stableId: localRow.id, in: context)

        XCTAssertEqual(result.outcome, .leftUnresolved)
        XCTAssertEqual(result.pendingItemsRemaining, 1)
        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenCounter.callCount, 0)
        XCTAssertEqual(store.load().pendingItems.count, 1)
    }

    func testUseWebVersionRechecksPermissionAfterPullBeforeReplacingLocalEdit() async throws {
        let container = try makeManualRunnerContainer()
        let context = ModelContext(container)
        let local = makeManualRunnerCase(id: 1)
        local.status = "rework"
        context.insert(local)
        try context.save()

        let store = makeManualRunnerStateStore()
        var state = store.load()
        state.pendingItems = [WebCDLSyncPendingItem(
            stableId: local.id, operation: .upsert, reason: "local_changes_pending",
            serverSyncVersion: 5, localBaseSyncVersion: 4
        )]
        try store.save(state)
        let server = makeManualRunnerCase(id: 1)
        let client = ManualRunnerFakeWebCDLSyncClient()
        client.pullResponses = [WebCDLSyncPullResponse(
            serverTime: makeManualRunnerDate(20), nextCursor: nil, hasMore: false,
            cases: [WebCDLCaseSyncEnvelope(row: server, sourceDeviceId: "synthetic-web",
                                          syncVersion: 5, baseSyncVersion: 4, lastSyncedAt: nil)],
            tombstones: []
        )]
        var permission = true
        client.beforePullResponse = { permission = false }
        let runner = makeManualRunner(
            clientFactory: ManualRunnerFakeClientFactory(client: client),
            stateStore: store,
            canApplyConflictResolution: { permission }
        )

        do {
            _ = try await runner.resolveConflict(.useWebVersion, stableId: local.id, in: context)
            XCTFail("Expected the in-flight resolution to stop when permission changed")
        } catch is WebCDLSyncConflictAuthorizationError {
            XCTAssertEqual(client.pullRequests.count, 1)
            XCTAssertTrue(client.pushRequests.isEmpty)
            XCTAssertEqual(local.status, "rework")
            XCTAssertEqual(store.load(), state)
            let savedRow = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
            XCTAssertEqual(savedRow.status, "rework")
        }
    }

    private func makeManualRunner(
        isEnabled: Bool = true,
        token: String = "synthetic-local-token",
        isPaused: Bool = false,
        completeSnapshotSyncApproved: Bool = true,
        clientFactory: ManualRunnerFakeClientFactory,
        stateStore: WebCDLSyncStateStore = makeManualRunnerStateStore(),
        authTokenProvider: (() async throws -> String?)? = nil,
        canApplyConflictResolution: @escaping @MainActor () -> Bool = { true }
    ) -> WebCDLSyncManualActionRunner {
        WebCDLSyncManualActionRunner(
            isEnabled: isEnabled,
            backendURLString: WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: token,
            authTokenProvider: authTokenProvider,
            isPaused: isPaused,
            completeSnapshotSyncApproved: completeSnapshotSyncApproved,
            deviceRecordPushEnabled: { false },
            sourceDeviceId: "iphone-device-under-test",
            clientFactory: clientFactory,
            stateStoreFactory: { _, _ in stateStore },
            now: { makeManualRunnerDate(30) },
            canApplyConflictResolution: canApplyConflictResolution
        )
    }
}

private final class ManualRunnerTokenRequestCounter {
    private(set) var callCount = 0

    func token() async throws -> String? {
        callCount += 1
        return "synthetic-local-token"
    }
}

private final class ManualRunnerFakeClientFactory: WebCDLSyncManualClientMaking {
    let client: ManualRunnerFakeWebCDLSyncClient
    private(set) var makeClientCallCount = 0

    init(client: ManualRunnerFakeWebCDLSyncClient) {
        self.client = client
    }

    func makeClient(
        baseURLString: String,
        recordFailure _: @escaping (WebCDLSyncSupportReference?) -> Void,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        makeClientCallCount += 1
        _ = try WebCDLSyncClient.validatedBaseURL(baseURLString)
        client.authTokenProvider = authTokenProvider
        return client
    }
}

private final class ManualRunnerFakeWebCDLSyncClient: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting {
    var authTokenProvider: (() async throws -> String?)?
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var dashboardSnapshotRequests: [WebCDLDashboardSnapshotRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var beforePullResponse: (@MainActor () -> Void)?
    var pushResponse = WebCDLSyncPushResponse(
        serverTime: makeManualRunnerDate(2),
        accepted: [],
        conflicts: [],
        rejected: [],
        nextCursor: nil
    )
    var pushError: Error?
    var dashboardSnapshotError: Error?
    var dashboardSnapshotErrors: [Error] = []

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        _ = try await authTokenProvider?()
        pullRequests.append(request)
        await beforePullResponse?()
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return WebCDLSyncPullResponse(
            serverTime: makeManualRunnerDate(1),
            nextCursor: request.sinceCursor,
            hasMore: false,
            cases: [],
            tombstones: []
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        _ = try await authTokenProvider?()
        pushRequests.append(request)
        if let pushError {
            throw pushError
        }
        return pushResponse
    }

    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse {
        _ = try await authTokenProvider?()
        dashboardSnapshotRequests.append(request)
        if !dashboardSnapshotErrors.isEmpty {
            throw dashboardSnapshotErrors.removeFirst()
        }
        if let dashboardSnapshotError {
            throw dashboardSnapshotError
        }
        return WebCDLDashboardSnapshotResponse(snapshot: nil)
    }
}

private func makeManualRunnerContainer() throws -> ModelContainer {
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

private func makeManualRunnerStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncManualActionRunnerTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func manualRunnerTrackedArchiveState(stableId: UUID) -> WebCDLSyncState {
    let key = stableId.uuidString.lowercased()
    return WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: makeManualRunnerDate(10),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [key: 6],
        perCaseLastSyncedAt: [key: makeManualRunnerDate(10)],
        perCaseProjectionFingerprint: [key: "previous-fingerprint"]
    )
}

private func makeManualRunnerCase(id: Int) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeManualRunnerDate(1),
        direction: "Outgoing",
        status: "at-CDL",
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeManualRunnerDate(2),
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeManualRunnerDate(6),
        needsReview: false,
        createdAt: makeManualRunnerDate(3),
        updatedAt: makeManualRunnerDate(4)
    )
}

private func makeManualRunnerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
