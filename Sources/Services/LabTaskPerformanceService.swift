import Foundation

struct LabTaskPerformanceMetrics: Equatable {
    let taskKey: String
    let taskLabel: String
    let workUnitLabel: String
    let trackedCases: Int
    let totalWorkUnits: Int
    let averageMinutesPerCase: Double?
    let averageMinutesPerUnit: Double?
    let averageTurnaroundBusinessDays: Double?
    let defaultTurnaroundDays: Int

    var suggestedTurnaroundBusinessDays: Double {
        averageTurnaroundBusinessDays ?? Double(defaultTurnaroundDays)
    }

    func estimatedBenchMinutes(forWorkUnitCount count: Int) -> Double? {
        let normalizedCount = max(1, count)
        if let averageMinutesPerUnit {
            return averageMinutesPerUnit * Double(normalizedCount)
        }
        return averageMinutesPerCase
    }

    func suggestedDueDate(from referenceDate: Date, calendar: Calendar = .current) -> Date {
        let roundedBusinessDays = Int(ceil(max(suggestedTurnaroundBusinessDays, 0)))
        return BusinessDayCalendar.addingBusinessDays(roundedBusinessDays, to: referenceDate, calendar: calendar)
    }
}

struct LabQueueAgingReminder: Identifiable, Equatable {
    let id: UUID
    let rowID: UUID
    let patientDisplayKey: String
    let doctorName: String
    let taskLabel: String
    let status: LabWorkStatus
    let elapsedMinutes: Double
    let expectedMinutes: Double
    let startedAt: Date

    var overageMinutes: Double {
        max(0, elapsedMinutes - expectedMinutes)
    }

    init(
        rowID: UUID,
        patientDisplayKey: String,
        doctorName: String,
        taskLabel: String,
        status: LabWorkStatus,
        elapsedMinutes: Double,
        expectedMinutes: Double,
        startedAt: Date
    ) {
        self.id = rowID
        self.rowID = rowID
        self.patientDisplayKey = patientDisplayKey
        self.doctorName = doctorName
        self.taskLabel = taskLabel
        self.status = status
        self.elapsedMinutes = elapsedMinutes
        self.expectedMinutes = expectedMinutes
        self.startedAt = startedAt
    }
}

enum LabTaskPerformanceService {
    private static let minimumQueueAgingReminderMinutes: Double = 15

    static func metricsByTask(labRows: [LabWorkLog]) -> [String: LabTaskPerformanceMetrics] {
        let settings = LabSettingsService.shared
        let analytics = OperationalReportingService.buildLabTimingAnalytics(labRows: labRows)
        let analyticsByTaskKey = Dictionary(uniqueKeysWithValues: analytics.taskRows.map { ($0.taskKey, $0) })

        let completedRows = labRows.filter { !$0.isArchived && $0.status == .completed }
        let turnaroundPairs = completedRows.flatMap { row -> [(taskKey: String, turnaroundBusinessDays: Double)] in
            guard let turnaroundBusinessDays = row.turnaroundBusinessDays else { return [] }
            return row.taskKeysForTimingAnalytics.map { taskKey in
                (taskKey: taskKey, turnaroundBusinessDays: turnaroundBusinessDays)
            }
        }
        let turnaroundsByTaskKey = Dictionary(grouping: turnaroundPairs) { $0.taskKey }

        var knownTaskKeys = Set(settings.taskCatalog.map(\.key))
        knownTaskKeys.formUnion(analyticsByTaskKey.keys)
        knownTaskKeys.formUnion(turnaroundsByTaskKey.keys)

        return knownTaskKeys.reduce(into: [:]) { result, taskKey in
            let analyticsRow = analyticsByTaskKey[taskKey]
            let turnarounds = (turnaroundsByTaskKey[taskKey] ?? []).map { $0.turnaroundBusinessDays }
            let averageTurnaroundBusinessDays: Double?
            if turnarounds.isEmpty {
                averageTurnaroundBusinessDays = nil
            } else {
                averageTurnaroundBusinessDays = turnarounds.reduce(0, +) / Double(turnarounds.count)
            }

            result[taskKey] = LabTaskPerformanceMetrics(
                taskKey: taskKey,
                taskLabel: settings.displayName(forTaskKey: taskKey),
                workUnitLabel: analyticsRow?.workUnitLabel ?? settings.defaultWorkUnitLabel(forTaskKey: taskKey),
                trackedCases: analyticsRow?.trackedCases ?? 0,
                totalWorkUnits: analyticsRow?.totalWorkUnits ?? 0,
                averageMinutesPerCase: analyticsRow?.averageMinutesPerCase,
                averageMinutesPerUnit: analyticsRow?.averageMinutesPerUnit,
                averageTurnaroundBusinessDays: averageTurnaroundBusinessDays,
                defaultTurnaroundDays: settings.defaultTurnaroundDays(forTaskKey: taskKey) ?? 1
            )
        }
    }

    static func metric(for taskKey: String, labRows: [LabWorkLog]) -> LabTaskPerformanceMetrics? {
        let trimmedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedTaskKey.isEmpty else { return nil }
        return metricsByTask(labRows: labRows)[trimmedTaskKey]
    }

    static func queueAgingReminders(
        for labRows: [LabWorkLog],
        metricsByTask: [String: LabTaskPerformanceMetrics],
        now: Date = .now
    ) -> [LabQueueAgingReminder] {
        labRows
            .compactMap { queueAgingReminder(for: $0, metricsByTask: metricsByTask, now: now) }
            .sorted { lhs, rhs in
                if abs(lhs.overageMinutes - rhs.overageMinutes) > 0.001 {
                    return lhs.overageMinutes > rhs.overageMinutes
                }
                return lhs.startedAt < rhs.startedAt
            }
    }

    static func queueAgingReminder(
        for row: LabWorkLog,
        metricsByTask: [String: LabTaskPerformanceMetrics],
        now: Date = .now
    ) -> LabQueueAgingReminder? {
        guard row.isOpen, !row.isArchived else { return nil }
        guard row.status == .received || row.status == .inProgress else { return nil }

        let taskKey = row.activeTaskStepKeyForTiming
            ?? row.incompleteTaskStepKeys.first
            ?? row.primaryTaskKeyForAnalytics
            ?? LabWorkTaskType.other.rawValue

        let startedAt: Date
        switch row.status {
        case .inProgress:
            startedAt = row.activeTaskStepKeyForTiming == nil
                ? (row.startedAt ?? row.receivedAt)
                : (row.activeTaskStepStartedAt ?? row.startedAt ?? row.receivedAt)
        default:
            startedAt = row.receivedAt
        }

        guard now > startedAt else { return nil }

        let workUnitCount = row.workUnitCountForTimingAnalytics(taskKey: taskKey)
        let expectedPerCaseMinutes = max(
            minimumQueueAgingReminderMinutes,
            metricsByTask[taskKey]?.estimatedBenchMinutes(forWorkUnitCount: workUnitCount)
                ?? LabTimingSanityService.defaultExpectedBenchMinutes(
                    forTaskKey: taskKey,
                    workUnitCount: workUnitCount
                )
        )
        let expectedMinutes = expectedPerCaseMinutes * Double(row.resolvedBatchWorkCount)
        let elapsedMinutes = now.timeIntervalSince(startedAt) / 60
        guard elapsedMinutes > expectedMinutes else { return nil }

        return LabQueueAgingReminder(
            rowID: row.id,
            patientDisplayKey: row.patientDisplayKey,
            doctorName: row.doctorName,
            taskLabel: metricsByTask[taskKey]?.taskLabel ?? LabSettingsService.shared.displayName(forTaskKey: taskKey),
            status: row.status,
            elapsedMinutes: elapsedMinutes,
            expectedMinutes: expectedMinutes,
            startedAt: startedAt
        )
    }
}

/// Reuses task metrics across the renders of one typing burst. Each keystroke
/// in the Lab forms otherwise recomputed them over every lab row about five
/// times. Any added, removed or saved row (its `updatedAt`) or task catalog
/// change recomputes, and so does a couple of seconds passing.
final class LabTaskPerformanceMemo {
    private var key: Int?
    private var value: [String: LabTaskPerformanceMetrics] = [:]

    func metrics(labRows: [LabWorkLog], now: Date = Date()) -> [String: LabTaskPerformanceMetrics] {
        var hasher = Hasher()
        hasher.combine(Int(now.timeIntervalSince1970 / 2))
        hasher.combine(LabSettingsService.shared.taskCatalog)
        hasher.combine(labRows.count)
        for row in labRows {
            hasher.combine(row.id)
            hasher.combine(row.updatedAt)
        }
        let key = hasher.finalize()
        if key != self.key {
            value = LabTaskPerformanceService.metricsByTask(labRows: labRows)
            self.key = key
        }
        return value
    }
}
