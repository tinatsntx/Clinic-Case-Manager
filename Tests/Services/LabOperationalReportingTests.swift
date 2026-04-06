import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class LabOperationalReportingTests: XCTestCase {
    func testLuteCrownToImplantAbutmentTaskMetadata() {
        XCTAssertEqual(
            LabWorkTaskType.luteCrownToImplantAbutment.displayName,
            "Lute crown to implant abutment"
        )
        XCTAssertEqual(LabWorkTaskType.luteCrownToImplantAbutment.defaultTurnaroundDays, 1)
    }

    func testLabWorkLogPreservesCustomTaskKeys() {
        let row = LabWorkLog(
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: ["custom.example"]
        )

        XCTAssertEqual(row.taskTypeKeys, ["custom.example"])
        XCTAssertTrue(row.taskTypes.isEmpty)
    }

    func testLabWorkLogTracksMultipleTasksAndCompletionMetadata() {
        let receivedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let row = LabWorkLog(
            receivedAt: receivedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue]
        )

        row.updateStatus(.completed, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 0))

        XCTAssertEqual(Set(row.taskTypes), Set([.customTray, .basePlate]))
        XCTAssertEqual(row.completedByTech, "Tech A")
        XCTAssertEqual(row.status, .completed)
        XCTAssertFalse(row.isOpen)
        XCTAssertNotNil(row.completedAt)
    }

    func testDailySnapshotSupportsCombinedAndLabOnlyCounts() {
        let day = makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0)
        let cdlRow = CDLCaseLog(
            date: day,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 2, hour: 8, minute: 0),
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 4, hour: 0, minute: 0),
            docCaseId: "CN100001-1"
        )
        let labOpen = LabWorkLog(
            receivedAt: day,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )
        let labCompleted = LabWorkLog(
            receivedAt: day,
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.dentureRepair.rawValue]
        )
        labCompleted.updateStatus(.completed, actorName: "Tech B", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0))

        let allSnapshot = OperationalReportingService.buildDailySnapshot(
            day: day,
            cdlRows: [cdlRow],
            labRows: [labOpen, labCompleted],
            sourceFilter: nil
        )
        let labOnlySnapshot = OperationalReportingService.buildDailySnapshot(
            day: day,
            cdlRows: [cdlRow],
            labRows: [labOpen, labCompleted],
            sourceFilter: .inHouseLab
        )

        XCTAssertEqual(allSnapshot.totalOpenWork, 2)
        XCTAssertEqual(allSnapshot.totalCompletedToday, 1)
        XCTAssertEqual(allSnapshot.cdlOpen, 1)
        XCTAssertEqual(allSnapshot.labOpen, 1)
        XCTAssertEqual(labOnlySnapshot.totalOpenWork, 1)
        XCTAssertEqual(labOnlySnapshot.totalCompletedToday, 1)
    }

    func testDoctorSnapshotIncludesLabSectionWhenLabWorkExists() {
        let reportDate = makeDate(year: 2026, month: 4, day: 3, hour: 12, minute: 0)
        let doctor = DoctorContact(name: "Dr Lab", emailTo: "lab@example.com", preferredTimezone: "America/Chicago")
        let cdlRow = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 2, hour: 9, minute: 0),
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 4, hour: 0, minute: 0),
            docCaseId: "CN100001-1"
        )
        let labRow = LabWorkLog(
            receivedAt: reportDate,
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue]
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [cdlRow],
            labWorkLogs: [labRow],
            reportDate: reportDate
        )

        XCTAssertEqual(snapshot.labReceivedToday.count, 1)
        XCTAssertEqual(snapshot.labOpenItems.count, 1)
        XCTAssertTrue(snapshot.htmlBody.contains("In-House Lab Activity"))
    }

    func testExecutiveBriefMentionsLabAndCombinedOperations() {
        let anchorDate = makeDate(year: 2026, month: 4, day: 3, hour: 12, minute: 0)
        let cdlRow = CDLCaseLog(
            date: anchorDate,
            direction: "Outgoing",
            status: "completed",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            completedAt: anchorDate,
            docCaseId: "CN100001-1"
        )
        let labRow = LabWorkLog(
            receivedAt: anchorDate,
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.scanImpressionSendOut.rawValue]
        )

        let brief = ExecutiveReportPDFService.executiveBrief(
            rows: [cdlRow],
            labRows: [labRow],
            period: .week,
            anchorDate: anchorDate
        )

        XCTAssertTrue(brief.contains("Lab received"))
        XCTAssertTrue(brief.contains("Combined operations"))
    }

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}
