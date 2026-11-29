import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLDeviceRecordPushServiceTests: XCTestCase {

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


    func testManualRunnerHonorsMixedAndStaleListCapabilities() async throws {
        let context = ModelContext(try makePushTestContainer())
        let patient = makePatient(id: 11, firstName: "Synthetic", lastName: "Demo", last4: "0011")
        let task = makeTaskItem(id: 8, title: "Synthetic task", status: .pending)
        let asset = makeOperationalAsset(id: 9, name: "Synthetic Asset")
        context.insert(patient)
        context.insert(task)
        context.insert(asset)
        try context.save()

        let store = makePushTestStateStore()
        let fake = ManualRunnerFakeForPushTests()
        let runner = makePushTestRunner(
            store: store, deviceRecordPushEnabled: true, clientFactory: PushTestFakeClientFactory(client: fake)
        )
        fake.capabilities = [.patient: .current, .taskItem: .missing, .operationalAsset: .wrong]
        _ = try await runner.syncNow(in: context)
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
        XCTAssertTrue(fake.taskItemBatchRequests.isEmpty)
        XCTAssertTrue(fake.operationalAssetBatchRequests.isEmpty)

        patient.riskLevel = .high
        try context.save()
        fake.capabilities = [.patient: .missingRoute, .taskItem: .current, .operationalAsset: .failure]
        _ = try await runner.syncNow(in: context)
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
        XCTAssertEqual(fake.taskItemBatchRequests.count, 1)
        XCTAssertTrue(fake.operationalAssetBatchRequests.isEmpty)

        task.taskStatus = .completed
        try context.save()
        fake.capabilities = [.patient: .failure, .taskItem: .missingRoute, .operationalAsset: .current]
        _ = try await runner.syncNow(in: context)
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
        XCTAssertEqual(fake.taskItemBatchRequests.count, 1)
        XCTAssertEqual(fake.operationalAssetBatchRequests.count, 1)
    }

    func testEachTypeDecodesOnlyTheExactMarkerAndNeverReadsOrPostsLegacyContacts() async throws {
        let context = ModelContext(try makePushTestContainer())
        let contact = makeDoctorContact(id: 1, name: "Synthetic", emailTo: "local@example.test")
        context.insert(contact)
        try context.save()
        let store = makePushTestStateStore()
        try seedConfirmedMissing(in: context, store: store.deviceRecordStore)

        for (status, marker, enabled) in [
            (200, #","pushContract":"version-checked-v1""#, true),
            (200, "", false), (200, #","pushContract":"version-checked-v2""#, false),
            (404, #","pushContract":"version-checked-v1""#, false),
            (500, #","pushContract":"version-checked-v1""#, false)
        ] {
            let http = FakeWebCDLSyncHTTPClient(responses: ["patients", "taskItems", "operationalAssets"].map {
                (status, "{\"\($0)\":[]\(marker)}")
            })
            let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
            let supported = await WebCDLDeviceRecordPullService.refresh(
                client: client, store: store, in: context, generation: store.clinicGeneration
            )
            XCTAssertEqual(supported, enabled ? Set([.patient, .taskItem, .operationalAsset]) : [])
            try await WebCDLDeviceRecordPushService.push(
                in: context, client: client, store: store.deviceRecordStore, sourceDeviceId: "synthetic-device",
                supportedTypes: supported.union([.doctorContact]), canContinue: { true }
            )
            XCTAssertEqual(http.requests.map { $0.url?.path }, [
                "/v1/sync/patients", "/v1/sync/task-items", "/v1/sync/operational-assets"
            ])
            XCTAssertEqual(try store.deviceRecordStore.load()[.doctorContact, contact.id.uuidString]?.serverSyncVersion, 0)
        }
    }

    func testManualRunnerStopsDevicePushForScopeAfterLegacyResponse() async throws {
        let context = ModelContext(try makePushTestContainer())
        let patient = makePatient(id: 1, firstName: "A", lastName: "B", last4: "0001")
        context.insert(patient)
        context.insert(makeTaskItem(id: 1, title: "Synthetic task", status: .pending))
        try context.save()
        let store = makePushTestStateStore()
        let fake = ManualRunnerFakeForPushTests()
        fake.patientResult = .success(
            try JSONDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: Data(#"{"upserted":1}"#.utf8))
        )
        let factory = PushTestFakeClientFactory(client: fake)
        for _ in 0..<2 {
            _ = try await makePushTestRunner(store: store, deviceRecordPushEnabled: true, clientFactory: factory)
                .syncNow(in: context)
        }
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
        XCTAssertTrue(fake.taskItemBatchRequests.isEmpty)
        let held = try store.deviceRecordStore.load()
        XCTAssertNil(held[.patient, patient.id.uuidString]?.acceptedBaseline)
        XCTAssertEqual(held[.patient, patient.id.uuidString]?.needsReview?.conflictingFields, ["deletedAt"])
    }

    func testManualRunnerContinuesOtherRecordTypesAfterPushRoute404() async throws {
        let context = ModelContext(try makePushTestContainer())
        context.insert(makePatient(id: 1, firstName: "A", lastName: "B", last4: "0001"))
        context.insert(makeTaskItem(id: 1, title: "Synthetic task", status: .pending))
        try context.save()
        let store = makePushTestStateStore()
        let fake = ManualRunnerFakeForPushTests()
        fake.patientResult = .success(.disabledRoute)
        _ = try await makePushTestRunner(
            store: store, deviceRecordPushEnabled: true, clientFactory: PushTestFakeClientFactory(client: fake)
        ).syncNow(in: context)
        XCTAssertEqual(fake.patientBatchRequests.count, 1)
        XCTAssertEqual(fake.taskItemBatchRequests.count, 1)
    }

    func testTaskBatchPersistsEachVersionCheckedOutcome() async throws {
        let context = ModelContext(try makePushTestContainer())
        let tasks = (1...6).map { makeTaskItem(id: $0, title: "Synthetic task", status: .completed) }
        for task in tasks { context.insert(task) }
        try context.save()
        let ids = tasks.map { $0.id.uuidString.lowercased() }
        let state = pushState(.taskItem, ids: tasks.map(\.id), version: 4)
        let store = makePushTestStateStore().deviceRecordStore
        try store.save(state)
        let response = """
        {
          "upserted":1,
          "accepted":[{"stableId":"\(ids[0])","syncVersion":5,"status":"upserted"},
                      {"stableId":"\(ids[1])","syncVersion":4,"status":"unchanged"}],
          "conflicts":[{"stableId":"\(ids[2])","serverSyncVersion":8,"clientBaseSyncVersion":4,
                       "code":"sync_conflict","conflictingFields":["status","unrecognizedValue"]},
                      {"stableId":"\(ids[3])","serverSyncVersion":9,"clientBaseSyncVersion":4,
                       "code":"backend_deleted","conflictingFields":["deletedAt"]}],
          "rejected":[{"stableId":"\(ids[4])","error":"unknown_base_version"},
                      {"stableId":"\(ids[5])","error":"duplicate_stable_id"}]
        }
        """
        let http = FakeWebCDLSyncHTTPClient(responses: [(200, response)])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device",
            supportedTypes: [.taskItem], canContinue: { true }
        )
        let after = try store.load()
        XCTAssertEqual(after[.taskItem, ids[0]]?.acceptedBaseline?.syncVersion, 5)
        XCTAssertEqual(after[.taskItem, ids[1]]?.acceptedBaseline?.syncVersion, 4)
        XCTAssertEqual(after[.taskItem, ids[2]]?.serverSyncVersion, 8)
        XCTAssertEqual(after[.taskItem, ids[2]]?.needsReview?.conflictingFields, ["status"])
        XCTAssertEqual(after[.taskItem, ids[3]]?.needsReview?.code, .backendDeleted)
        XCTAssertEqual(after[.taskItem, ids[3]]?.needsReview?.conflictingFields, ["deletedAt"])
        XCTAssertNil(after[.taskItem, ids[4]]?.serverSyncVersion)
        XCTAssertEqual(after[.taskItem, ids[4]]?.needsFullPull, .unknownBaseVersion)
        XCTAssertEqual(after[.taskItem, ids[5]]?.needsFullPull, .unconfirmedBatch)
        XCTAssertTrue(tasks.allSatisfy { $0.taskStatus == .completed })
    }


    func testInvalidEquipmentIsHeldWhileValidEquipmentPushesAndCorrectedEquipmentCanRetry() async throws {
        let context = ModelContext(try makePushTestContainer())
        let badURL = makeOperationalAsset(id: 1, name: "Synthetic scanner")
        badURL.systemURL = "scanner.example.test"
        let longName = makeOperationalAsset(id: 2, name: String(repeating: "🔧", count: 101))
        let ready = makeOperationalAsset(id: 3, name: "Synthetic mill")
        for asset in [badURL, longName, ready] { context.insert(asset) }
        try context.save()
        let store = makePushTestStateStore().deviceRecordStore
        try seedConfirmedMissing(in: context, store: store)
        let readyID = ready.id.uuidString.lowercased()
        let repairedID = badURL.id.uuidString.lowercased()
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, """
            {"upserted":1,"accepted":[{"stableId":"\(readyID)","syncVersion":1,"status":"upserted"}],
             "conflicts":[],"rejected":[]}
            """),
            (200, """
            {"upserted":1,"accepted":[{"stableId":"\(repairedID)","syncVersion":1,"status":"upserted"}],
             "conflicts":[],"rejected":[]}
            """)
        ])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device",
            supportedTypes: [.operationalAsset], canContinue: { true }
        )
        let held = try store.load()
        let urlEntry = try XCTUnwrap(held[.operationalAsset, repairedID])
        XCTAssertEqual(urlEntry.invalidPushFields, ["systemURL"])
        XCTAssertEqual(urlEntry.serverSyncVersion, 0)
        XCTAssertNil(urlEntry.submission)
        XCTAssertEqual(held[.operationalAsset, longName.id.uuidString]?.invalidPushFields, ["name"])
        XCTAssertEqual(held[.operationalAsset, readyID]?.acceptedBaseline?.syncVersion, 1)
        let review = DeviceRecordReviewSnapshot.Item(
            stableID: badURL.id, type: .operationalAsset, entry: urlEntry, phoneRecordLabel: badURL.name
        )
        XCTAssertEqual(review.validationReason, "This record has a value the clinic cannot accept: System URL.")
        XCTAssertEqual(badURL.systemURL, "scanner.example.test")

        badURL.systemURL = "https://scanner.example.test"
        try context.save()
        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device",
            supportedTypes: [.operationalAsset], canContinue: { true }
        )
        let repaired = try store.load()
        XCTAssertNil(repaired[.operationalAsset, repairedID]?.invalidPushFields)
        XCTAssertEqual(repaired[.operationalAsset, repairedID]?.acceptedBaseline?.syncVersion, 1)
        XCTAssertEqual(repaired[.operationalAsset, longName.id.uuidString]?.invalidPushFields, ["name"])
        let postedIDs = try http.requests.map { request in
            let body = try XCTUnwrap(request.httpBody)
            let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
            let envelopes = try XCTUnwrap(json["operationalAssets"] as? [[String: Any]])
            return try envelopes.map { envelope in
                let record = try XCTUnwrap(envelope["record"] as? [String: Any])
                return try XCTUnwrap(record["id"] as? String)
            }
        }
        XCTAssertEqual(postedIDs, [[readyID], [repairedID]])
    }

    func testAssetEditorValidatesSystemURLAndTextLimits() {
        var draft = OperationalAssetEditorDraft(nil)
        XCTAssertEqual(draft.validationMessage, "Name is required.")
        draft.name = "Synthetic scanner"
        for url in ["scanner.example.test", "http://scanner.example.test", "https:", "https:scanner.example.test",
                    "https://", "https://256.0.0.1", "https://[abc]",
                    "https://scanner.example.test:65536", "https://example.test/" + String(repeating: "x", count: 481)] {
            draft.systemURL = url
            XCTAssertEqual(
                draft.validationMessage,
                "Enter a valid System URL starting with https:// and up to 500 characters, or leave it blank."
            )
        }
        draft.systemURL = " https://scanner.example.test/path "
        XCTAssertNil(draft.validationMessage)
        XCTAssertTrue(WebCDLDeviceRecordPushValidation.isHTTPSURL("https:scanner.example.test"))
        XCTAssertTrue(WebCDLDeviceRecordPushValidation.isHTTPSURL("https://[::1]"))
        draft.systemURL = "   "
        XCTAssertNil(draft.validationMessage)
        draft.name = String(repeating: "🔧", count: 100)
        draft.serialNumber = " " + String(repeating: "S", count: 120) + " "
        XCTAssertNil(draft.validationMessage)
        draft.serialNumber += "S"
        XCTAssertEqual(draft.validationMessage, "Serial number must be 120 characters or fewer.")
    }

    func testPatientValidationHoldsOversizedLabelsControlCharactersAndLegacySuffixes() async throws {
        let context = ModelContext(try makePushTestContainer())
        let longLabel = makePatient(id: 1, firstName: "A", lastName: String(repeating: "S", count: 121), last4: "0001")
        let control = makePatient(id: 2, firstName: "A", lastName: "Synthetic\nControl", last4: "12345678901")
        let legacy = makePatient(id: 3, firstName: "A", lastName: "Synthetic", last4: " ABC123 ")
        for patient in [longLabel, control, legacy] { context.insert(patient) }
        try context.save()
        let store = makePushTestStateStore().deviceRecordStore
        try seedConfirmedMissing(in: context, store: store)
        let fake = ManualRunnerFakeForPushTests()
        try await WebCDLDeviceRecordPushService.push(
            in: context, client: fake, store: store, sourceDeviceId: "synthetic-device",
            supportedTypes: [.patient], canContinue: { true }
        )

        let state = try store.load()
        XCTAssertEqual(state[.patient, longLabel.id.uuidString]?.invalidPushFields, ["displayKey"])
        XCTAssertEqual(state[.patient, control.id.uuidString]?.invalidPushFields, ["last4", "displayKey"])
        XCTAssertNil(state[.patient, longLabel.id.uuidString]?.submission)
        // D7: a legacy suffix that is not exactly four digits is held, never sent.
        XCTAssertEqual(state[.patient, legacy.id.uuidString]?.invalidPushFields, ["last4"])
        XCTAssertNil(state[.patient, legacy.id.uuidString]?.submission)
        XCTAssertTrue(fake.patientBatchRequests.isEmpty)
    }

    func testHTTP400RestoresSidecarAndStopsOnlyThatTypeForTheRun() async throws {
        let context = ModelContext(try makePushTestContainer())
        let patient = makePatient(id: 1, firstName: "Synthetic", lastName: "Example", last4: "0001")
        let tasks = (1...51).map { makeTaskItem(id: $0, title: "Synthetic task", status: .completed) }
        let asset = makeOperationalAsset(id: 1, name: "Synthetic scanner")
        context.insert(patient)
        for task in tasks { context.insert(task) }
        context.insert(asset)
        try context.save()
        let store = makePushTestStateStore().deviceRecordStore
        try seedConfirmedMissing(in: context, store: store)
        var before = try store.load()
        for task in tasks {
            before[.taskItem, task.id.uuidString] = .init(
                serverSyncVersion: 4, acceptedBaseline: .init(syncVersion: 4, fingerprint: "prior-fingerprint")
            )
        }
        try store.save(before)

        let invalidBody = #"{"error":"invalid_body"}"#
        let http = FakeWebCDLSyncHTTPClient(responses: Array(repeating: (400, invalidBody), count: 3))
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        try await WebCDLDeviceRecordPushService.push(
            in: context, client: client, store: store, sourceDeviceId: "synthetic-device",
            supportedTypes: [.patient, .taskItem, .operationalAsset], canContinue: { true }
        )

        XCTAssertEqual(try store.load(), before)
        XCTAssertEqual(store.pushRejectionMessages(), [
            "The clinic rejected a patient push.",
            "The clinic rejected a task push.",
            "The clinic rejected an equipment push."
        ])
        XCTAssertTrue(tasks.allSatisfy { $0.taskStatus == .completed })
        XCTAssertEqual(patient.last4, "0001")
        XCTAssertEqual(asset.name, "Synthetic scanner")
        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/sync/patients/push", "/v1/sync/task-items/push", "/v1/sync/operational-assets/push"
        ])
        for (request, itemKey) in zip(http.requests, ["patients", "taskItems", "operationalAssets"]) {
            let body = try XCTUnwrap(request.httpBody)
            let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
            XCTAssertEqual(Set(json.keys), [itemKey, "pushContract"])
            XCTAssertEqual(json["pushContract"] as? String, "version-checked-v1")
            XCTAssertEqual((json[itemKey] as? [[String: Any]])?.count, itemKey == "taskItems" ? 50 : 1)
        }
    }

    func testHTTP400RetriesQueuedEditOnlyAfterNewListMarkerAndRecordsAcceptance() async throws {
        let context = ModelContext(try makePushTestContainer())
        let task = makeTaskItem(id: 1, title: "Synthetic task", status: .completed)
        context.insert(task)
        try context.save()
        let store = makePushTestStateStore()
        let markedList = #"{"taskItems":[],"pushContract":"version-checked-v1"}"#
        let id = task.id.uuidString.lowercased()
        let acceptance = """
        {"upserted":1,"accepted":[{"stableId":"\(id)","syncVersion":1,"status":"upserted"}],
         "conflicts":[],"rejected":[]}
        """
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), (200, markedList), (404, "{}"), (400, #"{"error":"invalid_body"}"#),
            (404, "{}"), (200, #"{"taskItems":[]}"#), (404, "{}"),
            (404, "{}"), (200, markedList), (404, "{}"), (200, acceptance)
        ])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        for expectedPosts in [1, 1, 2] {
            let supportedTypes = await WebCDLDeviceRecordPullService.refresh(
                client: client, store: store, in: context, generation: store.clinicGeneration
            )
            try await WebCDLDeviceRecordPushService.push(
                in: context, client: client, store: store.deviceRecordStore, sourceDeviceId: "synthetic-device",
                supportedTypes: supportedTypes, canContinue: { true }
            )
            XCTAssertEqual(http.requests.filter { $0.httpMethod == "POST" }.count, expectedPosts)
            if expectedPosts == 1 {
                let entry = try store.deviceRecordStore.load()[.taskItem, id]
                XCTAssertEqual(entry, .init(serverSyncVersion: 0))
                XCTAssertEqual(task.taskStatus, .completed)
                XCTAssertEqual(store.deviceRecordStore.pushRejectionMessages(), ["The clinic rejected a task push."])
            }
        }
        XCTAssertTrue(store.deviceRecordStore.pushRejectionMessages().isEmpty)

        let fingerprint = try XCTUnwrap(WebCDLDeviceRecordPushService.projection(
            of: task, formatter: WebCDLDeviceRecordPushService.isoFormatter()
        ).projectionFingerprint())
        XCTAssertEqual(try store.deviceRecordStore.load()[.taskItem, id], .init(
            serverSyncVersion: 1, acceptedBaseline: .init(syncVersion: 1, fingerprint: fingerprint)
        ))
        let listPaths = ["/v1/sync/patients", "/v1/sync/task-items", "/v1/sync/operational-assets"]
        let pushPath = ["/v1/sync/task-items/push"]
        XCTAssertEqual(http.requests.compactMap { $0.url?.path }, listPaths + pushPath + listPaths + listPaths + pushPath)
    }

    func testHTTP500HoldsWholeDeviceBatchAcrossPushRuns() async throws {
        let context = ModelContext(try makePushTestContainer())
        let tasks = (1...2).map { makeTaskItem(id: $0, title: "Synthetic task", status: .pending) }
        for task in tasks { context.insert(task) }
        try context.save()
        let store = makePushTestStateStore().deviceRecordStore
        try store.save(pushState(.taskItem, ids: tasks.map(\.id), version: 4))
        let http = FakeWebCDLSyncHTTPClient(responses: [(500, "{}")])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        for _ in 0..<2 {
            try await WebCDLDeviceRecordPushService.push(
                in: context, client: client, store: store, sourceDeviceId: "synthetic-device",
                supportedTypes: [.taskItem], canContinue: { true }
            )
        }
        for task in tasks {
            let entry = try store.load()[.taskItem, task.id.uuidString]
            XCTAssertEqual(entry?.serverSyncVersion, 4)
            XCTAssertEqual(entry?.needsFullPull, .unconfirmedBatch)
            XCTAssertEqual(task.title, "Synthetic task")
        }
        XCTAssertEqual(http.requests.map { $0.url?.path }, ["/v1/sync/task-items/push"])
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
            deviceRecordPushEnabled: { deviceRecordPushEnabled },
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

private final class ManualRunnerFakeForPushTests: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting, WebCDLDeviceRecordPushClienting, WebCDLDeviceRecordPullClienting {
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var patientBatchRequests: [WebCDLPatientBatchRequest] = []
    var taskItemBatchRequests: [WebCDLTaskItemBatchRequest] = []
    var operationalAssetBatchRequests: [WebCDLOperationalAssetBatchRequest] = []
    var patientResult: Result<WebCDLDeviceRecordBatchResponse, WebCDLSyncError>?
    var pullResponses: [WebCDLSyncPullResponse] = []
    enum Capability {
        case current, missing, wrong, missingRoute, failure
    }

    var capabilities: [WebCDLDeviceRecordType: Capability] = [
        .patient: .current, .taskItem: .current, .operationalAsset: .current
    ]

    private func list<Record: Decodable>(_ type: WebCDLDeviceRecordType) throws -> WebCDLDeviceRecordList<Record>? {
        switch capabilities[type] {
        case .current?: return .init(rows: [], pushContract: "version-checked-v1")
        case .missing?: return .init(rows: [], pushContract: nil)
        case .wrong?: return .init(rows: [], pushContract: "version-checked-v2")
        case .missingRoute?, nil: return nil
        case .failure?: throw WebCDLSyncError.serverUnavailable
        }
    }

    func fetchPatients() async throws -> WebCDLDeviceRecordList<WebCDLPatientRecord>? { try list(.patient) }
    func fetchTaskItems() async throws -> WebCDLDeviceRecordList<WebCDLTaskItemRecord>? { try list(.taskItem) }
    func fetchOperationalAssets() async throws -> WebCDLDeviceRecordList<WebCDLOperationalAssetRecord>? {
        try list(.operationalAsset)
    }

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

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        return WebCDLPendingReviewBatchResponse(replaced: true)
    }

    func postPatientBatch(_ request: WebCDLPatientBatchRequest) async throws -> WebCDLPatientBatchResponse {
        patientBatchRequests.append(request)
        if let patientResult { return try patientResult.get() }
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
        DeviceRecordLocalDeletion.self,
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
