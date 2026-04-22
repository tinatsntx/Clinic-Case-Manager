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
        XCTAssertEqual(row.autoResumeAt, makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0))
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
        XCTAssertNil(row.autoResumeAt)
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
        XCTAssertEqual(row.autoResumeAt, makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0))
        XCTAssertEqual(row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0)) ?? 0, 75, accuracy: 0.001)
    }

    func testAutoResumeRestartsAtNextBusinessMorning() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))

        let result = LabTimerAutoPauseService.applyEligibleTransitions(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 30),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.pausedEntries.count, 1)
        XCTAssertEqual(result.resumedEntries.count, 1)
        XCTAssertEqual(row.status, .inProgress)
        XCTAssertNil(row.pausedAt)
        XCTAssertNil(row.autoResumeAt)
        XCTAssertEqual(result.resumedEntries.first?.resumeDate, makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 0))
        XCTAssertEqual(
            row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 30)) ?? 0,
            105,
            accuracy: 0.001
        )
    }

    func testAutoResumeSkipsWeekendAndFederalHoliday() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 5, day: 22, hour: 14, minute: 0))

        let result = LabTimerAutoPauseService.applyEligibleTransitions(
            [row],
            referenceDate: makeDate(year: 2026, month: 5, day: 26, hour: 8, minute: 10),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.pausedEntries.count, 1)
        XCTAssertEqual(result.resumedEntries.count, 1)
        XCTAssertEqual(row.status, .inProgress)
        XCTAssertEqual(result.resumedEntries.first?.resumeDate, makeDate(year: 2026, month: 5, day: 26, hour: 8, minute: 0))
        XCTAssertEqual(
            row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 5, day: 26, hour: 8, minute: 10)) ?? 0,
            85,
            accuracy: 0.001
        )
    }

    func testManualPauseDoesNotAutoResume() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 30))

        let result = LabTimerAutoPauseService.applyEligibleTransitions(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 22, hour: 9, minute: 0),
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(result.changedCount, 0)
        XCTAssertEqual(row.status, .onHold)
        XCTAssertEqual(row.pausedAt, makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 30))
        XCTAssertNil(row.autoResumeAt)
    }

    func testAutoResumeTimeCanUseBusinessOpening() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 14, minute: 0))

        _ = LabTimerAutoPauseService.pauseEligibleRows(
            [row],
            referenceDate: makeDate(year: 2026, month: 4, day: 21, hour: 15, minute: 30),
            resumeMinutesAfterMidnight: (7 * 60) + 30,
            calendar: testCalendar,
            actorName: "Tech A"
        )

        XCTAssertEqual(row.autoResumeAt, makeDate(year: 2026, month: 4, day: 22, hour: 7, minute: 30))
    }

    func testCompletionAfterMissedAutoPauseUsesBusinessWindow() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 13, minute: 12))
        let completedAt = makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 6)

        let catchUp = LabTimerAutoPauseService.applyEligibleTransitionsBeforeStatusChange(
            for: row,
            targetStatus: .completed,
            referenceDate: completedAt,
            calendar: testCalendar,
            actorName: "Tech A"
        )
        row.updateStatus(.completed, actorName: "Tech A", timestamp: completedAt)

        XCTAssertEqual(catchUp.pausedEntries.count, 1)
        XCTAssertEqual(catchUp.resumedEntries.count, 1)
        XCTAssertEqual(row.status, .completed)
        XCTAssertNil(row.pausedAt)
        XCTAssertNil(row.autoResumeAt)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 129, accuracy: 0.001)
    }

    func testRepairCompletedRowAddsMissingAutomaticPauseDuration() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 13, minute: 12))
        row.updateStatus(.completed, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 6))

        XCTAssertEqual(row.benchDurationMinutes ?? 0, 1_134.0, accuracy: 0.001)

        let result = LabTimerAutoPauseService.repairCompletedRowsMissingAutomaticPauses(
            [row],
            calendar: testCalendar
        )

        XCTAssertEqual(result.repairedCount, 1)
        XCTAssertEqual(row.pausedDurationSeconds ?? 0, Double(1_005 * 60), accuracy: 0.001)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 129, accuracy: 0.001)
    }

    func testRepairCompletedRowKeepsExistingLongerManualPause() {
        let row = runningRow(startedAt: makeDate(year: 2026, month: 4, day: 21, hour: 13, minute: 12))
        row.pausedDurationSeconds = Double(1_100 * 60)
        row.updateStatus(.completed, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 22, hour: 8, minute: 6))

        let result = LabTimerAutoPauseService.repairCompletedRowsMissingAutomaticPauses(
            [row],
            calendar: testCalendar
        )

        XCTAssertEqual(result.repairedCount, 0)
        XCTAssertEqual(row.pausedDurationSeconds ?? 0, Double(1_100 * 60), accuracy: 0.001)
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
