import XCTest
@testable import ClinicCaseManagerAgent

final class BusinessDayCalendarTests: XCTestCase {
    func testElapsedBusinessDaysKeepsExistingWeekendBehavior() {
        XCTAssertEqual(
            BusinessDayCalendar.elapsedBusinessDays(
                from: makeDate(2026, 6, 5),
                to: makeDate(2026, 6, 8),
                calendar: calendar
            ),
            1
        )
        XCTAssertEqual(
            BusinessDayCalendar.elapsedBusinessDays(
                from: makeDate(2026, 6, 8),
                to: makeDate(2026, 6, 8),
                calendar: calendar
            ),
            0
        )
    }

    func testElapsedBusinessDaysMatchesReferenceAcrossLongRange() {
        let start = makeDate(2024, 1, 15)
        let end = makeDate(2026, 6, 9)

        XCTAssertEqual(
            BusinessDayCalendar.elapsedBusinessDays(from: start, to: end, calendar: calendar),
            referenceElapsedBusinessDays(from: start, to: end)
        )
    }

    func testElapsedBusinessDaysSubtractsObservedNewYearHoliday() {
        let start = makeDate(2021, 12, 30)
        let end = makeDate(2022, 1, 3)

        XCTAssertEqual(
            BusinessDayCalendar.elapsedBusinessDays(from: start, to: end, calendar: calendar),
            1
        )
    }

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = DoctorDailyReportService.defaultTimeZone
        return calendar
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 9)) ?? Date()
    }

    private func referenceElapsedBusinessDays(from start: Date, to end: Date) -> Int {
        let startDay = calendar.startOfDay(for: start)
        let endDay = calendar.startOfDay(for: end)
        guard endDay >= startDay else { return 0 }
        guard startDay != endDay else { return 0 }

        var count = 0
        var cursor = startDay
        while let next = calendar.date(byAdding: .day, value: 1, to: cursor), next <= endDay {
            if BusinessDayCalendar.isBusinessDay(next, calendar: calendar) {
                count += 1
            }
            cursor = next
        }
        return count
    }
}
