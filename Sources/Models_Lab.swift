import Foundation
import SwiftData

enum WorkSource: String, Codable, CaseIterable, Identifiable {
    case cdl
    case inHouseLab

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .cdl:
            return "CDL"
        case .inHouseLab:
            return "In-House Lab"
        }
    }
}

enum LabWorkTaskType: String, Codable, CaseIterable, Identifiable {
    case scanImpressionSendOut
    case pourUpCase
    case luteCrownToImplantAbutment
    case customTray
    case basePlate
    case basePlateBiteRim
    case dentureRepair
    case partialRepair
    case addTooth
    case other

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .scanImpressionSendOut:
            return "Scan impression / send out"
        case .pourUpCase:
            return "Pour up case"
        case .luteCrownToImplantAbutment:
            return "Lute crown to implant abutment"
        case .customTray:
            return "Custom tray"
        case .basePlate:
            return "Base plate"
        case .basePlateBiteRim:
            return "Base plate + bite rim"
        case .dentureRepair:
            return "Denture repair"
        case .partialRepair:
            return "Partial repair"
        case .addTooth:
            return "Add tooth"
        case .other:
            return "Other"
        }
    }

    var defaultTurnaroundDays: Int {
        switch self {
        case .scanImpressionSendOut:
            return 1
        case .pourUpCase:
            return 2
        case .luteCrownToImplantAbutment:
            return 1
        case .customTray:
            return 3
        case .basePlate:
            return 2
        case .basePlateBiteRim:
            return 3
        case .dentureRepair:
            return 1
        case .partialRepair:
            return 1
        case .addTooth:
            return 1
        case .other:
            return 2
        }
    }

    var defaultWorkUnitLabel: String {
        switch self {
        case .scanImpressionSendOut:
            return "case"
        case .pourUpCase:
            return "arch"
        case .luteCrownToImplantAbutment:
            return "crown"
        case .customTray:
            return "tray"
        case .basePlate:
            return "arch"
        case .basePlateBiteRim:
            return "arch"
        case .dentureRepair:
            return "repair"
        case .partialRepair:
            return "repair"
        case .addTooth:
            return "tooth"
        case .other:
            return "unit"
        }
    }

    var defaultBenchMinutesPerUnit: Double {
        switch self {
        case .scanImpressionSendOut:
            return 15
        case .pourUpCase:
            return 60
        case .luteCrownToImplantAbutment:
            return 20
        case .customTray:
            return 15
        case .basePlate:
            return 60
        case .basePlateBiteRim:
            return 90
        case .dentureRepair:
            return 60
        case .partialRepair:
            return 60
        case .addTooth:
            return 45
        case .other:
            return 60
        }
    }
}

enum LabWorkStatus: String, Codable, CaseIterable, Identifiable {
    case received
    case inProgress
    case completed
    case sentOut
    case onHold
    case cancelled

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .received:
            return "Received"
        case .inProgress:
            return "In Progress"
        case .completed:
            return "Completed"
        case .sentOut:
            return "Sent Out"
        case .onHold:
            return "On Hold"
        case .cancelled:
            return "Cancelled"
        }
    }

    var isOpen: Bool {
        switch self {
        case .received, .inProgress, .sentOut, .onHold:
            return true
        case .completed, .cancelled:
            return false
        }
    }
}

enum OperationalSourceFilter: String, CaseIterable, Identifiable {
    case all = "All"
    case cdl = "CDL"
    case lab = "Lab"

    var id: String { rawValue }

    var workSource: WorkSource? {
        switch self {
        case .all:
            return nil
        case .cdl:
            return .cdl
        case .lab:
            return .inHouseLab
        }
    }
}

struct LabTaskStepTiming: Identifiable, Equatable {
    let taskKey: String
    let completedAt: Date
    let durationMinutes: Double

    var id: String { taskKey }

    fileprivate init?(record: String) {
        let parts = record.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 3,
              let timestamp = Double(parts[1]),
              let durationMinutes = Double(parts[2]),
              !parts[0].isEmpty else {
            return nil
        }
        self.taskKey = parts[0]
        self.completedAt = Date(timeIntervalSince1970: timestamp)
        self.durationMinutes = max(0, durationMinutes)
    }

    init(taskKey: String, completedAt: Date, durationMinutes: Double) {
        self.taskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        self.completedAt = completedAt
        self.durationMinutes = max(0, durationMinutes)
    }

    var recordValue: String {
        let safeTaskKey = taskKey
            .replacingOccurrences(of: "|", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return "\(safeTaskKey)|\(completedAt.timeIntervalSince1970)|\(durationMinutes)"
    }
}

struct LabPauseInterval: Identifiable, Equatable {
    let startedAt: Date
    let endedAt: Date

    var id: String { recordValue }
    var durationSeconds: Double { max(0, endedAt.timeIntervalSince(startedAt)) }

    fileprivate init?(record: String) {
        let parts = record.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 2,
              let startedTimestamp = Double(parts[0]),
              let endedTimestamp = Double(parts[1]) else {
            return nil
        }
        let startedAt = Date(timeIntervalSince1970: startedTimestamp)
        let endedAt = Date(timeIntervalSince1970: endedTimestamp)
        guard endedAt > startedAt else { return nil }
        self.startedAt = startedAt
        self.endedAt = endedAt
    }

    init(startedAt: Date, endedAt: Date) {
        self.startedAt = startedAt
        self.endedAt = max(startedAt, endedAt)
    }

    var recordValue: String {
        "\(startedAt.timeIntervalSince1970)|\(endedAt.timeIntervalSince1970)"
    }
}

enum LabTimingSanityService {
    private static let outlierFloorMinutes: Double = 12 * 60
    private static let outlierSlackMinutes: Double = 8 * 60
    private static let outlierMultiplier: Double = 6
    private static let fallbackExpectedMinutes: Double = 60

    static func defaultExpectedBenchMinutes(for row: LabWorkLog) -> Double? {
        let taskKeys = row.taskKeysForTimingAnalytics
        guard !taskKeys.isEmpty else { return fallbackExpectedMinutes }

        let total = taskKeys.reduce(0.0) { partial, taskKey in
            let unitCount = row.workUnitCountForTimingAnalytics(taskKey: taskKey)
            return partial + defaultExpectedBenchMinutes(forTaskKey: taskKey, workUnitCount: unitCount)
        }
        return total > 0 ? total : fallbackExpectedMinutes
    }

    static func defaultExpectedBenchMinutes(forTaskKey taskKey: String, workUnitCount: Int) -> Double {
        let perUnit = LabWorkTaskType(rawValue: taskKey)?.defaultBenchMinutesPerUnit ?? fallbackExpectedMinutes
        return perUnit * Double(max(1, workUnitCount))
    }

    static func sanitizedBenchMinutes(rawMinutes: Double, expectedMinutes: Double?) -> Double {
        let normalizedRaw = max(0, rawMinutes)
        guard normalizedRaw >= 1 else { return normalizedRaw }

        let expected = max(1, expectedMinutes ?? fallbackExpectedMinutes)
        let outlierThreshold = max(
            outlierFloorMinutes,
            expected * outlierMultiplier,
            expected + outlierSlackMinutes
        )

        guard normalizedRaw > outlierThreshold else { return normalizedRaw }
        return expected
    }

    static func sanitizedStepMinutes(rawMinutes: Double, expectedMinutes: Double) -> Double {
        let expected = max(1, expectedMinutes)
        let normalizedRaw = max(0, rawMinutes)
        guard normalizedRaw >= 1 else { return expected }

        let stepOutlierThreshold = max(expected * 4, expected + 45)
        guard normalizedRaw > stepOutlierThreshold else { return normalizedRaw }
        return expected
    }
}

enum LabTimingBreakService {
    static let lunchStartMinutesAfterMidnight = 12 * 60
    static let lunchEndMinutesAfterMidnight = (12 * 60) + 30
    private static let maxScannedDays = 370

    static func scheduledLunchBreakDurationSeconds(
        from startedAt: Date,
        to endedAt: Date,
        calendar: Calendar = .current
    ) -> Double {
        guard endedAt > startedAt else { return 0 }

        func dayOverlap(for day: Date) -> TimeInterval {
            guard BusinessDayCalendar.isBusinessDay(day, calendar: calendar) else { return 0 }
            guard let breakStart = calendar.date(
                byAdding: .minute,
                value: lunchStartMinutesAfterMidnight,
                to: day
            ),
                  let breakEnd = calendar.date(
                    byAdding: .minute,
                    value: lunchEndMinutesAfterMidnight,
                    to: day
                  ) else {
                return 0
            }
            let overlapStart = max(startedAt, breakStart)
            let overlapEnd = min(endedAt, breakEnd)
            return overlapEnd > overlapStart ? overlapEnd.timeIntervalSince(overlapStart) : 0
        }

        let startDay = calendar.startOfDay(for: startedAt)
        let rawEndDay = calendar.startOfDay(for: endedAt)
        let effectiveEndDay: Date
        if let maxDay = calendar.date(byAdding: .day, value: maxScannedDays - 1, to: startDay),
           rawEndDay > maxDay {
            effectiveEndDay = maxDay
        } else {
            effectiveEndDay = rawEndDay
        }

        if startDay == effectiveEndDay {
            return dayOverlap(for: startDay)
        }

        var total: TimeInterval = dayOverlap(for: startDay)
        if effectiveEndDay < endedAt {
            total += dayOverlap(for: effectiveEndDay)
        }

        if let lastIntermediateDay = calendar.date(byAdding: .day, value: -1, to: effectiveEndDay),
           lastIntermediateDay > startDay {
            let fullIntermediateBusinessDays = BusinessDayCalendar.elapsedBusinessDays(
                from: startDay,
                to: lastIntermediateDay,
                calendar: calendar
            )
            let fullBreakSeconds = TimeInterval((lunchEndMinutesAfterMidnight - lunchStartMinutesAfterMidnight) * 60)
            total += TimeInterval(fullIntermediateBusinessDays) * fullBreakSeconds
        }

        return total
    }
}

@Model
final class LabWorkLog: Identifiable {
    @Attribute(.unique) var id: UUID
    var createdAt: Date
    var updatedAt: Date
    var receivedAt: Date
    var startedAt: Date?
    var pausedAt: Date?
    var pausedDurationSeconds: Double?
    var pauseIntervalRecords: [String]?
    var batchWorkCount: Int?
    var taskStepTimingRecords: [String]?
    var activeTaskStepKey: String?
    var activeTaskStepStartedAt: Date?
    var autoResumeAt: Date?
    var completedAt: Date?
    var dueAt: Date?
    var doctorName: String
    var panColorName: String?
    var doctorNotifiedAt: Date?
    var doctorNotifiedRecipients: String?
    var doctorNotifiedCompletionAt: Date?
    var patientDisplayKey: String
    var patientRecordID: UUID?
    var taskTypeKeys: [String]
    var primaryTaskTypeKey: String?
    var workUnitCount: Int?
    var statusKey: String
    var instructionNote: String?
    var linkedCDLCaseNumber: String?
    var createdByTech: String?
    var completedByTech: String?
    var sourceKey: String
    var cardPhotoRelativePath: String?
    var isArchived: Bool

    init(
        id: UUID = UUID(),
        createdAt: Date = .now,
        updatedAt: Date = .now,
        receivedAt: Date = .now,
        startedAt: Date? = nil,
        pausedAt: Date? = nil,
        pausedDurationSeconds: Double? = nil,
        pauseIntervalRecords: [String]? = nil,
        autoResumeAt: Date? = nil,
        completedAt: Date? = nil,
        dueAt: Date? = nil,
        doctorName: String,
        patientDisplayKey: String,
        patientRecordID: UUID? = nil,
        taskTypeKeys: [String],
        primaryTaskTypeKey: String? = nil,
        workUnitCount: Int? = nil,
        batchWorkCount: Int? = nil,
        taskStepTimingRecords: [String]? = nil,
        activeTaskStepKey: String? = nil,
        activeTaskStepStartedAt: Date? = nil,
        statusKey: String = LabWorkStatus.received.rawValue,
        instructionNote: String? = nil,
        linkedCDLCaseNumber: String? = nil,
        createdByTech: String? = nil,
        completedByTech: String? = nil,
        sourceKey: String = WorkSource.inHouseLab.rawValue,
        cardPhotoRelativePath: String? = nil,
        isArchived: Bool = false,
        panColorName: String? = nil,
        doctorNotifiedAt: Date? = nil,
        doctorNotifiedRecipients: String? = nil,
        doctorNotifiedCompletionAt: Date? = nil
    ) {
        self.id = id
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        self.receivedAt = receivedAt
        self.startedAt = startedAt
        self.pausedAt = pausedAt
        self.pausedDurationSeconds = pausedDurationSeconds.map { max(0, $0) }
        self.pauseIntervalRecords = pauseIntervalRecords?.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        self.batchWorkCount = batchWorkCount.map { max(1, $0) }
        self.taskStepTimingRecords = taskStepTimingRecords?.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        self.activeTaskStepKey = nil
        self.activeTaskStepStartedAt = activeTaskStepStartedAt
        self.autoResumeAt = autoResumeAt
        self.completedAt = completedAt
        self.dueAt = dueAt
        self.doctorName = LabWorkLog.trimmedValue(doctorName) ?? "Unknown Doctor"
        self.patientDisplayKey = LabWorkLog.trimmedValue(patientDisplayKey) ?? "UNKNOWN"
        self.patientRecordID = patientRecordID
        let normalizedTaskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(taskTypeKeys)
        self.taskTypeKeys = normalizedTaskTypeKeys
        self.primaryTaskTypeKey = LabWorkLog.normalizedTaskTypeKey(primaryTaskTypeKey) ?? normalizedTaskTypeKeys.first
        self.workUnitCount = LabWorkLog.normalizedWorkUnitCount(workUnitCount)
        if let activeTaskStepKey = LabWorkLog.normalizedTaskTypeKey(activeTaskStepKey),
           normalizedTaskTypeKeys.contains(activeTaskStepKey) {
            self.activeTaskStepKey = activeTaskStepKey
        }
        self.statusKey = LabWorkLog.normalizedStatusKey(statusKey)
        self.instructionNote = LabWorkLog.trimmedValue(instructionNote)
        self.linkedCDLCaseNumber = LabWorkLog.trimmedValue(linkedCDLCaseNumber)
        self.createdByTech = LabWorkLog.trimmedValue(createdByTech)
        self.completedByTech = LabWorkLog.trimmedValue(completedByTech)
        self.sourceKey = WorkSource.inHouseLab.rawValue
        self.cardPhotoRelativePath = LabWorkLog.trimmedValue(cardPhotoRelativePath)
        self.isArchived = isArchived
        self.panColorName = LabWorkLog.trimmedValue(panColorName)
        self.doctorNotifiedAt = doctorNotifiedAt
        self.doctorNotifiedRecipients = doctorNotifiedRecipients
        self.doctorNotifiedCompletionAt = doctorNotifiedCompletionAt
    }

    static func trimmedValue(_ value: String?) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func normalizedTaskTypeKeys(_ values: [String]) -> [String] {
        let keys = values.compactMap(normalizedTaskTypeKey)
        guard !keys.isEmpty else { return [LabWorkTaskType.other.rawValue] }
        var seen: Set<String> = []
        return keys.filter { seen.insert($0).inserted }
    }

    private static func normalizedTaskTypeKey(_ value: String?) -> String? {
        trimmedValue(value)
    }

    private static func normalizedWorkUnitCount(_ value: Int?) -> Int? {
        guard let value else { return nil }
        return max(1, value)
    }

    private static func normalizedStatusKey(_ value: String) -> String {
        LabWorkStatus(rawValue: value)?.rawValue ?? LabWorkStatus.received.rawValue
    }

    var workSource: WorkSource {
        WorkSource(rawValue: sourceKey) ?? .inHouseLab
    }

    var status: LabWorkStatus {
        get { LabWorkStatus(rawValue: statusKey) ?? .received }
        set { statusKey = newValue.rawValue }
    }

    var taskTypes: [LabWorkTaskType] {
        taskTypeKeys.compactMap(LabWorkTaskType.init(rawValue:))
    }

    var taskLabels: [String] {
        taskTypeKeys.map { LabSettingsService.shared.displayName(forTaskKey: $0) }
    }

    var primaryTaskKeyForAnalytics: String? {
        if let primaryTaskTypeKey {
            return primaryTaskTypeKey
        }
        return taskTypeKeys.first
    }

    var taskKeysForTimingAnalytics: [String] {
        var seen: Set<String> = []
        let keys = taskTypeKeys
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .filter { seen.insert($0).inserted }

        if !keys.isEmpty {
            return keys
        }
        if let primaryTaskKeyForAnalytics {
            return [primaryTaskKeyForAnalytics]
        }
        return [LabWorkTaskType.other.rawValue]
    }

    var workflowTaskStepKeys: [String] {
        Self.workflowOrderedTaskKeys(taskKeysForTimingAnalytics)
    }

    private static func workflowOrderedTaskKeys(_ taskKeys: [String]) -> [String] {
        let order = [
            LabWorkTaskType.scanImpressionSendOut.rawValue,
            LabWorkTaskType.pourUpCase.rawValue,
            LabWorkTaskType.customTray.rawValue,
            LabWorkTaskType.basePlate.rawValue,
            LabWorkTaskType.basePlateBiteRim.rawValue,
            LabWorkTaskType.luteCrownToImplantAbutment.rawValue,
            LabWorkTaskType.dentureRepair.rawValue,
            LabWorkTaskType.partialRepair.rawValue,
            LabWorkTaskType.addTooth.rawValue,
            LabWorkTaskType.other.rawValue
        ]
        let rankByKey = Dictionary(uniqueKeysWithValues: order.enumerated().map { ($0.element, $0.offset) })
        return taskKeys.sorted { lhs, rhs in
            let lhsRank = rankByKey[lhs] ?? Int.max
            let rhsRank = rankByKey[rhs] ?? Int.max
            if lhsRank != rhsRank { return lhsRank < rhsRank }
            return LabSettingsService.shared.displayName(forTaskKey: lhs)
                .localizedCaseInsensitiveCompare(LabSettingsService.shared.displayName(forTaskKey: rhs)) == .orderedAscending
        }
    }

    func workUnitCountForTimingAnalytics(taskKey: String) -> Int {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard taskKeysForTimingAnalytics.count > 1 else {
            return resolvedWorkUnitCount
        }
        if let primaryTaskKeyForAnalytics, primaryTaskKeyForAnalytics == normalizedTaskKey {
            return resolvedWorkUnitCount
        }
        return 1
    }

    var primaryTaskType: LabWorkTaskType? {
        if let primaryTaskTypeKey {
            return LabWorkTaskType(rawValue: primaryTaskTypeKey)
        }
        return taskTypes.first
    }

    var primaryTaskLabel: String? {
        if let primaryTaskTypeKey {
            return LabSettingsService.shared.displayName(forTaskKey: primaryTaskTypeKey)
        }
        return taskLabels.first
    }

    var resolvedWorkUnitCount: Int {
        workUnitCount ?? 1
    }

    var resolvedBatchWorkCount: Int {
        max(1, batchWorkCount ?? 1)
    }

    var resolvedWorkUnitLabel: String {
        if let primaryTaskKeyForAnalytics {
            return LabSettingsService.shared.defaultWorkUnitLabel(forTaskKey: primaryTaskKeyForAnalytics)
        }
        return LabWorkTaskType.other.defaultWorkUnitLabel
    }

    var workUnitSummary: String {
        let count = resolvedWorkUnitCount
        return "\(count) \(Self.pluralizedWorkUnitLabel(resolvedWorkUnitLabel, count: count))"
    }

    var canonicalPatientID: String? {
        PatientIdentityFormatter.canonicalPatientID(from: patientDisplayKey)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(patientDisplayKey)
    }

    var isCompleted: Bool {
        status == .completed
    }

    var isOpen: Bool {
        status.isOpen && !isArchived
    }

    var statusDisplayName: String {
        status.displayName
    }

    var isTimerRunning: Bool {
        status == .inProgress && startedAt != nil && completedAt == nil
    }

    var isTimerPaused: Bool {
        status == .onHold && startedAt != nil && completedAt == nil
    }

    var rawBenchDurationMinutes: Double? {
        guard let startedAt, let completedAt, completedAt > startedAt else { return nil }
        return trackedElapsedSeconds(from: startedAt, to: completedAt) / 60
    }

    var benchDurationMinutes: Double? {
        guard let rawBenchDurationMinutes else { return nil }
        return effectiveBenchMinutes(fromRawMinutes: rawBenchDurationMinutes)
    }

    var benchDurationWasAutoAdjusted: Bool {
        guard let rawBenchDurationMinutes, let benchDurationMinutes else { return false }
        let batchedRaw = rawBenchDurationMinutes / Double(resolvedBatchWorkCount)
        return batchedRaw - benchDurationMinutes > 0.01
    }

    var minutesPerWorkUnit: Double? {
        guard let benchDurationMinutes else { return nil }
        return benchDurationMinutes / Double(resolvedWorkUnitCount)
    }

    func currentBenchDurationMinutes(referenceDate: Date = .now) -> Double? {
        guard let startedAt else { return nil }
        if let completedAt, completedAt > startedAt {
            return benchDurationMinutes
        }
        if status == .onHold {
            guard let pausedAt, pausedAt > startedAt else { return nil }
            return effectiveBenchMinutes(
                fromRawMinutes: trackedElapsedSeconds(from: startedAt, to: pausedAt) / 60
            )
        }
        guard status == .inProgress, referenceDate > startedAt else { return nil }
        return effectiveBenchMinutes(
            fromRawMinutes: trackedElapsedSeconds(from: startedAt, to: referenceDate) / 60
        )
    }

    func updateStatus(_ newStatus: LabWorkStatus, actorName: String?, timestamp: Date = .now) {
        let trimmedActorName = LabWorkLog.trimmedValue(actorName)
        let previousStatus = status

        if previousStatus == newStatus {
            if newStatus == .inProgress {
                startedAt = startedAt ?? timestamp
                pausedAt = nil
            }
            if newStatus == .onHold, startedAt != nil, pausedAt == nil {
                pausedAt = timestamp
            }
            if newStatus != .onHold {
                autoResumeAt = nil
            }
            updatedAt = timestamp
            return
        }

        if previousStatus == .onHold, newStatus != .onHold {
            closePausedInterval(at: timestamp)
        }

        status = newStatus
        updatedAt = timestamp
        if newStatus != .onHold {
            autoResumeAt = nil
        }

        switch newStatus {
        case .inProgress:
            if previousStatus == .completed || previousStatus == .cancelled {
                completedAt = nil
                completedByTech = nil
                startedAt = timestamp
                pausedAt = nil
                pausedDurationSeconds = nil
                pauseIntervalRecords = nil
                autoResumeAt = nil
            }
            startedAt = startedAt ?? timestamp
        case .completed:
            startedAt = startedAt ?? inferredStartTimestamp(forCompletionAt: timestamp)
            completedAt = timestamp
            completedByTech = trimmedActorName ?? completedByTech
            activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
        case .cancelled:
            completedAt = completedAt ?? timestamp
            completedByTech = trimmedActorName ?? completedByTech
            activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
        case .onHold, .sentOut:
            if newStatus == .onHold, previousStatus == .inProgress, startedAt != nil, pausedAt == nil {
                pausedAt = timestamp
            }
        case .received:
            completedAt = nil
            completedByTech = nil
            startedAt = nil
            pausedAt = nil
            pausedDurationSeconds = nil
            pauseIntervalRecords = nil
            taskStepTimingRecords = nil
            activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
            autoResumeAt = nil
        }
    }

    var taskStepTimings: [LabTaskStepTiming] {
        (taskStepTimingRecords ?? [])
            .compactMap(LabTaskStepTiming.init(record:))
            .filter { taskKeysForTimingAnalytics.contains($0.taskKey) }
            .map { timing in
                let expectedMinutes = LabTimingSanityService.defaultExpectedBenchMinutes(
                    forTaskKey: timing.taskKey,
                    workUnitCount: workUnitCountForTimingAnalytics(taskKey: timing.taskKey)
                )
                return LabTaskStepTiming(
                    taskKey: timing.taskKey,
                    completedAt: timing.completedAt,
                    durationMinutes: LabTimingSanityService.sanitizedStepMinutes(
                        rawMinutes: timing.durationMinutes,
                        expectedMinutes: expectedMinutes
                    )
                )
            }
            .sorted { lhs, rhs in
                if lhs.completedAt != rhs.completedAt {
                    return lhs.completedAt < rhs.completedAt
                }
                return lhs.taskKey < rhs.taskKey
            }
    }

    var pauseIntervals: [LabPauseInterval] {
        (pauseIntervalRecords ?? [])
            .compactMap(LabPauseInterval.init(record:))
            .sorted { $0.startedAt < $1.startedAt }
    }

    func taskStepTiming(for taskKey: String) -> LabTaskStepTiming? {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        return taskStepTimings.first { $0.taskKey == normalizedTaskKey }
    }

    var activeTaskStepKeyForTiming: String? {
        guard status == .inProgress,
              let activeTaskStepKey = LabWorkLog.normalizedTaskTypeKey(activeTaskStepKey),
              taskKeysForTimingAnalytics.contains(activeTaskStepKey),
              taskStepTiming(for: activeTaskStepKey) == nil else {
            return nil
        }
        return activeTaskStepKey
    }

    var incompleteTaskStepKeys: [String] {
        workflowTaskStepKeys.filter { taskStepTiming(for: $0) == nil }
    }

    func currentActiveTaskStepDurationMinutes(referenceDate: Date = .now) -> Double? {
        guard activeTaskStepKeyForTiming != nil,
              let activeTaskStepStartedAt,
              referenceDate > activeTaskStepStartedAt else {
            return nil
        }
        return trackedElapsedSeconds(from: activeTaskStepStartedAt, to: referenceDate) / 60
    }

    func startTaskStep(_ taskKey: String, actorName: String?, timestamp: Date = .now) {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedTaskKey.isEmpty,
              taskKeysForTimingAnalytics.contains(normalizedTaskKey),
              taskStepTiming(for: normalizedTaskKey) == nil else {
            return
        }

        if status != .inProgress {
            updateStatus(.inProgress, actorName: actorName, timestamp: timestamp)
        } else {
            startedAt = startedAt ?? timestamp
            pausedAt = nil
            autoResumeAt = nil
            updatedAt = timestamp
        }
        activeTaskStepKey = normalizedTaskKey
        activeTaskStepStartedAt = timestamp
        updatedAt = timestamp
    }

    func completeTaskStep(_ taskKey: String, actorName: String?, timestamp: Date = .now) {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedTaskKey.isEmpty, taskKeysForTimingAnalytics.contains(normalizedTaskKey) else { return }

        let expectedMinutes = LabTimingSanityService.defaultExpectedBenchMinutes(
            forTaskKey: normalizedTaskKey,
            workUnitCount: workUnitCountForTimingAnalytics(taskKey: normalizedTaskKey)
        )
        let rawStepMinutes = (activeTaskStepKeyForTiming == normalizedTaskKey && activeTaskStepStartedAt != nil)
            ? activeTaskStepStartedAt.map { trackedElapsedSeconds(from: $0, to: timestamp) / 60 }
            : nil
        let durationMinutes: Double
        if let rawStepMinutes {
            durationMinutes = LabTimingSanityService.sanitizedStepMinutes(
                rawMinutes: rawStepMinutes,
                expectedMinutes: expectedMinutes
            )
        } else {
            durationMinutes = expectedMinutes
        }

        var timings = taskStepTimings.filter { $0.taskKey != normalizedTaskKey }
        timings.append(
            LabTaskStepTiming(
                taskKey: normalizedTaskKey,
                completedAt: timestamp,
                durationMinutes: durationMinutes
            )
        )
        taskStepTimingRecords = timings.map(\.recordValue)
        if activeTaskStepKeyForTiming == normalizedTaskKey {
            activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
        }
        updatedAt = timestamp
    }

    func reopenTaskStep(_ taskKey: String) {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let remaining = taskStepTimings.filter { $0.taskKey != normalizedTaskKey }
        taskStepTimingRecords = remaining.isEmpty ? nil : remaining.map(\.recordValue)
        if activeTaskStepKeyForTiming == normalizedTaskKey {
            activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
        }
        updatedAt = .now
    }

    private var resolvedPausedDurationSeconds: Double {
        max(0, pausedDurationSeconds ?? 0)
    }

    private func trackedElapsedSeconds(from startedAt: Date, to endedAt: Date) -> Double {
        guard endedAt > startedAt else { return 0 }
        let overlappingPauses = pauseIntervals
            .map { interval in
                LabPauseInterval(
                    startedAt: max(startedAt, interval.startedAt),
                    endedAt: min(endedAt, interval.endedAt)
                )
            }
            .filter { $0.endedAt > $0.startedAt }

        guard !overlappingPauses.isEmpty else {
            let lunchBreakSeconds = LabTimingBreakService.scheduledLunchBreakDurationSeconds(
                from: startedAt,
                to: endedAt
            )
            return max(0, endedAt.timeIntervalSince(startedAt) - manualPauseSeconds(from: startedAt, to: endedAt) - lunchBreakSeconds)
        }

        var activeSeconds: Double = 0
        var cursor = startedAt
        for pause in overlappingPauses.sorted(by: { $0.startedAt < $1.startedAt }) {
            if pause.startedAt > cursor {
                activeSeconds += activeElapsedSeconds(from: cursor, to: pause.startedAt)
            }
            cursor = max(cursor, pause.endedAt)
        }
        if endedAt > cursor {
            activeSeconds += activeElapsedSeconds(from: cursor, to: endedAt)
        }

        let intervalPauseSeconds = overlappingPauses.reduce(0) { $0 + $1.durationSeconds }
        let extraPauseSeconds = max(0, resolvedPausedDurationSeconds - intervalPauseSeconds)
        return max(0, activeSeconds - extraPauseSeconds)
    }

    private func activeElapsedSeconds(from startedAt: Date, to endedAt: Date) -> Double {
        guard endedAt > startedAt else { return 0 }
        let lunchBreakSeconds = LabTimingBreakService.scheduledLunchBreakDurationSeconds(
            from: startedAt,
            to: endedAt
        )
        return max(0, endedAt.timeIntervalSince(startedAt) - lunchBreakSeconds)
    }

    private func manualPauseSeconds(from startedAt: Date, to endedAt: Date) -> Double {
        let intervals = pauseIntervals
        guard !intervals.isEmpty else {
            if let caseStart = self.startedAt, startedAt <= caseStart {
                return resolvedPausedDurationSeconds
            }
            return 0
        }

        let intervalOverlapSeconds = intervals.reduce(0) { total, interval in
            let overlapStart = max(startedAt, interval.startedAt)
            let overlapEnd = min(endedAt, interval.endedAt)
            guard overlapEnd > overlapStart else { return total }
            return total + overlapEnd.timeIntervalSince(overlapStart)
        }

        if let caseStart = self.startedAt, startedAt <= caseStart {
            return max(intervalOverlapSeconds, resolvedPausedDurationSeconds)
        }
        return intervalOverlapSeconds
    }

    private func effectiveBenchMinutes(fromRawMinutes rawMinutes: Double) -> Double {
        let perCaseRawMinutes = rawMinutes / Double(resolvedBatchWorkCount)
        return LabTimingSanityService.sanitizedBenchMinutes(
            rawMinutes: perCaseRawMinutes,
            expectedMinutes: LabTimingSanityService.defaultExpectedBenchMinutes(for: self)
        )
    }

    private func closePausedInterval(at timestamp: Date) {
        guard let pausedAt else { return }
        if timestamp > pausedAt {
            pausedDurationSeconds = resolvedPausedDurationSeconds + timestamp.timeIntervalSince(pausedAt)
            var intervals = pauseIntervals
            intervals.append(LabPauseInterval(startedAt: pausedAt, endedAt: timestamp))
            pauseIntervalRecords = intervals.map(\.recordValue)
        }
        self.pausedAt = nil
    }

    private func inferredStartTimestamp(forCompletionAt timestamp: Date) -> Date {
        let inferredCandidates = [startedAt, receivedAt, createdAt]
            .compactMap { $0 }
            .filter { $0 < timestamp }
            .sorted()

        return inferredCandidates.first ?? timestamp
    }

    func setTaskTypes(_ values: [String]) {
        taskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(values)
        if let primaryTaskTypeKey, taskTypeKeys.contains(primaryTaskTypeKey) {
            self.primaryTaskTypeKey = primaryTaskTypeKey
        } else {
            primaryTaskTypeKey = taskTypeKeys.first
        }
        let allowedKeys = Set(taskKeysForTimingAnalytics)
        let remainingStepTimings = taskStepTimings.filter { allowedKeys.contains($0.taskKey) }
        taskStepTimingRecords = remainingStepTimings.isEmpty ? nil : remainingStepTimings.map(\.recordValue)
        if let activeTaskStepKey,
           !allowedKeys.contains(activeTaskStepKey) || taskStepTiming(for: activeTaskStepKey) != nil {
            self.activeTaskStepKey = nil
            activeTaskStepStartedAt = nil
        }
        updatedAt = .now
    }

    func setTaskTypes(_ values: [LabWorkTaskType]) {
        setTaskTypes(values.map(\.rawValue))
    }

    func setPrimaryTaskTypeKey(_ value: String?) {
        primaryTaskTypeKey = LabWorkLog.normalizedTaskTypeKey(value) ?? taskTypeKeys.first
        updatedAt = .now
    }

    func setWorkUnitCount(_ value: Int) {
        workUnitCount = max(1, value)
        updatedAt = .now
    }

    func setBatchWorkCount(_ value: Int) {
        batchWorkCount = max(1, value)
        updatedAt = .now
    }

    func removePhoto() {
        cardPhotoRelativePath = nil
        updatedAt = .now
    }

    func isOverdue(referenceDate: Date = .now, calendar: Calendar = .current) -> Bool {
        guard isOpen else { return false }
        guard let dueAt else { return false }
        return calendar.startOfDay(for: referenceDate) > calendar.startOfDay(for: dueAt)
    }

    var turnaroundBusinessDays: Double? {
        guard let completedAt else { return nil }
        return Double(BusinessDayCalendar.elapsedBusinessDays(from: receivedAt, to: completedAt))
    }

    var sameDayCompletion: Bool {
        guard let completedAt else { return false }
        return Calendar.current.isDate(receivedAt, inSameDayAs: completedAt)
    }

    static func pluralizedWorkUnitLabel(_ label: String, count: Int) -> String {
        guard count != 1 else { return label }

        let lowercased = label.lowercased()
        switch lowercased {
        case "tooth":
            return "teeth"
        case "arch":
            return "arches"
        default:
            break
        }

        if lowercased.hasSuffix("y"),
           let previous = lowercased.dropLast().last,
           !"aeiou".contains(previous) {
            return String(label.dropLast()) + "ies"
        }

        if lowercased.hasSuffix("s") || lowercased.hasSuffix("x") || lowercased.hasSuffix("z")
            || lowercased.hasSuffix("ch") || lowercased.hasSuffix("sh") {
            return label + "es"
        }

        return label + "s"
    }
}
