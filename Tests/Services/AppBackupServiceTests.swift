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
        let summary = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext)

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

        let summary = try AppBackupService.restoreBackup(from: metadataURL, in: restoreContext)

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
            try AppBackupService.restoreBackup(from: packageURL, in: restoreContext)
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
            try AppBackupService.restoreBackup(from: fileURL, in: restoreContext)
        ) { error in
            guard case let AppBackupError.duplicateLegacyImageFilename(filename) = error else {
                return XCTFail("Expected duplicateLegacyImageFilename, got \(error)")
            }
            XCTAssertEqual(filename, "duplicate.jpg")
        }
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
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext)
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
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext)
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
        let summary = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext)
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
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restoreContext)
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
