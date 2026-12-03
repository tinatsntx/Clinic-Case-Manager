import Foundation

struct CDLPartialReturnComponent: Identifiable, Equatable {
    let key: String
    let label: String

    var id: String { key }
}

struct CDLPartialReturnRecord: Codable, Equatable {
    let componentKey: String
    let receivedAt: Date

    var componentLabel: String {
        CDLCaseComponentService.componentLabel(for: componentKey)
    }
}

struct CDLCaseReceiveActivity {
    let isReceivedToday: Bool
    let sortDate: Date
}

enum CDLCaseComponentService {
    static let partialReturnStatus = "partial-return"

    private static let upperDentureKey = "upper-denture"
    private static let lowerPartialRPDKey = "lower-partial-rpd"

    private static let comboComponents = [
        CDLPartialReturnComponent(key: upperDentureKey, label: "Upper denture"),
        CDLPartialReturnComponent(key: lowerPartialRPDKey, label: "Lower partial/RPD")
    ]

    static func isComboCase(_ row: CDLCaseLog) -> Bool {
        CDLTurnaroundPolicyService.turnaroundCaseType(for: row) == CDLCaseClassificationService.dentureRPDComboCaseType
    }

    static func expectedComponents(for row: CDLCaseLog) -> [CDLPartialReturnComponent] {
        isComboCase(row) ? comboComponents : []
    }

    static func partialReturnRecords(for row: CDLCaseLog) -> [CDLPartialReturnRecord] {
        (row.cdlPartialReturnRecords ?? [])
            .compactMap { record(fromStoredValue: $0) }
            .sorted { $0.receivedAt < $1.receivedAt }
    }

    /// Build once per list row; sorting must not repeatedly decode stored JSON.
    static func receiveActivity(
        for row: CDLCaseLog,
        asOf referenceDate: Date,
        calendar: Calendar = .current
    ) -> CDLCaseReceiveActivity {
        if let receivedAt = row.receivedFromCdlAt,
           calendar.isDate(receivedAt, inSameDayAs: referenceDate) {
            return CDLCaseReceiveActivity(isReceivedToday: true, sortDate: receivedAt)
        }
        let records = partialReturnRecords(for: row)
        return CDLCaseReceiveActivity(
            isReceivedToday: records.contains { calendar.isDate($0.receivedAt, inSameDayAs: referenceDate) },
            // A full return keeps precedence over partial component dates.
            sortDate: row.receivedFromCdlAt ?? records.last?.receivedAt ?? row.updatedAt
        )
    }

    static func outstandingComponents(for row: CDLCaseLog) -> [CDLPartialReturnComponent] {
        let received = Set(partialReturnRecords(for: row).map(\.componentKey))
        return expectedComponents(for: row).filter { !received.contains($0.key) }
    }

    static func hasPartialReturn(_ row: CDLCaseLog) -> Bool {
        !partialReturnRecords(for: row).isEmpty && row.receivedFromCdlAt == nil
    }

    static func componentLabel(for key: String) -> String {
        comboComponents.first { $0.key == key }?.label ?? key
    }

    static func partialReturnSummary(for row: CDLCaseLog) -> String? {
        let returned = partialReturnRecords(for: row)
        guard !returned.isEmpty else { return nil }

        let returnedText = returned
            .map { "\($0.componentLabel) received" }
            .joined(separator: "; ")
        let outstanding = outstandingComponents(for: row)
            .map(\.label)
            .joined(separator: ", ")

        if outstanding.isEmpty {
            return returnedText
        }
        return "\(returnedText); \(outstanding) outstanding"
    }

    static func outstandingSummary(for row: CDLCaseLog) -> String? {
        let outstanding = outstandingComponents(for: row).map(\.label)
        guard !outstanding.isEmpty else { return nil }
        return "Waiting on \(outstanding.joined(separator: ", "))"
    }

    @discardableResult
    static func recordPartialReturn(
        componentKey: String,
        on row: CDLCaseLog,
        receivedAt: Date,
        note: String?
    ) -> Bool {
        guard CDLCaseWorkflowService.isAwaitingCDLReturn(row),
              outstandingComponents(for: row).contains(where: { $0.key == componentKey }) else {
            return false
        }

        var records = partialReturnRecords(for: row)
        records.append(
            CDLPartialReturnRecord(
                componentKey: componentKey,
                receivedAt: receivedAt
            )
        )
        records.sort { $0.receivedAt < $1.receivedAt }
        row.cdlPartialReturnRecords = records.compactMap { storedValue(for: $0) }

        var noteLine: String
        if outstandingComponents(for: row).isEmpty {
            row.direction = "Incoming"
            row.status = "completed"
            row.receivedFromCdlAt = receivedAt
            row.completedAt = receivedAt
            noteLine = "[Component received] \(componentLabel(for: componentKey)) received. All combo components are now back from CDL."
        } else {
            row.direction = "Outgoing"
            row.status = partialReturnStatus
            row.receivedFromCdlAt = nil
            row.completedAt = nil
            noteLine = "[Component received] \(componentLabel(for: componentKey)) received; keep case pin open."
            if let outstanding = outstandingSummary(for: row) {
                noteLine += " \(outstanding)."
            }
        }

        if let note, !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            noteLine += " \(note)"
        }
        appendNote(noteLine, to: row)
        _ = CDLCaseWorkflowService.normalizeOperationalState(on: row)
        return true
    }

    private static let codingLock = NSLock()
    private static let iso8601Decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }()
    private static let iso8601Encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()

    private static func record(fromStoredValue value: String) -> CDLPartialReturnRecord? {
        guard let data = value.data(using: .utf8) else { return nil }
        codingLock.lock()
        defer { codingLock.unlock() }
        return try? iso8601Decoder.decode(CDLPartialReturnRecord.self, from: data)
    }

    private static func storedValue(for record: CDLPartialReturnRecord) -> String? {
        codingLock.lock()
        defer { codingLock.unlock() }
        guard let data = try? iso8601Encoder.encode(record) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func appendNote(_ entry: String, to row: CDLCaseLog) {
        guard !entry.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        let current = row.notes ?? ""
        if current.isEmpty {
            row.notes = entry
        } else {
            row.notes = "\(current)\n\n\(entry)"
        }
    }
}
