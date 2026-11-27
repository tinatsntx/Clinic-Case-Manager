import Foundation

enum WebCDLSyncRetryCategory: String, Codable, Equatable {
    case networkUnavailable = "network_unavailable"
    case serverUnavailable = "server_unavailable"
    case rateLimited = "rate_limited"
    case authTemporarilyUnavailable = "auth_temporarily_unavailable"
    case payloadTooLarge = "payload_too_large"
    case unknownTransient = "unknown_transient"
    case conflict
    case validationRejected = "validation_rejected"
    case insufficientRole = "insufficient_role"
    case targetUnapproved = "target_unapproved"
    case syncDisabled = "sync_disabled"

    var isRetriable: Bool {
        switch self {
        case .networkUnavailable, .serverUnavailable, .rateLimited, .authTemporarilyUnavailable, .unknownTransient:
            return true
        case .payloadTooLarge, .conflict, .validationRejected, .insufficientRole, .targetUnapproved, .syncDisabled:
            return false
        }
    }

    var userMessage: String {
        switch self {
        case .networkUnavailable:
            return "Waiting for network."
        case .serverUnavailable:
            return "The server is temporarily unavailable."
        case .rateLimited:
            return "The server is busy. Retry is waiting."
        case .authTemporarilyUnavailable:
            return "Sign-in needs to refresh before retrying."
        case .payloadTooLarge:
            return "The sync payload is too large for automatic retry."
        case .unknownTransient:
            return "Sync failed temporarily and will retry."
        case .conflict:
            return "This case needs conflict review before retrying."
        case .validationRejected:
            return "The server rejected this change. Review is required."
        case .insufficientRole:
            return "This account does not have permission to retry this change."
        case .targetUnapproved:
            return "Approve this sync target before retrying."
        case .syncDisabled:
            return "Sync is disabled on the backend."
        }
    }
}

struct WebCDLSyncRetryPolicy: Equatable {
    var firstDelay: TimeInterval
    var secondDelay: TimeInterval
    var thirdDelay: TimeInterval
    var maximumDelay: TimeInterval

    static let `default` = WebCDLSyncRetryPolicy(
        firstDelay: 15,
        secondDelay: 30,
        thirdDelay: 60,
        maximumDelay: 5 * 60
    )

    func retryDelay(afterFailureCount failureCount: Int) -> TimeInterval {
        switch max(failureCount, 1) {
        case 1:
            return min(firstDelay, maximumDelay)
        case 2:
            return min(secondDelay, maximumDelay)
        case 3:
            return min(thirdDelay, maximumDelay)
        default:
            let doubled = thirdDelay * pow(2, Double(max(failureCount - 3, 0)))
            return min(doubled, maximumDelay)
        }
    }

    func category(for error: Error) -> WebCDLSyncRetryCategory {
        if let error = error as? WebCDLSyncError {
            return category(for: error)
        }
        if let error = error as? WebCDLSyncManualActionError {
            return category(for: error)
        }
        if let error = error as? WebCDLSyncConnectionError {
            return category(for: error)
        }
        if let error = error as? WebCDLSyncOIDCDeviceCodeAuthError {
            return category(for: error)
        }
        if let error = error as? URLError {
            return category(for: error)
        }
        return .unknownTransient
    }

    func safeReason(for error: Error) -> String {
        category(for: error).rawValue
    }

    private func category(for error: WebCDLSyncError) -> WebCDLSyncRetryCategory {
        switch error {
        case .invalidBackendURL:
            return .targetUnapproved
        case .missingAuthToken, .unauthorized:
            return .authTemporarilyUnavailable
        case .insufficientRole:
            return .insufficientRole
        case .syncDisabled:
            return .syncDisabled
        case .conflict, .cursorReset:
            return .conflict
        case .payloadTooLarge:
            return .payloadTooLarge
        case .rateLimited:
            return .rateLimited
        case .serverUnavailable:
            return .serverUnavailable
        case .invalidResponse:
            return .unknownTransient
        case .networkUnavailable:
            return .networkUnavailable
        }
    }

    private func category(for error: WebCDLSyncManualActionError) -> WebCDLSyncRetryCategory {
        switch error {
        case .disabled:
            return .syncDisabled
        case .paused, .missingCompleteSnapshotApproval, .requiresManualSyncBaseline:
            return .targetUnapproved
        case .missingAccountIdentifier, .missingAuthToken:
            return .authTemporarilyUnavailable
        }
    }

    private func category(for error: WebCDLSyncConnectionError) -> WebCDLSyncRetryCategory {
        switch error {
        case .invalidBackendURL:
            return .targetUnapproved
        case .missingAccountIdentifier:
            return .authTemporarilyUnavailable
        case .tokenStorageFailed, .backendIdentityVerificationFailed:
            return .authTemporarilyUnavailable
        }
    }

    private func category(for error: WebCDLSyncOIDCDeviceCodeAuthError) -> WebCDLSyncRetryCategory {
        switch error {
        case .invalidProviderConfiguration:
            return .targetUnapproved
        case .invalidResponse, .authorizationPending, .networkUnavailable:
            return .authTemporarilyUnavailable
        case .authorizationDeclined, .authorizationExpired, .missingRefreshToken, .serverRejected, .tokenStorageFailed:
            return .authTemporarilyUnavailable
        case .sessionExpiredRequiresSignIn:
            return .validationRejected
        }
    }

    private func category(for error: URLError) -> WebCDLSyncRetryCategory {
        switch error.code {
        case .notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost:
            return .networkUnavailable
        case .userAuthenticationRequired, .secureConnectionFailed, .clientCertificateRejected:
            return .authTemporarilyUnavailable
        default:
            return .unknownTransient
        }
    }
}

struct WebCDLSyncRetrySnapshot: Codable, Equatable {
    var pendingLocalChanges: Int
    var retriablePending: Int
    var nonRetriablePending: Int
    var dueNow: Int
    var nextRetryAt: Date?
    var lastRetryReason: String?

    static let empty = WebCDLSyncRetrySnapshot(
        pendingLocalChanges: 0,
        retriablePending: 0,
        nonRetriablePending: 0,
        dueNow: 0,
        nextRetryAt: nil,
        lastRetryReason: nil
    )
}

enum WebCDLSyncRetryQueue {
    static func snapshot(
        state: WebCDLSyncState,
        now: Date
    ) -> WebCDLSyncRetrySnapshot {
        var pending = 0
        var retriable = 0
        var nonRetriable = 0
        var dueNow = 0
        var nextRetryAt: Date?
        var latestFailure: (date: Date, reason: String)?

        for entry in state.changeLedger.values {
            guard entry.pendingOperation != nil else { continue }
            pending += 1

            if let attemptedAt = entry.lastAttemptedAt,
               let reason = entry.lastRetryReason ?? entry.lastErrorReason,
               latestFailure == nil || attemptedAt > latestFailure!.date {
                latestFailure = (attemptedAt, reason)
            }

            if isRetriable(entry) {
                retriable += 1
                if let retryDate = entry.nextRetryAfter, retryDate > now {
                    if nextRetryAt == nil || retryDate < nextRetryAt! {
                        nextRetryAt = retryDate
                    }
                } else {
                    dueNow += 1
                }
            } else if isNonRetriable(entry) {
                nonRetriable += 1
            }
        }

        return WebCDLSyncRetrySnapshot(
            pendingLocalChanges: pending,
            retriablePending: retriable,
            nonRetriablePending: nonRetriable,
            dueNow: dueNow,
            nextRetryAt: nextRetryAt,
            lastRetryReason: latestFailure?.reason
        )
    }

    static func hasDueRetry(
        state: WebCDLSyncState,
        now: Date
    ) -> Bool {
        snapshot(state: state, now: now).dueNow > 0
    }

    private static func isRetriable(_ entry: WebCDLSyncChangeLedgerEntry) -> Bool {
        guard entry.conflictState == .none else { return false }
        guard let category = entry.lastRetryCategory else { return false }
        return category.isRetriable
    }

    private static func isNonRetriable(_ entry: WebCDLSyncChangeLedgerEntry) -> Bool {
        guard entry.conflictState == .none else { return true }
        guard let category = entry.lastRetryCategory else { return false }
        return !category.isRetriable
    }
}
