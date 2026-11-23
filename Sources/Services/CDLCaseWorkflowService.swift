import Foundation

enum CDLReceiveDisposition: String, CaseIterable, Identifiable {
    case completed
    case returned

    var id: String { rawValue }

    var pickerLabel: String {
        switch self {
        case .completed:
            return "Complete"
        case .returned:
            return "Returned"
        }
    }

    var buttonLabel: String {
        switch self {
        case .completed:
            return "Receive + close"
        case .returned:
            return "Receive + keep open"
        }
    }

    var caseStatus: String {
        switch self {
        case .completed:
            return "completed"
        case .returned:
            return "rework"
        }
    }

    var notePrefix: String {
        switch self {
        case .completed:
            return "[Received update]"
        case .returned:
            return "[Lab return]"
        }
    }

    var requiresNote: Bool {
        self == .returned
    }

    var successMessage: String {
        switch self {
        case .completed:
            return "Case received and closed. Continue scanning or tap Finish Receiving."
        case .returned:
            return "Case received and kept open for follow-up. Continue scanning or tap Finish Receiving."
        }
    }

    var auditSummary: String {
        switch self {
        case .completed:
            return "Marked as received from CDL and closed"
        case .returned:
            return "Marked as received from CDL and kept open for follow-up"
        }
    }
}

enum CDLCaseWorkflowService {
    static func isAwaitingCDLReturn(_ row: CDLCaseLog) -> Bool {
        let status = normalizedStatus(row.status)
        guard status != "completed" else { return false }
        return row.receivedFromCdlAt == nil
    }

    static func applyReceive(
        to row: CDLCaseLog,
        disposition: CDLReceiveDisposition,
        receivedAt: Date,
        note: String?
    ) {
        row.direction = "Incoming"
        row.status = disposition.caseStatus
        row.receivedFromCdlAt = receivedAt
        row.completedAt = disposition == .completed ? receivedAt : nil
        appendNote(note, to: row, prefix: disposition.notePrefix)
        _ = normalizeOperationalState(on: row)
    }

    @discardableResult
    static func normalizeOperationalState(on row: CDLCaseLog) -> Bool {
        var changed = false
        let normalizedDirection = normalizedDirection(row.direction)
        let currentStatus = normalizedStatus(row.status)

        if row.nextWalkoverDate != nil,
           normalizedDirection == "incoming" || row.sentToCdlAt != nil || row.receivedFromCdlAt != nil || row.handoffDeliveredAt != nil {
            row.nextWalkoverDate = nil
            changed = true
        }

        if normalizedDirection == "outgoing",
           row.sentToCdlAt != nil,
           currentStatus == "intake" {
            row.status = "at-CDL"
            changed = true
        }

        return changed
    }

    static func suggestedStatusAfterDirectionChange(currentStatus: String, newDirection: String) -> String? {
        let normalizedDirection = newDirection.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let currentNormalizedStatus = normalizedStatus(currentStatus)

        if normalizedDirection == "incoming", currentNormalizedStatus == "at-cdl" {
            return "rework"
        }

        if normalizedDirection == "outgoing", (currentNormalizedStatus == "completed" || currentNormalizedStatus == "rework") {
            return "at-CDL"
        }

        return nil
    }

    static func recordPersistedStatusChange(
        from previousStatus: String,
        to currentStatus: String,
        workflowRunId: UUID = UUID(),
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let previous = normalizedStatus(previousStatus)
        let current = normalizedStatus(currentStatus)
        guard !previous.isEmpty, !current.isEmpty, previous != current else { return }
        ImprovementInstrumentationService.recordCaseStatusChange(
            isRework: current == "rework",
            workflowRunId: workflowRunId,
            recorder: recorder
        )
    }

    static func notePreview(for row: CDLCaseLog, limit: Int = 90) -> String? {
        let trimmed = trimmed(row.notes)
        guard !trimmed.isEmpty else { return nil }
        guard trimmed.count > limit else { return trimmed }
        return String(trimmed.prefix(limit)) + "..."
    }

    private static func appendNote(_ value: String?, to row: CDLCaseLog, prefix: String) {
        let trimmedNote = trimmed(value)
        guard !trimmedNote.isEmpty else { return }

        let entry = "\(prefix) \(trimmedNote)"
        let current = trimmed(row.notes)
        if current.isEmpty {
            row.notes = entry
        } else {
            row.notes = "\(current)\n\n\(entry)"
        }
    }

    private static func normalizedStatus(_ value: String) -> String {
        value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    private static func normalizedDirection(_ value: String) -> String {
        value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    private static func trimmed(_ value: String?) -> String {
        (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
