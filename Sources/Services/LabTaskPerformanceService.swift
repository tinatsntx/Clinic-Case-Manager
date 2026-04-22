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

enum LabTaskPerformanceService {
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
}
