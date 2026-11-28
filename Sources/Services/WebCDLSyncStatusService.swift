import Foundation

enum WebCDLSyncCaseStatusKind: String, Equatable {
    case notTracked
    case notEligible
    case synced
    case pendingUpload
    case waitingRetry
    case conflict
    case rejected
    case webUpdatePending
    case unknown
}

struct WebCDLSyncCaseStatus: Equatable {
    var kind: WebCDLSyncCaseStatusKind
    var title: String
    var detail: String
    var serverSyncVersion: Int?
    var lastSyncedAt: Date?
    var lastAttemptedAt: Date?
    var nextRetryAfter: Date?
    var pendingOperation: WebCDLSyncOperation?
    var needsReview: Bool

    var hasPendingLocalChange: Bool {
        pendingOperation != nil && (kind == .pendingUpload || kind == .waitingRetry || kind == .conflict || kind == .rejected)
    }
}

enum WebCDLSyncStatusService {
    /// The stored bytes behind `loadState`, so a view can skip decoding when
    /// nothing changed.
    static func storedStateData(
        settings: WebCDLSyncConnectionSettings = .shared,
        defaults: UserDefaults = .standard
    ) -> Data? {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return nil }
        return defaults.data(forKey: WebCDLSyncStateStore.storageKey(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        ))
    }

    static func loadState(
        settings: WebCDLSyncConnectionSettings = .shared,
        defaults: UserDefaults = .standard
    ) -> WebCDLSyncState {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return .empty }
        return WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        ).load()
    }

    static func status(
        for row: CDLCaseLog,
        state: WebCDLSyncState,
        now: Date = Date()
    ) -> WebCDLSyncCaseStatus {
        let key = key(for: row.id)
        let entry = state.changeLedger[key]
        let pendingItem = state.pendingItems.first { item in
            item.stableId?.uuidString.lowercased() == key
        }
        let serverSyncVersion = state.perCaseServerSyncVersion[key] ?? entry?.lastKnownServerSyncVersion
        let lastSyncedAt = state.perCaseLastSyncedAt[key] ?? state.lastSuccessfulSyncAt

        if let entry, pendingItem?.reason != "server_restored" {
            switch entry.conflictState {
            case .conflicted:
                return makeStatus(
                    .conflict,
                    title: "Needs review",
                    detail: "Local and web changes conflict.",
                    entry: entry,
                    serverSyncVersion: serverSyncVersion,
                    lastSyncedAt: lastSyncedAt
                )
            case .rejected:
                return makeStatus(
                    .rejected,
                    title: "Rejected",
                    detail: "The last upload needs review before retrying.",
                    entry: entry,
                    serverSyncVersion: serverSyncVersion,
                    lastSyncedAt: lastSyncedAt
                )
            case .none:
                break
            }

            if !WebCDLSyncCanonicalCaseValues.caseIsSyncable(row) {
                return notEligibleStatus(
                    for: row,
                    entry: entry,
                    serverSyncVersion: serverSyncVersion,
                    lastSyncedAt: lastSyncedAt
                )
            }

            if entry.pendingOperation != nil {
                if entry.lastRetryCategory?.isRetriable == true,
                   let nextRetryAfter = entry.nextRetryAfter,
                   nextRetryAfter > now {
                    return makeStatus(
                        .waitingRetry,
                        title: "Waiting to retry",
                        detail: "Upload retry is scheduled.",
                        entry: entry,
                        serverSyncVersion: serverSyncVersion,
                        lastSyncedAt: lastSyncedAt
                    )
                }
                return makeStatus(
                    .pendingUpload,
                    title: "Pending upload",
                    detail: entry.pendingOperation == .archive
                        ? "Archive is waiting to upload."
                        : "Local edits are waiting to upload.",
                    entry: entry,
                    serverSyncVersion: serverSyncVersion,
                    lastSyncedAt: lastSyncedAt
                )
            }
        }

        if let pendingItem {
            let isConflict = pendingItem.reason == "server_restored" ||
                pendingItem.reason.localizedCaseInsensitiveContains("conflict")
            let kind: WebCDLSyncCaseStatusKind = isConflict ? .conflict : .webUpdatePending
            return WebCDLSyncCaseStatus(
                kind: kind,
                title: kind == .conflict ? "Needs review" : "Web update pending",
                detail: kind == .conflict
                    ? "A web update needs conflict review."
                    : "A web update is waiting for local review.",
                serverSyncVersion: pendingItem.serverSyncVersion ?? serverSyncVersion,
                lastSyncedAt: lastSyncedAt,
                lastAttemptedAt: entry?.lastAttemptedAt,
                nextRetryAfter: entry?.nextRetryAfter,
                pendingOperation: pendingItem.operation,
                needsReview: true
            )
        }

        if !WebCDLSyncCanonicalCaseValues.caseIsSyncable(row) {
            return notEligibleStatus(
                for: row,
                entry: entry,
                serverSyncVersion: serverSyncVersion,
                lastSyncedAt: lastSyncedAt
            )
        }

        if serverSyncVersion != nil {
            return WebCDLSyncCaseStatus(
                kind: .synced,
                title: "Synced",
                detail: "This case has a known web sync version.",
                serverSyncVersion: serverSyncVersion,
                lastSyncedAt: lastSyncedAt,
                lastAttemptedAt: entry?.lastAttemptedAt,
                nextRetryAfter: entry?.nextRetryAfter,
                pendingOperation: nil,
                needsReview: false
            )
        }

        if entry == nil {
            return WebCDLSyncCaseStatus(
                kind: .notTracked,
                title: "Not synced yet",
                detail: "This case has not been tracked by web sync.",
                serverSyncVersion: nil,
                lastSyncedAt: nil,
                lastAttemptedAt: nil,
                nextRetryAfter: nil,
                pendingOperation: nil,
                needsReview: false
            )
        }

        return WebCDLSyncCaseStatus(
            kind: .unknown,
            title: "Unknown",
            detail: "Sync state could not be classified safely.",
            serverSyncVersion: serverSyncVersion,
            lastSyncedAt: lastSyncedAt,
            lastAttemptedAt: entry?.lastAttemptedAt,
            nextRetryAfter: entry?.nextRetryAfter,
            pendingOperation: entry?.pendingOperation,
            needsReview: false
        )
    }

    private static func notEligibleStatus(
        for row: CDLCaseLog,
        entry: WebCDLSyncChangeLedgerEntry?,
        serverSyncVersion: Int?,
        lastSyncedAt: Date?
    ) -> WebCDLSyncCaseStatus {
        let issues = WebCDLSyncCanonicalCaseValues.syncEligibilityIssues(for: row)
        let fields = issues.isEmpty ? "required fields" : issues.joined(separator: ", ")
        return WebCDLSyncCaseStatus(
            kind: .notEligible,
            title: "Not eligible for web sync",
            detail: "Fix \(fields) before this case can upload.",
            serverSyncVersion: serverSyncVersion,
            lastSyncedAt: lastSyncedAt,
            lastAttemptedAt: entry?.lastAttemptedAt,
            nextRetryAfter: entry?.nextRetryAfter,
            pendingOperation: nil,
            needsReview: true
        )
    }

    private static func makeStatus(
        _ kind: WebCDLSyncCaseStatusKind,
        title: String,
        detail: String,
        entry: WebCDLSyncChangeLedgerEntry,
        serverSyncVersion: Int?,
        lastSyncedAt: Date?
    ) -> WebCDLSyncCaseStatus {
        WebCDLSyncCaseStatus(
            kind: kind,
            title: title,
            detail: detail,
            serverSyncVersion: serverSyncVersion,
            lastSyncedAt: lastSyncedAt,
            lastAttemptedAt: entry.lastAttemptedAt,
            nextRetryAfter: entry.nextRetryAfter,
            pendingOperation: entry.pendingOperation,
            needsReview: kind == .conflict || kind == .rejected
        )
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }
}
