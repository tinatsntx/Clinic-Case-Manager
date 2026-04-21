import XCTest
@testable import ClinicCaseManagerAgent

final class LabTimerAutoPauseServiceTests: XCTestCase {
    func testAutoPauseStopsRunningTimerAtDailyCutoff() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))

        let result = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 30),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.pausedCount, 1)
        XCTAssertEqual(row.status, .onHold)
        XCTAssertEqual(row.pausedAt, makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 15))
        XCTAssertEqual(
            row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 4, day: 21, hour: 17, minute: 0)) ?? 0,
            75,
            accuracy: 0.001
        )
    }

    func testAutoPauseDoesNotStopTimerStartedAfterSameDayCutoff() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 45))

        let result = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 21, hour: 16, minute: 0),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.pausedCount, 0)
        XCTAssertEqual(row.status, .inProgress)
        XCTAssertNil(row.pausedAt)
    }

    func testAutoPauseCatchesMissedCutoffWhenAppReopensNextDay() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))

        let result = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.pausedCount, 1)
        XCTAssertEqual(row.pausedAt, makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 15))
        XCTAssertEqual(row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0)) ?? 0, 75, accuracy: 0.001)
    }

    func testAutoPauseAllowsIntentionalResumeAfterCutoffUntilNextDayCutoff() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 15))
        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 30))

        let sameDayResult = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 21, hour: 16, minute: 0),
            calendar: testCalendar,
            actorName: "Tech A"
        )
        XCTAssertEqual(sameDayResult.pausedCount, 0)
        XCTAssertEqual(row.status, .inProgress)

        let nextDayResult = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 15, minute: 20),
            calendar: testCalendar,
            actorName: "Tech A"
        )
        XCTAssertEqual(nextDayResult.pausedCount, 1)
        XCTAssertEqual(row.pausedAt, makeDate(year: 2026, month: 4, day: 22, hour: 15, minute: 15))
    }

    private var testCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar
    }

    private func runningRow(startedAt: Date) -> LabWorkLog {
        LabWorkLog(
            createdAt: startedAt,
            updatedAt: startedAt,
            receivedAt: startedAt,
            startedAt: startedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            statusKey: LabWorkStatus.inProgress.rawValue
        )
    }

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        testCalendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}
