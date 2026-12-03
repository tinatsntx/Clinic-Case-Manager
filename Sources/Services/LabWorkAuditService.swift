import Foundation

struct LabWorkAuditEvent: Codable, Identifiable {
    let id: UUID
    let workID: UUID
    @BackupAuditTimestamp private(set) var timestamp: Date
    let actor: String
    let actorID: String?
    let action: String
    let details: String

    init(workID: UUID, actor: String, actorID: String? = nil, action: String, details: String, timestamp: Date = .now) {
        self.id = UUID()
        self.workID = workID
        self._timestamp = BackupAuditTimestamp(wrappedValue: timestamp)
        self.actor = actor
        self.actorID = actorID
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
    private static let encoder = JSONEncoder()
    private static var cachedFileStamp: (path: String, modifiedAt: Date?, fileSize: Int?)?
    private static var cachedEvents: [LabWorkAuditEvent] = []

    static func events(for workID: UUID) -> [LabWorkAuditEvent] {
        queue.sync {
            loadEvents()
                .filter { $0.workID == workID }
                .sorted { $0.timestamp > $1.timestamp }
        }
    }

    static func log(action: String, row: LabWorkLog, details: String, actor: CaseLabAuditActor? = nil) {
        log(workID: row.id, action: action, details: details, actor: actor)
    }

    static func log(
        workID: UUID,
        action: String,
        details: String,
        actor: CaseLabAuditActor? = nil,
        in directory: URL = .documentsDirectory
    ) {
        log(workIDs: [workID], action: action, details: details, actor: actor, in: directory)
    }

    static func log(
        workIDs: Set<UUID>,
        action: String,
        details: String,
        actor: CaseLabAuditActor?,
        in directory: URL = .documentsDirectory
    ) {
        let trimmedDetails = details.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !workIDs.isEmpty, !trimmedDetails.isEmpty,
              let actor = actor ?? WebCDLSyncConnectionSettings.shared.caseAndLabEditor else { return }
        queue.sync {
            guard var items = try? readEvents(in: directory, quarantineUnreadable: true) else { return }
            items += workIDs.map {
                LabWorkAuditEvent(
                    workID: $0, actor: actor.name, actorID: actor.id,
                    action: action, details: trimmedDetails
                )
            }
            try? writeEvents(items, in: directory)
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

    static func backupEvents(in directory: URL) throws -> [LabWorkAuditEvent] {
        try queue.sync {
            try readEvents(in: directory)
        }
    }

    static func hasQuarantinedHistory(in directory: URL) -> Bool {
        AuditHistoryFile.hasQuarantinedHistory(for: eventsURL(in: directory))
    }

    static func mergeBackupEvents(_ events: [LabWorkAuditEvent], in directory: URL) throws {
        guard !events.isEmpty else { return }
        try queue.sync {
            let current = try readEvents(in: directory, quarantineUnreadable: true)
            var knownIDs = Set(current.map(\.id))
            let additions = events.filter { knownIDs.insert($0.id).inserted }
            if !additions.isEmpty {
                try writeEvents(current + additions, in: directory)
            }
        }
    }

    private static func eventsURL(in directory: URL) -> URL {
        directory.appendingPathComponent("lab_work_audit_log.json")
    }

    private static func fileStamp(at url: URL) -> (path: String, modifiedAt: Date?, fileSize: Int?) {
        let standardized = url.standardizedFileURL.path
        let values = try? url.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey])
        return (standardized, values?.contentModificationDate, values?.fileSize)
    }

    private static func readEvents(in directory: URL, quarantineUnreadable: Bool = false) throws -> [LabWorkAuditEvent] {
        let url = eventsURL(in: directory)
        let stamp = fileStamp(at: url)
        if let cachedStamp = cachedFileStamp,
           cachedStamp.path == stamp.path,
           cachedStamp.modifiedAt == stamp.modifiedAt,
           cachedStamp.fileSize == stamp.fileSize,
           stamp.modifiedAt != nil || stamp.fileSize != nil {
            return cachedEvents
        }
        let events = try AuditHistoryFile.read(
            LabWorkAuditEvent.self, at: url, quarantineUnreadable: quarantineUnreadable
        )
        let afterStamp = fileStamp(at: url)
        cachedFileStamp = afterStamp
        cachedEvents = events
        return events
    }

    private static func writeEvents(_ events: [LabWorkAuditEvent], in directory: URL) throws {
        let url = eventsURL(in: directory)
        let data = try encoder.encode(events)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        cachedFileStamp = fileStamp(at: url)
        cachedEvents = events
    }

    private static func loadEvents() -> [LabWorkAuditEvent] {
        (try? readEvents(in: .documentsDirectory)) ?? []
    }

}
