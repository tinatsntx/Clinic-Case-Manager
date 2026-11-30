import Foundation

struct WebCDLSyncState: Codable, Equatable {
    var lastPullCursor: String?
    var feedEpoch: String? = nil
    var rebaselinePending = false
    var rebaselineEpoch: String?
    var rebaselineCursor: String?
    var cursorResetAttempted = false
    var rebaselineUnseenStableIds: Set<String> = []
    var rebaselineReviewStableIds: Set<UUID> = []
    var lastSuccessfulSyncAt: Date?
    var lastSyncSummary: WebCDLSyncSummary?
    var perCaseServerSyncVersion: [String: Int]
    var perCaseLastSyncedAt: [String: Date]
    var perCaseProjectionFingerprint: [String: String]
    var perCaseLocalOnlyFingerprint: [String: String]
    var changeLedger: [String: WebCDLSyncChangeLedgerEntry]
    var pendingItems: [WebCDLSyncPendingItem]
    var pendingArchiveRestores: Set<UUID> = []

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
        case feedEpoch
        case rebaselinePending
        case rebaselineEpoch
        case rebaselineCursor
        case cursorResetAttempted
        case rebaselineUnseenStableIds
        case rebaselineReviewStableIds
        case lastSuccessfulSyncAt
        case lastSyncSummary
        case perCaseServerSyncVersion
        case perCaseLastSyncedAt
        case perCaseProjectionFingerprint
        case perCaseLocalOnlyFingerprint
        case changeLedger
        case pendingItems
        case pendingArchiveRestores
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        lastPullCursor = try container.decodeIfPresent(String.self, forKey: .lastPullCursor)
        feedEpoch = try container.decodeIfPresent(String.self, forKey: .feedEpoch)
        rebaselinePending = try container.decodeIfPresent(Bool.self, forKey: .rebaselinePending) ?? false
        rebaselineEpoch = try container.decodeIfPresent(String.self, forKey: .rebaselineEpoch)
        rebaselineCursor = try container.decodeIfPresent(String.self, forKey: .rebaselineCursor)
        cursorResetAttempted = try container.decodeIfPresent(Bool.self, forKey: .cursorResetAttempted) ?? false
        rebaselineUnseenStableIds = try container.decodeIfPresent(Set<String>.self, forKey: .rebaselineUnseenStableIds) ?? []
        rebaselineReviewStableIds = try container.decodeIfPresent(Set<UUID>.self, forKey: .rebaselineReviewStableIds) ?? []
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
        pendingArchiveRestores = try container.decodeIfPresent(
            Set<UUID>.self,
            forKey: .pendingArchiveRestores
        ) ?? []

        // Move denials saved by older clients out of the review and retry queues.
        let legacyArchiveIds = pendingItems.compactMap { item -> UUID? in
            guard item.operation == .archive, item.reason == "insufficient_role" else { return nil }
            return item.stableId
        } + changeLedger.values.compactMap { entry -> UUID? in
            guard entry.pendingOperation == .archive, entry.conflictState == .rejected,
                  entry.lastErrorReason == "insufficient_role" else { return nil }
            return entry.stableId
        }
        for id in Set(legacyArchiveIds) {
            recordDeniedArchive(id)
        }
    }

    mutating func recordDeniedArchive(_ id: UUID) {
        pendingArchiveRestores.insert(id)
        changeLedger.removeValue(forKey: id.uuidString.lowercased())
        pendingItems.removeAll {
            $0.stableId == id && $0.operation == .archive && $0.reason == "insufficient_role"
        }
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
        if let summary = state.lastSyncSummary,
           summary.status == .synced, !summary.pendingSummary.hasIssues,
           let completedAt = summary.completedAt,
           let startedAt = loadClinicState().initialCasePullStartedAt, completedAt >= startedAt {
            try? updateClinicState { $0.initialCasePullStartedAt = nil }
        }
    }

    // Last-failure status is separate from the sync state and per-case ledger.
    private var supportReferenceKey: String { "\(key).lastFailureSupportReference" }

    func recordSupportReference(_ reference: WebCDLSyncSupportReference?) {
        guard let reference else {
            defaults.removeObject(forKey: supportReferenceKey)
            return
        }
        var values = ["requestId": reference.requestId, "outcome": "failed"]
        values["failureCode"] = reference.failureCode
        defaults.set(values, forKey: supportReferenceKey)
    }

    func supportReference() -> WebCDLSyncSupportReference? {
        // Older builds stored individual request failures before the sync outcome was known.
        guard let values = defaults.dictionary(forKey: supportReferenceKey),
              values["outcome"] as? String == "failed" else { return nil }
        return WebCDLSyncSupportReference(
            requestId: values["requestId"] as? String,
            failureCode: values["failureCode"] as? String
        )
    }

    var deviceRecordStore: WebCDLDeviceRecordSyncStateStore {
        WebCDLDeviceRecordSyncStateStore(defaults: defaults, caseStateKey: key)
    }

    var deviceRecordBackendScope: String {
        let components = key.split(separator: ".")
        guard components.count == 4, components[0] == "WebCDLSyncState", components[1] == "v1" else { return key }
        return String(components[2])
    }

    var clinicScope: String { "\(key).clinic" }
    var clinicGeneration: String? { defaults.string(forKey: "\(clinicScope).generation") }
    var isCurrentClinicScope: Bool {
        defaults !== UserDefaults.standard ||
            (defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey) &&
                clinicScope == Self.currentClinicStore().clinicScope)
    }

    static func currentClinicStore() -> WebCDLSyncStateStore {
        let defaults = UserDefaults.standard
        return WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
                ?? WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey) ?? ""
        )
    }

    var initialSyncNeedsAttention: Bool {
        let clinic = loadClinicState()
        return clinic.initialSettingsPending == true || clinic.initialCasePullStartedAt != nil
    }

    func loadClinicState() -> ClinicSyncState {
        guard let data = defaults.data(forKey: clinicScope),
              let state = try? JSONDecoder().decode(ClinicSyncState.self, from: data) else {
            return ClinicSyncState()
        }
        return state
    }

    func updateClinicState(_ update: (inout ClinicSyncState) -> Void) throws {
        var state = loadClinicState()
        update(&state)
        defaults.set(try JSONEncoder().encode(state), forKey: clinicScope)
        if defaults === UserDefaults.standard { ClinicSettingsCache.shared.reload() }
    }

    func setClinicCursor(_ cursor: String?) {
        let cursorKey = "\(clinicScope).cursor"
        if let cursor {
            defaults.set(cursor, forKey: cursorKey)
        } else {
            defaults.removeObject(forKey: cursorKey)
        }
    }

    func invalidateRestoredDeviceRecordBaselines(restoredIDs: [WebCDLDeviceRecordType: Set<UUID>]) throws {
        let suffix = ".deviceRecords.v1"
        let savedKeys = defaults.dictionaryRepresentation().keys.filter {
            $0.hasPrefix("WebCDLSyncState.v1.") && $0.hasSuffix(suffix)
        }.map { String($0.dropLast(suffix.count)) }
        for accountKey in Set(savedKeys + [key]) {
            let account = WebCDLSyncStateStore(defaults: defaults, key: accountKey)
            let sidecar = account.deviceRecordStore
            var state = try sidecar.load()
            for type in WebCDLDeviceRecordType.allCases {
                for (id, prior) in state.entries(for: type) {
                    var entry = prior
                    // Preserve the last positive base as evidence if the server omits the row.
                    if (entry.serverSyncVersion ?? 0) <= 0, let version = entry.acceptedBaseline?.syncVersion, version > 0 {
                        entry.serverSyncVersion = version
                    }
                    entry.acceptedBaseline = nil
                    entry.wasRestored = true
                    if let stableID = UUID(uuidString: id), restoredIDs[type]?.contains(stableID) == true {
                        entry.localDeletionBaseSyncVersion = nil
                        entry.submission = nil
                        entry.preserveLocalEdit = nil
                        entry.editorConflictFields = nil
                        if entry.needsFullPull == .unconfirmedBatch { entry.needsFullPull = nil }
                    }
                    entry.reviewedServerFingerprint = nil
                    entry.reviewedLocalFingerprint = nil
                    entry.reviewedLocalUpdatedAt = nil
                    state[type, id] = entry
                }
            }
            if state != WebCDLDeviceRecordSyncState() { try sidecar.save(state) }
            account.resetClinicContactProgress()
        }
    }

    private var allAccountKeys: Set<String> {
        let prefix = "WebCDLSyncState.v1."
        let accountKeys = defaults.dictionaryRepresentation().keys.filter {
            $0.hasPrefix(prefix) && $0.split(separator: ".", omittingEmptySubsequences: false).count == 4
        }
        return Set(accountKeys + [key])
    }

    /// True when a saved account ledger expects server cases that the local database should hold,
    /// and no replay from the beginning is already under way.
    func hasCaseLedgerNeedingReplay() -> Bool {
        allAccountKeys.contains { accountKey in
            let state = WebCDLSyncStateStore(defaults: defaults, key: accountKey).load()
            return !state.perCaseServerSyncVersion.isEmpty && !state.rebaselinePending
        }
    }

    func rebaselineCasesAfterStoreRecovery() throws {
        for accountKey in allAccountKeys {
            let account = WebCDLSyncStateStore(defaults: defaults, key: accountKey)
            // An old ledger can turn an absent local row into a clinic archive.
            // Replay from the beginning without old database versions or queued actions.
            var state = WebCDLSyncState.empty
            state.beginRebaseline(epoch: nil)
            try account.save(state)
            account.recordSupportReference(nil)
        }
    }

    func resetClinicContactProgress() {
        defaults.set(UUID().uuidString, forKey: "\(clinicScope).generation")
        guard defaults.object(forKey: clinicScope) != nil ||
            defaults.object(forKey: "\(clinicScope).cursor") != nil else { return }
        setClinicCursor(nil)
        // Record replacement invalidates contact history and any in-flight pages.
        // Keep the previous endpoint authority and clinic settings until refreshed.
        try? updateClinicState {
            $0.contactFeedEnabled = $0.hasContactAuthority
            $0.contacts = nil
            $0.lastAttemptAt = nil
        }
    }

    func clear() {
        defaults.set(UUID().uuidString, forKey: "\(clinicScope).generation")
        deviceRecordStore.clear()
        defaults.removeObject(forKey: clinicScope)
        setClinicCursor(nil)
        if defaults === UserDefaults.standard { ClinicSettingsCache.shared.reload() }
        defaults.removeObject(forKey: key)
        recordSupportReference(nil)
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
        var doctorNumber: String?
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

        init(row: CDLCaseLog) {
            notes = row.notes
            doctorNumber = row.doctorNumber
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
        }

        var hasValues: Bool {
            hasText(notes) ||
                hasText(doctorNumber) ||
                hasText(label) ||
                hasText(rxInstructionsRaw) ||
                hasText(chartingNotesRaw) ||
                !(attachments ?? []).isEmpty ||
                hasText(handoffBatchCode) ||
                handoffDeliveredAt != nil ||
                hasText(handoffDeliveredTo) ||
                handoffBoxCount != nil ||
                hasText(handoffNote) ||
                !(handoffProofAttachments ?? []).isEmpty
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
