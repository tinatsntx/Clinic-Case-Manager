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
        XCTAssertEqual(LabWorkTaskType.luteCrownToImplantAbutment.defaultWorkUnitLabel, "crown")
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

    func testLabWorkLogCompletionBackfillsStartTimeFromReceivedAt() {
        let receivedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 30)
        let row = LabWorkLog(
            receivedAt: receivedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.pourUpCase.rawValue]
        )

        row.updateStatus(.completed, actorName: "Tech A", timestamp: completedAt)

        XCTAssertEqual(row.startedAt, receivedAt)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 150, accuracy: 0.001)

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [row])
        XCTAssertEqual(analytics.trackedCases, 1)
        XCTAssertEqual(analytics.untrackedCompletedCases, 0)
        XCTAssertEqual(analytics.averageMinutesPerCase ?? 0, 150, accuracy: 0.001)
    }

    func testLabWorkLogOnHoldKeepsStartedTimestampWithoutCompleting() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )

        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 30))

        XCTAssertEqual(row.startedAt, makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0))
        XCTAssertNil(row.completedAt)
        XCTAssertEqual(row.status, .onHold)
        XCTAssertNil(row.benchDurationMinutes)
    }

    func testLabWorkLogPauseFreezesCurrentBenchDuration() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )

        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 15))

        XCTAssertEqual(
            row.currentBenchDurationMinutes(referenceDate: makeDate(year: 2026, month: 4, day: 3, hour: 16, minute: 0)) ?? 0,
            75,
            accuracy: 0.001
        )
        XCTAssertEqual(row.pausedAt, makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 15))
    }

    func testLunchBreakDurationUsesBusinessDaysOnly() {
        let start = makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 30)
        let end = makeDate(year: 2026, month: 4, day: 6, hour: 12, minute: 45)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current

        XCTAssertEqual(
            LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: start, to: end, calendar: calendar) / 60,
            60,
            accuracy: 0.001
        )
    }

    func testLabWorkLogCompletedDurationExcludesPausedTimeAcrossDays() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue]
        )

        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 14, minute: 0))
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 15, minute: 15))
        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 4, hour: 9, minute: 0))
        row.updateStatus(.completed, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 4, hour: 9, minute: 30))

        XCTAssertNil(row.pausedAt)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 105, accuracy: 0.001)

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [row])
        XCTAssertEqual(analytics.averageMinutesPerCase ?? 0, 105, accuracy: 0.001)
    }

    func testLabWorkLogUnchangedStatusDoesNotRewriteBenchTiming() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0)
        let row = LabWorkLog(
            receivedAt: startedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue]
        )

        row.updateStatus(.completed, actorName: "Tech A", timestamp: completedAt)
        row.updateStatus(.completed, actorName: "Tech B", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 0))

        XCTAssertEqual(row.completedAt, completedAt)
        XCTAssertEqual(row.completedByTech, "Tech A")
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 60, accuracy: 0.001)
    }

    func testLabWorkLogCanStartImmediatelyWhenCreatedInProgress() {
        let receivedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let row = LabWorkLog(
            receivedAt: receivedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: receivedAt)

        XCTAssertEqual(row.startedAt, receivedAt)
        XCTAssertTrue(row.isTimerRunning)
    }

    func testLabWorkLogCapsObviouslyImpossibleBenchDuration() {
        let startedAt = makeDate(year: 2026, month: 5, day: 8, hour: 11, minute: 6)
        let completedAt = makeDate(year: 2026, month: 5, day: 12, hour: 8, minute: 34)
        let row = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: completedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "HALL, I9223",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.basePlate.rawValue,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let expectedRawMinutes = (
            completedAt.timeIntervalSince(startedAt)
            - LabTimingBreakService.scheduledLunchBreakDurationSeconds(from: startedAt, to: completedAt)
        ) / 60
        XCTAssertEqual(row.rawBenchDurationMinutes ?? 0, expectedRawMinutes, accuracy: 0.001)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 60, accuracy: 0.001)
        XCTAssertTrue(row.benchDurationWasAutoAdjusted)
    }

    func testLabWorkLogDividesTrackedTimeForBatchedCases() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0)
        let row = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: completedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.basePlate.rawValue,
            batchWorkCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )

        XCTAssertEqual(row.rawBenchDurationMinutes ?? 0, 120, accuracy: 0.001)
        XCTAssertEqual(row.benchDurationMinutes ?? 0, 60, accuracy: 0.001)
        XCTAssertEqual(row.resolvedBatchWorkCount, 2)
    }

    func testLabTimingAnalyticsUsesExplicitServiceStepDurations() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let row = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 30),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 1,
            taskStepTimingRecords: [
                LabTaskStepTiming(
                    taskKey: LabWorkTaskType.customTray.rawValue,
                    completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 15),
                    durationMinutes: 15
                ).recordValue,
                LabTaskStepTiming(
                    taskKey: LabWorkTaskType.basePlate.rawValue,
                    completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 15),
                    durationMinutes: 60
                ).recordValue
            ],
            statusKey: LabWorkStatus.completed.rawValue
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [row])
        let customTrayRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.customTray.rawValue }
        let basePlateRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.basePlate.rawValue }

        XCTAssertEqual(customTrayRow?.totalTrackedMinutes ?? 0, 15, accuracy: 0.001)
        XCTAssertEqual(basePlateRow?.totalTrackedMinutes ?? 0, 60, accuracy: 0.001)
    }

    func testCompletingStepWithoutStartedTimerUsesExpectedDuration() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [LabWorkTaskType.pourUpCase.rawValue, LabWorkTaskType.scanImpressionSendOut.rawValue],
            statusKey: LabWorkStatus.received.rawValue
        )

        row.completeTaskStep(
            LabWorkTaskType.pourUpCase.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 47)
        )

        XCTAssertEqual(
            row.taskStepTiming(for: LabWorkTaskType.pourUpCase.rawValue)?.durationMinutes ?? 0,
            LabWorkTaskType.pourUpCase.defaultBenchMinutesPerUnit,
            accuracy: 0.001
        )
    }

    func testCompletingActiveStepUsesStepIntervalNotWholeCaseTimer() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [
                LabWorkTaskType.scanImpressionSendOut.rawValue,
                LabWorkTaskType.pourUpCase.rawValue,
                LabWorkTaskType.basePlate.rawValue
            ],
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        row.startTaskStep(
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 30)
        )
        row.completeTaskStep(
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 45)
        )

        XCTAssertEqual(
            row.taskStepTiming(for: LabWorkTaskType.scanImpressionSendOut.rawValue)?.durationMinutes ?? 0,
            15,
            accuracy: 0.001
        )
        XCTAssertNil(row.activeTaskStepKeyForTiming)
    }

    func testStepCompletionServiceKeepsMultiStepCaseOpenWhenStepsRemain() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [
                LabWorkTaskType.scanImpressionSendOut.rawValue,
                LabWorkTaskType.basePlate.rawValue
            ],
            activeTaskStepKey: LabWorkTaskType.scanImpressionSendOut.rawValue,
            activeTaskStepStartedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 30),
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        let result = LabWorkStepCompletionService.completeStep(
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            for: row,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 45),
            pauseWhenRemaining: true
        )

        XCTAssertEqual(result?.completedStepKey, LabWorkTaskType.scanImpressionSendOut.rawValue)
        XCTAssertFalse(result?.completedWholeCase ?? true)
        XCTAssertEqual(row.status, LabWorkStatus.onHold)
        XCTAssertNil(row.completedAt)
        XCTAssertNotNil(row.taskStepTiming(for: LabWorkTaskType.scanImpressionSendOut.rawValue))
        XCTAssertEqual(row.incompleteTaskStepKeys, [LabWorkTaskType.basePlate.rawValue])
    }

    func testStepCompletionServiceClosesCaseWhenFinalStepCompletes() {
        let completedFirstStep = LabTaskStepTiming(
            taskKey: LabWorkTaskType.scanImpressionSendOut.rawValue,
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 45),
            durationMinutes: 15
        )
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [
                LabWorkTaskType.scanImpressionSendOut.rawValue,
                LabWorkTaskType.basePlate.rawValue
            ],
            taskStepTimingRecords: [completedFirstStep.recordValue],
            activeTaskStepKey: LabWorkTaskType.basePlate.rawValue,
            activeTaskStepStartedAt: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        let result = LabWorkStepCompletionService.completeStep(
            LabWorkTaskType.basePlate.rawValue,
            for: row,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 0),
            pauseWhenRemaining: true
        )

        XCTAssertTrue(result?.completedWholeCase ?? false)
        XCTAssertEqual(row.status, LabWorkStatus.completed)
        XCTAssertNotNil(row.completedAt)
        XCTAssertTrue(row.incompleteTaskStepKeys.isEmpty)
    }

    func testOverlongStoredScanStepUsesExpectedDuration() {
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 47)
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [LabWorkTaskType.scanImpressionSendOut.rawValue],
            taskStepTimingRecords: [
                LabTaskStepTiming(
                    taskKey: LabWorkTaskType.scanImpressionSendOut.rawValue,
                    completedAt: completedAt,
                    durationMinutes: 120
                ).recordValue
            ],
            statusKey: LabWorkStatus.inProgress.rawValue
        )

        XCTAssertEqual(
            row.taskStepTiming(for: LabWorkTaskType.scanImpressionSendOut.rawValue)?.durationMinutes ?? 0,
            15,
            accuracy: 0.001
        )
    }

    func testPauseIntervalsOnlySubtractWhenTheyOverlapStep() {
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [
                LabWorkTaskType.scanImpressionSendOut.rawValue,
                LabWorkTaskType.pourUpCase.rawValue
            ]
        )

        row.startTaskStep(
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        )
        row.completeTaskStep(
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 15)
        )
        row.updateStatus(.onHold, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0))
        row.updateStatus(.inProgress, actorName: "Tech A", timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0))
        row.startTaskStep(
            LabWorkTaskType.pourUpCase.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0)
        )
        row.completeTaskStep(
            LabWorkTaskType.pourUpCase.rawValue,
            actorName: "Tech A",
            timestamp: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 30)
        )

        XCTAssertEqual(
            row.taskStepTiming(for: LabWorkTaskType.pourUpCase.rawValue)?.durationMinutes ?? 0,
            30,
            accuracy: 0.001
        )
    }

    func testZeroMinuteStoredStepUsesExpectedDurationForAnalytics() {
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 47)
        let row = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            startedAt: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 11, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "STONE, D3346",
            taskTypeKeys: [LabWorkTaskType.pourUpCase.rawValue],
            taskStepTimingRecords: [
                LabTaskStepTiming(
                    taskKey: LabWorkTaskType.pourUpCase.rawValue,
                    completedAt: completedAt,
                    durationMinutes: 0
                ).recordValue
            ],
            statusKey: LabWorkStatus.completed.rawValue
        )

        XCTAssertEqual(
            row.taskStepTiming(for: LabWorkTaskType.pourUpCase.rawValue)?.durationMinutes ?? 0,
            LabWorkTaskType.pourUpCase.defaultBenchMinutesPerUnit,
            accuracy: 0.001
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [row])
        XCTAssertEqual(
            analytics.taskRows.first?.totalTrackedMinutes ?? 0,
            LabWorkTaskType.pourUpCase.defaultBenchMinutesPerUnit,
            accuracy: 0.001
        )
    }

    func testLabTimingAnalyticsUsesWorkUnits() {
        let trackedStart = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let trackedEnd = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0)
        let secondEnd = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 20)

        let threeCrowns = LabWorkLog(
            receivedAt: trackedStart,
            startedAt: trackedStart,
            completedAt: trackedEnd,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.luteCrownToImplantAbutment.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.luteCrownToImplantAbutment.rawValue,
            workUnitCount: 3,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let oneCrown = LabWorkLog(
            receivedAt: trackedStart,
            startedAt: trackedStart,
            completedAt: secondEnd,
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.luteCrownToImplantAbutment.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.luteCrownToImplantAbutment.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let untracked = LabWorkLog(
            receivedAt: trackedStart,
            completedAt: trackedEnd,
            doctorName: "Dr Lab",
            patientDisplayKey: "BROWN, C2468",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            workUnitCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(
            labRows: [threeCrowns, oneCrown, untracked]
        )
        let luteRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.luteCrownToImplantAbutment.rawValue }

        XCTAssertEqual(analytics.totalCompletedCases, 3)
        XCTAssertEqual(analytics.trackedCases, 2)
        XCTAssertEqual(analytics.untrackedCompletedCases, 1)
        XCTAssertEqual(analytics.totalWorkUnits, 4)
        XCTAssertEqual(luteRow?.trackedCases, 2)
        XCTAssertEqual(luteRow?.totalWorkUnits, 4)
        XCTAssertEqual(luteRow?.workUnitLabel, "crown")
        XCTAssertEqual(luteRow?.averageMinutesPerCase ?? 0, 40, accuracy: 0.001)
        XCTAssertEqual(luteRow?.averageMinutesPerUnit ?? 0, 20, accuracy: 0.001)
    }

    func testLabTimingAnalyticsSplitsMultiPartCaseByWorkUnitsWhenNoBaselinesExist() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let completedAt = makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 30)
        let multiPartRow = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: completedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 2,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [multiPartRow])
        let customTrayRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.customTray.rawValue }
        let basePlateRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.basePlate.rawValue }

        XCTAssertEqual(analytics.trackedCases, 1)
        XCTAssertEqual(analytics.totalWorkUnits, 3)
        XCTAssertEqual(customTrayRow?.trackedCases, 1)
        XCTAssertEqual(customTrayRow?.totalWorkUnits, 2)
        XCTAssertEqual(customTrayRow?.totalTrackedMinutes ?? 0, 60, accuracy: 0.001)
        XCTAssertEqual(customTrayRow?.averageMinutesPerUnit ?? 0, 30, accuracy: 0.001)
        XCTAssertEqual(basePlateRow?.trackedCases, 1)
        XCTAssertEqual(basePlateRow?.totalWorkUnits, 1)
        XCTAssertEqual(basePlateRow?.totalTrackedMinutes ?? 0, 30, accuracy: 0.001)
        XCTAssertEqual(basePlateRow?.averageMinutesPerUnit ?? 0, 30, accuracy: 0.001)
    }

    func testLabTimingAnalyticsSplitsMultiPartCaseByLearnedSingleTaskBaselines() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let customTrayBaseline = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 30),
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let basePlateBaseline = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 30),
            doctorName: "Dr Lab",
            patientDisplayKey: "JONES, B5678",
            taskTypeKeys: [LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.basePlate.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )
        let multiPartRow = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            doctorName: "Dr Lab",
            patientDisplayKey: "BROWN, C2468",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue, LabWorkTaskType.basePlate.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.customTray.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(
            labRows: [customTrayBaseline, basePlateBaseline, multiPartRow]
        )
        let customTrayRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.customTray.rawValue }
        let basePlateRow = analytics.taskRows.first { $0.taskKey == LabWorkTaskType.basePlate.rawValue }

        XCTAssertEqual(customTrayRow?.totalTrackedMinutes ?? 0, 60, accuracy: 0.001)
        XCTAssertEqual(customTrayRow?.averageMinutesPerUnit ?? 0, 30, accuracy: 0.001)
        XCTAssertEqual(basePlateRow?.totalTrackedMinutes ?? 0, 180, accuracy: 0.001)
        XCTAssertEqual(basePlateRow?.averageMinutesPerUnit ?? 0, 90, accuracy: 0.001)
    }

    func testLabTimingAnalyticsIgnoresSubMinuteCompletions() {
        let startedAt = makeDate(year: 2026, month: 4, day: 3, hour: 8, minute: 0)
        let completedAt = startedAt.addingTimeInterval(30)
        let row = LabWorkLog(
            receivedAt: startedAt,
            startedAt: startedAt,
            completedAt: completedAt,
            doctorName: "Dr Lab",
            patientDisplayKey: "SMITH, J1234",
            taskTypeKeys: [LabWorkTaskType.luteCrownToImplantAbutment.rawValue],
            primaryTaskTypeKey: LabWorkTaskType.luteCrownToImplantAbutment.rawValue,
            workUnitCount: 1,
            statusKey: LabWorkStatus.completed.rawValue
        )

        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: [row])

        XCTAssertEqual(row.benchDurationMinutes ?? 0, 0.5, accuracy: 0.001)
        XCTAssertEqual(analytics.totalCompletedCases, 1)
        XCTAssertEqual(analytics.trackedCases, 0)
        XCTAssertEqual(analytics.untrackedCompletedCases, 1)
        XCTAssertNil(analytics.averageMinutesPerCase)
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
            docCaseId: "CN100001-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 4, hour: 0, minute: 0)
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

    func testProviderRowsCountCDLInBySentToCDLDate() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 4, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0)
        )
        let sentInPeriod = CDLCaseLog(
            date: makeDate(year: 2026, month: 3, day: 28, hour: 10, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 2, hour: 8, minute: 0),
            docCaseId: "CN100001-1"
        )
        let createdInPeriodSentBefore = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "JONES, B5678",
            caseType: "Denture",
            sentToCdlAt: makeDate(year: 2026, month: 3, day: 30, hour: 8, minute: 0),
            docCaseId: "CN100002-1"
        )

        let providerRows = OperationalReportingService.buildProviderRows(
            cdlRows: [sentInPeriod, createdInPeriodSentBefore],
            labRows: [],
            interval: interval,
            isHiddenDoctor: { _ in false }
        ).visible

        XCTAssertEqual(providerRows.first?.doctorName, "Dr Lab")
        XCTAssertEqual(providerRows.first?.cdlCreated, 1)
        XCTAssertEqual(providerRows.first?.cdlPatients, 1)
    }

    func testProviderRowsDoNotBlendLabItemsIntoCDLPatientCount() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 7, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 8, day: 1, hour: 0, minute: 0)
        )
        let cdlRows = (0..<36).map { index in
            let patientIndex = index < 32 ? index : index - 32
            let last4 = String(format: "%04d", patientIndex)
            return CDLCaseLog(
                date: makeDate(year: 2026, month: 7, day: 2, hour: 9, minute: index),
                direction: "Outgoing",
                status: "at-CDL",
                provider: "Dr Naik",
                patientId: "SYNTHETIC, S\(last4)",
                caseType: "Denture",
                sentToCdlAt: makeDate(year: 2026, month: 7, day: 2, hour: 9, minute: index),
                docCaseId: "CN-NAIK-\(index)"
            )
        }
        let labRows = (0..<16).map { index in
            let patientID: String
            if index < 8 {
                patientID = "SYNTHETIC, S\(String(format: "%04d", index))"
            } else {
                patientID = "LABONLY, L\(String(format: "%04d", 1000 + index))"
            }
            return LabWorkLog(
                receivedAt: makeDate(year: 2026, month: 7, day: 3, hour: 9, minute: index),
                doctorName: "Dr Naik",
                patientDisplayKey: patientID,
                taskTypeKeys: [LabWorkTaskType.pourUpCase.rawValue]
            )
        }

        let providerRows = OperationalReportingService.buildProviderRows(
            cdlRows: cdlRows,
            labRows: labRows,
            interval: interval,
            isHiddenDoctor: { _ in false }
        ).visible

        XCTAssertEqual(providerRows.count, 1)
        XCTAssertEqual(providerRows[0].cdlCreated, 36)
        XCTAssertEqual(providerRows[0].cdlPatients, 32)
        XCTAssertEqual(providerRows[0].cdlUnresolvedPatientCases, 0)
        XCTAssertEqual(providerRows[0].labReceived, 16)
        XCTAssertEqual(ExecutiveReportPDFService.providerWorkloadTableRows(providerRows)[0][1], "32")
        XCTAssertEqual(ExecutiveReportPDFService.providerWorkloadTableRows(providerRows)[0][2], "0")

        let brief = ExecutiveReportPDFService.executiveBrief(
            rows: cdlRows,
            labRows: labRows,
            period: .month,
            anchorDate: makeDate(year: 2026, month: 7, day: 15, hour: 9, minute: 0),
            doctorActivity: .init(entries: [], contacts: [])
        )
        XCTAssertTrue(brief.contains("Top CDL volume provider: Dr Naik (32 distinct patient IDs, 0 ID gaps, 36 CDL In"), brief)
        XCTAssertFalse(brief.contains("40 distinct patient IDs"), brief)
    }

    func testProviderRowsDiscloseUnreadablePatientIDsWithoutInflatingPatientCount() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 7, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 8, day: 1, hour: 0, minute: 0)
        )
        let identified = CDLCaseLog(
            date: makeDate(year: 2026, month: 7, day: 2, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Audit",
            patientId: "SYNTHETIC, S0001",
            caseType: "Denture",
            sentToCdlAt: makeDate(year: 2026, month: 7, day: 2, hour: 9, minute: 0),
            docCaseId: "CN-AUDIT-1"
        )
        let unresolved = CDLCaseLog(
            date: makeDate(year: 2026, month: 7, day: 3, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Audit",
            patientId: "UNKNOWN",
            caseType: "RPD",
            sentToCdlAt: makeDate(year: 2026, month: 7, day: 3, hour: 9, minute: 0),
            docCaseId: "CN-AUDIT-2"
        )

        let row = OperationalReportingService.buildProviderRows(
            cdlRows: [identified, unresolved],
            labRows: [],
            interval: interval,
            isHiddenDoctor: { _ in false }
        ).visible.first

        XCTAssertEqual(row?.cdlCreated, 2)
        XCTAssertEqual(row?.cdlPatients, 1)
        XCTAssertEqual(row?.cdlUnresolvedPatientCases, 1)
    }

    func testProviderRowsIncludeHistoricalOpenWorkAndOverdueIsSubsetOfOpen() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 4, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0)
        )
        let historicalOpen = CDLCaseLog(
            date: makeDate(year: 2026, month: 3, day: 1, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Historical",
            patientId: "SYNTHETIC, S9000",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 3, day: 1, hour: 9, minute: 0),
            docCaseId: "CN-HISTORICAL-1",
            requestedReturnDate: makeDate(year: 2026, month: 3, day: 10, hour: 9, minute: 0)
        )

        let providerRows = OperationalReportingService.buildProviderRows(
            cdlRows: [historicalOpen],
            labRows: [],
            interval: interval,
            isHiddenDoctor: { _ in false }
        ).visible

        XCTAssertEqual(providerRows.count, 1)
        XCTAssertEqual(providerRows[0].cdlCreated, 0)
        XCTAssertEqual(providerRows[0].openTotal, 1)
        XCTAssertEqual(providerRows[0].overdueTotal, 1)
        XCTAssertLessThanOrEqual(providerRows[0].overdueTotal, providerRows[0].openTotal)
    }

    func testProviderRowsMergeDoctorTitleVariantsIntoOneRow() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 4, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0)
        )
        let cdlRow = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 2, hour: 9, minute: 0),
            direction: "Outgoing",
            status: "completed",
            provider: "Dr Alpha",
            patientId: "SYNTHETIC, S8000",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 2, hour: 9, minute: 0),
            completedAt: makeDate(year: 2026, month: 4, day: 3, hour: 9, minute: 0),
            docCaseId: "CN-TITLE-1"
        )
        let labRow = LabWorkLog(
            receivedAt: makeDate(year: 2026, month: 4, day: 2, hour: 10, minute: 0),
            doctorName: "Alpha",
            patientDisplayKey: "SYNTHETIC, S8000",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )

        let providerRows = OperationalReportingService.buildProviderRows(
            cdlRows: [cdlRow],
            labRows: [labRow],
            interval: interval,
            isHiddenDoctor: { _ in false }
        ).visible

        XCTAssertEqual(providerRows.count, 1)
        XCTAssertEqual(providerRows[0].doctorName, "Dr Alpha")
        XCTAssertEqual(providerRows[0].cdlCreated, 1)
        XCTAssertEqual(providerRows[0].labReceived, 1)
    }

    func testProviderWorkloadTableDoesNotHideEleventhProvider() {
        let providerRows = (0..<11).map { index in
            ProviderOperationalRow(
                doctorName: "Dr Synthetic \(index)",
                cdlPatients: 1,
                cdlUnresolvedPatientCases: 0,
                cdlCreated: 1,
                reworkCount: 0,
                cdlCompleted: 1,
                labReceived: 0,
                labCompleted: 0,
                openTotal: 0,
                overdueTotal: 0
            )
        }

        XCTAssertEqual(ExecutiveReportPDFService.providerWorkloadTableRows(providerRows).count, 11)
    }

    func testCDLInAddendumRowsUseSentToCDLDateAndShowSourceDetails() {
        let interval = DateInterval(
            start: makeDate(year: 2026, month: 4, day: 1, hour: 0, minute: 0),
            end: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0)
        )
        let included = CDLCaseLog(
            date: makeDate(year: 2026, month: 3, day: 28, hour: 10, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "CDL",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 2, hour: 8, minute: 0),
            docCaseId: "CN100001-1",
            product: "Avadent Denture XCL2 API"
        )
        let excluded = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 3, hour: 10, minute: 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "JONES, B5678",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 3, day: 30, hour: 8, minute: 0),
            docCaseId: "CN100002-1"
        )

        let rows = ExecutiveReportPDFService.buildCDLInAddendumRows(rows: [included, excluded], interval: interval)

        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.caseNumber, "CN100001-1")
        XCTAssertEqual(rows.first?.patientID, "SMITH, J1234")
        XCTAssertEqual(rows.first?.caseType, "Denture")
        XCTAssertEqual(ExecutiveReportPDFService.reportCompactDateString(rows[0].sentToCdlAt), "4/2/26")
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
            docCaseId: "CN100001-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 4, hour: 0, minute: 0)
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
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.labReceivedToday.count, 1)
        XCTAssertEqual(snapshot.labOpenItems.count, 1)
        XCTAssertTrue(snapshot.htmlBody.contains("In-House Lab Activity"))
    }

    func testExecutiveBriefMentionsInHouseLabAndCombinedOperations() {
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
            anchorDate: anchorDate,
            doctorActivity: .init(entries: [], contacts: [])
        )

        XCTAssertTrue(brief.contains("In-House Lab received"))
        XCTAssertFalse(brief.localizedCaseInsensitiveContains("bench"))
        XCTAssertTrue(brief.contains("Combined operations"))
    }

    // Dr. Knight's question: 23 cases, but how many patients was that? The brief
    // has to answer both, and duplicate entries must not inflate either number.
    func testExecutiveBriefReportsDistinctPatientsReworkAndDedupedCases() {
        let anchorDate = makeDate(year: 2026, month: 6, day: 10, hour: 9, minute: 0)
        let calendar = Calendar.current

        let firstAppliance = CDLCaseLog(
            date: anchorDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Knight",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            sentToCdlAt: anchorDate,
            docCaseId: "CN-900001"
        )
        let secondAppliance = CDLCaseLog(
            date: calendar.date(byAdding: .hour, value: 1, to: anchorDate)!,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Knight",
            patientId: "SYNTHETIC, S0000",
            caseType: "Denture",
            sentToCdlAt: anchorDate,
            docCaseId: "CN-900002"
        )
        let duplicateOfFirst = CDLCaseLog(
            date: calendar.date(byAdding: .hour, value: 2, to: anchorDate)!,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Knight",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            sentToCdlAt: anchorDate,
            docCaseId: "CN-900001"
        )
        let remakeForOtherPatient = CDLCaseLog(
            date: calendar.date(byAdding: .hour, value: 3, to: anchorDate)!,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Knight",
            patientId: "SYNTHETIC, S0001",
            caseType: "Crown",
            sentToCdlAt: anchorDate,
            docCaseId: "CN-900003",
            rxInstructionsRaw: "Remake, margin open"
        )

        let brief = ExecutiveReportPDFService.executiveBrief(
            rows: [firstAppliance, secondAppliance, duplicateOfFirst, remakeForOtherPatient],
            period: .week,
            anchorDate: anchorDate,
            doctorActivity: .init(entries: [], contacts: [])
        )

        // Three cases, not four: the duplicate case number collapses.
        XCTAssertTrue(brief.contains("Created 3 cases"), brief)
        XCTAssertTrue(brief.contains("2 distinct patient IDs"), brief)
        XCTAssertTrue(brief.contains("1 remake/redo case"), brief)
    }

    func testReportCaseMixRejectsWorkflowLabelsAndDerivesFromProduct() {
        XCTAssertNil(CDLCaseClassificationService.reportableCaseMixLabel(product: nil, caseType: "CDL"))
        XCTAssertNil(CDLCaseClassificationService.reportableCaseMixLabel(product: nil, caseType: "New Case"))
        XCTAssertNil(CDLCaseClassificationService.reportableCaseMixLabel(product: nil, caseType: "Digital"))

        XCTAssertEqual(
            CDLCaseClassificationService.reportableCaseMixLabel(
                product: "CAD-CAM Digital Model",
                caseType: "CDL"
            ),
            "Model"
        )
        XCTAssertEqual(
            CDLCaseClassificationService.reportableCaseMixLabel(
                product: "Avadent Bio Functional Try-In",
                caseType: "New Case"
            ),
            "Denture"
        )
        XCTAssertEqual(
            CDLCaseClassificationService.reportableCaseMixLabel(
                product: "Denture upper and lower partial denture",
                caseType: "RPD"
            ),
            CDLCaseClassificationService.dentureRPDComboCaseType
        )
        XCTAssertEqual(
            CDLCaseClassificationService.reportableCaseMixLabel(
                product: "Lower partial denture",
                caseType: "RPD"
            ),
            "RPD"
        )
    }

    func testCaseTypeRepairRechecksStoredOCRForInvalidCaseType() {
        let completedAt = makeDate(year: 2026, month: 4, day: 8, hour: 12, minute: 0)
        let row = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 1, hour: 8, minute: 0),
            direction: "Outgoing",
            status: "completed",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "New Case",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 1, hour: 9, minute: 0),
            completedAt: completedAt,
            rxInstructionsRaw: "Product: Avadent Denture XCL2 API\nRequested Return: Apr 8, 2026"
        )

        let summary = CDLCaseTypeRepairService.repairInvalidCaseTypes(in: [row])

        XCTAssertEqual(summary.checkedRows, 1)
        XCTAssertEqual(summary.repairedRows, 1)
        XCTAssertEqual(row.caseType, "Denture")
        XCTAssertEqual(row.product, "Avadent Denture XCL2 API")
    }

    func testNoteMigrationRetainsOCREvidenceFieldsAndNotes() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Lab",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            notes: "Ship date: Friday\nEnclosures: fictional model",
            rxInstructionsRaw: "Product: Crown",
            chartingNotesRaw: "Charting Notes: #13"
        )

        XCTAssertEqual(CDLPrivacyService.migrateLegacyNote(on: row), .unchanged)
        XCTAssertEqual(row.notes, "Ship date: Friday\nEnclosures: fictional model")
        XCTAssertEqual(row.rxInstructionsRaw, "Product: Crown")
        XCTAssertEqual(row.chartingNotesRaw, "Charting Notes: #13")
    }

    private func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}
