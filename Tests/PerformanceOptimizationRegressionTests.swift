import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class PerformanceOptimizationRegressionTests: XCTestCase {
    func testBusinessDayCalendarHandlesYearBoundaryAndMultiDayLunchBreaks() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!

        // 2027-01-01 is Friday (observed Jan 1); 2022-01-01 is Saturday (observed Dec 31, 2021).
        let dec31_2021 = calendar.date(from: DateComponents(year: 2021, month: 12, day: 31, hour: 10))!
        XCTAssertFalse(BusinessDayCalendar.isBusinessDay(dec31_2021, calendar: calendar))

        let dec30_2021 = calendar.date(from: DateComponents(year: 2021, month: 12, day: 30, hour: 9))!
        let jan1_2022 = calendar.date(from: DateComponents(year: 2022, month: 1, day: 1, hour: 15))!
        XCTAssertEqual(
            LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: dec30_2021, to: jan1_2022, calendar: calendar),
            1800,
            accuracy: 0.01
        )

        let monStart = calendar.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 9, minute: 0))!
        let monEnd = calendar.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 15, minute: 0))!
        XCTAssertEqual(
            LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: monStart, to: monEnd, calendar: calendar),
            1800,
            accuracy: 0.01
        )

        // Monday 09:00 -> Friday 15:00 in a non-holiday week has 5 full 30-minute lunch breaks.
        let friEnd = calendar.date(from: DateComponents(year: 2026, month: 6, day: 5, hour: 15, minute: 0))!
        XCTAssertEqual(
            LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: monStart, to: friEnd, calendar: calendar),
            5 * 1800,
            accuracy: 0.01
        )

        // Partial overlap on end boundary: Monday 12:15 -> Wednesday 12:10 = 15m + 30m + 10m = 55m.
        let partialStart = calendar.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 12, minute: 15))!
        let partialEnd = calendar.date(from: DateComponents(year: 2026, month: 6, day: 3, hour: 12, minute: 10))!
        XCTAssertEqual(
            LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: partialStart, to: partialEnd, calendar: calendar),
            55 * 60,
            accuracy: 0.01
        )
    }

    @MainActor
    func testClinicContactReviewCountOnPersistedStore() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }

        let schema = Schema([DoctorContact.self])
        let configuration = ModelConfiguration(
            schema: schema,
            url: directory.appendingPathComponent("contacts.store"),
            cloudKitDatabase: .none
        )
        let container = try ModelContainer(for: schema, configurations: [configuration])
        let context = container.mainContext
        let reviewReasons: [String?] = [
            nil,
            DoctorContact.removedByClinicReason,
            "Clinic contact removed. Local changes need review",
            "Clinic field conflict"
        ]
        for reason in reviewReasons {
            let contact = DoctorContact(name: "Synthetic doctor", emailTo: "doctor@example.test")
            contact.clinicReviewReason = reason
            context.insert(contact)
        }
        try context.save()

        XCTAssertEqual(try DeviceRecordReviewSnapshot.countContactsNeedingReview(in: ModelContext(container)), 3)
    }

    func testCachedRegexHelpersMatchExpectedInputs() {
        XCTAssertEqual(CDLDocumentIdentifierService.normalizedCaseNumber("CN 12345 – 2"), "CN12345-2")
        XCTAssertEqual(CDLDocumentIdentifierService.doctorNumber(in: "D0C 9876"), "DOC9876")
        XCTAssertTrue("sample.doctor@clinic.example".isLikelyEmail)
        XCTAssertFalse("not-an-email".isLikelyEmail)
        XCTAssertTrue(DoctorProductionStatsService.containsReworkKeyword("Crown re-make needed"))
        XCTAssertFalse(DoctorProductionStatsService.containsReworkKeyword("Standard zirconia crown"))
        XCTAssertEqual(ClinicSettingsValues.comparisonKey("Denture + RPD Combo"), "denturerpdcombo")
    }
}
