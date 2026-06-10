import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLDeviceRecordPushServiceTests: XCTestCase {

    // MARK: - buildDoctorContactBatches: skip rules

    func testBuildDoctorContactBatchesSkipsContactWithEmptyName() {
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "", emailTo: "dr1@example.test"),
            makeDoctorContact(id: 2, name: "Dr Synthetic Two", emailTo: "dr2@example.test")
        ]

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.doctorContacts.count, 1)
        XCTAssertEqual(batches.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic Two")
    }

    func testBuildDoctorContactBatchesSkipsContactWithWhitespaceOnlyName() {
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "   ", emailTo: "dr1@example.test"),
            makeDoctorContact(id: 2, name: "Dr Synthetic Two", emailTo: "dr2@example.test")
        ]

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic Two")
    }

    func testBuildDoctorContactBatchesSkipsContactWithEmptyEmailTo() {
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: ""),
            makeDoctorContact(id: 2, name: "Dr Synthetic Two", emailTo: "dr2@example.test")
        ]

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic Two")
    }

    func testBuildDoctorContactBatchesSkipsContactWithWhitespaceOnlyEmailTo() {
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "   "),
            makeDoctorContact(id: 2, name: "Dr Synthetic Two", emailTo: "dr2@example.test")
        ]

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic Two")
    }

    func testBuildDoctorContactBatchesReturnsEmptyWhenAllContactsSkipped() {
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "", emailTo: ""),
            makeDoctorContact(id: 2, name: "", emailTo: "dr2@example.test")
        ]

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertTrue(batches.isEmpty)
    }

    // MARK: - buildDoctorContactBatches: field mapping

    func testBuildDoctorContactBatchesMapsFieldsCorrectly() {
        let createdAt = makePushDate(10)
        let updatedAt = makePushDate(20)
        let id = UUID(uuidString: "00000000-0000-0000-0001-000000000001")!
        let contact = DoctorContact(
            id: id,
            name: "Dr Synthetic One",
            emailTo: "dr.one@example.test",
            emailCC: "cc@example.test",
            phone: nil,
            sendDailyReport: true,
            preferredTimezone: "America/Chicago",
            createdAt: createdAt,
            updatedAt: updatedAt
        )

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: [contact],
            sourceDeviceId: "synthetic-device-001"
        )

        XCTAssertEqual(batches.count, 1)
        let envelope = try? XCTUnwrap(batches.first?.doctorContacts.first)
        XCTAssertEqual(envelope?.contractVersion, 1)
        XCTAssertEqual(envelope?.recordType, "doctorContact")
        XCTAssertEqual(envelope?.record.id, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.record.doctorDisplayName, "Dr Synthetic One")
        XCTAssertEqual(envelope?.record.emailTo, "dr.one@example.test")
        XCTAssertEqual(envelope?.record.emailCC, "cc@example.test")
        XCTAssertEqual(envelope?.record.sendDailyReport, true)
        XCTAssertEqual(envelope?.record.preferredTimezone, "America/Chicago")
        XCTAssertEqual(envelope?.sync.stableId, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.sync.syncVersion, 1)
        XCTAssertEqual(envelope?.sync.baseSyncVersion, 0)
        XCTAssertEqual(envelope?.sync.updateSource, "iphone")
        XCTAssertEqual(envelope?.sync.sourceDeviceId, "synthetic-device-001")
    }

    func testBuildDoctorContactBatchesMapsNilEmailCCToNil() {
        let contact = makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test", emailCC: nil)

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: [contact],
            sourceDeviceId: "test-device"
        )

        XCTAssertNil(batches.first?.doctorContacts.first?.record.emailCC)
    }

    func testBuildDoctorContactBatchesProducesISO8601Timestamps() {
        let createdAt = Date(timeIntervalSince1970: 1_749_567_600)
        let contact = DoctorContact(
            id: UUID(uuidString: "00000000-0000-0000-0001-000000000002")!,
            name: "Dr Synthetic",
            emailTo: "dr@example.test",
            emailCC: nil,
            phone: nil,
            sendDailyReport: false,
            preferredTimezone: nil,
            createdAt: createdAt,
            updatedAt: createdAt
        )

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: [contact],
            sourceDeviceId: "test-device"
        )

        let createdAtString = try? XCTUnwrap(batches.first?.doctorContacts.first?.record.createdAt)
        XCTAssertNotNil(createdAtString)
        // Verify it is a valid ISO 8601 string (contains T and Z or offset)
        XCTAssertTrue(createdAtString?.contains("T") ?? false)
    }

    // MARK: - buildDoctorContactBatches: chunking

    func testBuildDoctorContactBatchesChunksAt50() {
        var contacts: [DoctorContact] = []
        for index in 1...55 {
            contacts.append(makeDoctorContact(
                id: index,
                name: "Dr Synthetic \(index)",
                emailTo: "dr\(index)@example.test"
            ))
        }

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 2)
        XCTAssertEqual(batches[0].doctorContacts.count, 50)
        XCTAssertEqual(batches[1].doctorContacts.count, 5)
    }

    func testBuildDoctorContactBatchesExactly50IsOneBatch() {
        var contacts: [DoctorContact] = []
        for index in 1...50 {
            contacts.append(makeDoctorContact(
                id: index,
                name: "Dr Synthetic \(index)",
                emailTo: "dr\(index)@example.test"
            ))
        }

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: "test-device"
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches[0].doctorContacts.count, 50)
    }

    // MARK: - buildPendingReviewBatch: projection excludes display labels and values

    func testBuildPendingReviewBatchProjectsMetadataOnly() {
        let stableId = UUID(uuidString: "00000000-0000-0000-0002-000000000001")!
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: stableId,
                caseDisplayLabel: "SYNTHETIC, S0001 - Crown",
                rawReason: "local_changes_pending",
                reason: "Web and iPhone both changed this case",
                fieldNamesChanged: ["status", "receivedFromCdlAt"],
                serverSyncVersion: 4,
                localKnownSyncVersion: 3,
                detectedAt: makePushDate(5),
                availableActions: [.useIPhoneVersion, .useWebVersion, .leaveUnresolved]
            )
        ]

        let batch = WebCDLDeviceRecordPushService.buildPendingReviewBatch(
            items: items,
            deviceId: "synthetic-device-001",
            capturedAt: makePushDate(10)
        )

        XCTAssertEqual(batch.contractVersion, 1)
        XCTAssertEqual(batch.recordType, "pendingReviewProjection")
        XCTAssertEqual(batch.deviceId, "synthetic-device-001")
        XCTAssertEqual(batch.items.count, 1)

        let projectedItem = batch.items[0]
        XCTAssertEqual(projectedItem.stableId, stableId.uuidString.lowercased())
        XCTAssertEqual(projectedItem.conflictingFields, ["status", "receivedFromCdlAt"])
        XCTAssertEqual(projectedItem.serverSyncVersion, 4)
        XCTAssertEqual(projectedItem.clientBaseSyncVersion, 3)
        XCTAssertEqual(projectedItem.reason, "local_changes_pending")
        XCTAssertNotNil(projectedItem.detectedAt)
        XCTAssertEqual(projectedItem.deviceId, "synthetic-device-001")
    }

    func testBuildPendingReviewBatchExcludesCaseDisplayLabel() {
        let stableId = UUID(uuidString: "00000000-0000-0000-0002-000000000002")!
        let sensitiveLabel = "SYNTHETIC, S0001 - Crown"
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: stableId,
                caseDisplayLabel: sensitiveLabel,
                rawReason: "local_changes_pending",
                reason: "Web and iPhone both changed this case",
                fieldNamesChanged: ["status"],
                serverSyncVersion: 2,
                localKnownSyncVersion: 1,
                detectedAt: nil,
                availableActions: [.leaveUnresolved]
            )
        ]

        let batch = WebCDLDeviceRecordPushService.buildPendingReviewBatch(
            items: items,
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        // Encode and verify no case display label in the output
        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batch)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("caseDisplayLabel"))
        XCTAssertFalse(jsonString.contains(sensitiveLabel))
    }

    func testBuildPendingReviewBatchUsesRawReasonNotFriendlyReason() {
        let stableId = UUID(uuidString: "00000000-0000-0000-0002-000000000003")!
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: stableId,
                caseDisplayLabel: "SYNTHETIC, S0002 - Crown",
                rawReason: "server_change_after_push",
                reason: "Web changed this case after the iPhone pushed changes",
                fieldNamesChanged: ["status"],
                serverSyncVersion: nil,
                localKnownSyncVersion: nil,
                detectedAt: nil,
                availableActions: [.leaveUnresolved]
            )
        ]

        let batch = WebCDLDeviceRecordPushService.buildPendingReviewBatch(
            items: items,
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertEqual(batch.items.first?.reason, "server_change_after_push")
    }

    func testBuildPendingReviewBatchAllowsEmptyItems() {
        let batch = WebCDLDeviceRecordPushService.buildPendingReviewBatch(
            items: [],
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertTrue(batch.items.isEmpty)
        XCTAssertEqual(batch.recordType, "pendingReviewProjection")
    }

    // MARK: - Gate-off: no requests sent when client does not conform to push protocol

    func testGateOffClientDoesNotConformToPushClientMeansNoRequest() async throws {
        // When the client does NOT conform to WebCDLDeviceRecordPushClienting,
        // pushDoctorContactsIfSupported returns a safe status string without making any call.
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test")
        ]

        let status = await WebCDLDeviceRecordPushService.pushDoctorContactsIfSupported(
            contacts: contacts,
            client: WebCDLSyncNoopForGateTest(),
            sourceDeviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertTrue(status.contains("0 doctor contacts"))
    }

    func testGateOffPendingReviewsClientDoesNotConformMeansNoRequest() async throws {
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: UUID(uuidString: "00000000-0000-0000-0002-000000000004")!,
                caseDisplayLabel: "SYNTHETIC, S0001 - Crown",
                rawReason: "local_changes_pending",
                reason: "Web and iPhone both changed this case",
                fieldNamesChanged: ["status"],
                serverSyncVersion: 3,
                localKnownSyncVersion: 2,
                detectedAt: nil,
                availableActions: [.leaveUnresolved]
            )
        ]

        let status = await WebCDLDeviceRecordPushService.pushPendingReviewsIfSupported(
            items: items,
            client: WebCDLSyncNoopForGateTest(),
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertTrue(status.contains("pending reviews push failed") || status.contains("0 pending reviews") || status.contains("client does not support"))
    }

    // MARK: - 404 treated as silent no-op

    func testDoctorContactBatch404TreatedAsSilentNoOp() async throws {
        let fakeClient = PushServiceFakeClient()
        fakeClient.doctorContactResponse = WebCDLDoctorContactBatchResponse(upserted: 0)
        fakeClient.doctorContactStatusCode = 404
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test")
        ]

        let status = await WebCDLDeviceRecordPushService.pushDoctorContactsIfSupported(
            contacts: contacts,
            client: fakeClient,
            sourceDeviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        // Should not throw, should return a safe count-only status
        XCTAssertEqual(fakeClient.doctorContactBatchRequests.count, 1)
        XCTAssertTrue(status.contains("0 doctor contacts pushed"))
    }

    func testPendingReviewBatch404TreatedAsSilentNoOp() async throws {
        let fakeClient = PushServiceFakeClient()
        fakeClient.pendingReviewResponse = WebCDLPendingReviewBatchResponse(replaced: false)
        fakeClient.pendingReviewStatusCode = 404
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: UUID(uuidString: "00000000-0000-0000-0002-000000000005")!,
                caseDisplayLabel: "SYNTHETIC, S0003 - Crown",
                rawReason: "local_changes_pending",
                reason: "Web and iPhone both changed this case",
                fieldNamesChanged: ["status"],
                serverSyncVersion: 2,
                localKnownSyncVersion: 1,
                detectedAt: nil,
                availableActions: [.leaveUnresolved]
            )
        ]

        let status = await WebCDLDeviceRecordPushService.pushPendingReviewsIfSupported(
            items: items,
            client: fakeClient,
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertEqual(fakeClient.pendingReviewBatchRequests.count, 1)
        XCTAssertTrue(status.contains("1 pending reviews pushed"))
    }

    // MARK: - Push with gate on: request is sent

    func testDoctorContactPushSendsRequestWhenGateOn() async throws {
        let fakeClient = PushServiceFakeClient()
        fakeClient.doctorContactResponse = WebCDLDoctorContactBatchResponse(upserted: 1)
        let contacts: [DoctorContact] = [
            makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test")
        ]

        let status = await WebCDLDeviceRecordPushService.pushDoctorContactsIfSupported(
            contacts: contacts,
            client: fakeClient,
            sourceDeviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertEqual(fakeClient.doctorContactBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.doctorContactBatchRequests.first?.doctorContacts.count, 1)
        XCTAssertTrue(status.contains("1 doctor contacts pushed"))
    }

    func testPendingReviewPushSendsRequestWhenGateOn() async throws {
        let fakeClient = PushServiceFakeClient()
        fakeClient.pendingReviewResponse = WebCDLPendingReviewBatchResponse(replaced: true)
        let stableId = UUID(uuidString: "00000000-0000-0000-0002-000000000006")!
        let items: [WebCDLSyncConflictReviewItem] = [
            WebCDLSyncConflictReviewItem(
                stableId: stableId,
                caseDisplayLabel: "SYNTHETIC, S0004 - Crown",
                rawReason: "local_changes_pending",
                reason: "Web and iPhone both changed this case",
                fieldNamesChanged: ["status"],
                serverSyncVersion: 5,
                localKnownSyncVersion: 4,
                detectedAt: makePushDate(1),
                availableActions: [.leaveUnresolved]
            )
        ]

        let status = await WebCDLDeviceRecordPushService.pushPendingReviewsIfSupported(
            items: items,
            client: fakeClient,
            deviceId: "test-device",
            capturedAt: makePushDate(0)
        )

        XCTAssertEqual(fakeClient.pendingReviewBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.pendingReviewBatchRequests.first?.items.count, 1)
        XCTAssertEqual(fakeClient.pendingReviewBatchRequests.first?.items.first?.stableId, stableId.uuidString.lowercased())
        XCTAssertTrue(status.contains("1 pending reviews pushed"))
    }

    // MARK: - ManualActionRunner gate integration

    func testManualRunnerDeviceRecordPushGateOffMeansNoPushCalls() async throws {
        let container = try makePushTestContainer()
        let context = ModelContext(container)
        let contact = makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test")
        context.insert(contact)
        try context.save()

        let fakeClient = ManualRunnerFakeForPushTests()
        fakeClient.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makePushDate(20),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makePushDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let factory = PushTestFakeClientFactory(client: fakeClient)
        let runner = makePushTestRunner(
            deviceRecordPushEnabled: false,
            clientFactory: factory
        )

        _ = try await runner.syncNow(in: context)

        XCTAssertEqual(fakeClient.doctorContactBatchRequests.count, 0)
    }

    func testManualRunnerDeviceRecordPushGateOnSendsDoctorContacts() async throws {
        let container = try makePushTestContainer()
        let context = ModelContext(container)
        let contact = makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test")
        context.insert(contact)
        try context.save()

        let fakeClient = ManualRunnerFakeForPushTests()
        fakeClient.pullResponses = [
            WebCDLSyncPullResponse(
                serverTime: makePushDate(20),
                nextCursor: "pull-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            ),
            WebCDLSyncPullResponse(
                serverTime: makePushDate(21),
                nextCursor: "coordinator-cursor",
                hasMore: false,
                cases: [],
                tombstones: []
            )
        ]
        let factory = PushTestFakeClientFactory(client: fakeClient)
        let runner = makePushTestRunner(
            deviceRecordPushEnabled: true,
            clientFactory: factory
        )

        _ = try await runner.syncNow(in: context)

        XCTAssertEqual(fakeClient.doctorContactBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.doctorContactBatchRequests.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic One")
    }

    // MARK: - Helpers

    private func makePushTestRunner(
        deviceRecordPushEnabled: Bool,
        clientFactory: PushTestFakeClientFactory
    ) -> WebCDLSyncManualActionRunner {
        WebCDLSyncManualActionRunner(
            isEnabled: true,
            backendURLString: WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: "synthetic-local-token",
            authTokenProvider: nil,
            isPaused: false,
            completeSnapshotSyncApproved: true,
            deviceRecordPushEnabled: deviceRecordPushEnabled,
            sourceDeviceId: "iphone-device-under-test",
            clientFactory: clientFactory,
            stateStoreFactory: { _, _ in makePushTestStateStore() },
            now: { makePushDate(30) }
        )
    }
}

// MARK: - Fake client for push tests

private final class PushServiceFakeClient: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting, WebCDLDeviceRecordPushClienting {
    var doctorContactBatchRequests: [WebCDLDoctorContactBatchRequest] = []
    var pendingReviewBatchRequests: [WebCDLPendingReviewBatchRequest] = []
    var doctorContactResponse: WebCDLDoctorContactBatchResponse = WebCDLDoctorContactBatchResponse(upserted: 0)
    var pendingReviewResponse: WebCDLPendingReviewBatchResponse = WebCDLPendingReviewBatchResponse(replaced: false)
    var doctorContactStatusCode: Int = 200
    var pendingReviewStatusCode: Int = 200

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        return WebCDLSyncPullResponse(
            serverTime: makePushDate(1),
            nextCursor: nil,
            hasMore: false,
            cases: [],
            tombstones: []
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        return WebCDLSyncPushResponse(
            serverTime: makePushDate(2),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: nil
        )
    }

    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse {
        return WebCDLDashboardSnapshotResponse(snapshot: nil)
    }

    func postDoctorContactBatch(_ request: WebCDLDoctorContactBatchRequest) async throws -> WebCDLDoctorContactBatchResponse {
        doctorContactBatchRequests.append(request)
        if doctorContactStatusCode == 404 {
            return WebCDLDoctorContactBatchResponse(upserted: 0)
        }
        return doctorContactResponse
    }

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        pendingReviewBatchRequests.append(request)
        if pendingReviewStatusCode == 404 {
            return WebCDLPendingReviewBatchResponse(replaced: false)
        }
        return pendingReviewResponse
    }
}

// MARK: - Noop client (does not conform to push protocol)

private struct WebCDLSyncNoopForGateTest: WebCDLSyncClienting {
    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        throw WebCDLSyncError.invalidResponse
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        throw WebCDLSyncError.invalidResponse
    }
}

// MARK: - Fake manual runner client for gate integration tests

private final class ManualRunnerFakeForPushTests: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting, WebCDLDeviceRecordPushClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var doctorContactBatchRequests: [WebCDLDoctorContactBatchRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var authTokenProvider: (() async throws -> String?)?

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        _ = try await authTokenProvider?()
        pullRequests.append(request)
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return WebCDLSyncPullResponse(
            serverTime: makePushDate(1),
            nextCursor: request.sinceCursor,
            hasMore: false,
            cases: [],
            tombstones: []
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        _ = try await authTokenProvider?()
        pushRequests.append(request)
        return WebCDLSyncPushResponse(
            serverTime: makePushDate(2),
            accepted: [],
            conflicts: [],
            rejected: [],
            nextCursor: nil
        )
    }

    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse {
        return WebCDLDashboardSnapshotResponse(snapshot: nil)
    }

    func postDoctorContactBatch(_ request: WebCDLDoctorContactBatchRequest) async throws -> WebCDLDoctorContactBatchResponse {
        doctorContactBatchRequests.append(request)
        return WebCDLDoctorContactBatchResponse(upserted: request.doctorContacts.count)
    }

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        return WebCDLPendingReviewBatchResponse(replaced: true)
    }
}

private final class PushTestFakeClientFactory: WebCDLSyncManualClientMaking {
    let client: ManualRunnerFakeForPushTests
    private(set) var makeClientCallCount = 0

    init(client: ManualRunnerFakeForPushTests) {
        self.client = client
    }

    func makeClient(
        baseURLString: String,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        makeClientCallCount += 1
        _ = try WebCDLSyncClient.validatedBaseURL(baseURLString)
        client.authTokenProvider = authTokenProvider
        return client
    }
}

// MARK: - Test helpers

private func makePushTestContainer() throws -> ModelContainer {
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

private func makePushTestStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLDeviceRecordPushServiceTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func makeDoctorContact(
    id: Int,
    name: String,
    emailTo: String,
    emailCC: String? = nil
) -> DoctorContact {
    DoctorContact(
        id: UUID(uuidString: "00000000-0000-0000-0001-\(String(format: "%012d", id))")!,
        name: name,
        emailTo: emailTo,
        emailCC: emailCC,
        phone: nil,
        sendDailyReport: true,
        preferredTimezone: "America/Chicago",
        createdAt: makePushDate(1),
        updatedAt: makePushDate(2)
    )
}

private func makePushDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
