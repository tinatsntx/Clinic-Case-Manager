import Foundation

struct WebCDLSyncState: Codable, Equatable {
    var lastPullCursor: String?
    var lastSuccessfulSyncAt: Date?
    var lastSyncSummary: WebCDLSyncSummary?
    var perCaseServerSyncVersion: [String: Int]
    var perCaseLastSyncedAt: [String: Date]
    var perCaseProjectionFingerprint: [String: String]
    var perCaseLocalOnlyFingerprint: [String: String]
    var changeLedger: [String: WebCDLSyncChangeLedgerEntry]
    var pendingItems: [WebCDLSyncPendingItem]

    static let empty = WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: nil,
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [:],
        perCaseLastSyncedAt: [:],
        perCaseProjectionFingerprint: [:],
        perCaseLocalOnlyFingerprint: [:],
        changeLedger: [:],
        pendingItems: []
    )

    init(
        lastPullCursor: String?,
        lastSuccessfulSyncAt: Date?,
        lastSyncSummary: WebCDLSyncSummary?,
        perCaseServerSyncVersion: [String: Int],
        perCaseLastSyncedAt: [String: Date] = [:],
        perCaseProjectionFingerprint: [String: String] = [:],
        perCaseLocalOnlyFingerprint: [String: String] = [:],
        changeLedger: [String: WebCDLSyncChangeLedgerEntry] = [:],
        pendingItems: [WebCDLSyncPendingItem] = []
    ) {
        self.lastPullCursor = lastPullCursor
        self.lastSuccessfulSyncAt = lastSuccessfulSyncAt
        self.lastSyncSummary = lastSyncSummary
        self.perCaseServerSyncVersion = perCaseServerSyncVersion
        self.perCaseLastSyncedAt = perCaseLastSyncedAt
        self.perCaseProjectionFingerprint = perCaseProjectionFingerprint
        self.perCaseLocalOnlyFingerprint = perCaseLocalOnlyFingerprint
        self.changeLedger = changeLedger
        self.pendingItems = pendingItems
    }

    enum CodingKeys: String, CodingKey {
        case lastPullCursor
        case lastSuccessfulSyncAt
        case lastSyncSummary
        case perCaseServerSyncVersion
        case perCaseLastSyncedAt
        case perCaseProjectionFingerprint
        case perCaseLocalOnlyFingerprint
        case changeLedger
        case pendingItems
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        lastPullCursor = try container.decodeIfPresent(String.self, forKey: .lastPullCursor)
        lastSuccessfulSyncAt = try container.decodeIfPresent(Date.self, forKey: .lastSuccessfulSyncAt)
        lastSyncSummary = try container.decodeIfPresent(WebCDLSyncSummary.self, forKey: .lastSyncSummary)
        perCaseServerSyncVersion = try container.decodeIfPresent(
            [String: Int].self,
            forKey: .perCaseServerSyncVersion
        ) ?? [:]
        perCaseLastSyncedAt = try container.decodeIfPresent(
            [String: Date].self,
            forKey: .perCaseLastSyncedAt
        ) ?? [:]
        perCaseProjectionFingerprint = try container.decodeIfPresent(
            [String: String].self,
            forKey: .perCaseProjectionFingerprint
        ) ?? [:]
        perCaseLocalOnlyFingerprint = try container.decodeIfPresent(
            [String: String].self,
            forKey: .perCaseLocalOnlyFingerprint
        ) ?? [:]
        changeLedger = try container.decodeIfPresent(
            [String: WebCDLSyncChangeLedgerEntry].self,
            forKey: .changeLedger
        ) ?? [:]
        pendingItems = try container.decodeIfPresent(
            [WebCDLSyncPendingItem].self,
            forKey: .pendingItems
        ) ?? []
    }
}

final class WebCDLSyncStateStore {
    private let defaults: UserDefaults
    private let key: String

    init(
        defaults: UserDefaults = .standard,
        backendIdentifier: String,
        accountIdentifier: String
    ) {
        self.defaults = defaults
        self.key = Self.storageKey(
            backendIdentifier: backendIdentifier,
            accountIdentifier: accountIdentifier
        )
    }

    init(
        defaults: UserDefaults = .standard,
        key: String
    ) {
        self.defaults = defaults
        self.key = key
    }

    func load() -> WebCDLSyncState {
        guard let data = defaults.data(forKey: key),
              let state = try? WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncState.self, from: data) else {
            return .empty
        }
        return state
    }

    func save(_ state: WebCDLSyncState) throws {
        let data = try WebCDLSyncCoding.makeEncoder().encode(state)
        defaults.set(data, forKey: key)
    }

    func clear() {
        defaults.removeObject(forKey: key)
    }

    static func storageKey(backendIdentifier: String, accountIdentifier: String) -> String {
        "WebCDLSyncState.v1.\(hexComponent(backendIdentifier)).\(hexComponent(accountIdentifier))"
    }

    private static func hexComponent(_ value: String) -> String {
        let bytes = Array(value.trimmingCharacters(in: .whitespacesAndNewlines).utf8)
        guard !bytes.isEmpty else { return "00" }
        return bytes.map { byte in
            String(format: "%02x", byte)
        }.joined()
    }
}

enum WebCDLSyncProjection {
    static func fingerprint(for record: WebCDLCaseSyncEnvelope.Record) -> String {
        let data = (try? WebCDLSyncCoding.makeEncoder().encode(record)) ?? Data()
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in data {
            hash ^= UInt64(byte)
            hash &*= 0x0000_0100_0000_01b3
        }
        return String(format: "%016llx", hash)
    }
}

enum WebCDLSyncLocalOnlyProjection {
    private struct Record: Codable {
        var notes: String?
        var label: String?
        var rxInstructionsRaw: String?
        var chartingNotesRaw: String?
        var attachments: [String]?
        var handoffBatchCode: String?
        var handoffDeliveredAt: Date?
        var handoffDeliveredTo: String?
        var handoffBoxCount: Int?
        var handoffNote: String?
        var handoffProofAttachments: [String]?
        var cdlLastStatusRequestSentAt: Date?
        var cdlFollowUpResponseSummary: String?
        var cdlPromisedReturnDate: Date?
        var cdlFollowUpAfterDate: Date?
        var cdlFollowUpRecordedAt: Date?

        init(row: CDLCaseLog) {
            notes = row.notes
            label = row.label
            rxInstructionsRaw = row.rxInstructionsRaw
            chartingNotesRaw = row.chartingNotesRaw
            attachments = row.attachments
            handoffBatchCode = row.handoffBatchCode
            handoffDeliveredAt = row.handoffDeliveredAt
            handoffDeliveredTo = row.handoffDeliveredTo
            handoffBoxCount = row.handoffBoxCount
            handoffNote = row.handoffNote
            handoffProofAttachments = row.handoffProofAttachments
            cdlLastStatusRequestSentAt = row.cdlLastStatusRequestSentAt
            cdlFollowUpResponseSummary = row.cdlFollowUpResponseSummary
            cdlPromisedReturnDate = row.cdlPromisedReturnDate
            cdlFollowUpAfterDate = row.cdlFollowUpAfterDate
            cdlFollowUpRecordedAt = row.cdlFollowUpRecordedAt
        }

        var hasValues: Bool {
            hasText(notes) ||
                hasText(label) ||
                hasText(rxInstructionsRaw) ||
                hasText(chartingNotesRaw) ||
                !(attachments ?? []).isEmpty ||
                hasText(handoffBatchCode) ||
                handoffDeliveredAt != nil ||
                hasText(handoffDeliveredTo) ||
                handoffBoxCount != nil ||
                hasText(handoffNote) ||
                !(handoffProofAttachments ?? []).isEmpty ||
                cdlLastStatusRequestSentAt != nil ||
                hasText(cdlFollowUpResponseSummary) ||
                cdlPromisedReturnDate != nil ||
                cdlFollowUpAfterDate != nil ||
                cdlFollowUpRecordedAt != nil
        }

        private func hasText(_ value: String?) -> Bool {
            !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    static func fingerprint(for row: CDLCaseLog) -> String {
        let data = (try? WebCDLSyncCoding.makeEncoder().encode(Record(row: row))) ?? Data()
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in data {
            hash ^= UInt64(byte)
            hash &*= 0x0000_0100_0000_01b3
        }
        return String(format: "%016llx", hash)
    }

    static func hasValues(for row: CDLCaseLog) -> Bool {
        Record(row: row).hasValues
    }
}
