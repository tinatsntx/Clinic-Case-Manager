import XCTest
@testable import ClinicCaseManagerAgent

final class LabTaskPerformanceServiceTests: XCTestCase {
    func testMetricsUseTrackedBenchAveragesAndCompletedTurnaround() {
        let firstRow = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 8, hour: 8, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 8, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let secondRow = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 7, hour: 9, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 7, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let metric = LabTaskPerformanceService.metric(
            for: LabWorkTaskType.customTray.rawValue,
            labRows: [firstRow, secondRow]
        )
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current

        XCTAssertNotNil(metric)
        XCTAssertEqual(metric?.trackedCases, 2)
        XCTAssertEqual(metric?.totalWorkUnits, 3)
        XCTAssertEqual(metric?.averageMinutesPerCase ?? 0, 90, accuracy: 0.001)
        XCTAssertEqual(metric?.averageMinutesPerUnit ?? 0, 60, accuracy: 0.001)
        XCTAssertEqual(metric?.averageTurnaroundBusinessDays ?? 0, 1.5, accuracy: 0.001)
        XCTAssertEqual(metric?.estimatedBenchMinutes(forWorkUnitCount: 3) ?? 0, 180, accuracy: 0.001)
        XCTAssertEqual(
            metric?.suggestedDueDate(
                from: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
                calendar: calendar
            ),
            makeDate(year: 2026, month: 4, day: 8, hour: 0, minute: 0)
        )
    }

    func testMetricsApplyMultiPartTurnaroundToEachSelectedTask() {
        let multiPartRow = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 8, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let metrics = LabTaskPerformanceService.metricsByTask(labRows: [multiPartRow])

        XCTAssertEqual(metrics[LabWorkTaskType.customTray.rawValue]?.averageTurnaroundBusinessDays ?? 0, 2, accuracy: 0.001)
        XCTAssertEqual(metrics[LabWorkTaskType.basePlate.rawValue]?.averageTurnaroundBusinessDays ?? 0, 2, accuracy: 0.001)
    }

    func testQueueAgingReminderUsesCompletedBenchAverageForOpenCase() {
        let completedBaseline = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 6, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let openCase = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 2,
            statusKey: LabWorkStatus.inProgress.rawValue
        )
        let metrics = LabTaskPerformanceService.metricsByTask(labRows: [completedBaseline, openCase])

        let reminder = LabTaskPerformanceService.queueAgingReminder(
            for: openCase,
            metricsByTask: metrics,
            now: makeDate(year: 2026, month: 4, day: 7, hour: 10, minute: 1)
        )

        XCTAssertNotNil(reminder)
        XCTAssertEqual(reminder?.rowID, openCase.id)
        XCTAssertEqual(reminder?.expectedMinutes ?? 0, 120, accuracy: 0.001)
        XCTAssertEqual(reminder?.elapsedMinutes ?? 0, 121, accuracy: 0.001)
    }

    func testQueueAgingReminderFallsBackToTaskDefaultWhenNoHistoryExists() {
        let openCase = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.addTooth.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.addTooth.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.received.rawValue
        )

        let reminder = LabTaskPerformanceService.queueAgingReminder(
            for: openCase,
            metricsByTask: [:],
            now: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 46)
        )

        XCTAssertNotNil(reminder)
        XCTAssertEqual(reminder?.expectedMinutes ?? 0, LabWorkTaskType.addTooth.defaultBenchMinutesPerUnit, accuracy: 0.001)
    }

    func testQueueAgingReminderUsesActiveStepAndBatchAdjustedExpectedTime() {
        let openCase = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            batchWorkCount: 2,
            activeTaskStepKey: LabWorkTaskType.basePlate.rawValue,
            activeTaskStepStartedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        let reminder = LabTaskPerformanceService.queueAgingReminder(
            for: openCase,
            metricsByTask: [:],
            now: makeDate(year: 2026, month: 4, day: 7, hour: 10, minute: 1)
        )

        XCTAssertNotNil(reminder)
        XCTAssertEqual(reminder?.taskLabel, LabWorkTaskType.basePlate.displayName)
        XCTAssertEqual(reminder?.expectedMinutes ?? 0, 120, accuracy: 0.001)
        XCTAssertEqual(reminder?.elapsedMinutes ?? 0, 121, accuracy: 0.001)
    }

    func testQueueAgingReminderIgnoresCasesBeforeThresholdAndPausedWork() {
        let activeCase = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.addTooth.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.addTooth.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.inProgress.rawValue
        )
        let pausedCase = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 0),
            pausedAt: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 15),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.addTooth.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.addTooth.rawValue,
            statusKey: LabWorkStatus.onHold.rawValue
        )

        XCTAssertNil(
            LabTaskPerformanceService.queueAgingReminder(
                for: activeCase,
                metricsByTask: [:],
                now: makeDate(year: 2026, month: 4, day: 7, hour: 8, minute: 44)
            )
        )
        XCTAssertNil(
            LabTaskPerformanceService.queueAgingReminder(
                for: pausedCase,
                metricsByTask: [:],
                now: makeDate(year: 2026, month: 4, day: 7, hour: 10, minute: 0)
            )
        )
    }

    func testMemoRecomputesForRowChangesAndAfterItsWindow() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 6, hour: 8, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 8, hour: 8, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 8, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let memo = LabTaskPerformanceMemo()
        let start = Date(timeIntervalSince1970: 1_000_000)

        XCTAssertEqual(memo.metrics(labRows: [], now: start), LabTaskPerformanceService.metricsByTask(labRows: []))
        // A new row is picked up at once, even inside the reuse window.
        XCTAssertEqual(memo.metrics(labRows: [row], now: start), LabTaskPerformanceService.metricsByTask(labRows: [row]))

        // A saved edit to an existing row is picked up inside the window too.
        row.workUnitCount = 4
        row.updatedAt = row.updatedAt.addingTimeInterval(1)
        XCTAssertEqual(memo.metrics(labRows: [row], now: start), LabTaskPerformanceService.metricsByTask(labRows: [row]))

        row.workUnitCount = 6
        XCTAssertEqual(
            memo.metrics(labRows: [row], now: start.addingTimeInterval(3)),
            LabTaskPerformanceService.metricsByTask(labRows: [row])
        )
    }

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}
