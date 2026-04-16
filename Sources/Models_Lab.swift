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
            return "Bench"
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
    case lab = "Bench"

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

@Model
final class LabWorkLog: Identifiable {
    @Attribute(.unique) var id: UUID
    var createdAt: Date
    var updatedAt: Date
    var receivedAt: Date
    var startedAt: Date?
    var completedAt: Date?
    var activeBenchStartedAt: Date?
    var accumulatedBenchMinutes: Double
    var dueAt: Date?
    var doctorName: String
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
        completedAt: Date? = nil,
        activeBenchStartedAt: Date? = nil,
        accumulatedBenchMinutes: Double = 0,
        dueAt: Date? = nil,
        doctorName: String,
        patientDisplayKey: String,
        patientRecordID: UUID? = nil,
        taskTypeKeys: [String],
        primaryTaskTypeKey: String? = nil,
        workUnitCount: Int? = nil,
        statusKey: String = LabWorkStatus.received.rawValue,
        instructionNote: String? = nil,
        linkedCDLCaseNumber: String? = nil,
        createdByTech: String? = nil,
        completedByTech: String? = nil,
        sourceKey: String = WorkSource.inHouseLab.rawValue,
        cardPhotoRelativePath: String? = nil,
        isArchived: Bool = false
    ) {
        self.id = id
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        self.receivedAt = receivedAt
        self.startedAt = startedAt
        self.completedAt = completedAt
        self.activeBenchStartedAt = activeBenchStartedAt
        self.accumulatedBenchMinutes = max(0, accumulatedBenchMinutes)
        self.dueAt = dueAt
        self.doctorName = LabWorkLog.trimmedValue(doctorName) ?? "Unknown Doctor"
        self.patientDisplayKey = LabWorkLog.trimmedValue(patientDisplayKey) ?? "UNKNOWN"
        self.patientRecordID = patientRecordID
        let normalizedTaskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(taskTypeKeys)
        self.taskTypeKeys = normalizedTaskTypeKeys
        self.primaryTaskTypeKey = LabWorkLog.normalizedTaskTypeKey(primaryTaskTypeKey) ?? normalizedTaskTypeKeys.first
        self.workUnitCount = LabWorkLog.normalizedWorkUnitCount(workUnitCount)
        self.statusKey = LabWorkLog.normalizedStatusKey(statusKey)
        self.instructionNote = LabWorkLog.trimmedValue(instructionNote)
        self.linkedCDLCaseNumber = LabWorkLog.trimmedValue(linkedCDLCaseNumber)
        self.createdByTech = LabWorkLog.trimmedValue(createdByTech)
        self.completedByTech = LabWorkLog.trimmedValue(completedByTech)
        self.sourceKey = WorkSource.inHouseLab.rawValue
        self.cardPhotoRelativePath = LabWorkLog.trimmedValue(cardPhotoRelativePath)
        self.isArchived = isArchived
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
        status == .inProgress && activeBenchStartedAt != nil
    }

    var isTimerPaused: Bool {
        status == .onHold
            && activeBenchStartedAt == nil
            && completedAt == nil
            && (accumulatedBenchMinutes > 0 || startedAt != nil)
    }

    var benchDurationMinutes: Double? {
        currentBenchDurationMinutes(referenceDate: completedAt ?? .now)
    }

    var minutesPerWorkUnit: Double? {
        guard let benchDurationMinutes else { return nil }
        return benchDurationMinutes / Double(resolvedWorkUnitCount)
    }

    func currentBenchDurationMinutes(referenceDate: Date = .now) -> Double? {
        if accumulatedBenchMinutes > 0 || activeBenchStartedAt != nil {
            let activeMinutes = activeBenchMinutes(referenceDate: referenceDate)
            let totalMinutes = accumulatedBenchMinutes + activeMinutes
            return totalMinutes > 0 ? totalMinutes : nil
        }

        return legacyBenchDurationMinutes
    }

    func updateStatus(_ newStatus: LabWorkStatus, actorName: String?, timestamp: Date = .now) {
        let trimmedActorName = LabWorkLog.trimmedValue(actorName)
        let previousStatus = status

        if accumulatedBenchMinutes <= 0,
           activeBenchStartedAt == nil,
           let legacyBenchDurationMinutes {
            accumulatedBenchMinutes = legacyBenchDurationMinutes
        }

        if previousStatus == newStatus {
            updatedAt = timestamp
            return
        }

        status = newStatus
        updatedAt = timestamp

        switch newStatus {
        case .inProgress:
            if previousStatus == .completed || previousStatus == .cancelled {
                completedAt = nil
                completedByTech = nil
            }
            resumeBenchTimer(at: timestamp)
        case .completed:
            completeBenchTimer(actorName: trimmedActorName, at: timestamp)
        case .cancelled:
            pauseBenchTimer(at: timestamp)
            completedAt = completedAt ?? timestamp
            completedByTech = trimmedActorName ?? completedByTech
        case .onHold, .sentOut:
            pauseBenchTimer(at: timestamp)
        case .received:
            pauseBenchTimer(at: timestamp)
            if previousStatus == .completed || previousStatus == .cancelled {
                completedAt = nil
                completedByTech = nil
            }
        }
    }

    private func inferredStartTimestamp(forCompletionAt timestamp: Date) -> Date {
        let inferredCandidates = [startedAt, receivedAt, createdAt]
            .compactMap { $0 }
            .filter { $0 < timestamp }
            .sorted()

        return inferredCandidates.first ?? timestamp
    }

    private var legacyBenchDurationMinutes: Double? {
        guard let startedAt, let completedAt, completedAt > startedAt else { return nil }
        return completedAt.timeIntervalSince(startedAt) / 60
    }

    private func activeBenchMinutes(referenceDate: Date) -> Double {
        guard let activeBenchStartedAt, referenceDate > activeBenchStartedAt else { return 0 }
        return referenceDate.timeIntervalSince(activeBenchStartedAt) / 60
    }

    private func resumeBenchTimer(at timestamp: Date) {
        startedAt = startedAt ?? timestamp
        activeBenchStartedAt = activeBenchStartedAt ?? timestamp
    }

    private func pauseBenchTimer(at timestamp: Date) {
        guard let activeBenchStartedAt else { return }
        if timestamp > activeBenchStartedAt {
            accumulatedBenchMinutes += timestamp.timeIntervalSince(activeBenchStartedAt) / 60
        }
        self.activeBenchStartedAt = nil
    }

    private func completeBenchTimer(actorName: String?, at timestamp: Date) {
        if activeBenchStartedAt != nil {
            pauseBenchTimer(at: timestamp)
        } else if accumulatedBenchMinutes <= 0 {
            let inferredStart = inferredStartTimestamp(forCompletionAt: timestamp)
            startedAt = startedAt ?? inferredStart
            if timestamp > inferredStart {
                accumulatedBenchMinutes = timestamp.timeIntervalSince(inferredStart) / 60
            }
        }

        completedAt = timestamp
        completedByTech = actorName ?? completedByTech
        activeBenchStartedAt = nil
    }

    func setTaskTypes(_ values: [String]) {
        taskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(values)
        if let primaryTaskTypeKey, taskTypeKeys.contains(primaryTaskTypeKey) {
            self.primaryTaskTypeKey = primaryTaskTypeKey
        } else {
            primaryTaskTypeKey = taskTypeKeys.first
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
