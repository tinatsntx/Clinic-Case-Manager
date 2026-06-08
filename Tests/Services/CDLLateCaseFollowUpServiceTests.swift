import XCTest
@testable import ClinicCaseManagerAgent

final class CDLLateCaseFollowUpServiceTests: XCTestCase {
    func testIncludesLateCaseWithNoFollowUpHold() {
        let row = makeLateCase()

        XCTAssertTrue(
            CDLLateCaseFollowUpService.shouldIncludeInLateRequest(
                row: row,
                lateBusinessDays: 2,
                asOf: makeDate(2026, 6, 8)
            )
        )
    }

    func testExplicitRecheckDateSuppressesUntilThatDate() {
        let row = makeLateCase(
            cdlFollowUpAfterDate: makeDate(2026, 6, 10)
        )

        XCTAssertTrue(CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: makeDate(2026, 6, 9)))
        XCTAssertFalse(CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: makeDate(2026, 6, 10)))
        XCTAssertTrue(
            CDLLateCaseFollowUpService.shouldIncludeInLateRequest(
                row: row,
                lateBusinessDays: 3,
                asOf: makeDate(2026, 6, 10)
            )
        )
    }

    func testPromisedReturnDateSuppressesThroughPromiseAndReincludesNextBusinessDay() {
        let row = makeLateCase(
            cdlPromisedReturnDate: makeDate(2026, 6, 5)
        )

        XCTAssertTrue(CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: makeDate(2026, 6, 5)))
        XCTAssertTrue(CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: makeDate(2026, 6, 7)))
        XCTAssertFalse(CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: makeDate(2026, 6, 8)))
        let eligibleDate = CDLLateCaseFollowUpService.nextRequestEligibleDate(for: row, calendar: calendar)
        XCTAssertNotNil(eligibleDate)
        if let eligibleDate {
            XCTAssertTrue(calendar.isDate(eligibleDate, inSameDayAs: makeDate(2026, 6, 8)))
        }
    }

    func testNormalizeTrimsSummaryAndClearsRecordedAtWhenNoFollowUpRemains() {
        let row = makeLateCase(
            cdlFollowUpResponseSummary: "  delayed framework  ",
            cdlFollowUpRecordedAt: makeDate(2026, 6, 4)
        )

        CDLLateCaseFollowUpService.normalizeFollowUpFields(on: row)
        XCTAssertEqual(row.cdlFollowUpResponseSummary, "delayed framework")
        XCTAssertNotNil(row.cdlFollowUpRecordedAt)

        row.cdlFollowUpResponseSummary = " "
        CDLLateCaseFollowUpService.normalizeFollowUpFields(on: row)
        XCTAssertNil(row.cdlFollowUpResponseSummary)
        XCTAssertNil(row.cdlFollowUpRecordedAt)
    }

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = DoctorDailyReportService.defaultTimeZone
        return calendar
    }

    private func makeLateCase(
        cdlFollowUpResponseSummary: String? = nil,
        cdlPromisedReturnDate: Date? = nil,
        cdlFollowUpAfterDate: Date? = nil,
        cdlFollowUpRecordedAt: Date? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            date: makeDate(2026, 5, 28),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            sentToCdlAt: makeDate(2026, 5, 28),
            labName: "CDL",
            requestedReturnDate: makeDate(2026, 5, 29),
            cdlFollowUpResponseSummary: cdlFollowUpResponseSummary,
            cdlPromisedReturnDate: cdlPromisedReturnDate,
            cdlFollowUpAfterDate: cdlFollowUpAfterDate,
            cdlFollowUpRecordedAt: cdlFollowUpRecordedAt
        )
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 9)) ?? Date()
    }
}
