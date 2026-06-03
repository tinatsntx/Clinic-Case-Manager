import Foundation

extension Notification.Name {
    static let webCDLSyncLocalChangeRecorded = Notification.Name("WebCDLSyncLocalChangeRecorded")
    static let webCDLSyncReadinessChanged = Notification.Name("WebCDLSyncReadinessChanged")
    static let webCDLSyncForegroundAutoSyncEnabled = Notification.Name("WebCDLSyncForegroundAutoSyncEnabled")
    static let webCDLSyncForegroundAutoSyncDisabled = Notification.Name("WebCDLSyncForegroundAutoSyncDisabled")
    static let webCDLSyncBackgroundPullRefreshEnabled = Notification.Name("WebCDLSyncBackgroundPullRefreshEnabled")
    static let webCDLSyncBackgroundPullRefreshDisabled = Notification.Name("WebCDLSyncBackgroundPullRefreshDisabled")
    static let webCDLSyncBackgroundUploadRetryEnabled = Notification.Name("WebCDLSyncBackgroundUploadRetryEnabled")
    static let webCDLSyncBackgroundUploadRetryDisabled = Notification.Name("WebCDLSyncBackgroundUploadRetryDisabled")
}

enum WebCDLSyncChangeTracker {
    enum RecordResult: Equatable {
        case recorded(WebCDLSyncOperation)
        case skippedMissingScope
        case skippedPendingReview
        case skippedUntrackedArchive
        case failed
    }

    typealias StateStoreFactory = (String, String) -> WebCDLSyncStateStore

    static let notificationOperationKey = "operation"

    @MainActor
    @discardableResult
    static func recordUpsert(
        row: CDLCaseLog,
        settings: WebCDLSyncConnectionSettings = WebCDLSyncConnectionSettings(),
        notificationCenter: NotificationCenter = .default,
        stateStoreFactory: StateStoreFactory = { backendIdentifier, accountIdentifier in
            WebCDLSyncStateStore(
                backendIdentifier: backendIdentifier,
                accountIdentifier: accountIdentifier
            )
        }
    ) -> RecordResult {
        let operation = WebCDLSyncOperation.upsert
        defer {
            postLocalChange(operation: operation, notificationCenter: notificationCenter)
        }

        guard let scope = syncScope(settings: settings) else {
            return .skippedMissingScope
        }

        let store = stateStoreFactory(scope.backendIdentifier, scope.accountIdentifier)
        var state = store.load()
        let stableId = key(for: row.id)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: row.id)
        entry.lastKnownLocalUpdatedAt = row.updatedAt
        entry.lastKnownServerSyncVersion = state.perCaseServerSyncVersion[stableId]

        if entry.conflictState == .conflicted || entry.conflictState == .rejected {
            state.changeLedger[stableId] = entry
            return save(state, to: store) ? .skippedPendingReview : .failed
        }

        entry.dirtySince = entry.dirtySince ?? row.updatedAt
        entry.pendingOperation = operation
        entry.lastErrorReason = nil
        entry.conflictState = .none
        entry.retryCount = 0
        entry.nextRetryAfter = nil
        entry.lastRetryReason = nil
        entry.lastRetryCategory = nil
        state.changeLedger[stableId] = entry

        return save(state, to: store) ? .recorded(operation) : .failed
    }

    @MainActor
    @discardableResult
    static func recordArchive(
        stableId: UUID,
        settings: WebCDLSyncConnectionSettings = WebCDLSyncConnectionSettings(),
        notificationCenter: NotificationCenter = .default,
        stateStoreFactory: StateStoreFactory = { backendIdentifier, accountIdentifier in
            WebCDLSyncStateStore(
                backendIdentifier: backendIdentifier,
                accountIdentifier: accountIdentifier
            )
        },
        now: () -> Date = Date.init
    ) -> RecordResult {
        let operation = WebCDLSyncOperation.archive
        defer {
            postLocalChange(operation: operation, notificationCenter: notificationCenter)
        }

        guard let scope = syncScope(settings: settings) else {
            return .skippedMissingScope
        }

        let store = stateStoreFactory(scope.backendIdentifier, scope.accountIdentifier)
        var state = store.load()
        let stableIdKey = key(for: stableId)
        guard let serverSyncVersion = state.perCaseServerSyncVersion[stableIdKey] else {
            return .skippedUntrackedArchive
        }

        var entry = state.changeLedger[stableIdKey] ?? WebCDLSyncChangeLedgerEntry(stableId: stableId)
        if entry.conflictState == .conflicted || entry.conflictState == .rejected {
            state.changeLedger[stableIdKey] = entry
            return save(state, to: store) ? .skippedPendingReview : .failed
        }

        entry.dirtySince = entry.dirtySince ?? now()
        entry.lastKnownLocalUpdatedAt = nil
        entry.lastKnownServerSyncVersion = serverSyncVersion
        entry.pendingOperation = operation
        entry.lastErrorReason = nil
        entry.conflictState = .none
        entry.retryCount = 0
        entry.nextRetryAfter = nil
        entry.lastRetryReason = nil
        entry.lastRetryCategory = nil
        state.changeLedger[stableIdKey] = entry

        return save(state, to: store) ? .recorded(operation) : .failed
    }

    private static func postLocalChange(
        operation: WebCDLSyncOperation,
        notificationCenter: NotificationCenter
    ) {
        notificationCenter.post(
            name: .webCDLSyncLocalChangeRecorded,
            object: nil,
            userInfo: [notificationOperationKey: operation.rawValue]
        )
    }

    private static func syncScope(settings: WebCDLSyncConnectionSettings) -> SyncScope? {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return nil }
        return SyncScope(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        )
    }

    private static func save(_ state: WebCDLSyncState, to store: WebCDLSyncStateStore) -> Bool {
        do {
            try store.save(state)
            return true
        } catch {
            return false
        }
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }

    private struct SyncScope {
        var backendIdentifier: String
        var accountIdentifier: String
    }
}
