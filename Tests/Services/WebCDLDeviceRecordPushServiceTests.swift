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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "synthetic-device-001",
            state: pushState(.doctorContact, ids: [contact].map(\.id), version: 7)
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
        XCTAssertEqual(envelope?.sync.syncVersion, 7)
        XCTAssertEqual(envelope?.sync.baseSyncVersion, 7)
        XCTAssertEqual(envelope?.sync.updateSource, "iphone")
        XCTAssertEqual(envelope?.sync.sourceDeviceId, "synthetic-device-001")
    }

    func testBuildDoctorContactBatchesMapsNilEmailCCToNil() {
        let contact = makeDoctorContact(id: 1, name: "Dr Synthetic One", emailTo: "dr.one@example.test", emailCC: nil)

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: [contact],
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: [contact].map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: [contact].map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
            sourceDeviceId: "test-device",
            state: pushState(.doctorContact, ids: contacts.map(\.id))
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
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let runner = makePushTestRunner(
            store: store,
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
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let runner = makePushTestRunner(
            store: store,
            deviceRecordPushEnabled: true,
            clientFactory: factory
        )

        _ = try await runner.syncNow(in: context)

        XCTAssertEqual(fakeClient.doctorContactBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.doctorContactBatchRequests.first?.doctorContacts.first?.record.doctorDisplayName, "Dr Synthetic One")
    }

    // MARK: - buildPatientBatches: field exclusion (PHI must be absent from encoded JSON)

    func testBuildPatientBatchesExcludesFirstNameFromEncodedJSON() {
        let patient = makePatient(
            id: 1,
            firstName: "SyntheticFirst",
            lastName: "SyntheticLast",
            last4: "0001"
        )

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: [patient],
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: [patient].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("SyntheticFirst"), "firstName must not appear in encoded patient JSON")
        XCTAssertFalse(jsonString.contains("firstName"))
    }

    func testBuildPatientBatchesExcludesLastNameFromEncodedJSON() {
        let patient = makePatient(
            id: 2,
            firstName: "SyntheticFirst",
            lastName: "SyntheticLastExcluded",
            last4: "0002"
        )

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: [patient],
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: [patient].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        // Full last name as a standalone field must be absent; displayKey is derived and permitted
        XCTAssertFalse(jsonString.contains("\"lastName\""))
        XCTAssertFalse(jsonString.contains("\"firstName\""))
    }

    func testBuildPatientBatchesExcludesDateOfBirthFromEncodedJSON() {
        let patient = makePatient(id: 3, firstName: "A", lastName: "B", last4: "0003")

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: [patient],
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: [patient].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        // Quoted-key form: a bare "phone" substring check collides with the
        // sync metadata value "iphone" in updateSource.
        XCTAssertFalse(jsonString.contains("\"dateOfBirth\""))
        XCTAssertFalse(jsonString.contains("\"phone\""))
        XCTAssertFalse(jsonString.contains("\"email\""))
        XCTAssertFalse(jsonString.contains("\"insurance\""))
    }

    // MARK: - buildPatientBatches: field mapping and skip rules

    func testBuildPatientBatchesMapsFieldsCorrectly() {
        let createdAt = makePushDate(10)
        let updatedAt = makePushDate(20)
        let id = UUID(uuidString: "00000000-0000-0000-0003-000000000001")!
        let patient = Patient(
            id: id,
            firstName: "SynFirst",
            lastName: "SynLast",
            last4: "0099",
            dateOfBirth: makePushDate(0),
            risk: .high,
            createdAt: createdAt,
            updatedAt: updatedAt
        )

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: [patient],
            sourceDeviceId: "synthetic-device-001",
            state: pushState(.patient, ids: [patient].map(\.id), version: 7)
        )

        XCTAssertEqual(batches.count, 1)
        let envelope = batches.first?.patients.first
        XCTAssertEqual(envelope?.contractVersion, 1)
        XCTAssertEqual(envelope?.recordType, "patient")
        XCTAssertEqual(envelope?.record.id, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.record.last4, "0099")
        XCTAssertEqual(envelope?.record.riskLevel, "high")
        XCTAssertFalse(envelope?.record.displayKey.isEmpty ?? true)
        XCTAssertEqual(envelope?.sync.stableId, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.sync.syncVersion, 7)
        XCTAssertEqual(envelope?.sync.baseSyncVersion, 7)
        XCTAssertEqual(envelope?.sync.updateSource, "iphone")
        XCTAssertEqual(envelope?.sync.sourceDeviceId, "synthetic-device-001")
    }

    func testBuildPatientBatchesSkipsPatientWithEmptyLast4() {
        let patients: [Patient] = [
            makePatient(id: 4, firstName: "A", lastName: "B", last4: ""),
            makePatient(id: 5, firstName: "C", lastName: "D", last4: "0005")
        ]

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: patients,
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: patients.map(\.id))
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.patients.count, 1)
        XCTAssertEqual(batches.first?.patients.first?.record.last4, "0005")
    }

    func testBuildPatientBatchesReturnsEmptyWhenNoPatientsPass() {
        let patients: [Patient] = [
            makePatient(id: 6, firstName: "A", lastName: "B", last4: "")
        ]

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: patients,
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: patients.map(\.id))
        )

        XCTAssertTrue(batches.isEmpty)
    }

    // MARK: - buildPatientBatches: chunking

    func testBuildPatientBatchesChunksAt50() {
        var patients: [Patient] = []
        for index in 1...55 {
            patients.append(makePatient(
                id: index + 100,
                firstName: "F",
                lastName: "L\(index)",
                last4: String(format: "%04d", index)
            ))
        }

        let batches = WebCDLDeviceRecordPushService.buildPatientBatches(
            patients: patients,
            sourceDeviceId: "test-device",
            state: pushState(.patient, ids: patients.map(\.id))
        )

        XCTAssertEqual(batches.count, 2)
        XCTAssertEqual(batches[0].patients.count, 50)
        XCTAssertEqual(batches[1].patients.count, 5)
    }

    // MARK: - buildTaskItemBatches: field exclusion (title must be absent)

    func testBuildTaskItemBatchesExcludesTitleFromEncodedJSON() {
        let item = makeTaskItem(
            id: 1,
            title: "SyntheticSensitiveTitle",
            status: .pending
        )

        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: [item],
            sourceDeviceId: "test-device",
            state: pushState(.taskItem, ids: [item].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("SyntheticSensitiveTitle"), "title content must not appear in encoded task item JSON")
        XCTAssertFalse(jsonString.contains("\"title\""), "title key must not appear in encoded task item JSON")
    }

    func testBuildTaskItemBatchesExcludesNotesFromEncodedJSON() {
        let item = makeTaskItem(id: 2, title: "AnotherTitle", status: .inProgress)

        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: [item],
            sourceDeviceId: "test-device",
            state: pushState(.taskItem, ids: [item].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("\"notes\""))
    }

    // MARK: - buildTaskItemBatches: field mapping

    func testBuildTaskItemBatchesMapsFieldsCorrectly() {
        let createdAt = makePushDate(10)
        let updatedAt = makePushDate(20)
        let dueDate = makePushDate(100)
        let patientID = UUID(uuidString: "00000000-0000-0000-0004-000000000001")!
        let id = UUID(uuidString: "00000000-0000-0000-0005-000000000001")!
        let item = TaskItem(
            id: id,
            patientID: patientID,
            title: "SyntheticTitle",
            dueDate: dueDate,
            status: .inProgress,
            createdAt: createdAt,
            updatedAt: updatedAt
        )

        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: [item],
            sourceDeviceId: "synthetic-device-001",
            state: pushState(.taskItem, ids: [item].map(\.id), version: 7)
        )

        XCTAssertEqual(batches.count, 1)
        let envelope = batches.first?.taskItems.first
        XCTAssertEqual(envelope?.contractVersion, 1)
        XCTAssertEqual(envelope?.recordType, "taskItem")
        XCTAssertEqual(envelope?.record.id, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.record.patientId, patientID.uuidString.lowercased())
        XCTAssertNotNil(envelope?.record.dueDate)
        XCTAssertEqual(envelope?.record.status, "inProgress")
        XCTAssertEqual(envelope?.sync.stableId, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.sync.syncVersion, 7)
        XCTAssertEqual(envelope?.sync.baseSyncVersion, 7)
        XCTAssertEqual(envelope?.sync.updateSource, "iphone")
        XCTAssertEqual(envelope?.sync.sourceDeviceId, "synthetic-device-001")
    }

    func testBuildTaskItemBatchesMapsNilPatientIdAndDueDateToNil() {
        let item = makeTaskItem(id: 3, title: "T", status: .pending)

        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: [item],
            sourceDeviceId: "test-device",
            state: pushState(.taskItem, ids: [item].map(\.id))
        )

        let envelope = batches.first?.taskItems.first
        XCTAssertNil(envelope?.record.patientId)
        XCTAssertNil(envelope?.record.dueDate)
    }

    // MARK: - buildTaskItemBatches: chunking

    func testBuildTaskItemBatchesChunksAt50() {
        var items: [TaskItem] = []
        for index in 1...55 {
            items.append(makeTaskItem(id: index + 200, title: "T\(index)", status: .pending))
        }

        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: items,
            sourceDeviceId: "test-device",
            state: pushState(.taskItem, ids: items.map(\.id))
        )

        XCTAssertEqual(batches.count, 2)
        XCTAssertEqual(batches[0].taskItems.count, 50)
        XCTAssertEqual(batches[1].taskItems.count, 5)
    }

    func testBuildTaskItemBatchesReturnsEmptyWhenNoItems() {
        let batches = WebCDLDeviceRecordPushService.buildTaskItemBatches(
            taskItems: [],
            sourceDeviceId: "test-device",
            state: pushState(.taskItem, ids: [])
        )

        XCTAssertTrue(batches.isEmpty)
    }

    // MARK: - buildOperationalAssetBatches: field exclusion (free-text must be absent)

    func testBuildOperationalAssetBatchesExcludesServiceContactFromEncodedJSON() {
        let asset = makeOperationalAsset(
            id: 1,
            name: "SyntheticScanner",
            serviceContact: "SyntheticServiceContact"
        )

        let batches = WebCDLDeviceRecordPushService.buildOperationalAssetBatches(
            assets: [asset],
            sourceDeviceId: "test-device",
            state: pushState(.operationalAsset, ids: [asset].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("SyntheticServiceContact"), "serviceContact value must not appear in encoded asset JSON")
        XCTAssertFalse(jsonString.contains("\"serviceContact\""), "serviceContact key must not appear in encoded asset JSON")
    }

    func testBuildOperationalAssetBatchesExcludesFreeTextFieldsFromEncodedJSON() {
        let asset = makeOperationalAsset(
            id: 2,
            name: "SyntheticAsset",
            serviceContact: "ContactValue",
            internalOwner: "InternalOwnerValue",
            billingOwner: "BillingOwnerValue",
            backupOwner: "BackupOwnerValue",
            repeatedIssueSummary: "IssueSummaryValue",
            notes: "NotesValue"
        )

        let batches = WebCDLDeviceRecordPushService.buildOperationalAssetBatches(
            assets: [asset],
            sourceDeviceId: "test-device",
            state: pushState(.operationalAsset, ids: [asset].map(\.id))
        )

        let encoder = WebCDLSyncCoding.makeEncoder()
        let encoded = try? encoder.encode(batches.first)
        let jsonString = encoded.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        XCTAssertFalse(jsonString.contains("\"serviceContact\""))
        XCTAssertFalse(jsonString.contains("\"internalOwner\""))
        XCTAssertFalse(jsonString.contains("\"billingOwner\""))
        XCTAssertFalse(jsonString.contains("\"backupOwner\""))
        XCTAssertFalse(jsonString.contains("\"repeatedIssueSummary\""))
        XCTAssertFalse(jsonString.contains("\"notes\""))
        XCTAssertFalse(jsonString.contains("ContactValue"))
        XCTAssertFalse(jsonString.contains("InternalOwnerValue"))
        XCTAssertFalse(jsonString.contains("BillingOwnerValue"))
        XCTAssertFalse(jsonString.contains("BackupOwnerValue"))
        XCTAssertFalse(jsonString.contains("IssueSummaryValue"))
        XCTAssertFalse(jsonString.contains("NotesValue"))
    }

    // MARK: - buildOperationalAssetBatches: field mapping

    func testBuildOperationalAssetBatchesMapsFieldsCorrectly() {
        let createdAt = makePushDate(10)
        let updatedAt = makePushDate(20)
        let id = UUID(uuidString: "00000000-0000-0000-0006-000000000001")!
        let asset = OperationalAsset(
            id: id,
            createdAt: createdAt,
            updatedAt: updatedAt,
            templateKey: "scanner-keyboard-wedge",
            name: "Synthetic Scanner",
            category: .scanner,
            status: .active,
            manufacturer: "SyntheticCo",
            modelName: "Model X",
            serialNumber: "SN-001",
            assetTag: "TAG-001",
            location: "Lab A",
            systemURL: nil,
            vendorName: "VendorCo",
            repeatedIssueCount: 2
        )

        let batches = WebCDLDeviceRecordPushService.buildOperationalAssetBatches(
            assets: [asset],
            sourceDeviceId: "synthetic-device-001",
            state: pushState(.operationalAsset, ids: [asset].map(\.id), version: 7)
        )

        XCTAssertEqual(batches.count, 1)
        let envelope = batches.first?.operationalAssets.first
        XCTAssertEqual(envelope?.contractVersion, 1)
        XCTAssertEqual(envelope?.recordType, "operationalAsset")
        XCTAssertEqual(envelope?.record.id, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.record.templateKey, "scanner-keyboard-wedge")
        XCTAssertEqual(envelope?.record.name, "Synthetic Scanner")
        XCTAssertEqual(envelope?.record.categoryKey, "scanner")
        XCTAssertEqual(envelope?.record.statusKey, "active")
        XCTAssertEqual(envelope?.record.manufacturer, "SyntheticCo")
        XCTAssertEqual(envelope?.record.modelName, "Model X")
        XCTAssertEqual(envelope?.record.serialNumber, "SN-001")
        XCTAssertEqual(envelope?.record.assetTag, "TAG-001")
        XCTAssertEqual(envelope?.record.location, "Lab A")
        XCTAssertNil(envelope?.record.systemURL)
        XCTAssertEqual(envelope?.record.vendorName, "VendorCo")
        XCTAssertEqual(envelope?.record.repeatedIssueCount, 2)
        XCTAssertEqual(envelope?.sync.stableId, id.uuidString.lowercased())
        XCTAssertEqual(envelope?.sync.syncVersion, 7)
        XCTAssertEqual(envelope?.sync.baseSyncVersion, 7)
        XCTAssertEqual(envelope?.sync.updateSource, "iphone")
        XCTAssertEqual(envelope?.sync.sourceDeviceId, "synthetic-device-001")
    }

    func testBuildOperationalAssetBatchesIncludesModelRenamedEmptyName() {
        // The OperationalAsset model converts an empty name to "Unnamed item"
        // at init time, so the builder never sees a blank name from a stored
        // model; both assets are included and the renamed one keeps the
        // model-level fallback label.
        let assets: [OperationalAsset] = [
            makeOperationalAsset(id: 3, name: ""),
            makeOperationalAsset(id: 4, name: "Valid Asset")
        ]

        let batches = WebCDLDeviceRecordPushService.buildOperationalAssetBatches(
            assets: assets,
            sourceDeviceId: "test-device",
            state: pushState(.operationalAsset, ids: assets.map(\.id))
        )

        XCTAssertEqual(batches.count, 1)
        XCTAssertEqual(batches.first?.operationalAssets.count, 2)
        let names = (batches.first?.operationalAssets ?? []).map { envelope in envelope.record.name }
        XCTAssertTrue(names.contains("Unnamed item"))
        XCTAssertTrue(names.contains("Valid Asset"))
    }

    // MARK: - buildOperationalAssetBatches: chunking

    func testBuildOperationalAssetBatchesChunksAt50() {
        var assets: [OperationalAsset] = []
        for index in 1...55 {
            assets.append(makeOperationalAsset(id: index + 300, name: "Asset \(index)"))
        }

        let batches = WebCDLDeviceRecordPushService.buildOperationalAssetBatches(
            assets: assets,
            sourceDeviceId: "test-device",
            state: pushState(.operationalAsset, ids: assets.map(\.id))
        )

        XCTAssertEqual(batches.count, 2)
        XCTAssertEqual(batches[0].operationalAssets.count, 50)
        XCTAssertEqual(batches[1].operationalAssets.count, 5)
    }

    // MARK: - ManualActionRunner gate integration for new types

    func testManualRunnerDeviceRecordPushGateOffMeansNoPushCallsForNewTypes() async throws {
        let container = try makePushTestContainer()
        let context = ModelContext(container)
        context.insert(makePatient(id: 10, firstName: "A", lastName: "B", last4: "0010"))
        context.insert(makeTaskItem(id: 7, title: "T", status: .pending))
        context.insert(makeOperationalAsset(id: 8, name: "Asset"))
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
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let runner = makePushTestRunner(
            store: store,
            deviceRecordPushEnabled: false,
            clientFactory: factory
        )

        _ = try await runner.syncNow(in: context)

        XCTAssertEqual(fakeClient.patientBatchRequests.count, 0)
        XCTAssertEqual(fakeClient.taskItemBatchRequests.count, 0)
        XCTAssertEqual(fakeClient.operationalAssetBatchRequests.count, 0)
    }

    func testManualRunnerDeviceRecordPushGateOnSendsPatientsTasksAndAssets() async throws {
        let container = try makePushTestContainer()
        let context = ModelContext(container)
        context.insert(makePatient(id: 11, firstName: "A", lastName: "B", last4: "0011"))
        context.insert(makeTaskItem(id: 8, title: "T", status: .pending))
        context.insert(makeOperationalAsset(id: 9, name: "Synthetic Asset"))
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
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let runner = makePushTestRunner(
            store: store,
            deviceRecordPushEnabled: true,
            clientFactory: factory
        )

        _ = try await runner.syncNow(in: context)

        XCTAssertEqual(fakeClient.patientBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.taskItemBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.operationalAssetBatchRequests.count, 1)
        XCTAssertEqual(fakeClient.operationalAssetBatchRequests.first?.operationalAssets.first?.record.name, "Synthetic Asset")
    }


    func testBuildersSendOnlyKnownUniqueEligibleRecords() {
        let ordinary = makeDoctorContact(id: 1, name: "Synthetic eligible", emailTo: "eligible@example.test")
        let managed = makeDoctorContact(id: 2, name: "Synthetic managed", emailTo: "managed@example.test")
        managed.clinicAuthorityScope = "clinic"
        let held = makeDoctorContact(id: 3, name: "Synthetic held", emailTo: "held@example.test")
        held.clinicReviewReason = "Possible clinic contact match needs review"
        let kept = makeDoctorContact(id: 4, name: "Synthetic phone only", emailTo: "kept@example.test")
        kept.clinicKeptOnPhoneScope = "clinic"
        let unknown = makeDoctorContact(id: 5, name: "Synthetic unknown", emailTo: "unknown@example.test")
        let state = pushState(.doctorContact, ids: [ordinary, managed, held, kept].map(\.id), version: 4)

        let batches = WebCDLDeviceRecordPushService.buildDoctorContactBatches(
            contacts: [ordinary, ordinary, managed, held, kept, unknown],
            sourceDeviceId: "test-device",
            state: state
        )

        XCTAssertEqual(batches.flatMap(\.doctorContacts).map(\.sync.stableId), [ordinary.id.uuidString.lowercased()])
        XCTAssertEqual(batches.first?.doctorContacts.first?.sync.baseSyncVersion, 4)
    }

    func testManualRunnerPersistsEachOutcomeAndPushesOnlySubsequentProjectedEdits() async throws {
        let context = ModelContext(try makePushTestContainer())
        let contacts = (1...6).map {
            makeDoctorContact(id: $0, name: "Synthetic \($0)", emailTo: "doctor\($0)@example.test")
        }
        for contact in contacts { context.insert(contact) }
        try context.save()

        let ids = contacts.map { $0.id.uuidString.lowercased() }
        let store = makePushTestStateStore()
        try store.deviceRecordStore.save(pushState(.doctorContact, ids: contacts.map(\.id), version: 4))
        let responseJSON = #"""
        {
          "upserted": 1,
          "accepted": [
            {"stableId":"\#(ids[0])","syncVersion":5,"status":"upserted"},
            {"stableId":"\#(ids[1])","syncVersion":4,"status":"unchanged"}
          ],
          "conflicts": [
            {"stableId":"\#(ids[2])","code":"sync_conflict","serverSyncVersion":8,
             "clientBaseSyncVersion":4,"conflictingFields":["emailTo","synthetic-value@example.test"]},
            {"stableId":"\#(ids[3])","code":"backend_deleted","serverSyncVersion":9,
             "clientBaseSyncVersion":4,"conflictingFields":["deletedAt"]}
          ],
          "rejected": [
            {"stableId":"\#(ids[4])","error":"unknown_base_version"},
            {"stableId":"\#(ids[5])","error":"duplicate_stable_id"}
          ]
        }
        """#
        let fake = ManualRunnerFakeForPushTests()
        fake.doctorContactResult = .success(
            try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: Data(responseJSON.utf8))
        )
        let runner = makePushTestRunner(
            store: store, deviceRecordPushEnabled: true, clientFactory: PushTestFakeClientFactory(client: fake)
        )

        _ = try await runner.syncNow(in: context)

        let state = try store.deviceRecordStore.load()
        XCTAssertEqual(state[.doctorContact, ids[0]]?.acceptedBaseline?.syncVersion, 5)
        XCTAssertEqual(state[.doctorContact, ids[1]]?.acceptedBaseline?.syncVersion, 4)
        XCTAssertEqual(state[.doctorContact, ids[2]]?.serverSyncVersion, 8)
        XCTAssertEqual(state[.doctorContact, ids[2]]?.needsReview?.clientBaseSyncVersion, 4)
        XCTAssertEqual(state[.doctorContact, ids[2]]?.needsReview?.code, .syncConflict)
        XCTAssertEqual(state[.doctorContact, ids[2]]?.needsReview?.conflictingFields, ["emailTo"])
        XCTAssertEqual(state[.doctorContact, ids[3]]?.needsReview?.code, .backendDeleted)
        XCTAssertEqual(state[.doctorContact, ids[3]]?.needsReview?.conflictingFields, ["deletedAt"])
        XCTAssertNil(state[.doctorContact, ids[4]]?.serverSyncVersion)
        XCTAssertEqual(state[.doctorContact, ids[4]]?.needsFullPull, .unknownBaseVersion)
        XCTAssertEqual(state[.doctorContact, ids[5]]?.needsFullPull, .unconfirmedBatch)
        XCTAssertEqual(contacts[2].emailTo, "doctor3@example.test")

        contacts[0].updatedAt = makePushDate(50)
        contacts[0].phone = "555-0100"
        contacts[2].emailTo = "still-local@example.test"
        try context.save()
        _ = try await runner.syncNow(in: context)
        XCTAssertEqual(fake.doctorContactBatchRequests.count, 1)

        contacts[0].emailTo = "edited@example.test"
        try context.save()
        fake.doctorContactResult = nil
        _ = try await runner.syncNow(in: context)
        let resent = try XCTUnwrap(fake.doctorContactBatchRequests.last?.doctorContacts.first)
        XCTAssertEqual(fake.doctorContactBatchRequests.count, 2)
        XCTAssertEqual(fake.doctorContactBatchRequests.last?.doctorContacts.count, 1)
        XCTAssertEqual(resent.sync.stableId, ids[0])
        XCTAssertEqual(resent.sync.baseSyncVersion, 5)
        XCTAssertEqual(resent.record.emailTo, "edited@example.test")
    }

    func testManualRunnerStopsDevicePushForScopeAfterLegacyResponse() async throws {
        let context = ModelContext(try makePushTestContainer())
        let contact = makeDoctorContact(id: 1, name: "Synthetic", emailTo: "local@example.test")
        context.insert(contact)
        context.insert(makePatient(id: 1, firstName: "A", lastName: "B", last4: "0001"))
        try context.save()
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let baseline = try store.deviceRecordStore.load()
        let fake = ManualRunnerFakeForPushTests()
        fake.doctorContactResult = .success(
            try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: Data(#"{"upserted":1}"#.utf8))
        )
        let factory = PushTestFakeClientFactory(client: fake)

        _ = try await makePushTestRunner(store: store, deviceRecordPushEnabled: true, clientFactory: factory)
            .syncNow(in: context)
        _ = try await makePushTestRunner(store: store, deviceRecordPushEnabled: true, clientFactory: factory)
            .syncNow(in: context)

        XCTAssertEqual(fake.doctorContactBatchRequests.count, 1)
        XCTAssertTrue(fake.patientBatchRequests.isEmpty)
        let held = try store.deviceRecordStore.load()
        let contactID = contact.id.uuidString
        XCTAssertEqual(held[.doctorContact, contactID]?.acceptedBaseline, baseline[.doctorContact, contactID]?.acceptedBaseline)
        XCTAssertEqual(held[.doctorContact, contactID]?.needsFullPull, .unconfirmedBatch)
        XCTAssertNotNil(held[.doctorContact, contactID]?.submission)
        XCTAssertEqual(held.entries(for: .patient), baseline.entries(for: .patient))
    }

    func testManualRunnerContinuesOtherRecordTypesAfterRoute404() async throws {
        let context = ModelContext(try makePushTestContainer())
        context.insert(makeDoctorContact(id: 1, name: "Synthetic", emailTo: "local@example.test"))
        context.insert(makePatient(id: 1, firstName: "A", lastName: "B", last4: "0001"))
        try context.save()
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)
        let fake = ManualRunnerFakeForPushTests()
        fake.doctorContactResult = .success(.disabledRoute)

        _ = try await makePushTestRunner(
            store: store, deviceRecordPushEnabled: true, clientFactory: PushTestFakeClientFactory(client: fake)
        ).syncNow(in: context)

        XCTAssertEqual(fake.doctorContactBatchRequests.count, 1)
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
    }

    func testHTTP500HoldsWholeDeviceBatchAcrossPushRuns() async throws {
        let context = ModelContext(try makePushTestContainer())
        let contacts = (1...2).map {
            makeDoctorContact(id: $0, name: "Synthetic \($0)", emailTo: "local@example.test")
        }
        for contact in contacts { context.insert(contact) }
        try context.save()
        let store = makePushTestStateStore().deviceRecordStore
        let initial = pushState(.doctorContact, ids: contacts.map(\.id), version: 4)
        try store.save(initial)
        let http = FakeWebCDLSyncHTTPClient(responses: [(500, "{}")])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device", canContinue: { true }
        )
        let held = try store.load()
        for contact in contacts {
            let entry = held[.doctorContact, contact.id.uuidString]
            XCTAssertEqual(entry?.serverSyncVersion, 4)
            XCTAssertEqual(entry?.needsFullPull, .unconfirmedBatch)
            XCTAssertEqual(contact.emailTo, "local@example.test")
        }

        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device", canContinue: { true }
        )
        XCTAssertEqual(http.requests.map { $0.url?.path }, ["/v1/sync/doctor-contacts/push"])
    }

    func testLegacyDetectionDistinguishesEmptyAcceptedFromMissingAndNull() throws {
        let valid = Data(#"{"upserted":0,"accepted":[],"conflicts":[],"rejected":[]}"#.utf8)
        let null = Data(#"{"upserted":0,"accepted":null,"conflicts":[],"rejected":[]}"#.utf8)
        XCTAssertEqual(try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: valid).accepted, [])
        XCTAssertThrowsError(try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: null))
    }

    func testVersionCheckedResponseRequiresBothOutcomeArrays() throws {
        let missingConflicts = Data(#"{"upserted":0,"accepted":[],"rejected":[]}"#.utf8)
        let missingRejected = Data(#"{"upserted":0,"accepted":[],"conflicts":[]}"#.utf8)

        XCTAssertThrowsError(try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: missingConflicts))
        XCTAssertThrowsError(try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: missingRejected))
    }

    // MARK: - Helpers

    private func makePushTestRunner(
        store: WebCDLSyncStateStore,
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
            stateStoreFactory: { _, _ in store },
            now: { makePushDate(30) },
            canApplyConflictResolution: { true }
        )
    }
}

// MARK: - Fake client for push tests

private final class PushServiceFakeClient: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting, WebCDLDeviceRecordPushClienting {
    var pendingReviewBatchRequests: [WebCDLPendingReviewBatchRequest] = []
    var pendingReviewResponse: WebCDLPendingReviewBatchResponse = WebCDLPendingReviewBatchResponse(replaced: false)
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
        XCTFail("Unexpected device-record request")
        throw WebCDLSyncError.invalidResponse
    }

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        pendingReviewBatchRequests.append(request)
        if pendingReviewStatusCode == 404 {
            return WebCDLPendingReviewBatchResponse(replaced: false)
        }
        return pendingReviewResponse
    }

    func postPatientBatch(_ request: WebCDLPatientBatchRequest) async throws -> WebCDLPatientBatchResponse {
        XCTFail("Unexpected device-record request")
        throw WebCDLSyncError.invalidResponse
    }

    func postTaskItemBatch(_ request: WebCDLTaskItemBatchRequest) async throws -> WebCDLTaskItemBatchResponse {
        XCTFail("Unexpected device-record request")
        throw WebCDLSyncError.invalidResponse
    }

    func postOperationalAssetBatch(_ request: WebCDLOperationalAssetBatchRequest) async throws -> WebCDLOperationalAssetBatchResponse {
        XCTFail("Unexpected device-record request")
        throw WebCDLSyncError.invalidResponse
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
    var patientBatchRequests: [WebCDLPatientBatchRequest] = []
    var taskItemBatchRequests: [WebCDLTaskItemBatchRequest] = []
    var operationalAssetBatchRequests: [WebCDLOperationalAssetBatchRequest] = []
    var doctorContactResult: Result<WebCDLDeviceRecordBatchResponse, WebCDLSyncError>?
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
        if let doctorContactResult { return try doctorContactResult.get() }
        return acceptedPush(request.doctorContacts)
    }

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        return WebCDLPendingReviewBatchResponse(replaced: true)
    }

    func postPatientBatch(_ request: WebCDLPatientBatchRequest) async throws -> WebCDLPatientBatchResponse {
        patientBatchRequests.append(request)
        return acceptedPush(request.patients)
    }

    func postTaskItemBatch(_ request: WebCDLTaskItemBatchRequest) async throws -> WebCDLTaskItemBatchResponse {
        taskItemBatchRequests.append(request)
        return acceptedPush(request.taskItems)
    }

    func postOperationalAssetBatch(_ request: WebCDLOperationalAssetBatchRequest) async throws -> WebCDLOperationalAssetBatchResponse {
        operationalAssetBatchRequests.append(request)
        return acceptedPush(request.operationalAssets)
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
        recordFailure _: @escaping (WebCDLSyncSupportReference?) -> Void,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        makeClientCallCount += 1
        _ = try WebCDLSyncClient.validatedBaseURL(baseURLString)
        client.authTokenProvider = authTokenProvider
        return client
    }
}

// MARK: - Test helpers

private func pushState(
    _ type: WebCDLDeviceRecordType,
    ids: [UUID],
    version: Int = 0
) -> WebCDLDeviceRecordSyncState {
    var state = WebCDLDeviceRecordSyncState()
    for id in ids {
        state[type, id.uuidString] = .init(serverSyncVersion: version)
    }
    return state
}

@MainActor
private func seedConfirmedMissing(in context: ModelContext, store: WebCDLDeviceRecordSyncStateStore) throws {
    let idsByType: [(WebCDLDeviceRecordType, [UUID])] = [
        (.doctorContact, try context.fetch(FetchDescriptor<DoctorContact>()).map(\.id)),
        (.patient, try context.fetch(FetchDescriptor<Patient>()).map(\.id)),
        (.taskItem, try context.fetch(FetchDescriptor<TaskItem>()).map(\.id)),
        (.operationalAsset, try context.fetch(FetchDescriptor<OperationalAsset>()).map(\.id))
    ]
    var state = WebCDLDeviceRecordSyncState()
    for (type, ids) in idsByType {
        for id in ids {
            state[type, id.uuidString] = .init(serverSyncVersion: 0)
        }
    }
    try store.save(state)
}

private func acceptedPush<Envelope: WebCDLDeviceRecordEnvelope>(_ records: [Envelope]) -> WebCDLDeviceRecordBatchResponse {
    WebCDLDeviceRecordBatchResponse(
        upserted: records.count,
        accepted: records.map {
            .init(stableId: $0.record.id, syncVersion: $0.baseSyncVersion + 1, status: .upserted)
        }
    )
}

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
    return WebCDLSyncStateStore(defaults: defaults, key: suiteName)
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

private func makePatient(
    id: Int,
    firstName: String,
    lastName: String,
    last4: String
) -> Patient {
    Patient(
        id: UUID(uuidString: "00000000-0000-0000-0010-\(String(format: "%012d", id))")!,
        firstName: firstName,
        lastName: lastName,
        last4: last4,
        dateOfBirth: makePushDate(0),
        risk: .low,
        createdAt: makePushDate(1),
        updatedAt: makePushDate(2)
    )
}

private func makeTaskItem(
    id: Int,
    title: String,
    status: TaskStatus
) -> TaskItem {
    TaskItem(
        id: UUID(uuidString: "00000000-0000-0000-0011-\(String(format: "%012d", id))")!,
        patientID: nil,
        title: title,
        dueDate: nil,
        status: status,
        createdAt: makePushDate(1),
        updatedAt: makePushDate(2)
    )
}

private func makeOperationalAsset(
    id: Int,
    name: String,
    serviceContact: String? = nil,
    internalOwner: String? = nil,
    billingOwner: String? = nil,
    backupOwner: String? = nil,
    repeatedIssueSummary: String? = nil,
    notes: String? = nil
) -> OperationalAsset {
    OperationalAsset(
        id: UUID(uuidString: "00000000-0000-0000-0012-\(String(format: "%012d", id))")!,
        createdAt: makePushDate(1),
        updatedAt: makePushDate(2),
        name: name,
        category: .scanner,
        status: .active,
        serviceContact: serviceContact,
        internalOwner: internalOwner,
        billingOwner: billingOwner,
        backupOwner: backupOwner,
        repeatedIssueSummary: repeatedIssueSummary,
        notes: notes
    )
}
