import XCTest
@testable import ClinicCaseManagerAgent

final class ExecutiveReportPeriodTests: XCTestCase {
    func testMonthIntervalCoversCalendarMonth() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let anchor = calendar.date(from: DateComponents(year: 2026, month: 3, day: 18))!

        let interval = ExecutiveReportPeriod.month.interval(anchorDate: anchor, calendar: calendar)
        let startComponents = calendar.dateComponents([.year, .month, .day], from: interval.start)
        let endComponents = calendar.dateComponents([.year, .month, .day], from: interval.end)

        XCTAssertEqual(startComponents.year, 2026)
        XCTAssertEqual(startComponents.month, 3)
        XCTAssertEqual(startComponents.day, 1)
        XCTAssertEqual(endComponents.year, 2026)
        XCTAssertEqual(endComponents.month, 4)
        XCTAssertEqual(endComponents.day, 1)
    }

    func testMonthIntervalIsLongerThanWeekIntervalForSameAnchor() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let anchor = calendar.date(from: DateComponents(year: 2026, month: 3, day: 18))!

        let weekInterval = ExecutiveReportPeriod.week.interval(anchorDate: anchor, calendar: calendar)
        let monthInterval = ExecutiveReportPeriod.month.interval(anchorDate: anchor, calendar: calendar)

        XCTAssertGreaterThan(monthInterval.duration, weekInterval.duration)
    }
}
