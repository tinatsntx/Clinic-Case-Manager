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
            return "Lab"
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

@Model
final class LabWorkLog: Identifiable {
    @Attribute(.unique) var id: UUID
    var createdAt: Date
    var updatedAt: Date
    var receivedAt: Date
    var startedAt: Date?
    var completedAt: Date?
    var dueAt: Date?
    var doctorName: String
    var patientDisplayKey: String
    var patientRecordID: UUID?
    var taskTypeKeys: [String]
    var primaryTaskTypeKey: String?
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
        dueAt: Date? = nil,
        doctorName: String,
        patientDisplayKey: String,
        patientRecordID: UUID? = nil,
        taskTypeKeys: [String],
        primaryTaskTypeKey: String? = nil,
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
        self.dueAt = dueAt
        self.doctorName = LabWorkLog.trimmedValue(doctorName) ?? "Unknown Doctor"
        self.patientDisplayKey = LabWorkLog.trimmedValue(patientDisplayKey) ?? "UNKNOWN"
        self.patientRecordID = patientRecordID
        let normalizedTaskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(taskTypeKeys)
        self.taskTypeKeys = normalizedTaskTypeKeys
        self.primaryTaskTypeKey = LabWorkLog.normalizedTaskTypeKey(primaryTaskTypeKey) ?? normalizedTaskTypeKeys.first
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

    func updateStatus(_ newStatus: LabWorkStatus, actorName: String?, timestamp: Date = .now) {
        let trimmedActorName = LabWorkLog.trimmedValue(actorName)
        status = newStatus
        updatedAt = timestamp

        switch newStatus {
        case .inProgress:
            startedAt = startedAt ?? timestamp
        case .completed:
            startedAt = startedAt ?? timestamp
            completedAt = timestamp
            completedByTech = trimmedActorName ?? completedByTech
        case .cancelled:
            completedAt = completedAt ?? timestamp
        case .received, .sentOut, .onHold:
            break
        }
    }

    func setTaskTypes(_ values: [String]) {
        taskTypeKeys = LabWorkLog.normalizedTaskTypeKeys(values)
        primaryTaskTypeKey = taskTypeKeys.first
        updatedAt = .now
    }

    func setTaskTypes(_ values: [LabWorkTaskType]) {
        setTaskTypes(values.map(\.rawValue))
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
}
