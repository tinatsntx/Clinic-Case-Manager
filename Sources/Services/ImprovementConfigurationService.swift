import Foundation

enum ImprovementConfigurationRefreshOutcome: Equatable, Sendable {
    case applied(version: String)
    case unchanged(version: String)
    case rejected(ImprovementConfigurationRejection)
    case keptRolledBack(version: String)
    case oidcConfigurationRequired
    case authenticationRequired
    case exactScopeRequired
    case unavailableOnServer
    case temporarilyUnavailable
    case networkUnavailable
    case storageFailed
    case cancelled

    var message: String {
        switch self {
        case let .applied(version):
            return "Applied configuration \(version). Changes take effect the next time the app launches."
        case let .unchanged(version):
            return "Configuration \(version) is already active."
        case let .rejected(rejection):
            return "The server configuration failed validation (\(rejection.userDescription)). Current configuration kept."
        case let .keptRolledBack(version):
            return "The server still offers \(version), which was rolled back on this device. Current configuration kept."
        case .oidcConfigurationRequired:
            return "Connect and verify Microsoft Entra web sync before checking for configuration. Current configuration kept."
        case .authenticationRequired:
            return "The saved sign-in is no longer valid. Sign in again. Current configuration kept."
        case .exactScopeRequired:
            return "The backend could not verify one exact account scope. Current configuration kept."
        case .unavailableOnServer:
            return "Improvement configuration is unavailable on the server. Current configuration kept."
        case .temporarilyUnavailable:
            return "The backend is busy or temporarily unavailable. Current configuration kept."
        case .networkUnavailable:
            return "The backend could not be reached. Current configuration kept."
        case .storageFailed:
            return "The configuration could not be saved on this device. Current configuration kept."
        case .cancelled:
            return "The configuration check was cancelled. Current configuration kept."
        }
    }

    var isFailure: Bool {
        switch self {
        case .applied, .unchanged, .keptRolledBack:
            return false
        case .rejected, .oidcConfigurationRequired, .authenticationRequired, .exactScopeRequired,
             .unavailableOnServer, .temporarilyUnavailable, .networkUnavailable, .storageFailed, .cancelled:
            return true
        }
    }

    /// `nil` for `.cancelled`: a cancelled check is not recorded.
    var checkResult: ImprovementConfigurationCheckResult? {
        switch self {
        case .cancelled: return nil
        case .applied: return .applied
        case .unchanged: return .unchanged
        case .rejected: return .rejected
        case .keptRolledBack: return .keptRolledBack
        case .oidcConfigurationRequired: return .oidcConfigurationRequired
        case .authenticationRequired: return .authenticationRequired
        case .exactScopeRequired: return .exactScopeRequired
        case .unavailableOnServer: return .unavailableOnServer
        case .temporarilyUnavailable: return .temporarilyUnavailable
        case .networkUnavailable: return .networkUnavailable
        case .storageFailed: return .storageFailed
        }
    }

    var rejection: ImprovementConfigurationRejection? {
        if case let .rejected(rejection) = self { return rejection }
        return nil
    }
}

/// Fetches `GET /v1/improvement/config` with the same OIDC gating as improvement upload, then
/// applies it through the configuration store. Sends no events and never touches the outbox.
struct ImprovementConfigurationService {
    private let store: ImprovementConfigurationStore
    private let hasSavedOIDCConfiguration: () -> Bool
    private let makeRemoteClient: ImprovementEventUploadService.RemoteClientFactory

    init(
        store: ImprovementConfigurationStore,
        hasSavedOIDCConfiguration: @escaping () -> Bool,
        makeRemoteClient: @escaping ImprovementEventUploadService.RemoteClientFactory
    ) {
        self.store = store
        self.hasSavedOIDCConfiguration = hasSavedOIDCConfiguration
        self.makeRemoteClient = makeRemoteClient
    }

    static func live(
        store: ImprovementConfigurationStore = .shared,
        settings: WebCDLSyncConnectionSettings = .shared
    ) -> ImprovementConfigurationService {
        ImprovementConfigurationService(
            store: store,
            hasSavedOIDCConfiguration: {
                settings.hasSavedOIDCConfigurationForImprovementUpload
            },
            makeRemoteClient: {
                try WebCDLSyncClient(
                    baseURLString: settings.backendURL,
                    authTokenProvider: { try await settings.validOIDCAccessTokenForImprovementUpload() }
                )
            }
        )
    }

    /// A cancelled check changes nothing: no apply and no last-check record.
    func refresh(now: Date = Date()) async -> ImprovementConfigurationRefreshOutcome {
        let outcome = await fetchAndApply(now: now)
        if let checkResult = outcome.checkResult {
            store.recordCheck(checkResult, rejection: outcome.rejection, now: now)
        }
        return outcome
    }

    private func fetchAndApply(now: Date) async -> ImprovementConfigurationRefreshOutcome {
        // Cancellation wins over every other outcome, so an already-cancelled check records nothing.
        if Task.isCancelled { return .cancelled }
        guard hasSavedOIDCConfiguration() else { return .oidcConfigurationRequired }

        let remote: ImprovementRemoteConfigV1
        do {
            let client = try makeRemoteClient()
            remote = try await client.fetchImprovementConfig()
        } catch {
            // URLSession cancellation surfaces as a transport error; do not report it as a
            // backend failure.
            if Task.isCancelled { return .cancelled }
            return Self.outcome(for: error)
        }
        if Task.isCancelled { return .cancelled }

        // Validation, on-device rollback suppression and commit all happen under one store lock.
        switch store.apply(remote: remote, now: now, honoringDeviceRollback: true) {
        case .applied:
            return .applied(version: remote.configVersion.rawValue)
        case .unchanged:
            return .unchanged(version: remote.configVersion.rawValue)
        case .keptRolledBack:
            return .keptRolledBack(version: remote.configVersion.rawValue)
        case let .rejected(rejection):
            return .rejected(rejection)
        case .persistenceFailed:
            return .storageFailed
        }
    }

    static func outcome(for error: Error) -> ImprovementConfigurationRefreshOutcome {
        guard let syncError = error as? WebCDLSyncError else {
            if error is WebCDLSyncOIDCDeviceCodeAuthError { return .authenticationRequired }
            return .rejected(.malformedResponse)
        }
        switch syncError {
        case .syncDisabled:
            return .unavailableOnServer
        case .missingAuthToken, .unauthorized:
            return .authenticationRequired
        case .insufficientRole:
            return .exactScopeRequired
        case .invalidBackendURL:
            return .oidcConfigurationRequired
        case .networkUnavailable:
            return .networkUnavailable
        case .rateLimited, .serverUnavailable:
            return .temporarilyUnavailable
        case .invalidResponse, .conflict, .payloadTooLarge:
            return .rejected(.malformedResponse)
        }
    }
}
