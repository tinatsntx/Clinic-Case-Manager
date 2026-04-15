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
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}
