import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class AppBackupServiceTests: XCTestCase {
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        let summary = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)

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
        sourceContext.insert(patient)
        try sourceContext.save()

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let metadataURL = backupURL.appendingPathComponent("metadata.json", isDirectory: false)
        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)

        let summary = try AppBackupService.restoreBackup(from: metadataURL, in: restoreContext, restoreLabSettings: false)

        XCTAssertEqual(summary.patients, 1)
        let restoredPatients = try restoreContext.fetch(FetchDescriptor<Patient>())
        XCTAssertEqual(restoredPatients.count, 1)
        XCTAssertEqual(restoredPatients.first?.lastName, "BAKER")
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

        let package = try AppBackupService.exportBackup(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadata = try Data(contentsOf: AppBackupService.metadataURL(in: package))
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: metadata) as? [String: Any])
        let cases = try XCTUnwrap(payload["cdlCases"] as? [[String: Any]])
        let record = try XCTUnwrap(cases.first)
        XCTAssertEqual(payload["schemaVersion"] as? Int, 5)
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        let summary = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)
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

        let backupURL = try AppBackupService.exportBackup(in: sourceContext)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restoreContainer = try makeContainer()
        let restoreContext = ModelContext(restoreContainer)
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext, restoreLabSettings: false)
        let restoredRows = try restoreContext.fetch(FetchDescriptor<LabWorkLog>())

        XCTAssertEqual(restoredRows.first?.resolvedBatchWorkCount, 2)
        XCTAssertEqual(restoredRows.first?.pauseIntervals.first?.durationSeconds ?? 0, 15 * 60, accuracy: 0.001)
        XCTAssertEqual(restoredRows.first?.taskStepTimings.first?.taskKey, LabWorkTaskType.basePlate.rawValue)
        XCTAssertEqual(restoredRows.first?.taskStepTimings.first?.durationMinutes ?? 0, 30, accuracy: 0.001)
        XCTAssertNil(restoredRows.first?.activeTaskStepKeyForTiming)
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
    func testBackupRoundTripsLabWorkPanColorAndPanMappings() throws {
        let source = ModelContext(try makeContainer())
        source.insert(LabWorkLog(doctorName: "Sample Alpha", patientDisplayKey: "SYNTHETIC S 0000", taskTypeKeys: [LabWorkTaskType.customTray.rawValue], panColorName: "Green"))
        try source.save()
        let url = try AppBackupService.exportBackup(in: source)
        defer { AppBackupService.cleanupPreparedBackup(at: url) }
        let metadata = url.appendingPathComponent("metadata.json")
        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: metadata)) as? [String: Any])
        XCTAssertNotNil(payload["labDoctorPanColorMappings"])
        // Use a synthetic mapping in the package, and keep shared settings out
        // of restore tests. Verify its Codable round trip independently.
        let mapping = LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Green")
        payload["labDoctorPanColorMappings"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode([mapping]))
        try JSONSerialization.data(withJSONObject: payload).write(to: metadata)
        let mappedJSON = try JSONSerialization.data(withJSONObject: payload["labDoctorPanColorMappings"]!)
        XCTAssertEqual(try JSONDecoder().decode([LabDoctorPanColorMapping].self, from: mappedJSON), [mapping])
        let destination = ModelContext(try makeContainer())
        _ = try AppBackupService.restoreBackup(from: url, in: destination, restoreLabSettings: false)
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
        let url = try AppBackupService.exportBackup(in: source)
        defer { AppBackupService.cleanupPreparedBackup(at: url) }
        let destination = ModelContext(try makeContainer())
        _ = try AppBackupService.restoreBackup(from: url, in: destination, restoreLabSettings: false)
        let restored = try XCTUnwrap(destination.fetch(FetchDescriptor<LabWorkLog>()).first)
        XCTAssertEqual(restored.doctorNotifiedAt, completion.addingTimeInterval(60))
        XCTAssertEqual(restored.doctorNotifiedRecipients, "alpha@example.test")
        XCTAssertEqual(restored.doctorNotifiedCompletionAt, completion)
        XCTAssertTrue(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(restored))
    }
}
