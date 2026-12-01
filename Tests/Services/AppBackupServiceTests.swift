import Security
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class AppBackupServiceTests: XCTestCase {

    func testV6BackupActivityKeyRoundTripsAndMissingKeyKeepsCurrentPreferences() throws {
        let activity = DoctorActivityStore.shared
        let original = activity.entries
        defer { activity.replace(original) }
        let contact = DoctorContact(name: "Dr Briar Elm", emailTo: "briar@example.test")
        let current = InactiveDoctorEntry(contactID: nil, identityKey: "LUMEN WREN", displayName: "Dr Lumen Wren",
                                          markedInactiveAt: Date(timeIntervalSince1970: 1_790_000_001))
        activity.replace([])
        activity.setInactive(true, contact: contact, contacts: [contact], at: Date(timeIntervalSince1970: 1_790_000_000))
        let backedUp = activity.entries
        let auditDirectory = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: auditDirectory) }
        let source = ModelContext(try makeContainer())
        source.insert(contact)
        try source.save()
        let package = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let data = try BackupTestFixture.metadata(in: package)
        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(payload["schemaVersion"] as? Int, 6)
        var settings = try XCTUnwrap(payload["settings"] as? [String: Any])
        XCTAssertEqual((settings["inactiveDoctors"] as? [[String: Any]])?.first?["identityKey"] as? String, "BRIAR ELM")

        let destination = ModelContext(try makeContainer())
        activity.replace([current])
        try BackupTestFixture.restore(from: package, in: destination, restoreLabSettings: false, auditDirectory: auditDirectory)
        XCTAssertEqual(activity.entries, backedUp)
        let contacts = try destination.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.map(\.id), [contact.id])
        XCTAssertTrue(activity.resolver(contacts: contacts).isInactive(try XCTUnwrap(contacts.first)))

        settings.removeValue(forKey: "inactiveDoctors")
        payload["settings"] = settings
        let older = try BackupTestFixture.plaintextV6(metadata: payload)
        defer { AppBackupService.cleanupPreparedBackup(at: older) }
        activity.replace([current])
        try BackupTestFixture.restore(from: older, in: destination, restoreLabSettings: false, auditDirectory: auditDirectory)
        XCTAssertEqual(activity.entries, [current])
    }

    func testRestoreNormalizesOnlyFourDecimalDigitsInLegacyPatientSuffixes() throws {
        let source = ModelContext(try makeContainer())
        let suffixes = [("١２३4", "1234"), ("98-76", "98-76"), ("１２３４５", "１２３４５"), ("①②③④", "①②③④")]
        var expected: [UUID: String] = [:]
        for (stored, restored) in suffixes {
            let patient = Patient(firstName: "S", lastName: "Synthetic", last4: stored)
            XCTAssertEqual(patient.last4, stored)
            expected[patient.id] = restored
            source.insert(patient)
        }
        try source.save()

        let auditDirectory = try makeBackupTestDirectory()
        defer { try? FileManager.default.removeItem(at: auditDirectory) }
        let backup = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory)
        defer { AppBackupService.cleanupPreparedBackup(at: backup) }
        let destination = ModelContext(try makeContainer())
        var operations = AppBackupRestoreOperations.live
        operations.invalidateDeviceRecordBaselines = { _ in }
        try BackupTestFixture.restore(
            from: backup, in: destination, operations: operations, restoreLabSettings: false, auditDirectory: auditDirectory
        )

        let restored = try destination.fetch(FetchDescriptor<Patient>())
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: restored.map { ($0.id, $0.last4) }), expected)
    }

    func testBackupRoundTripsLabWorkLogs() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let patient = Patient(firstName: "J", lastName: "SMITH", last4: "1234")
        sourceContext.insert(patient)
        sourceContext.insert(
            LabWorkLog(
                receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
                doctorName: "Dr Backup",
                patientDisplayKey: "SMITH, J1234",
                patientRecordID: patient.id,
                taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
                primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
                workUnitCount: 2
            )
        )
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        let summary = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)

        XCTAssertEqual(summary.labWorkLogs, 1)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<LabWorkLog>())
        XCTAssertEqual(restoredRows.count, 1)
        XCTAssertEqual(restoredRows.first?.doctorName, "Dr Backup")
        XCTAssertEqual(restoredRows.first?.patientRecordID, patient.id)
        XCTAssertEqual(restoredRows.first?.primaryTaskTypeKey, LabWorkTaskType.customTray.rawValue)
        XCTAssertEqual(restoredRows.first?.workUnitCount, 2)
    }

    func testRestoreBackupRoutesMetadataFileThroughPackageRestore() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let patient = Patient(firstName: "A", lastName: "BAKER", last4: "5678")
        patient.clinicDisplayKey = "FIXTURE F 5678"
        sourceContext.insert(patient)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: BackupTestFixture.metadata(in: backupURL)) as? [String: Any])
        let fixture = try BackupTestFixture.plaintextV6(metadata: payload)
        defer { AppBackupService.cleanupPreparedBackup(at: fixture) }
        let metadataURL = AppBackupService.metadataURL(in: fixture)
        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)

        let summary = try AppBackupService.restoreBackup(from: metadataURL, in: restoreContext, restoreLabSettings: false)

        XCTAssertEqual(summary.patients, 1)
        let restoredPatients = try restoreContext.fetch(FetchDescriptor<Patient>())
        XCTAssertEqual(restoredPatients.count, 1)
        XCTAssertEqual(restoredPatients.first?.lastName, "BAKER")
        XCTAssertEqual(restoredPatients.first?.displayLabel, "FIXTURE F 5678")
    }

    func testRestoreBackupRejectsPackageWithoutMetadata() throws {
        let packageURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("MissingMetadata-\(UUID().uuidString).ccmbackup", isDirectory: true)
        try FileManager.default.createDirectory(at: packageURL, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: packageURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)

        XCTAssertThrowsError(
            try AppBackupService.restoreBackup(from: packageURL, in: restoreContext, restoreLabSettings: false)
        ) { error in
            guard case AppBackupError.invalidBackupPackage = error else {
                return XCTFail("Expected invalidBackupPackage, got \(error)")
            }
        }
    }

    func testRestoreBackupRejectsLegacyPayloadWithDuplicateImageFilenames() throws {
        let fileURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("LegacyDuplicateImages-\(UUID().uuidString).json", isDirectory: false)
        let payload = """
        {
          "schemaVersion": 1,
          "exportedAt": "2026-04-16T12:00:00Z",
          "patients": [],
          "caseRecords": [],
          "tasks": [],
          "notes": [],
          "appointments": [],
          "cdlCases": [],
          "labWorkLogs": [],
          "doctorContacts": [],
          "doctorReportLogs": [],
          "imageFilenames": null,
          "images": [
            { "filename": "duplicate.jpg", "data": "cHJvYmU=" },
            { "filename": "duplicate.jpg", "data": "cHJvYmUy" }
          ]
        }
        """
        try Data(payload.utf8).write(to: fileURL, options: .atomic)
        defer { try? FileManager.default.removeItem(at: fileURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)

        XCTAssertThrowsError(
            try AppBackupService.restoreBackup(from: fileURL, in: restoreContext, restoreLabSettings: false)
        ) { error in
            guard case let AppBackupError.duplicateLegacyImageFilename(filename) = error else {
                return XCTFail("Expected duplicateLegacyImageFilename, got \(error)")
            }
            XCTAssertEqual(filename, "duplicate.jpg")
        }
    }

    func testExportWritesAuthoritativeDoctorNumberFirstForOlderBuilds() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let note = "Doctor number: awaiting callback\r\n  Second line. \t"
        let row = CDLCaseLog(direction: "Outgoing", status: "intake", provider: "Synthetic Doctor",
                             patientId: "SYNTHETIC, A9999", caseType: "Crown", notes: note)
        row.doctorNumber = "DOC00987"
        context.insert(row)
        try context.save()

        let package = try BackupTestFixture.export(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadata = try BackupTestFixture.metadata(in: package)
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: metadata) as? [String: Any])
        let cases = try XCTUnwrap(payload["cdlCases"] as? [[String: Any]])
        let record = try XCTUnwrap(cases.first)
        XCTAssertEqual(payload["schemaVersion"] as? Int, 6)
        XCTAssertEqual(record["notesFormat"] as? Int, 2)
        XCTAssertEqual((record["notesText"] as? String).map { Array($0.utf8) }, Array(note.utf8))
        XCTAssertEqual(record["doctorNumber"] as? String, "DOC00987")
        let compatibilityNotes = try XCTUnwrap(record["notes"] as? String)
        XCTAssertEqual(Array(compatibilityNotes.utf8), Array(("Doctor number: DOC00987\n\n" + note).utf8))
        XCTAssertEqual(legacyReaderDoctorNumber(in: compatibilityNotes), row.doctorNumber)
    }

    // Mirrors savedDoctorNumber(in:) from CDLDocumentIdentifierService at 485c4fe0.
    private func legacyReaderDoctorNumber(in notes: String?) -> String? {
        (notes ?? "").components(separatedBy: .newlines)
            .first { $0.hasPrefix("Doctor number: ") }
            .map { String($0.dropFirst("Doctor number: ".count)) }
    }

    func testRestoreOfSchemaOneFileMovesDoctorNumber() throws {
        let fileURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("LegacyCDLNotes-\(UUID().uuidString).json", isDirectory: false)
        let payload = #"""
        {
          "schemaVersion": 1,
          "exportedAt": "2026-04-16T12:00:00Z",
          "patients": [],
          "caseRecords": [],
          "tasks": [],
          "notes": [],
          "appointments": [],
          "cdlCases": [{
            "id": "11111111-1111-1111-1111-111111111111",
            "date": "2026-04-16T12:00:00Z",
            "direction": "Outgoing",
            "status": "intake",
            "provider": "Synthetic Doctor",
            "patientId": "SYNTHETIC, A9999",
            "caseType": "Crown",
            "priority": "routine",
            "notes": "  Ship date: Friday\r\nEnclosures: upper model \t\r\nDoctor number: DOC00987",
            "caseKey": "synthetic legacy key",
            "needsReview": false,
            "createdAt": "2026-04-16T12:00:00Z",
            "updatedAt": "2026-04-16T12:00:00Z"
          }],
          "labWorkLogs": [],
          "doctorContacts": [],
          "doctorReportLogs": [],
          "images": []
        }
        """#
        try Data(payload.utf8).write(to: fileURL, options: .atomic)
        defer { try? FileManager.default.removeItem(at: fileURL) }
        let container = try makeContainer()
        let context = ModelContext(container)

        _ = try AppBackupService.restoreBackup(from: fileURL, in: context, restoreLabSettings: false)
        let restored = try XCTUnwrap(context.fetch(FetchDescriptor<CDLCaseLog>()).first)
        let note = "  Ship date: Friday\r\nEnclosures: upper model \t"
        XCTAssertEqual(restored.notes.map { Array($0.utf8) }, Array(note.utf8))
        XCTAssertEqual(restored.doctorNumber, "DOC00987")
    }

    func testWebImportMetadataExportsMinimalCDLCaseFieldsWithFollowUpHold() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let patient = Patient(firstName: "Synthetic", lastName: "Tester", last4: "9201")
        let row = CDLCaseLog(
            id: UUID(uuidString: "11111111-1111-1111-1111-111111111111")!,
            date: makeDate(year: 2026, month: 5, day: 28, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S9201",
            caseType: "Crown",
            priority: "urgent",
            sentToCdlAt: makeDate(year: 2026, month: 5, day: 28, hour: 10, minute: 0),
            notes: "excluded note",
            labName: "CDL",
            docCaseId: "SYN-9201",
            product: "Crown",
            tooth: "8",
            shade: "A2",
            requestedReturnDate: makeDate(year: 2026, month: 5, day: 29, hour: 9, minute: 0),
            cdlLastStatusRequestSentAt: makeDate(year: 2026, month: 5, day: 29, hour: 10, minute: 0),
            cdlFollowUpResponseSummary: "CDL response preserved for web follow-up hold",
            cdlPromisedReturnDate: makeDate(year: 2026, month: 6, day: 2, hour: 9, minute: 0),
            cdlFollowUpAfterDate: makeDate(year: 2026, month: 6, day: 3, hour: 9, minute: 0),
            cdlFollowUpRecordedAt: makeDate(year: 2026, month: 5, day: 29, hour: 13, minute: 0),
            rxInstructionsRaw: "excluded rx",
            chartingNotesRaw: "excluded charting",
            needsReview: true,
            attachments: ["excluded-photo.jpg"],
            handoffBatchCode: "excluded-batch",
            handoffDeliveredAt: makeDate(year: 2026, month: 5, day: 28, hour: 11, minute: 0),
            handoffDeliveredTo: "excluded recipient",
            handoffBoxCount: 1,
            handoffNote: "excluded handoff",
            handoffProofAttachments: ["excluded-proof.jpg"],
            photoRecords: ["excluded-photo-record"],
            doctorNumber: "DOC00987",
            createdAt: makeDate(year: 2026, month: 5, day: 28, hour: 8, minute: 0),
            updatedAt: makeDate(year: 2026, month: 5, day: 28, hour: 12, minute: 0)
        )
        sourceContext.insert(patient)
        sourceContext.insert(CaseNote(patientID: patient.id, text: "excluded patient note"))
        sourceContext.insert(row)
        try sourceContext.save()

        let exportURL = try AppBackupService.exportWebImportMetadata(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: exportURL) }

        let metadataData = try Data(contentsOf: AppBackupService.metadataURL(in: exportURL))
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: metadataData) as? [String: Any])
        let cdlCases = try XCTUnwrap(object["cdlCases"] as? [[String: Any]])
        let exported = try XCTUnwrap(cdlCases.first)

        XCTAssertEqual(cdlCases.count, 1)
        XCTAssertEqual(object["schemaVersion"] as? Int, 5)
        XCTAssertNil(object["settings"])
        XCTAssertNil(object["history"])
        XCTAssertNil(object["patients"])
        XCTAssertNil(object["notes"])
        XCTAssertNil(object["appointments"])
        XCTAssertNil(object["labWorkLogs"])
        XCTAssertNil(object["imageFilenames"])
        XCTAssertEqual(exported["patientId"] as? String, "SYNTHETIC, S9201")
        XCTAssertEqual(exported["provider"] as? String, "Synthetic Provider")
        XCTAssertEqual(exported["docCaseId"] as? String, "SYN-9201")
        XCTAssertNil(exported["notes"])
        XCTAssertNil(exported["notesText"])
        XCTAssertNil(exported["notesFormat"])
        XCTAssertNil(exported["doctorNumber"])
        XCTAssertNil(exported["rxInstructionsRaw"])
        XCTAssertNil(exported["chartingNotesRaw"])
        XCTAssertNil(exported["attachments"])
        XCTAssertNil(exported["handoffNote"])
        XCTAssertNil(exported["handoffProofAttachments"])
        XCTAssertNil(exported["photoRecords"])
        XCTAssertNotNil(exported["cdlLastStatusRequestSentAt"])
        XCTAssertEqual(exported["cdlFollowUpResponseSummary"] as? String, "CDL response preserved for web follow-up hold")
        XCTAssertNotNil(exported["cdlPromisedReturnDate"])
        XCTAssertNotNil(exported["cdlFollowUpAfterDate"])
        XCTAssertNotNil(exported["cdlFollowUpRecordedAt"])
    }

    func testBackupRoundTripsCDLFollowUpFields() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let row = CDLCaseLog(
            id: UUID(uuidString: "22222222-2222-2222-2222-222222222222")!,
            date: makeDate(year: 2026, month: 5, day: 20, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S2202",
            caseType: "Crown",
            priority: "routine",
            sentToCdlAt: makeDate(year: 2026, month: 5, day: 20, hour: 10, minute: 0),
            labName: "CDL",
            docCaseId: "SYN-2202",
            requestedReturnDate: makeDate(year: 2026, month: 5, day: 22, hour: 9, minute: 0),
            cdlLastStatusRequestSentAt: makeDate(year: 2026, month: 5, day: 27, hour: 10, minute: 0),
            cdlFollowUpResponseSummary: "Framework issue. CDL ETA moved.",
            cdlPromisedReturnDate: makeDate(year: 2026, month: 5, day: 29, hour: 9, minute: 0),
            cdlFollowUpAfterDate: makeDate(year: 2026, month: 6, day: 1, hour: 9, minute: 0),
            cdlFollowUpRecordedAt: makeDate(year: 2026, month: 5, day: 27, hour: 13, minute: 0),
            createdAt: makeDate(year: 2026, month: 5, day: 20, hour: 8, minute: 0),
            updatedAt: makeDate(year: 2026, month: 5, day: 27, hour: 13, minute: 0)
        )
        sourceContext.insert(row)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<CDLCaseLog>())
        let restored = try XCTUnwrap(restoredRows.first)

        XCTAssertEqual(restored.cdlLastStatusRequestSentAt, makeDate(year: 2026, month: 5, day: 27, hour: 10, minute: 0))
        XCTAssertEqual(restored.cdlFollowUpResponseSummary, "Framework issue. CDL ETA moved.")
        XCTAssertEqual(restored.cdlPromisedReturnDate, makeDate(year: 2026, month: 5, day: 29, hour: 9, minute: 0))
        XCTAssertEqual(restored.cdlFollowUpAfterDate, makeDate(year: 2026, month: 6, day: 1, hour: 9, minute: 0))
        XCTAssertEqual(restored.cdlFollowUpRecordedAt, makeDate(year: 2026, month: 5, day: 27, hour: 13, minute: 0))
        XCTAssertNil(restored.photoRecords)
    }

    func testBackupRoundTripsPausedLabTimingFields() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0),
            doctorName: "Dr Pause",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue]
        )
        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 15))
        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 4, hour: 9, minute: 0))
        row.updateStatus(.completed, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 4, hour: 9, minute: 30))
        sourceContext.insert(row)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<LabWorkLog>())

        XCTAssertEqual(restoredRows.count, 1)
        XCTAssertNil(restoredRows.first?.pausedAt)
        XCTAssertNotNil(restoredRows.first?.pausedDurationSeconds)
        XCTAssertEqual(restoredRows.first?.benchDurationMinutes ?? 0, 105, accuracy: 0.001)
    }

    func testBackupRoundTripsAutoResumeMarker() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0),
            pausedAt: makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 15),
            autoResumeAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            doctorName: "Dr Auto Resume",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            statusKey: LabWorkStatus.onHold.rawValue
        )
        sourceContext.insert(row)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<LabWorkLog>())

        XCTAssertEqual(restoredRows.count, 1)
        XCTAssertEqual(restoredRows.first?.autoResumeAt, makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0))
    }

    func testBackupRoundTripsOperationalAssets() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let asset = OperationalAsset(
            name: "PrimeMill",
            category: .millingPrinting,
            manufacturer: "Dentsply Sirona",
            modelName: "CEREC PrimeMill",
            serialNumber: "PM-123",
            location: "Lab",
            vendorName: "Vendor",
            internalOwner: "Lab Lead",
            installedAt: makeDate(year: 2025, month: 5, day: 1, hour: 8, minute: 0),
            calibrationDueAt: makeDate(year: 2026, month: 5, day: 15, hour: 8, minute: 0),
            preventiveMaintenanceDueAt: makeDate(year: 2026, month: 6, day: 1, hour: 8, minute: 0),
            warrantyExpiresAt: makeDate(year: 2027, month: 5, day: 1, hour: 8, minute: 0),
            serviceTicketReference: "SR-456",
            repeatedIssueSummary: "Spindle noise mentioned twice",
            repeatedIssueCount: 2
        )
        sourceContext.insert(asset)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        let summary = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredAssets = try restoreContext.fetch(FetchDescriptor<OperationalAsset>())

        XCTAssertEqual(summary.operationalAssets, 1)
        XCTAssertEqual(restoredAssets.count, 1)
        XCTAssertEqual(restoredAssets.first?.name, "PrimeMill")
        XCTAssertEqual(restoredAssets.first?.category, .millingPrinting)
        XCTAssertEqual(restoredAssets.first?.serialNumber, "PM-123")
        XCTAssertEqual(restoredAssets.first?.serviceTicketReference, "SR-456")
        XCTAssertEqual(restoredAssets.first?.repeatedIssueCount, 2)
    }

    func testBackupRoundTripsBatchAndServiceStepTiming() throws {
        let sourceContainer = try makeContainer()
        let sourceContext = ModelContext(sourceContainer)
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0),
            pauseIntervalRecords: [
                LabPauseInterval(
                    startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 15),
                    endedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 30)
                ).recordValue
            ],
            completedAt: completedAt,
            doctorName: "Dr Batch",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            batchWorkCount: 2,
            taskStepTimingRecords: [
                LabTaskStepTiming(
                    taskKey: LabWorkTaskType.basePlate.rawValue,
                    completedAt: completedAt,
                    durationMinutes: 30
                ).recordValue
            ],
            activeTaskStepKey: LabWorkTaskType.customTray.rawValue,
            activeTaskStepStartedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 30),
            statusKey: LabWorkStatus.completed.rawValue
        )
        sourceContext.insert(row)
        try sourceContext.save()

        let backupURL = try BackupTestFixture.export(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try BackupTestFixture.restore(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<LabWorkLog>())

        XCTAssertEqual(restoredRows.first?.resolvedBatchWorkCount, 2)
        XCTAssertEqual(restoredRows.first?.pauseIntervals.first?.durationSeconds ?? 0, 15 * 60, accuracy: 0.001)
        XCTAssertEqual(restoredRows.first?.taskStepTimings.first?.taskKey, LabWorkTaskType.basePlate.rawValue)
        XCTAssertEqual(restoredRows.first?.taskStepTimings.first?.durationMinutes ?? 0, 30, accuracy: 0.001)
        XCTAssertNil(restoredRows.first?.activeTaskStepKeyForTiming)
    }

    func testV7RoundTripsSettingsAndMergesHistoryOnce() throws {
        let directory = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: directory) }
        let sourceAudit = directory.appendingPathComponent("source-audit", isDirectory: true)
        let destinationAudit = directory.appendingPathComponent("destination-audit", isDirectory: true)
        for folder in [sourceAudit, destinationAudit] {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }

        let lab = LabSettingsService.shared
        let turnaround = CDLTurnaroundPolicyService.shared
        let daily = DailyLabReportDeliveryService.shared
        let executive = ExecutiveReportDeliverySettingsService.shared
        let doctor = DoctorReportDeliverySettingsService.shared
        let originalLab = lab.backupSettings
        let originalMappings = lab.doctorPanColorMappings
        let originalTurnaround = turnaround.backupSettings
        let originalDaily = daily.recipientEmail
        let originalExecutive = executive.extraRecipientsText
        let originalFrom = doctor.fromAddress
        let originalPhotos = doctor.includeCasePhotos
        defer {
            lab.restoreBackupSettings(originalLab, panColors: originalMappings)
            turnaround.restoreBackupSettings(originalTurnaround)
            daily.recipientEmail = originalDaily
            daily.saveSettings()
            executive.extraRecipientsText = originalExecutive
            executive.saveSettings()
            doctor.fromAddress = originalFrom
            doctor.saveSettings()
            doctor.setIncludeCasePhotos(originalPhotos)
        }

        let mapping = LabDoctorPanColorMapping(doctorName: "Fictional Upsilon", panColorName: "Teal")
        let task = LabTaskCatalogItem(
            key: "custom.fictional-tray", displayName: "Fictional tray",
            defaultTurnaroundDays: 5, defaultWorkUnitLabel: "tray", isBuiltIn: false
        )
        lab.doctorPanColorMappings = [mapping]
        lab.doctorPresetsText = "Fictional Upsilon"
        lab.defaultTechnicianName = "Fictional technician"
        lab.combinedSectionsEnabled = false
        lab.labExportEnabled = false
        lab.taskCatalog = [task]
        lab.autoPauseEnabled = false
        lab.autoPauseCutoffMinutesAfterMidnight = 17 * 60
        lab.autoResumeMinutesAfterMidnight = 8 * 60
        lab.queueAgingReminderEnabled = false
        turnaround.globalOverdueWorkdays = 15
        turnaround.caseTypeOverrides = [CDLCaseTurnaroundOverride(caseType: "Synthetic crown", workdays: 9)]
        daily.recipientEmail = "lab@example.test"
        executive.extraRecipientsText = "executive@example.test"
        doctor.fromAddress = "sender@example.test"
        doctor.setIncludeCasePhotos(false)

        let row = LabWorkLog(doctorName: mapping.doctorName, patientDisplayKey: "FICTIONAL, A0001",
                             taskTypeKeys: [task.key], panColorName: mapping.panColorName)
        let caseEvent = CDLCaseAuditEvent(
            caseID: UUID(), actor: "Fictional staff", action: "archive", details: "Fictional archived case"
        )
        let labEvent = LabWorkAuditEvent(
            workID: row.id, actor: "Fictional staff", action: "received", details: "Fictional tray arrived"
        )
        let existing = CDLCaseAuditEvent(
            caseID: UUID(), actor: "Other fictional staff", action: "create", details: "Keep existing history"
        )
        try CDLCaseAuditService.mergeBackupEvents([caseEvent], in: sourceAudit)
        try LabWorkAuditService.mergeBackupEvents([labEvent], in: sourceAudit)
        try CDLCaseAuditService.mergeBackupEvents([existing], in: destinationAudit)

        let source = ModelContext(try makeContainer())
        source.insert(row)
        try source.save()
        let package = try BackupTestFixture.export(in: source, auditDirectory: sourceAudit)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let bytes = try BackupTestFixture.metadata(in: package)
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        XCTAssertEqual(payload["schemaVersion"] as? Int, 6)
        XCTAssertNotNil(payload["settings"])
        XCTAssertNotNil(payload["history"])

        lab.restoreBackupSettings(originalLab, panColors: [])
        lab.taskCatalog = LabSettingsService.defaultTaskCatalog()
        turnaround.globalOverdueWorkdays = 11
        turnaround.caseTypeOverrides = []
        daily.recipientEmail = "other-lab@example.test"
        executive.extraRecipientsText = ""
        doctor.fromAddress = "other-sender@example.test"
        doctor.setIncludeCasePhotos(true)

        let destination = ModelContext(try makeContainer())
        for _ in 0..<2 {
            let summary = try BackupTestFixture.restore(from: package, in: destination, auditDirectory: destinationAudit)
            XCTAssertEqual(summary.labWorkLogs, 1)
            XCTAssertEqual(try destination.fetch(FetchDescriptor<LabWorkLog>()).first?.id, row.id)
            XCTAssertEqual(lab.doctorPanColorMappings, [mapping])
            XCTAssertEqual(lab.doctorPresetsText, "Fictional Upsilon")
            XCTAssertEqual(lab.defaultTechnicianName, "Fictional technician")
            XCTAssertFalse(lab.combinedSectionsEnabled)
            XCTAssertFalse(lab.labExportEnabled)
            XCTAssertTrue(lab.taskCatalog.contains(task))
            XCTAssertFalse(lab.autoPauseEnabled)
            XCTAssertEqual(lab.autoPauseCutoffMinutesAfterMidnight, 17 * 60)
            XCTAssertEqual(lab.autoResumeMinutesAfterMidnight, 8 * 60)
            XCTAssertFalse(lab.queueAgingReminderEnabled)
            XCTAssertEqual(turnaround.globalOverdueWorkdays, 15)
            XCTAssertEqual(turnaround.overrideWorkdays(forCaseType: "Synthetic crown"), 9)
            XCTAssertEqual(daily.recipientEmail, "lab@example.test")
            XCTAssertEqual(executive.extraRecipientsText, "executive@example.test")
            XCTAssertEqual(doctor.fromAddress, "sender@example.test")
            XCTAssertFalse(doctor.includeCasePhotos)

            let caseHistory = try CDLCaseAuditService.backupEvents(in: destinationAudit)
            let labHistory = try LabWorkAuditService.backupEvents(in: destinationAudit)
            XCTAssertEqual(caseHistory.map(\.id), [existing.id, caseEvent.id])
            XCTAssertEqual(caseHistory.last?.caseID, caseEvent.caseID)
            XCTAssertEqual(caseHistory.last?.details, caseEvent.details)
            XCTAssertEqual(labHistory.map(\.id), [labEvent.id])
            XCTAssertEqual(labHistory.first?.workID, row.id)
            XCTAssertEqual(labHistory.first?.details, labEvent.details)
        }
    }

    func testV7ExportWarnsAndKeepsRecordsAndReadableHistoryWhenEitherLogIsCorrupt() throws {
        let source = ModelContext(try makeContainer())
        source.insert(Patient(firstName: "Fictional", lastName: "Backup", last4: "0001"))
        try source.save()
        let caseEvent = CDLCaseAuditEvent(caseID: UUID(), actor: "Fictional staff", action: "create", details: "Case event")
        let labEvent = LabWorkAuditEvent(workID: UUID(), actor: "Fictional staff", action: "create", details: "Lab event")
        let corrupt = Data("synthetic-corrupt-log".utf8)

        for corruptCaseLog in [true, false] {
            let auditDirectory = try makeBackupTestDirectory()
            defer { AppBackupService.cleanupPreparedBackup(at: auditDirectory) }
            let filename = corruptCaseLog ? "cdl_case_audit_log.json" : "lab_work_audit_log.json"
            let corruptURL = auditDirectory.appendingPathComponent(filename)
            try corrupt.write(to: corruptURL, options: .atomic)
            if corruptCaseLog {
                try LabWorkAuditService.mergeBackupEvents([labEvent], in: auditDirectory)
            } else {
                try CDLCaseAuditService.mergeBackupEvents([caseEvent], in: auditDirectory)
            }

            var warnings: [String] = []
            let package = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory) {
                warnings.append($0)
            }
            defer { AppBackupService.cleanupPreparedBackup(at: package) }
            XCTAssertEqual(warnings, ["Some audit history could not be included in the backup."])
            XCTAssertEqual(try Data(contentsOf: corruptURL), corrupt)

            let data = try BackupTestFixture.metadata(in: package)
            let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
            let patients = try XCTUnwrap(payload["patients"] as? [[String: Any]])
            XCTAssertEqual(patients.first?["lastName"] as? String, "Backup")
            let history = try XCTUnwrap(payload["history"] as? [String: [[String: Any]]])
            XCTAssertEqual(history["caseEvents"]?.compactMap { $0["id"] as? String }, corruptCaseLog ? [] : [caseEvent.id.uuidString])
            XCTAssertEqual(history["labEvents"]?.compactMap { $0["id"] as? String }, corruptCaseLog ? [labEvent.id.uuidString] : [])

            if corruptCaseLog {
                try CDLCaseAuditService.mergeBackupEvents([caseEvent], in: auditDirectory)
            } else {
                try LabWorkAuditService.mergeBackupEvents([labEvent], in: auditDirectory)
            }
            warnings.removeAll()
            let recoveredPackage = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory) {
                warnings.append($0)
            }
            defer { AppBackupService.cleanupPreparedBackup(at: recoveredPackage) }
            XCTAssertEqual(warnings, ["Some audit history could not be included in the backup."])
            let recoveredBytes = try BackupTestFixture.metadata(in: recoveredPackage)
            XCTAssertNil(recoveredBytes.range(of: corrupt))
            let recoveredPayload = try XCTUnwrap(JSONSerialization.jsonObject(with: recoveredBytes) as? [String: Any])
            let recoveredHistory = try XCTUnwrap(recoveredPayload["history"] as? [String: [[String: Any]]])
            XCTAssertEqual(recoveredHistory["caseEvents"]?.compactMap { $0["id"] as? String }, [caseEvent.id.uuidString])
            XCTAssertEqual(recoveredHistory["labEvents"]?.compactMap { $0["id"] as? String }, [labEvent.id.uuidString])
        }
    }

    func testV7RestoreQuarantinesBothCorruptLogsAndCanBeRetried() throws {
        let sourceAudit = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: sourceAudit) }
        let destinationAudit = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: destinationAudit) }
        let caseEvent = CDLCaseAuditEvent(caseID: UUID(), actor: "Fictional staff", action: "create", details: "Case event")
        let labEvent = LabWorkAuditEvent(workID: UUID(), actor: "Fictional staff", action: "create", details: "Lab event")
        try CDLCaseAuditService.mergeBackupEvents([caseEvent], in: sourceAudit)
        try LabWorkAuditService.mergeBackupEvents([labEvent], in: sourceAudit)

        let corruptLogs = [
            "cdl_case_audit_log": Data("synthetic-corrupt-case-log".utf8),
            "lab_work_audit_log": Data("synthetic-corrupt-lab-log".utf8)
        ]
        for (name, data) in corruptLogs {
            try data.write(to: destinationAudit.appendingPathComponent("\(name).json"), options: .atomic)
        }

        let source = ModelContext(try makeContainer())
        let package = try BackupTestFixture.export(in: source, auditDirectory: sourceAudit)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let destination = ModelContext(try makeContainer())
        for _ in 0..<2 {
            try BackupTestFixture.restore(from: package, in: destination, auditDirectory: destinationAudit)
            XCTAssertEqual(try CDLCaseAuditService.backupEvents(in: destinationAudit).map(\.id), [caseEvent.id])
            XCTAssertEqual(try LabWorkAuditService.backupEvents(in: destinationAudit).map(\.id), [labEvent.id])

            let files = try FileManager.default.contentsOfDirectory(at: destinationAudit, includingPropertiesForKeys: nil)
            for (name, data) in corruptLogs {
                let quarantines = files.filter { $0.lastPathComponent.hasPrefix("\(name).quarantine-") }
                XCTAssertEqual(quarantines.count, 1)
                let quarantine = try XCTUnwrap(quarantines.first)
                XCTAssertEqual(try Data(contentsOf: quarantine), data)
            }
        }
    }

    func testV7RoundTripPreservesSameSecondOrderAndReadsEarlierV6Timestamps() throws {
        let sourceAudit = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: sourceAudit) }
        let timestamp = Date(timeIntervalSince1970: 1_700_000_000)
        let caseID = UUID()
        let workID = UUID()
        let offsets = [0.25, 0.75]
        let caseEvents = offsets.map {
            CDLCaseAuditEvent(caseID: caseID, actor: "Fictional staff", action: "update",
                              details: "Case event", timestamp: timestamp.addingTimeInterval($0))
        }
        let labEvents = offsets.map {
            LabWorkAuditEvent(workID: workID, actor: "Fictional staff", action: "update",
                              details: "Lab event", timestamp: timestamp.addingTimeInterval($0))
        }
        try CDLCaseAuditService.mergeBackupEvents(caseEvents, in: sourceAudit)
        try LabWorkAuditService.mergeBackupEvents(labEvents, in: sourceAudit)
        let source = ModelContext(try makeContainer())
        let package = try BackupTestFixture.export(in: source, auditDirectory: sourceAudit)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let data = try BackupTestFixture.metadata(in: package)
        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        var history = try XCTUnwrap(payload["history"] as? [String: [[String: Any]]])
        let exportedAt = try XCTUnwrap(payload["exportedAt"] as? String)
        XCTAssertNotNil(exportedAt.range(of: #"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$"#, options: .regularExpression))
        for stream in ["caseEvents", "labEvents"] {
            let events = try XCTUnwrap(history[stream])
            XCTAssertEqual(events.compactMap { $0["timestamp"] as? String }, [
                "2023-11-14T22:13:20.250Z", "2023-11-14T22:13:20.750Z"
            ])
        }

        let destinationAudit = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: destinationAudit) }
        let destination = ModelContext(try makeContainer())
        try BackupTestFixture.restore(from: package, in: destination, auditDirectory: destinationAudit)
        let restoredCases = try CDLCaseAuditService.backupEvents(in: destinationAudit)
        let restoredLab = try LabWorkAuditService.backupEvents(in: destinationAudit)
        XCTAssertEqual(restoredCases.map(\.timestamp), caseEvents.map(\.timestamp))
        XCTAssertEqual(restoredLab.map(\.timestamp), labEvents.map(\.timestamp))
        XCTAssertEqual(restoredCases.sorted { $0.timestamp > $1.timestamp }.map(\.id), caseEvents.reversed().map(\.id))
        XCTAssertEqual(restoredLab.sorted { $0.timestamp > $1.timestamp }.map(\.id), labEvents.reversed().map(\.id))

        for stream in ["caseEvents", "labEvents"] {
            var events = try XCTUnwrap(history[stream])
            for index in events.indices { events[index]["timestamp"] = "2023-11-14T22:13:20Z" }
            history[stream] = events
        }
        payload["history"] = history
        let legacyPackage = try BackupTestFixture.plaintextV6(metadata: payload)
        defer { AppBackupService.cleanupPreparedBackup(at: legacyPackage) }

        let olderBackupAudit = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: olderBackupAudit) }
        try AppBackupService.restoreBackup(from: legacyPackage, in: destination, auditDirectory: olderBackupAudit)
        XCTAssertEqual(try CDLCaseAuditService.backupEvents(in: olderBackupAudit).map(\.timestamp), [timestamp, timestamp])
        XCTAssertEqual(try LabWorkAuditService.backupEvents(in: olderBackupAudit).map(\.timestamp), [timestamp, timestamp])
    }

    func testPackageFixturesFromV2ThroughV6StillRestore() throws {
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        let current = LabDoctorPanColorMapping(doctorName: "Fictional Current", panColorName: "Blue")
        let backedUp = LabDoctorPanColorMapping(doctorName: "Fictional Backup", panColorName: "Red")
        lab.doctorPanColorMappings = [current]
        defer {
            lab.doctorPanColorMappings = originalMappings
            lab.saveSettings()
        }

        for version in 2...6 {
            // The v5 restore adds `backedUp` to the shared lab settings; start each version clean.
            lab.doctorPanColorMappings = [current]
            let directory = try makeBackupTestDirectory()
            defer { AppBackupService.cleanupPreparedBackup(at: directory) }
            let metadata = AppBackupService.metadataURL(in: directory)
            let fixture = """
            {
              "schemaVersion": \(version),
              "exportedAt": "2026-11-27T12:00:00Z",
              "patients": [{
                "id": "11111111-1111-1111-1111-111111111111",
                "firstName": "Fictional",
                "lastName": "Version\(version)",
                "last4": "0001",
                "dateOfBirth": "2000-01-01T12:00:00Z",
                "phone": "555-0101",
                "email": "synthetic@example.test",
                "insurance": "Synthetic policy",
                "risk": "low",
                "createdAt": "2026-11-27T12:00:00Z",
                "updatedAt": "2026-11-27T12:00:00Z"
              }],
              "caseRecords": [],
              "tasks": [],
              "notes": [],
              "appointments": [],
              "cdlCases": [],
              "imageFilenames": []
            }
            """
            var data = Data(fixture.utf8)
            if version == 5 {
                var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
                payload["labDoctorPanColorMappings"] = try JSONSerialization.jsonObject(
                    with: JSONEncoder().encode([backedUp])
                )
                data = try JSONSerialization.data(withJSONObject: payload)
            }
            try data.write(to: metadata)
            let destination = ModelContext(try makeContainer())
            let summary = try AppBackupService.restoreBackup(
                from: version.isMultiple(of: 2) ? directory : metadata,
                in: destination, auditDirectory: directory
            )
            XCTAssertEqual(summary.patients, 1)
            let patients = try destination.fetch(FetchDescriptor<Patient>())
            XCTAssertEqual(patients.map(\.lastName), ["Version\(version)"])
            let patient = try XCTUnwrap(patients.first)
            XCTAssertNil(patient.phone)
            XCTAssertNil(patient.email)
            XCTAssertNil(patient.insurance)
            XCTAssertEqual(patient.dateOfBirth, Date(timeIntervalSince1970: 0))
            XCTAssertEqual(lab.doctorPanColorMappings, version == 5 ? [current, backedUp] : [current])
            XCTAssertTrue(try CDLCaseAuditService.backupEvents(in: directory).isEmpty)
            XCTAssertTrue(try LabWorkAuditService.backupEvents(in: directory).isEmpty)
        }
    }

    func testV7BackupExcludesSyntheticSecretsAndPreservesSyncConfigurationOnRestore() throws {
        let defaults = UserDefaults.standard
        let backendKey = WebCDLSyncConnectionSettings.backendURLDefaultsKey
        let accountKey = WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey
        let backend = "https://synthetic-backup.example.test"
        let account = "synthetic-backup-account"
        let cursor = "SYNTHETIC-CURSOR-MARKER"
        let stateKey = WebCDLSyncStateStore.storageKey(backendIdentifier: backend, accountIdentifier: account)
        // Put fictional values in preference storage without replacing a Keychain item.
        let markers = [
            "SyntheticBackupBearerToken": "SYNTHETIC-TOKEN-MARKER",
            "SyntheticBackupPassword": "SYNTHETIC-PASSWORD-MARKER",
            "SyntheticBackupOIDCSession": "SYNTHETIC-OIDC-MARKER",
            backendKey: backend,
            accountKey: account
        ]
        let keys = Array(markers.keys) + [stateKey]
        let previous = keys.compactMap { key in defaults.object(forKey: key).map { (key, $0) } }
        defer {
            for key in keys { defaults.removeObject(forKey: key) }
            for (key, value) in previous { defaults.set(value, forKey: key) }
        }
        for (key, value) in markers { defaults.set(value, forKey: key) }
        let stateStore = WebCDLSyncStateStore(key: stateKey)
        var state = WebCDLSyncState.empty
        state.lastPullCursor = cursor
        try stateStore.save(state)

        let directory = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: directory) }
        let source = ModelContext(try makeContainer())
        let package = try BackupTestFixture.export(in: source, auditDirectory: directory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let bytes = try BackupTestFixture.metadata(in: package)
        for marker in Array(markers.values) + [cursor] {
            let raw = Data(marker.utf8)
            XCTAssertNil(bytes.range(of: raw))
            XCTAssertNil(bytes.range(of: Data(raw.base64EncodedString().utf8)))
        }
        if let stateBytes = defaults.data(forKey: stateKey) {
            XCTAssertNil(bytes.range(of: Data(stateBytes.base64EncodedString().utf8)))
        }

        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        payload["settings"] = [
            "backendURL": "https://different.example.test",
            "accountIdentifier": "different-account",
            "bearerToken": "SYNTHETIC-REPLACEMENT-TOKEN",
            "password": "SYNTHETIC-REPLACEMENT-PASSWORD",
            "oidcSession": ["accessToken": "SYNTHETIC-REPLACEMENT-OIDC"],
            "lastPullCursor": "SYNTHETIC-REPLACEMENT-CURSOR"
        ] as [String: Any]
        let legacyPackage = try BackupTestFixture.plaintextV6(metadata: payload)
        defer { AppBackupService.cleanupPreparedBackup(at: legacyPackage) }
        let destination = ModelContext(try makeContainer())
        _ = try AppBackupService.restoreBackup(from: legacyPackage, in: destination, auditDirectory: directory)
        for (key, value) in markers { XCTAssertEqual(defaults.string(forKey: key), value) }
        XCTAssertEqual(stateStore.load(), state)
    }

    #if targetEnvironment(simulator)
    func testV7PackageExcludesFictionalKeychainCredentials() throws {
        let bearer = "SYNTHETIC-KEYCHAIN-BEARER-\(UUID())"
        let password = "SYNTHETIC-KEYCHAIN-PASSWORD-\(UUID())"
        let access = "SYNTHETIC-OIDC-ACCESS-\(UUID())"
        let refresh = "SYNTHETIC-OIDC-REFRESH-\(UUID())"
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: access, refreshToken: refresh, expiresAt: Date(timeIntervalSince1970: 4_102_444_800),
            tokenType: "Bearer", scope: nil
        )
        let sessionBytes = try WebCDLSyncCoding.makeEncoder().encode(session)
        let inputs: [(account: String, bytes: Data)] = [
            ("web-cdl-sync-bearer-token", Data(bearer.utf8)),
            ("web-cdl-sync-oidc-token-session", sessionBytes),
            ("synthetic-backup-password-\(UUID())", Data(password.utf8))
        ]
        var addedItems: [[String: Any]] = []
        defer {
            for query in addedItems { _ = SecItemDelete(query as CFDictionary) }
        }
        for input in inputs {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: "com.tinatsntx.cliniccasemanageragent",
                kSecAttrAccount as String: input.account
            ]
            var item = query
            item[kSecValueData as String] = input.bytes
            let status = SecItemAdd(item as CFDictionary, nil)
            if status == errSecDuplicateItem {
                throw XCTSkip("The simulator already has a credential in this slot.")
            }
            if status == errSecMissingEntitlement {
                throw XCTSkip("This test host lacks access to the simulator Keychain.")
            }
            guard status == errSecSuccess else {
                return XCTFail("Could not seed fictional Keychain credentials (status \(status)).")
            }
            addedItems.append(query)
        }
        XCTAssertEqual(try WebCDLSyncKeychainTokenStore().loadToken(), bearer)
        XCTAssertEqual(try WebCDLSyncOIDCKeychainSessionStore().loadSession(), session)

        let auditDirectory = try makeBackupTestDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: auditDirectory) }
        let source = ModelContext(try makeContainer())
        let package = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let files = try XCTUnwrap(FileManager.default.enumerator(at: package, includingPropertiesForKeys: [.isRegularFileKey]))
        let markers = [bearer, password, access, refresh].map { Data($0.utf8) } + [sessionBytes]
        var scannedMetadata = false
        for case let url as URL in files {
            guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else { continue }
            scannedMetadata = scannedMetadata || url.lastPathComponent == BackupEncryption.metadataEntry
            let bytes = try Data(contentsOf: url)
            for marker in markers {
                XCTAssertNil(bytes.range(of: marker))
                XCTAssertNil(bytes.range(of: Data(marker.base64EncodedString().utf8)))
            }
        }
        XCTAssertTrue(scannedMetadata)
        let metadata = try BackupTestFixture.metadata(in: package)
        for marker in markers {
            XCTAssertNil(metadata.range(of: marker))
            XCTAssertNil(metadata.range(of: Data(marker.base64EncodedString().utf8)))
        }
    }
    #endif

    private func makeBackupTestDirectory() throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("SyntheticBackup-\(UUID().uuidString).ccmbackup", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    private func makeContainer() throws -> ModelContainer {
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

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}


extension AppBackupServiceTests {
    func testBackupRoundTripsLabWorkPanColor() throws {
        let source = ModelContext(try makeContainer())
        source.insert(LabWorkLog(doctorName: "Sample Alpha", patientDisplayKey: "SYNTHETIC S 0000", taskTypeKeys: [LabWorkTaskType.customTray.rawValue], panColorName: "Green"))
        try source.save()
        let url = try BackupTestFixture.export(in: source)
        defer { AppBackupService.cleanupPreparedBackup(at: url) }
        let destination = ModelContext(try makeContainer())
        _ = try BackupTestFixture.restore(from: url, in: destination, restoreLabSettings: false)
        XCTAssertEqual(try destination.fetch(FetchDescriptor<LabWorkLog>()).first?.panColorName, "Green")
    }
}


extension AppBackupServiceTests {
    func testBackupRoundTripsLabWorkDoctorNotification() throws {
        let source = ModelContext(try makeContainer())
        let completion = Date(timeIntervalSince1970: 1_790_000_000)
        let row = LabWorkLog(completedAt: completion, doctorName: "Sample Alpha", patientDisplayKey: "SYNTHETIC S 0000", taskTypeKeys: ["customTray"], statusKey: LabWorkStatus.completed.rawValue)
        LabCaseDoctorEmailService.markNotified(row, recipients: ["alpha@example.test"], sentAt: completion.addingTimeInterval(60))
        source.insert(row)
        try source.save()
        let url = try BackupTestFixture.export(in: source)
        defer { AppBackupService.cleanupPreparedBackup(at: url) }
        let destination = ModelContext(try makeContainer())
        _ = try BackupTestFixture.restore(from: url, in: destination, restoreLabSettings: false)
        let restored = try XCTUnwrap(destination.fetch(FetchDescriptor<LabWorkLog>()).first)
        XCTAssertEqual(restored.doctorNotifiedAt, completion.addingTimeInterval(60))
        XCTAssertEqual(restored.doctorNotifiedRecipients, "alpha@example.test")
        XCTAssertEqual(restored.doctorNotifiedCompletionAt, completion)
        XCTAssertTrue(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(restored))
    }
}
