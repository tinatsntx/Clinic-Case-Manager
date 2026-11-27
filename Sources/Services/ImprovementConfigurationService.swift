import Foundation

enum ImprovementConfigurationRefreshOutcome: Equatable, Sendable {
    case applied(version: String)
    case unchanged(version: String)
    case rejected(ImprovementConfigurationRejection)
    case keptRolledBack(version: String)
    case oidcConfigurationRequired
    case authenticationRequired
    /// The saved access token is expired or about to expire. A configuration check never
    /// refreshes, saves or deletes credentials, so no request was sent. Recorded as
    /// `authenticationRequired`.
    case signInNeedsRefresh
    case exactScopeRequired
    case unavailableOnServer
    case temporarilyUnavailable
    case networkUnavailable
    case storageFailed
    case cancelled
    /// The saved backend or signed-in account changed while the check was in flight.
    case identityChanged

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
        case .signInNeedsRefresh:
            return "Sign-in needs refreshing; open Web Sync or upload first. Current configuration kept."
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
        case .identityChanged:
            return "The web sync account changed during the check. Current configuration kept."
        }
    }

    var isFailure: Bool {
        switch self {
        case .applied, .unchanged, .keptRolledBack:
            return false
        case .rejected, .oidcConfigurationRequired, .authenticationRequired, .signInNeedsRefresh, .exactScopeRequired,
             .unavailableOnServer, .temporarilyUnavailable, .networkUnavailable, .storageFailed, .cancelled,
             .identityChanged:
            return true
        }
    }

    /// `nil` for `.cancelled` and `.identityChanged`: a discarded check is not recorded.
    var checkResult: ImprovementConfigurationCheckResult? {
        switch self {
        case .cancelled, .identityChanged: return nil
        case .applied: return .applied
        case .unchanged: return .unchanged
        case .rejected: return .rejected
        case .keptRolledBack: return .keptRolledBack
        case .oidcConfigurationRequired: return .oidcConfigurationRequired
        case .authenticationRequired, .signInNeedsRefresh: return .authenticationRequired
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

/// What a configuration check is bound to: the SAVED, verified backend URL (never the editable
/// text field) and the account identity. Captured on the main actor at the start of a check and
/// compared again before anything is applied or recorded.
struct ImprovementConfigurationRefreshContext: Equatable, Sendable {
    let backendURL: String
    let identity: ImprovementConfigurationIdentity
}

/// Thrown by a bearer resolver when the resolved token does not belong to the captured identity.
struct ImprovementConfigurationBearerIdentityMismatch: Error, Equatable {}

/// Fetches `GET /v1/improvement/config` with the same OIDC gating as improvement upload, then
/// applies it through the configuration store. Sends no events and never touches the outbox.
struct ImprovementConfigurationService {
    /// Returns `nil` when Microsoft Entra web sync is not connected and verified.
    typealias ContextReader = @MainActor () -> ImprovementConfigurationRefreshContext?
    /// Resolves, on the main actor, the bearer for the captured context. Must not refresh,
    /// save or delete credentials. Returns `nil` when there is no usable token; throws
    /// `ImprovementConfigurationBearerIdentityMismatch` when the token belongs to another identity.
    typealias BearerResolver = @MainActor (ImprovementConfigurationRefreshContext) async throws -> String?
    /// Builds a client for the captured backend URL that sends exactly the captured bearer.
    typealias RemoteClientFactory = (ImprovementConfigurationRefreshContext, String) throws -> any ImprovementConfigurationRemoteClient

    private let store: ImprovementConfigurationStore
    private let readContext: ContextReader
    private let resolveBearer: BearerResolver
    private let makeRemoteClient: RemoteClientFactory

    init(
        store: ImprovementConfigurationStore,
        readContext: @escaping ContextReader,
        resolveBearer: @escaping BearerResolver,
        makeRemoteClient: @escaping RemoteClientFactory
    ) {
        self.store = store
        self.readContext = readContext
        self.resolveBearer = resolveBearer
        self.makeRemoteClient = makeRemoteClient
    }

    /// Returns the saved, still-usable access token only if it belongs to the captured identity
    /// (same saved backend, account and token subject). `nil` when there is no usable token;
    /// throws `ImprovementConfigurationBearerIdentityMismatch` for a token of anyone else.
    static func boundBearer(
        usableAccessToken: String?,
        context: ImprovementConfigurationRefreshContext,
        savedBackendURL: String?,
        savedAccountIdentifier: String?,
        hasher: ImprovementConfigurationIdentityBuilder.DigestFunction = ImprovementConfigurationIdentityBuilder.sha256Hex
    ) throws -> String? {
        guard let token = usableAccessToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty else {
            return nil
        }
        let tokenIdentity = ImprovementConfigurationIdentityBuilder.reading(
            savedBackendURL: savedBackendURL,
            savedAccountIdentifier: savedAccountIdentifier,
            accessToken: token,
            hasher: hasher
        )
        guard tokenIdentity == .identity(context.identity) else {
            throw ImprovementConfigurationBearerIdentityMismatch()
        }
        return token
    }

    #if canImport(Security)
    static func live(
        store: ImprovementConfigurationStore = .shared,
        settings: WebCDLSyncConnectionSettings = .shared,
        defaults: UserDefaults = .standard,
        sessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore(),
        now: @escaping () -> Date = Date.init
    ) -> ImprovementConfigurationService {
        ImprovementConfigurationService(
            store: store,
            readContext: liveContextReader(settings: settings, defaults: defaults, sessionStore: sessionStore),
            resolveBearer: liveBearerResolver(defaults: defaults, sessionStore: sessionStore, now: now),
            makeRemoteClient: { context, bearer in
                try WebCDLSyncClient(
                    baseURLString: context.backendURL,
                    authTokenProvider: { bearer }
                )
            }
        )
    }

    static func liveContextReader(
        settings: WebCDLSyncConnectionSettings,
        defaults: UserDefaults,
        sessionStore: WebCDLSyncOIDCSessionStoring
    ) -> ContextReader {
        { liveContext(settings: settings, defaults: defaults, sessionStore: sessionStore) }
    }

    /// Read-only: loads the saved OIDC session and uses only its still-usable access token.
    /// It never refreshes the token and never saves or deletes credentials, so a check that
    /// overlaps an account switch cannot overwrite or remove the replacement session. An
    /// expired token yields `nil` (no request; `.signInNeedsRefresh`).
    static func liveBearerResolver(
        defaults: UserDefaults,
        sessionStore: WebCDLSyncOIDCSessionStoring,
        now: @escaping () -> Date
    ) -> BearerResolver {
        { context in
            let session = try? sessionStore.loadSession()
            return try boundBearer(
                usableAccessToken: session?.usableAccessToken(now: now()),
                context: context,
                savedBackendURL: defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
                savedAccountIdentifier: defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
            )
        }
    }

    /// Reads settings on the main actor. Uses the persisted backend URL; the readiness check
    /// also requires the editable field to match it, so unsaved edits block the check.
    @MainActor
    static func liveContext(
        settings: WebCDLSyncConnectionSettings,
        defaults: UserDefaults,
        sessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore()
    ) -> ImprovementConfigurationRefreshContext? {
        guard settings.hasSavedOIDCConfigurationForImprovementUpload,
              let savedBackendURL = defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
              case let .identity(identity) = ImprovementConfigurationIdentityBuilder.liveReading(
                  defaults: defaults,
                  sessionStore: sessionStore
              ) else {
            return nil
        }
        return ImprovementConfigurationRefreshContext(backendURL: savedBackendURL, identity: identity)
    }
    #endif

    /// A cancelled check, or one whose identity changed in flight, changes nothing: no apply and
    /// no last-check record. Every record of a check with an account context is written by the
    /// store only if that identity is still current at the write.
    func refresh(now: Date = Date()) async -> ImprovementConfigurationRefreshOutcome {
        // Cancellation wins over every other outcome, so an already-cancelled check records nothing.
        if Task.isCancelled { return .cancelled }
        let reader = readContext
        guard let context = await MainActor.run(body: { reader() }) else {
            // Not bound to an identity; the store keeps an `identityChanged` reason it holds or
            // discovers here, so a signed-out check never hides why the configuration was reset.
            store.recordCheck(.oidcConfigurationRequired, now: now)
            return .oidcConfigurationRequired
        }
        return await fetchAndApply(context: context, reader: reader, now: now)
    }

    private func fetchAndApply(
        context: ImprovementConfigurationRefreshContext,
        reader: @escaping ContextReader,
        now: Date
    ) async -> ImprovementConfigurationRefreshOutcome {
        if Task.isCancelled { return .cancelled }

        // Resolve the bearer on the main actor for the captured identity, then re-check after any
        // asynchronous token refresh. A switch here means no request is built or sent.
        let bearer: Result<String?, Error>
        do {
            bearer = .success(try await resolveBearer(context))
        } catch {
            bearer = .failure(error)
        }
        if Task.isCancelled { return .cancelled }
        // A token of another identity is an observed switch away from the captured one. It is
        // carried into the guard below too, so a context that also changed (for example, to `nil`
        // because of unsaved settings edits) cannot mask it.
        var bearerMismatch = false
        if case let .failure(error) = bearer, error is ImprovementConfigurationBearerIdentityMismatch {
            bearerMismatch = true
        }
        let beforeRequest = await MainActor.run(body: { reader() })
        guard beforeRequest == context else {
            return discardForIdentityChange(captured: context, observed: beforeRequest, alsoObservedSwitch: bearerMismatch)
        }
        if bearerMismatch {
            return discardForIdentityChange(captured: context, observedSwitch: true)
        }

        let token: String
        switch bearer {
        case let .failure(error):
            return record(Self.outcome(for: error), context: context, now: now)
        case let .success(value):
            guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                // No usable unexpired token. Credentials are never refreshed from here.
                return record(.signInNeedsRefresh, context: context, now: now)
            }
            token = value
        }

        let fetched: Result<ImprovementFetchedRemoteConfigV1, Error>
        do {
            let client = try makeRemoteClient(context, token)
            fetched = .success(try await client.fetchImprovementConfigResponse())
        } catch {
            fetched = .failure(error)
        }
        // URLSession cancellation surfaces as a transport error; do not report it as a backend
        // failure.
        if Task.isCancelled { return .cancelled }

        // The result belongs to the identity captured at the start; discard it if the saved
        // backend or account changed (or was disconnected) while the request was in flight.
        let current = await MainActor.run(body: { reader() })
        guard current == context else { return discardForIdentityChange(captured: context, observed: current) }
        if Task.isCancelled { return .cancelled }

        let remote: ImprovementRemoteConfigV1
        switch fetched {
        case let .failure(error):
            return record(Self.outcome(for: error), context: context, now: now)
        case let .success(value):
            // Strict exact top-level key set applies only here, never to the upload pre-check.
            // A mismatch is recorded as `unexpected_key_set` and the active config is kept.
            if let rejection = ImprovementConfigurationValidator.topLevelKeyRejection(in: value.rawBody) {
                return record(.rejected(rejection), context: context, now: now)
            }
            remote = value.config
        }

        // Identity re-check, validation, on-device rollback suppression, commit and the
        // last-check record all happen under one store lock.
        switch store.apply(
            remote: remote,
            now: now,
            honoringDeviceRollback: true,
            expectedIdentity: context.identity,
            recordingCheck: true
        ) {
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
        case .identityChanged:
            return .identityChanged
        }
    }

    /// The check observed a context change: its outcome is not recorded. When the observed
    /// context carries a different identity, that observation is carried into the store's locked
    /// reconciliation, so content still owned by the captured identity is reset (with
    /// `identityChanged`) even if the original account signs back in before the store reads its
    /// identity; content already applied for the new identity is kept. Otherwise (disconnect,
    /// unsaved settings edits, same identity) the store reconciles against its live identity.
    /// `alsoObservedSwitch` carries an earlier observation (a bearer of another identity).
    ///
    /// Returns `.storageFailed` (not recorded) when the required reset could not be saved; the
    /// store keeps it in effect in memory and retries the write.
    private func discardForIdentityChange(
        captured context: ImprovementConfigurationRefreshContext,
        observed: ImprovementConfigurationRefreshContext?,
        alsoObservedSwitch: Bool = false
    ) -> ImprovementConfigurationRefreshOutcome {
        let observedSwitch = alsoObservedSwitch || (observed.map { $0.identity != context.identity } ?? false)
        return discardForIdentityChange(captured: context, observedSwitch: observedSwitch)
    }

    private func discardForIdentityChange(
        captured context: ImprovementConfigurationRefreshContext,
        observedSwitch: Bool
    ) -> ImprovementConfigurationRefreshOutcome {
        let saved = observedSwitch
            ? store.invalidateConfiguration(ownedBy: context.identity)
            : store.reconcileWithCurrentIdentity()
        return saved ? .identityChanged : .storageFailed
    }

    /// Records a non-apply outcome bound to the captured identity. If the identity changed (for
    /// example, disconnect after the last check), nothing is recorded and the store's
    /// `identityChanged` reset reason stands.
    private func record(
        _ outcome: ImprovementConfigurationRefreshOutcome,
        context: ImprovementConfigurationRefreshContext,
        now: Date
    ) -> ImprovementConfigurationRefreshOutcome {
        guard let checkResult = outcome.checkResult else { return outcome }
        switch store.recordCheck(checkResult, rejection: outcome.rejection, now: now, expectedIdentity: context.identity) {
        case .identityChanged:
            return .identityChanged
        case .recorded, .notPersisted:
            return outcome
        }
    }

    static func outcome(for error: Error) -> ImprovementConfigurationRefreshOutcome {
        if let rejection = error as? ImprovementConfigurationRejection {
            return .rejected(rejection)
        }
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
        case .invalidResponse, .conflict, .cursorReset, .payloadTooLarge:
            return .rejected(.malformedResponse)
        }
    }
}
