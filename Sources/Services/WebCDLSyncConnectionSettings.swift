import Combine
import Foundation
import Security

enum WebCDLSyncConnectionError: Error, Equatable {
    case invalidBackendURL
    case missingAccountIdentifier
    case tokenStorageFailed
    case backendIdentityVerificationFailed

    var userMessage: String {
        switch self {
        case .invalidBackendURL:
            return "Use the approved HTTPS web sync API URL."
        case .missingAccountIdentifier:
            return "Complete Microsoft sign-in or enter a local account label before saving web sync settings."
        case .tokenStorageFailed:
            return "Secure token storage failed. Re-enter the token and try again."
        case .backendIdentityVerificationFailed:
            return "The backend did not verify this as a Microsoft Entra OIDC sync session. Sign in again before syncing."
        }
    }
}

protocol WebCDLSyncSecureTokenStoring {
    func loadToken() throws -> String
    func saveToken(_ token: String) throws
    func deleteToken() throws
}

struct WebCDLSyncKeychainTokenStore: WebCDLSyncSecureTokenStoring {
    private static let service = "com.tinatsntx.cliniccasemanageragent"
    private static let account = "web-cdl-sync-bearer-token"

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    func loadToken() throws -> String {
        var query = Self.baseQuery
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        switch status {
        case errSecSuccess:
            guard let data = item as? Data else { return "" }
            return String(data: data, encoding: .utf8) ?? ""
        case errSecItemNotFound:
            return ""
        default:
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }
    }

    func saveToken(_ token: String) throws {
        try deleteToken()
        let normalized = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else { return }

        var item = Self.baseQuery
        item[kSecValueData as String] = Data(normalized.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }
    }

    func deleteToken() throws {
        let status = SecItemDelete(Self.baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }
    }
}

final class WebCDLSyncConnectionSettings: ObservableObject {
    static let shared = WebCDLSyncConnectionSettings()

    static let backendURLDefaultsKey = "WebCDLSyncBackendURL"
    static let accountIdentifierDefaultsKey = "WebCDLSyncAccountIdentifier"
    static let pausedDefaultsKey = "WebCDLSyncPaused"
    static let foregroundAutoSyncEnabledDefaultsKey = "WebCDLSyncForegroundAutoSyncEnabled"
    static let backgroundPullRefreshEnabledDefaultsKey = "WebCDLSyncBackgroundPullRefreshEnabled"
    static let backgroundUploadRetryEnabledDefaultsKey = "WebCDLSyncBackgroundUploadRetryEnabled"
    static let completeSnapshotApprovalDefaultsKey = "WebCDLSyncCompleteSnapshotApproved"
    static let deviceRecordPushEnabledDefaultsKey = "WebCDLDeviceRecordPushEnabled"
    static let completeSnapshotApprovalBackendDefaultsKey = "WebCDLSyncCompleteSnapshotApprovedBackendURL"
    static let completeSnapshotApprovalAccountDefaultsKey = "WebCDLSyncCompleteSnapshotApprovedAccountIdentifier"
    private static let legacyProdRehearsalBackendHosts: Set<String> = [
        "clinic-case-manager-sync-backend-prod.onrender.com",
        "clinic-case-manager-sync-backend-prod-rehearsal.onrender.com"
    ]

    @Published var backendURL: String
    @Published var accountIdentifier: String
    @Published var bearerToken: String
    @Published var isPaused: Bool
    @Published var foregroundAutoSyncEnabled: Bool
    @Published var backgroundPullRefreshEnabled: Bool
    @Published var backgroundUploadRetryEnabled: Bool
    @Published var completeSnapshotSyncApproved: Bool
    @Published var deviceRecordPushEnabled: Bool
    @Published private(set) var tokenStorageMessage: String?
    @Published private var verifiedArchiveRole: (scope: ArchiveRoleScope, role: String, expiresAt: Date?)?

    struct ArchiveRoleScope: Equatable {
        let backendURL: String
        let accountIdentifier: String
        fileprivate let token: String
    }

    private let defaults: UserDefaults
    private let tokenStore: WebCDLSyncSecureTokenStoring
    private let oidcSessionStore: WebCDLSyncOIDCSessionStoring
    private let oidcAuthenticator: WebCDLSyncOIDCAuthenticating
    private let syncHTTPClient: WebCDLSyncHTTPClient
    private let now: () -> Date
    private let syncFeatureEnabledOverride: Bool?

    init(
        defaults: UserDefaults = .standard,
        tokenStore: WebCDLSyncSecureTokenStoring = WebCDLSyncKeychainTokenStore(),
        oidcSessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore(),
        oidcAuthenticator: WebCDLSyncOIDCAuthenticating = WebCDLSyncOIDCDeviceCodeAuthenticator(),
        syncHTTPClient: WebCDLSyncHTTPClient = URLSessionWebCDLSyncHTTPClient(),
        now: @escaping () -> Date = Date.init,
        syncFeatureEnabled: Bool? = nil
    ) {
        self.defaults = defaults
        self.tokenStore = tokenStore
        self.oidcSessionStore = oidcSessionStore
        self.oidcAuthenticator = oidcAuthenticator
        self.syncHTTPClient = syncHTTPClient
        self.now = now
        self.syncFeatureEnabledOverride = syncFeatureEnabled
        let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey)
        let initialBackendURL = Self.migratedBackendURLString(from: savedBackendURL)
        backendURL = initialBackendURL
        if let savedBackendURL, savedBackendURL != initialBackendURL {
            defaults.set(initialBackendURL, forKey: Self.backendURLDefaultsKey)
            defaults.set(false, forKey: Self.completeSnapshotApprovalDefaultsKey)
            defaults.removeObject(forKey: Self.completeSnapshotApprovalBackendDefaultsKey)
            defaults.removeObject(forKey: Self.completeSnapshotApprovalAccountDefaultsKey)
            defaults.set(false, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
            defaults.set(false, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        }
        accountIdentifier = defaults.string(forKey: Self.accountIdentifierDefaultsKey) ?? ""
        if defaults.object(forKey: Self.pausedDefaultsKey) == nil {
            isPaused = true
        } else {
            isPaused = defaults.bool(forKey: Self.pausedDefaultsKey)
        }
        foregroundAutoSyncEnabled = defaults.bool(forKey: Self.foregroundAutoSyncEnabledDefaultsKey)
        let savedBackgroundPullRefreshEnabled = defaults.bool(forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        let savedBackgroundUploadRetryEnabled = defaults.bool(forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        let savedCompleteSnapshotSyncApproved = Self.savedCompleteSnapshotApprovalMatchesCurrentScope(defaults: defaults)
        backgroundPullRefreshEnabled = savedCompleteSnapshotSyncApproved ? savedBackgroundPullRefreshEnabled : false
        backgroundUploadRetryEnabled = savedCompleteSnapshotSyncApproved ? savedBackgroundUploadRetryEnabled : false
        completeSnapshotSyncApproved = savedCompleteSnapshotSyncApproved
        deviceRecordPushEnabled = defaults.bool(forKey: Self.deviceRecordPushEnabledDefaultsKey)
        if !savedCompleteSnapshotSyncApproved && savedBackgroundPullRefreshEnabled {
            defaults.set(false, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        }
        if !savedCompleteSnapshotSyncApproved && savedBackgroundUploadRetryEnabled {
            defaults.set(false, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        }

        let loadedSession: WebCDLSyncOIDCTokenSession?
        var storageMessage: String?
        do {
            loadedSession = try oidcSessionStore.loadSession()
        } catch {
            loadedSession = nil
            storageMessage = "Saved Microsoft Entra sign-in could not be read. Sign in again before any future sync pilot."
        }

        do {
            let storedToken = try tokenStore.loadToken()
            if storedToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
               let loadedSession {
                bearerToken = loadedSession.accessToken
            } else {
                bearerToken = storedToken
            }
            tokenStorageMessage = storageMessage
        } catch {
            bearerToken = loadedSession?.accessToken ?? ""
            tokenStorageMessage = "Saved web sync token could not be read. Re-enter it before any future sync pilot."
        }
    }

    var syncFeatureEnabled: Bool {
        syncFeatureEnabledOverride ?? WebCDLSyncFeature.isEnabled
    }

    var hasStoredToken: Bool {
        !bearerToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var archiveRoleScope: ArchiveRoleScope? {
        guard syncFeatureEnabled, hasStoredToken else { return nil }
        return ArchiveRoleScope(
            backendURL: backendURL,
            accountIdentifier: accountIdentifier,
            token: bearerToken
        )
    }

    var canDeleteCDLCase: Bool {
        guard syncFeatureEnabled, hasStoredToken || completeSnapshotSyncApproved else { return true }
        return currentArchiveRole == "admin"
    }

    private var currentArchiveRole: String? {
        guard let verifiedArchiveRole, verifiedArchiveRole.scope == archiveRoleScope else { return nil }
        if let expiresAt = verifiedArchiveRole.expiresAt, expiresAt <= now() { return nil }
        return verifiedArchiveRole.role
    }

    @MainActor
    func refreshArchiveRole() async {
        guard let initialScope = archiveRoleScope,
              !initialScope.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              currentArchiveRole == nil else { return }
        do {
            guard let token = try await validAccessTokenForSync(),
                  let scope = archiveRoleScope,
                  scope.backendURL == initialScope.backendURL,
                  scope.accountIdentifier == initialScope.accountIdentifier,
                  scope.token == token else { return }
            let expiresAt = archiveRoleExpiry(for: scope)
            let client = try WebCDLSyncClient(
                baseURLString: scope.backendURL,
                httpClient: syncHTTPClient,
                authTokenProvider: { scope.token }
            )
            let actor = try await client.me()
            guard archiveRoleScope == scope, !Task.isCancelled else { return }
            verifiedArchiveRole = (scope, actor.role, expiresAt)
        } catch {
            // Leave deletion unavailable until this connection's role can be verified.
        }
    }

    private func archiveRoleExpiry(for scope: ArchiveRoleScope) -> Date? {
        guard let session = try? oidcSessionStore.loadSession(), session.accessToken == scope.token else {
            return nil
        }
        return session.expiresAt
    }

    var hasRefreshableOIDCSession: Bool {
        guard let session = try? oidcSessionStore.loadSession(),
              let refreshToken = session.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines),
              !refreshToken.isEmpty else {
            return false
        }
        return true
    }

    private var hasRecoverableOIDCSession: Bool {
        guard let session = try? oidcSessionStore.loadSession() else {
            return false
        }
        if session.usableAccessToken(now: now()) != nil {
            return true
        }
        guard let refreshToken = session.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines) else {
            return false
        }
        return !refreshToken.isEmpty
    }

    var hasSavedOIDCConfigurationForImprovementUpload: Bool {
        guard syncFeatureEnabled,
              hasRecoverableOIDCSession,
              let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey),
              let normalizedBackendURL = try? normalizedBackendURL(from: backendURL) else {
            return false
        }
        return savedBackendURL == normalizedBackendURL
    }

    /// Read-only snapshot that binds one improvement upload run to the saved backend, account and Microsoft Entra
    /// session. Nil when the edited backend differs from the saved one or no session is saved. Exposes no token.
    var improvementUploadConnectionIdentity: ImprovementUploadConnectionIdentity? {
        guard let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey),
              let normalizedBackendURL = try? normalizedBackendURL(from: backendURL),
              savedBackendURL == normalizedBackendURL,
              let session = try? oidcSessionStore.loadSession() else {
            return nil
        }
        return ImprovementUploadConnectionIdentity(
            backendURL: savedBackendURL,
            accountIdentifier: defaults.string(forKey: Self.accountIdentifierDefaultsKey) ?? "",
            accessToken: session.accessToken
        )
    }

    var canApproveCompleteSnapshotSyncTarget: Bool {
        guard let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey),
              let savedAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey),
              let normalizedBackendURL = try? normalizedBackendURL(from: backendURL) else {
            return false
        }
        let normalizedAccount = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        return !normalizedAccount.isEmpty &&
            savedBackendURL == normalizedBackendURL &&
            savedAccount == normalizedAccount
    }

    var canChangeCompleteSnapshotSyncApproval: Bool {
        completeSnapshotSyncApproved || canApproveCompleteSnapshotSyncTarget
    }

    var statusTitle: String {
        if !syncFeatureEnabled {
            return "Disabled in this build"
        }
        if isPaused {
            return "Paused"
        }
        return hasStoredToken ? "Ready for web sync" : "Not connected"
    }

    var statusDetail: String {
        if !syncFeatureEnabled {
            return "The local iPhone sync feature gate is off, so these controls save connection settings but cannot run network sync."
        }
        if isPaused {
            return "Sync is paused on this device."
        }
        if !hasStoredToken {
            return "Sign in with Microsoft Entra or add a valid session token before running manual or automatic sync."
        }
        if hasRefreshableOIDCSession {
            return "Manual and automatic sync can refresh Microsoft Entra access when the backend pilot gate is also enabled."
        }
        return "Manual and automatic sync can run when the backend pilot gate is also enabled."
    }

    func saveSettings() throws {
        let normalizedBackendURL = try normalizedBackendURL(from: backendURL)
        let normalizedAccount = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedAccount.isEmpty else {
            throw WebCDLSyncConnectionError.missingAccountIdentifier
        }
        let normalizedToken = bearerToken.trimmingCharacters(in: .whitespacesAndNewlines)
        resetCompleteSnapshotApprovalIfScopeChanged(
            normalizedBackendURL: normalizedBackendURL,
            normalizedAccount: normalizedAccount
        )

        try tokenStore.saveToken(normalizedToken)
        if let existingOIDCSession = try oidcSessionStore.loadSession(),
           existingOIDCSession.accessToken != normalizedToken {
            try oidcSessionStore.deleteSession()
        }
        backendURL = normalizedBackendURL
        accountIdentifier = normalizedAccount
        bearerToken = normalizedToken
        defaults.set(normalizedBackendURL, forKey: Self.backendURLDefaultsKey)
        defaults.set(normalizedAccount, forKey: Self.accountIdentifierDefaultsKey)
        defaults.set(isPaused, forKey: Self.pausedDefaultsKey)
        defaults.set(foregroundAutoSyncEnabled, forKey: Self.foregroundAutoSyncEnabledDefaultsKey)
        defaults.set(backgroundPullRefreshEnabled, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        defaults.set(backgroundUploadRetryEnabled, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        defaults.set(deviceRecordPushEnabled, forKey: Self.deviceRecordPushEnabledDefaultsKey)
        if completeSnapshotSyncApproved {
            persistCompleteSnapshotApproval(
                backendURL: normalizedBackendURL,
                accountIdentifier: normalizedAccount
            )
        } else {
            clearCompleteSnapshotApproval()
        }
        tokenStorageMessage = nil
        postReadinessChangedIfForegroundAutoSyncEnabled()
    }

    func prepareOIDCSignIn() throws {
        let normalizedBackendURL = try normalizedBackendURL(from: backendURL)
        resetCompleteSnapshotApprovalIfScopeChanged(normalizedBackendURL: normalizedBackendURL)
        backendURL = normalizedBackendURL
        defaults.set(normalizedBackendURL, forKey: Self.backendURLDefaultsKey)
        defaults.set(isPaused, forKey: Self.pausedDefaultsKey)
        tokenStorageMessage = nil
    }

    func requestOIDCDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge {
        guard syncFeatureEnabled else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }
        return try await oidcAuthenticator.requestDeviceCode()
    }

    // These async operations publish observable settings and UI notifications.
    // Stay on the main actor across network suspension points, even when sync
    // or an upload requests a token from a background task.
    @MainActor
    func completeOIDCDeviceCodeSignIn(
        challenge: WebCDLSyncOIDCDeviceCodeChallenge
    ) async throws -> WebCDLSyncOIDCTokenSession {
        guard syncFeatureEnabled else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }
        let session = try await oidcAuthenticator.pollForToken(challenge: challenge)
        try saveOIDCSession(session)
        verifiedArchiveRole = nil
        return session
    }

    @MainActor
    @discardableResult
    func verifyOIDCSessionWithBackend() async throws -> WebCDLSyncAuthenticatedActor {
        guard syncFeatureEnabled else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        let originalBackendURL = backendURL
        let originalAccount = accountIdentifier
        guard let token = try await validAccessTokenForSync(),
              let scope = archiveRoleScope,
              scope.backendURL == originalBackendURL,
              scope.accountIdentifier == originalAccount,
              scope.token == token else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        let expiresAt = archiveRoleExpiry(for: scope)
        let client = try WebCDLSyncClient(
            baseURLString: scope.backendURL,
            httpClient: syncHTTPClient,
            authTokenProvider: { token }
        )
        let actor = try await client.me()
        guard archiveRoleScope == scope,
              actor.authMode == "oidc",
              !actor.id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        accountIdentifier = actor.id.trimmingCharacters(in: .whitespacesAndNewlines)
        try saveSettings()
        if let verifiedScope = archiveRoleScope {
            verifiedArchiveRole = (verifiedScope, actor.role, expiresAt)
        }
        setCompleteSnapshotSyncApproved(true)
        resume()
        clearStoredSyncStatus()
        setForegroundAutoSyncEnabled(true)
        setBackgroundPullRefreshEnabled(true)
        setBackgroundUploadRetryEnabled(true)
        return actor
    }

    @MainActor
    @discardableResult
    func recoverOIDCSyncScopeIfPossible() async -> Bool {
        let normalizedAccount = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        let needsBackendVerifiedScope = normalizedAccount.isEmpty || !hasStoredToken || !completeSnapshotSyncApproved
        guard needsBackendVerifiedScope else {
            return false
        }
        guard syncFeatureEnabled, hasRecoverableOIDCSession else {
            return false
        }
        do {
            _ = try await verifyOIDCSessionWithBackend()
            return true
        } catch {
            return false
        }
    }

    @MainActor
    func validAccessTokenForSync() async throws -> String? {
        let rawFallbackToken = bearerToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let session = try oidcSessionStore.loadSession() else {
            return rawFallbackToken.isEmpty ? nil : rawFallbackToken
        }
        if let oidcAccessToken = try await validOIDCAccessToken(from: session) {
            return oidcAccessToken
        }
        if !rawFallbackToken.isEmpty && rawFallbackToken != session.accessToken {
            return rawFallbackToken
        }
        return nil
    }

    /// Improvement-upload token lookup. Unlike the general sync path, a refresh that completes after the saved
    /// backend, account or session changed (another sign-in, disconnect, or a refresh by another feature) neither
    /// saves nor clears credentials: the result is discarded and `ImprovementUploadConnectionChangedError` is thrown,
    /// so the newer connection's session and bearer token are left exactly as they are.
    @MainActor
    func validOIDCAccessTokenForImprovementUpload() async throws -> String? {
        guard let session = try oidcSessionStore.loadSession() else { return nil }
        if let accessToken = session.usableAccessToken(now: now()) {
            bearerToken = accessToken
            return accessToken
        }
        guard let refreshToken = session.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines),
              !refreshToken.isEmpty else {
            return nil
        }
        // Captured before the only suspension point below.
        let originBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey)
        let originAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey)
        func originIsStillSaved() -> Bool {
            defaults.string(forKey: Self.backendURLDefaultsKey) == originBackendURL &&
                defaults.string(forKey: Self.accountIdentifierDefaultsKey) == originAccount &&
                (try? oidcSessionStore.loadSession()) == session
        }

        let refreshed: WebCDLSyncOIDCTokenSession
        do {
            refreshed = try await oidcAuthenticator.refreshAccessToken(refreshToken: refreshToken)
        } catch WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn {
            guard originIsStillSaved() else { throw ImprovementUploadConnectionChangedError() }
            try? oidcSessionStore.deleteSession()
            try? tokenStore.deleteToken()
            bearerToken = ""
            tokenStorageMessage = WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn.userMessage
            throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        }
        guard originIsStillSaved() else { throw ImprovementUploadConnectionChangedError() }
        try saveOIDCSession(refreshed)
        return refreshed.accessToken
    }

    @MainActor
    private func validOIDCAccessToken(from session: WebCDLSyncOIDCTokenSession) async throws -> String? {
        if let accessToken = session.usableAccessToken(now: now()) {
            bearerToken = accessToken
            return accessToken
        }
        guard let refreshToken = session.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines),
              !refreshToken.isEmpty else {
            return nil
        }
        let initialBackendURL = backendURL
        let initialAccount = accountIdentifier
        let initialToken = bearerToken
        func refreshIsCurrent() -> Bool {
            backendURL == initialBackendURL &&
                accountIdentifier == initialAccount &&
                bearerToken == initialToken &&
                (try? oidcSessionStore.loadSession()) == session
        }
        do {
            let refreshed = try await oidcAuthenticator.refreshAccessToken(refreshToken: refreshToken)
            guard refreshIsCurrent() else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
            try saveOIDCSession(refreshed)
            return refreshed.accessToken
        } catch WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn {
            guard refreshIsCurrent() else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
            try? oidcSessionStore.deleteSession()
            try? tokenStore.deleteToken()
            bearerToken = ""
            tokenStorageMessage = WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn.userMessage
            throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        }
    }

    func pause() {
        isPaused = true
        defaults.set(true, forKey: Self.pausedDefaultsKey)
    }

    func resume() {
        isPaused = false
        defaults.set(false, forKey: Self.pausedDefaultsKey)
        postReadinessChangedIfForegroundAutoSyncEnabled()
    }

    func setForegroundAutoSyncEnabled(_ enabled: Bool) {
        foregroundAutoSyncEnabled = enabled
        defaults.set(enabled, forKey: Self.foregroundAutoSyncEnabledDefaultsKey)
        if enabled {
            NotificationCenter.default.post(name: .webCDLSyncForegroundAutoSyncEnabled, object: nil)
        } else {
            NotificationCenter.default.post(name: .webCDLSyncForegroundAutoSyncDisabled, object: nil)
        }
    }

    func setBackgroundPullRefreshEnabled(_ enabled: Bool) {
        backgroundPullRefreshEnabled = enabled
        defaults.set(enabled, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        if enabled {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundPullRefreshEnabled, object: nil)
        } else {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundPullRefreshDisabled, object: nil)
        }
    }

    func setBackgroundUploadRetryEnabled(_ enabled: Bool) {
        backgroundUploadRetryEnabled = enabled
        defaults.set(enabled, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        if enabled {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundUploadRetryEnabled, object: nil)
        } else {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundUploadRetryDisabled, object: nil)
        }
    }

    func setDeviceRecordPushEnabled(_ enabled: Bool) {
        deviceRecordPushEnabled = enabled
        defaults.set(enabled, forKey: Self.deviceRecordPushEnabledDefaultsKey)
    }

    func setCompleteSnapshotSyncApproved(_ approved: Bool) {
        guard approved else {
            completeSnapshotSyncApproved = false
            clearCompleteSnapshotApproval()
            setBackgroundPullRefreshEnabled(false)
            setBackgroundUploadRetryEnabled(false)
            return
        }
        guard canApproveCompleteSnapshotSyncTarget,
              let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey),
              let savedAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey) else {
            completeSnapshotSyncApproved = false
            clearCompleteSnapshotApproval()
            return
        }
        completeSnapshotSyncApproved = true
        persistCompleteSnapshotApproval(
            backendURL: savedBackendURL,
            accountIdentifier: savedAccount
        )
        postReadinessChangedIfForegroundAutoSyncEnabled()
    }

    func disconnectAndClearLocalState() throws {
        try tokenStore.deleteToken()
        try oidcSessionStore.deleteSession()
        for scope in stateScopesForDisconnect() {
            WebCDLSyncStateStore(
                defaults: defaults,
                backendIdentifier: scope.backendIdentifier,
                accountIdentifier: scope.accountIdentifier
            ).clear()
        }
        bearerToken = ""
        verifiedArchiveRole = nil
        isPaused = true
        let wasForegroundAutoSyncEnabled = foregroundAutoSyncEnabled
        foregroundAutoSyncEnabled = false
        let wasBackgroundPullRefreshEnabled = backgroundPullRefreshEnabled
        backgroundPullRefreshEnabled = false
        let wasBackgroundUploadRetryEnabled = backgroundUploadRetryEnabled
        backgroundUploadRetryEnabled = false
        completeSnapshotSyncApproved = false
        defaults.set(true, forKey: Self.pausedDefaultsKey)
        defaults.set(false, forKey: Self.foregroundAutoSyncEnabledDefaultsKey)
        defaults.set(false, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        defaults.set(false, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        if wasForegroundAutoSyncEnabled {
            NotificationCenter.default.post(name: .webCDLSyncForegroundAutoSyncDisabled, object: nil)
        }
        if wasBackgroundPullRefreshEnabled {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundPullRefreshDisabled, object: nil)
        }
        if wasBackgroundUploadRetryEnabled {
            NotificationCenter.default.post(name: .webCDLSyncBackgroundUploadRetryDisabled, object: nil)
        }
        clearCompleteSnapshotApproval()
        clearStoredSyncStatus()
        tokenStorageMessage = nil
    }

    private func clearStoredSyncStatus() {
        WebCDLSyncForegroundAutoRunner.clearStatus(defaults: defaults)
        WebCDLSyncForegroundRefreshScheduler.clearStatus(defaults: defaults)
        WebCDLSyncBackgroundRefreshScheduler.clearStatus(defaults: defaults)
    }

    @MainActor
    private func saveOIDCSession(_ session: WebCDLSyncOIDCTokenSession) throws {
        let normalizedToken = session.accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedToken.isEmpty else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
        }
        try oidcSessionStore.saveSession(session)
        try tokenStore.saveToken(normalizedToken)
        bearerToken = normalizedToken
        tokenStorageMessage = nil
    }

    private func postReadinessChangedIfForegroundAutoSyncEnabled() {
        guard foregroundAutoSyncEnabled else { return }
        NotificationCenter.default.post(name: .webCDLSyncReadinessChanged, object: nil)
    }

    private func stateScopesForDisconnect() -> [WebCDLSyncStateScope] {
        let savedBackend = defaults.string(forKey: Self.backendURLDefaultsKey) ?? WebCDLSyncClient.defaultBackendURLString
        let savedAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey) ?? accountIdentifier
        let editedBackend = backendURL
        let editedAccount = accountIdentifier
        var scopes: [WebCDLSyncStateScope] = []

        for candidate in [
            WebCDLSyncStateScope(backendIdentifier: savedBackend, accountIdentifier: savedAccount),
            WebCDLSyncStateScope(backendIdentifier: editedBackend, accountIdentifier: editedAccount)
        ] {
            guard !scopes.contains(candidate) else { continue }
            scopes.append(candidate)
        }
        return scopes
    }

    private func normalizedBackendURL(from rawValue: String) throws -> String {
        let url: URL
        do {
            url = try WebCDLSyncClient.validatedBaseURL(Self.migratedBackendURLString(from: rawValue))
        } catch {
            throw WebCDLSyncConnectionError.invalidBackendURL
        }
        guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            throw WebCDLSyncConnectionError.invalidBackendURL
        }
        if components.path == "/" {
            components.path = ""
        }
        components.query = nil
        components.fragment = nil
        guard let normalizedURL = components.url else {
            throw WebCDLSyncConnectionError.invalidBackendURL
        }
        return normalizedURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private static func migratedBackendURLString(from rawValue: String?) -> String {
        guard let rawValue else {
            return WebCDLSyncClient.defaultBackendURLString
        }
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let url = URL(string: trimmed),
              url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(),
              legacyProdRehearsalBackendHosts.contains(host) else {
            return trimmed.isEmpty ? WebCDLSyncClient.defaultBackendURLString : trimmed
        }

        let path = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard path.isEmpty else {
            return trimmed
        }
        return WebCDLSyncClient.defaultBackendURLString
    }

    private func resetCompleteSnapshotApprovalIfScopeChanged(
        normalizedBackendURL: String,
        normalizedAccount: String? = nil
    ) {
        let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey)
        let savedAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey)
        let backendChanged = savedBackendURL != normalizedBackendURL
        let accountChanged = normalizedAccount != nil && savedAccount != normalizedAccount

        if backendChanged || accountChanged {
            completeSnapshotSyncApproved = false
            clearCompleteSnapshotApproval()
            setBackgroundPullRefreshEnabled(false)
            setBackgroundUploadRetryEnabled(false)
        }
    }

    private func persistCompleteSnapshotApproval(
        backendURL: String,
        accountIdentifier: String
    ) {
        defaults.set(true, forKey: Self.completeSnapshotApprovalDefaultsKey)
        defaults.set(backendURL, forKey: Self.completeSnapshotApprovalBackendDefaultsKey)
        defaults.set(accountIdentifier, forKey: Self.completeSnapshotApprovalAccountDefaultsKey)
    }

    private func clearCompleteSnapshotApproval() {
        defaults.set(false, forKey: Self.completeSnapshotApprovalDefaultsKey)
        defaults.removeObject(forKey: Self.completeSnapshotApprovalBackendDefaultsKey)
        defaults.removeObject(forKey: Self.completeSnapshotApprovalAccountDefaultsKey)
    }

    private static func savedCompleteSnapshotApprovalMatchesCurrentScope(defaults: UserDefaults) -> Bool {
        guard defaults.bool(forKey: completeSnapshotApprovalDefaultsKey),
              let savedBackendURL = defaults.string(forKey: backendURLDefaultsKey),
              let savedAccount = defaults.string(forKey: accountIdentifierDefaultsKey),
              let approvedBackendURL = defaults.string(forKey: completeSnapshotApprovalBackendDefaultsKey),
              let approvedAccount = defaults.string(forKey: completeSnapshotApprovalAccountDefaultsKey) else {
            return false
        }
        return savedBackendURL == approvedBackendURL && savedAccount == approvedAccount
    }
}

private struct WebCDLSyncStateScope: Equatable {
    var backendIdentifier: String
    var accountIdentifier: String

    init(backendIdentifier: String, accountIdentifier: String) {
        self.backendIdentifier = WebCDLSyncStateScope.normalizedBackendIdentifier(backendIdentifier)
        self.accountIdentifier = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedBackendIdentifier(_ value: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = try? WebCDLSyncClient.validatedBaseURL(trimmed),
              var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return trimmed
        }
        if components.path == "/" {
            components.path = ""
        }
        components.query = nil
        components.fragment = nil
        return components.url?.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) ?? trimmed
    }
}
