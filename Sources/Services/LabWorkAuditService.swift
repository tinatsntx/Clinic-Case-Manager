import Foundation

struct LabWorkAuditEvent: Codable, Identifiable {
    let id: UUID
    let workID: UUID
    let timestamp: Date
    let actor: String
    let action: String
    let details: String

    init(workID: UUID, actor: String, action: String, details: String) {
        self.id = UUID()
        self.workID = workID
        self.timestamp = .now
        self.actor = actor
        self.action = action
        self.details = details
    }
}

struct LabWorkSnapshot {
    let doctorName: String
    let panColorName: String?
    let patientDisplayKey: String
    let taskTypeKeys: [String]
    let primaryTaskTypeKey: String?
    let workUnitCount: Int
    let batchWorkCount: Int
    let completedTaskStepKeys: [String]
    let activeTaskStepKey: String?
    let statusKey: String
    let dueAt: Date?
    let instructionNote: String?
    let linkedCDLCaseNumber: String?
    let cardPhotoRelativePath: String?
    let isArchived: Bool

    init(row: LabWorkLog) {
        doctorName = row.doctorName
        panColorName = row.panColorName
        patientDisplayKey = row.patientDisplayKey
        taskTypeKeys = row.taskTypeKeys
        primaryTaskTypeKey = row.primaryTaskTypeKey
        workUnitCount = row.resolvedWorkUnitCount
        batchWorkCount = row.resolvedBatchWorkCount
        completedTaskStepKeys = row.taskStepTimings.map(\.taskKey)
        activeTaskStepKey = row.activeTaskStepKeyForTiming
        statusKey = row.statusKey
        dueAt = row.dueAt
        instructionNote = row.instructionNote
        linkedCDLCaseNumber = row.linkedCDLCaseNumber
        cardPhotoRelativePath = row.cardPhotoRelativePath
        isArchived = row.isArchived
    }
}

enum LabWorkAuditService {
    private static let queue = DispatchQueue(label: "LabWorkAuditService.queue")

    static func events(for workID: UUID) -> [LabWorkAuditEvent] {
        queue.sync {
            loadEvents()
                .filter { $0.workID == workID }
                .sorted { $0.timestamp > $1.timestamp }
        }
    }

    static func log(action: String, row: LabWorkLog, details: String) {
        log(workID: row.id, action: action, details: details)
    }

    static func log(workID: UUID, action: String, details: String) {
        let trimmedDetails = details.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedDetails.isEmpty else { return }
        queue.sync {
            var items = loadEvents()
            items.append(
                LabWorkAuditEvent(
                    workID: workID,
                    actor: CDLCaseAuditService.actorName,
                    action: action,
                    details: trimmedDetails
                )
            )
            saveEvents(items)
        }
    }

    static func changeSummary(from before: LabWorkSnapshot, to after: LabWorkLog) -> String {
        var changes: [String] = []

        func add(_ field: String, _ old: String, _ new: String) {
            if old != new {
                changes.append("\(field): '\(old)' -> '\(new)'")
            }
        }

        func addDate(_ field: String, _ old: Date?, _ new: Date?) {
            let formatter = CDLCaseLog.isoDayFormatter
            let oldValue = old.map { formatter.string(from: $0) } ?? "-"
            let newValue = new.map { formatter.string(from: $0) } ?? "-"
            if oldValue != newValue {
                changes.append("\(field): \(oldValue) -> \(newValue)")
            }
        }

        add("doctor", before.doctorName, after.doctorName)
        add("panColor", before.panColorName ?? "-", after.panColorName ?? "-")
        add("patient", before.patientDisplayKey, after.patientDisplayKey)
        add("tasks", before.taskTypeKeys.joined(separator: ", "), after.taskTypeKeys.joined(separator: ", "))
        add("primaryTask", before.primaryTaskTypeKey ?? "-", after.primaryTaskTypeKey ?? "-")
        add("workUnits", "\(before.workUnitCount)", "\(after.resolvedWorkUnitCount)")
        add("batchCount", "\(before.batchWorkCount)", "\(after.resolvedBatchWorkCount)")
        add("completedSteps", before.completedTaskStepKeys.joined(separator: ", "), after.taskStepTimings.map(\.taskKey).joined(separator: ", "))
        add("activeStep", before.activeTaskStepKey ?? "-", after.activeTaskStepKeyForTiming ?? "-")
        add("status", before.statusKey, after.statusKey)
        addDate("dueAt", before.dueAt, after.dueAt)
        add("note", summarize(before.instructionNote), summarize(after.instructionNote))
        add("linkedCDLCaseNumber", before.linkedCDLCaseNumber ?? "-", after.linkedCDLCaseNumber ?? "-")
        add("photo", before.cardPhotoRelativePath ?? "-", after.cardPhotoRelativePath ?? "-")
        add("archived", before.isArchived ? "true" : "false", after.isArchived ? "true" : "false")

        return changes.joined(separator: "; ")
    }

    private static func summarize(_ value: String?) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return "-" }
        if trimmed.count <= 30 { return trimmed }
        return String(trimmed.prefix(30)) + "..."
    }

    static func allEvents() -> [LabWorkAuditEvent] {
        queue.sync {
            loadEvents().sorted { $0.timestamp > $1.timestamp }
        }
    }

    private static func eventsURL() -> URL? {
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else {
            return nil
        }
        return docs.appendingPathComponent("lab_work_audit_log.json")
    }

    private static func loadEvents() -> [LabWorkAuditEvent] {
        guard let url = eventsURL(),
              let data = try? Data(contentsOf: url) else {
            return []
        }
        return (try? JSONDecoder().decode([LabWorkAuditEvent].self, from: data)) ?? []
    }

    private static func saveEvents(_ events: [LabWorkAuditEvent]) {
        guard let url = eventsURL(),
              let data = try? JSONEncoder().encode(events) else {
            return
        }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
