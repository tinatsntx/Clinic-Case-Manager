import Foundation

struct CDLCaseAuditEvent: Codable, Identifiable {
    let id: UUID
    let caseID: UUID
    @BackupAuditTimestamp private(set) var timestamp: Date
    let actor: String
    let actorID: String?
    let action: String
    let details: String

    init(caseID: UUID, actor: String, actorID: String? = nil, action: String, details: String, timestamp: Date = .now) {
        self.id = UUID()
        self.caseID = caseID
        self._timestamp = BackupAuditTimestamp(wrappedValue: timestamp)
        self.actor = actor
        self.actorID = actorID
        self.action = action
        self.details = details
    }
}

struct CDLCaseSnapshot {
    let direction: String
    let status: String
    let provider: String
    let patientId: String
    let label: String?
    let docCaseId: String?
    let doctorNumber: String?
    let caseType: String
    let product: String?
    let tooth: String?
    let shade: String?
    let deliveryMode: String?
    let requestedReturnDate: Date?
    let nextWalkoverDate: Date?
    let cdlLastStatusRequestSentAt: Date?
    let cdlFollowUpResponseSummary: String?
    let cdlPromisedReturnDate: Date?
    let cdlFollowUpAfterDate: Date?
    let cdlFollowUpRecordedAt: Date?
    let cdlPartialReturnRecords: [String]?
    let sentToCdlAt: Date?
    let receivedFromCdlAt: Date?
    let handoffBatchCode: String?
    let handoffDeliveredAt: Date?
    let handoffDeliveredTo: String?
    let handoffBoxCount: Int?
    let handoffNote: String?
    let handoffProofPhotoCount: Int
    let notes: String?
    let needsReview: Bool

    init(row: CDLCaseLog) {
        direction = row.direction
        status = row.status
        provider = row.provider
        patientId = row.patientId
        label = row.label
        docCaseId = row.docCaseId
        doctorNumber = row.doctorNumber
        caseType = row.caseType
        product = row.product
        tooth = row.tooth
        shade = row.shade
        deliveryMode = row.deliveryMode
        requestedReturnDate = row.requestedReturnDate
        nextWalkoverDate = row.nextWalkoverDate
        cdlLastStatusRequestSentAt = row.cdlLastStatusRequestSentAt
        cdlFollowUpResponseSummary = row.cdlFollowUpResponseSummary
        cdlPromisedReturnDate = row.cdlPromisedReturnDate
        cdlFollowUpAfterDate = row.cdlFollowUpAfterDate
        cdlFollowUpRecordedAt = row.cdlFollowUpRecordedAt
        cdlPartialReturnRecords = row.cdlPartialReturnRecords
        sentToCdlAt = row.sentToCdlAt
        receivedFromCdlAt = row.receivedFromCdlAt
        handoffBatchCode = row.handoffBatchCode
        handoffDeliveredAt = row.handoffDeliveredAt
        handoffDeliveredTo = row.handoffDeliveredTo
        handoffBoxCount = row.handoffBoxCount
        handoffNote = row.handoffNote
        handoffProofPhotoCount = row.handoffProofAttachments?.count ?? 0
        notes = row.notes
        needsReview = row.needsReview
    }
}

enum CDLCaseAuditService {
    private static let queue = DispatchQueue(label: "CDLCaseAuditService.queue")
    private static let encoder = JSONEncoder()
    private static var cachedFileStamp: (path: String, modifiedAt: Date?, fileSize: Int?)?
    private static var cachedEvents: [CDLCaseAuditEvent] = []
    private static let actorKey = "ClinicCaseManagerActorName"

    static var actorName: String {
        let raw = UserDefaults.standard.string(forKey: actorKey) ?? ""
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Clinic User" : trimmed
    }

    static func setActorName(_ value: String) {
        UserDefaults.standard.set(value.trimmingCharacters(in: .whitespacesAndNewlines), forKey: actorKey)
    }

    static func events(for caseID: UUID) -> [CDLCaseAuditEvent] {
        queue.sync {
            loadEvents()
                .filter { $0.caseID == caseID }
                .sorted { $0.timestamp > $1.timestamp }
        }
    }

    static func log(action: String, row: CDLCaseLog, details: String, actor: CaseLabAuditActor? = nil) {
        log(caseID: row.id, action: action, details: details, actor: actor)
    }

    static func log(
        caseID: UUID,
        action: String,
        details: String,
        actor: CaseLabAuditActor? = nil,
        in directory: URL = .documentsDirectory
    ) {
        log(caseIDs: [caseID], action: action, details: details, actor: actor, in: directory)
    }

    static func log(
        caseIDs: Set<UUID>,
        action: String,
        details: String,
        actor: CaseLabAuditActor?,
        in directory: URL = .documentsDirectory
    ) {
        let trimmedDetails = details.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !caseIDs.isEmpty, !trimmedDetails.isEmpty,
              let actor = actor ?? WebCDLSyncConnectionSettings.shared.caseAndLabEditor else { return }
        queue.sync {
            guard var items = try? readEvents(in: directory, quarantineUnreadable: true) else { return }
            items += caseIDs.map {
                CDLCaseAuditEvent(
                    caseID: $0, actor: actor.name, actorID: actor.id,
                    action: action, details: trimmedDetails
                )
            }
            try? writeEvents(items, in: directory)
        }
    }

    static func changeSummary(from before: CDLCaseSnapshot, to after: CDLCaseLog) -> String {
        var changes: [String] = []
        func add(_ field: String, _ old: String, _ new: String) {
            if old != new {
                changes.append("\(field): '\(old)' -> '\(new)'")
            }
        }
        func addDate(_ field: String, _ old: Date?, _ new: Date?) {
            let a = old.map { CDLCaseLog.isoDayFormatter.string(from: $0) } ?? "-"
            let b = new.map { CDLCaseLog.isoDayFormatter.string(from: $0) } ?? "-"
            if a != b {
                changes.append("\(field): \(a) -> \(b)")
            }
        }

        add("direction", before.direction, after.direction)
        add("status", before.status, after.status)
        add("provider", before.provider, after.provider)
        add("patientId", before.patientId, after.patientId)
        add("label", before.label ?? "-", after.label ?? "-")
        add("docCaseId", before.docCaseId ?? "-", after.docCaseId ?? "-")
        add("doctorNumber", before.doctorNumber ?? "-", after.doctorNumber ?? "-")
        add("caseType", before.caseType, after.caseType)
        add("product", before.product ?? "-", after.product ?? "-")
        add("tooth", before.tooth ?? "-", after.tooth ?? "-")
        add("shade", before.shade ?? "-", after.shade ?? "-")
        add("deliveryMode", before.deliveryMode ?? "-", after.deliveryMode ?? "-")
        addDate("requestedReturn", before.requestedReturnDate, after.requestedReturnDate)
        addDate("nextWalkoverDate", before.nextWalkoverDate, after.nextWalkoverDate)
        addDate("cdlLastStatusRequestSentAt", before.cdlLastStatusRequestSentAt, after.cdlLastStatusRequestSentAt)
        add("cdlFollowUpResponse", summarize(before.cdlFollowUpResponseSummary), summarize(after.cdlFollowUpResponseSummary))
        addDate("cdlPromisedReturnDate", before.cdlPromisedReturnDate, after.cdlPromisedReturnDate)
        addDate("cdlFollowUpAfterDate", before.cdlFollowUpAfterDate, after.cdlFollowUpAfterDate)
        addDate("cdlFollowUpRecordedAt", before.cdlFollowUpRecordedAt, after.cdlFollowUpRecordedAt)
        add(
            "cdlPartialReturns",
            String(before.cdlPartialReturnRecords?.count ?? 0),
            String(after.cdlPartialReturnRecords?.count ?? 0)
        )
        addDate("sentToCdlAt", before.sentToCdlAt, after.sentToCdlAt)
        addDate("receivedFromCdlAt", before.receivedFromCdlAt, after.receivedFromCdlAt)
        add("handoffBatchCode", before.handoffBatchCode ?? "-", after.handoffBatchCode ?? "-")
        addDate("handoffDeliveredAt", before.handoffDeliveredAt, after.handoffDeliveredAt)
        add("handoffDeliveredTo", before.handoffDeliveredTo ?? "-", after.handoffDeliveredTo ?? "-")
        add(
            "handoffBoxCount",
            before.handoffBoxCount.map { String($0) } ?? "-",
            after.handoffBoxCount.map { String($0) } ?? "-"
        )
        add("handoffNote", summarize(before.handoffNote), summarize(after.handoffNote))
        add(
            "handoffProofPhotos",
            String(before.handoffProofPhotoCount),
            String(after.handoffProofAttachments?.count ?? 0)
        )
        add("needsReview", before.needsReview ? "true" : "false", after.needsReview ? "true" : "false")
        add("notes", summarize(before.notes), summarize(after.notes))

        return changes.joined(separator: "; ")
    }

    private static func summarize(_ value: String?) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return "-" }
        if trimmed.count <= 30 { return trimmed }
        return String(trimmed.prefix(30)) + "..."
    }

    static func backupEvents(in directory: URL) throws -> [CDLCaseAuditEvent] {
        try queue.sync {
            try readEvents(in: directory)
        }
    }

    static func hasQuarantinedHistory(in directory: URL) -> Bool {
        AuditHistoryFile.hasQuarantinedHistory(for: eventsURL(in: directory))
    }

    static func mergeBackupEvents(_ events: [CDLCaseAuditEvent], in directory: URL) throws {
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
        directory.appendingPathComponent("cdl_case_audit_log.json")
    }

    private static func fileStamp(at url: URL) -> (path: String, modifiedAt: Date?, fileSize: Int?) {
        let standardized = url.standardizedFileURL.path
        let values = try? url.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey])
        return (standardized, values?.contentModificationDate, values?.fileSize)
    }

    private static func readEvents(in directory: URL, quarantineUnreadable: Bool = false) throws -> [CDLCaseAuditEvent] {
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
            CDLCaseAuditEvent.self, at: url, quarantineUnreadable: quarantineUnreadable
        )
        let afterStamp = fileStamp(at: url)
        cachedFileStamp = afterStamp
        cachedEvents = events
        return events
    }

    private static func writeEvents(_ events: [CDLCaseAuditEvent], in directory: URL) throws {
        let url = eventsURL(in: directory)
        let data = try encoder.encode(events)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        cachedFileStamp = fileStamp(at: url)
        cachedEvents = events
    }

    private static func loadEvents() -> [CDLCaseAuditEvent] {
        (try? readEvents(in: .documentsDirectory)) ?? []
    }

}
