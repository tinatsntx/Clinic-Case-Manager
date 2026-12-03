import Combine
import CryptoKit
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
    private static let cacheLock = NSLock()
    private static var hasCachedToken = false
    private static var cachedToken = ""

    static func invalidateCache() {
        cacheLock.lock()
        hasCachedToken = false
        cachedToken = ""
        cacheLock.unlock()
    }

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    func loadToken() throws -> String {
        Self.cacheLock.lock()
        if Self.hasCachedToken {
            let value = Self.cachedToken
            Self.cacheLock.unlock()
            return value
        }
        Self.cacheLock.unlock()

        var query = Self.baseQuery
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        let loaded: String
        switch status {
        case errSecSuccess:
            if let data = item as? Data {
                loaded = String(data: data, encoding: .utf8) ?? ""
            } else {
                loaded = ""
            }
        case errSecItemNotFound:
            loaded = ""
        default:
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedToken = loaded
        Self.hasCachedToken = true
        Self.cacheLock.unlock()
        return loaded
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
            Self.invalidateCache()
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedToken = normalized
        Self.hasCachedToken = true
        Self.cacheLock.unlock()
    }

    func deleteToken() throws {
        let status = SecItemDelete(Self.baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            Self.invalidateCache()
            throw WebCDLSyncConnectionError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedToken = ""
        Self.hasCachedToken = true
        Self.cacheLock.unlock()
    }
}

final class WebCDLSyncConnectionSettings: ObservableObject {
    static let shared: WebCDLSyncConnectionSettings = {
        #if DEBUG && targetEnvironment(simulator)
        if AppUITestConfiguration.usesFirstRunSetup {
            return FirstRunSetupUITestBackend.makeConnectionSettings()
        }
        #endif
        return WebCDLSyncConnectionSettings(observesSavedOIDCCredentials: true)
    }()

    private static let oidcCredentialsChanged = Notification.Name("WebCDLSyncOIDCCredentialsChanged")
    private static let editingSignInRequiredDefaultsKey = "WebCDLSyncEditingSignInRequired"
    private static let editingIdentityDefaultsKey = "WebCDLSyncVerifiedEditingIdentity"
    private static let archiveRoleLifetime: TimeInterval = 10 * 60
    private static let archiveRoleRefreshInterval: TimeInterval = 5 * 60
    private static let archiveRoleRetryInterval: TimeInterval = 30

    private struct OIDCRefresh {
        let session: WebCDLSyncOIDCTokenSession
        let task: Task<WebCDLSyncOIDCTokenSession, Error>
    }

    @MainActor private static var oidcRefreshes: [ArchiveRoleScope: OIDCRefresh] = [:]

    static let backendURLDefaultsKey = "WebCDLSyncBackendURL"
    static let accountIdentifierDefaultsKey = "WebCDLSyncAccountIdentifier"
    static let pausedDefaultsKey = "WebCDLSyncPaused"
    static let foregroundAutoSyncEnabledDefaultsKey = "WebCDLSyncForegroundAutoSyncEnabled"
    static let backgroundPullRefreshEnabledDefaultsKey = "WebCDLSyncBackgroundPullRefreshEnabled"
    static let backgroundUploadRetryEnabledDefaultsKey = "WebCDLSyncBackgroundUploadRetryEnabled"
    static let completeSnapshotApprovalDefaultsKey = "WebCDLSyncCompleteSnapshotApproved"
    static let deviceRecordPushPreferenceDefaultsKey = "WebCDLDeviceRecordPushPreference"
    static let completeSnapshotApprovalBackendDefaultsKey = "WebCDLSyncCompleteSnapshotApprovedBackendURL"
    static let completeSnapshotApprovalAccountDefaultsKey = "WebCDLSyncCompleteSnapshotApprovedAccountIdentifier"
    private static let legacyProdRehearsalBackendHosts: Set<String> = [
        "clinic-case-manager-sync-backend-prod.onrender.com",
        "clinic-case-manager-sync-backend-prod-rehearsal.onrender.com"
    ]

    @Published var backendURL: String {
        didSet { if backendURL != oldValue { invalidateArchiveRole() } }
    }
    @Published var accountIdentifier: String {
        didSet { if accountIdentifier != oldValue { invalidateArchiveRole() } }
    }
    @Published var bearerToken: String {
        didSet {
            if bearerToken != oldValue && !isAdoptingRotatedToken { invalidateArchiveRole() }
        }
    }
    @Published var isPaused: Bool
    @Published var foregroundAutoSyncEnabled: Bool
    @Published var backgroundPullRefreshEnabled: Bool
    @Published var backgroundUploadRetryEnabled: Bool
    @Published var completeSnapshotSyncApproved: Bool
    @Published private(set) var deviceRecordPushEnabled: Bool
    @Published private(set) var tokenStorageMessage: String?
    @Published private var verifiedArchiveRole: (
        scope: ArchiveRoleScope, role: String, identity: SignedInIdentityStore?,
        expiresAt: Date, staffAccessExpiresAt: Date?
    )?
    private var archiveRoleRefreshAfter: Date?
    private var archiveRoleCredentialGeneration = UUID()
    private var activeArchiveRoleCheck: UUID?
    @Published private(set) var engineeringDraftRevision = UUID()
    private var isAdoptingRotatedToken = false
    private var oidcCredentialsObservation: AnyCancellable?

    struct ArchiveRoleScope: Hashable {
        let backendURL: String
        let accountIdentifier: String
    }

    private struct SavedEditingIdentity: Codable {
        let credentialScope: Data
        let actorID: String
        let name: String
    }

    private struct CredentialScopeHashCacheKey: Equatable {
        let backendURL: String
        let accountIdentifier: String
        let isOIDC: Bool
        let tokenValue: String
    }

    private var cachedEditingIdentityBytes: Data?
    private var cachedEditingIdentityDecoded: SavedEditingIdentity?
    private var cachedCredentialScopeKey: CredentialScopeHashCacheKey?
    private var cachedCredentialScopeHash: Data?

    private let defaults: UserDefaults
    private let tokenStore: WebCDLSyncSecureTokenStoring
    private let oidcSessionStore: WebCDLSyncOIDCSessionStoring
    private let oidcAuthenticator: WebCDLSyncOIDCAuthenticating
    let syncHTTPClient: WebCDLSyncHTTPClient
    private let now: () -> Date
    private let syncFeatureEnabledOverride: Bool?

    init(
        defaults: UserDefaults = .standard,
        tokenStore: WebCDLSyncSecureTokenStoring = WebCDLSyncKeychainTokenStore(),
        oidcSessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore(),
        oidcAuthenticator: WebCDLSyncOIDCAuthenticating = WebCDLSyncOIDCDeviceCodeAuthenticator(),
        syncHTTPClient: WebCDLSyncHTTPClient = URLSessionWebCDLSyncHTTPClient.shared,
        now: @escaping () -> Date = Date.init,
        syncFeatureEnabled: Bool? = nil,
        observesSavedOIDCCredentials: Bool = false
    ) {
        self.defaults = defaults
        let uiTestCredentials = AppUITestConfiguration.isEnabled ? WebCDLSyncUITestCredentialStore() : nil
        let activeTokenStore = uiTestCredentials.map { $0 as WebCDLSyncSecureTokenStoring } ?? tokenStore
        let activeSessionStore = uiTestCredentials.map { $0 as WebCDLSyncOIDCSessionStoring } ?? oidcSessionStore
        self.tokenStore = activeTokenStore
        self.oidcSessionStore = activeSessionStore
        self.oidcAuthenticator = oidcAuthenticator
        self.syncHTTPClient = syncHTTPClient
        self.now = now
        self.syncFeatureEnabledOverride = syncFeatureEnabled ?? (uiTestCredentials == nil ? nil : false)
        let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey)
        let initialBackendURL = Self.migratedBackendURLString(from: savedBackendURL)
        backendURL = initialBackendURL
        if let savedBackendURL, savedBackendURL != initialBackendURL {
            defaults.removeObject(forKey: Self.editingIdentityDefaultsKey)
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
        // Earlier builds saved an implicit false under the legacy key.
        deviceRecordPushEnabled = defaults.object(forKey: Self.deviceRecordPushPreferenceDefaultsKey) as? Bool ?? true
        if !savedCompleteSnapshotSyncApproved && savedBackgroundPullRefreshEnabled {
            defaults.set(false, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        }
        if !savedCompleteSnapshotSyncApproved && savedBackgroundUploadRetryEnabled {
            defaults.set(false, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
        }

        let loadedSession: WebCDLSyncOIDCTokenSession?
        var storageMessage: String?
        do {
            loadedSession = try activeSessionStore.loadSession()
        } catch {
            loadedSession = nil
            storageMessage = "Saved Microsoft Entra sign-in could not be read. Sign in again before any future sync pilot."
        }

        do {
            let storedToken = try activeTokenStore.loadToken()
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
        if hasStoredToken || completeSnapshotSyncApproved { rememberEditingConnection() }
        if observesSavedOIDCCredentials {
            oidcCredentialsObservation = NotificationCenter.default.publisher(for: Self.oidcCredentialsChanged, object: defaults)
                .sink { [weak self] notification in
                    // OIDC credential writers always publish on the main actor.
                    self?.reloadSavedOIDCCredentials(previousAccessToken: notification.userInfo?["previousAccessToken"] as? String)
                }
        }
    }

    var syncFeatureEnabled: Bool {
        syncFeatureEnabledOverride ?? WebCDLSyncFeature.isEnabled
    }

    var hasConfiguredConnection: Bool {
        func hasValue(_ key: String) -> Bool {
            guard let value = defaults.string(forKey: key) else { return false }
            return !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }

        // A bundled URL is a suggestion, while a saved URL represents configuration.
        return hasValue(Self.backendURLDefaultsKey) ||
            hasValue(Self.accountIdentifierDefaultsKey) ||
            defaults.bool(forKey: Self.editingSignInRequiredDefaultsKey) ||
            defaults.bool(forKey: Self.completeSnapshotApprovalDefaultsKey) ||
            hasStoredToken || hasRecoverableOIDCSession || tokenStorageMessage != nil
    }

    var hasStoredToken: Bool {
        !bearerToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var archiveRoleScope: ArchiveRoleScope? {
        guard syncFeatureEnabled, hasStoredToken else { return nil }
        let account = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return nil }
        return ArchiveRoleScope(backendURL: backendURL, accountIdentifier: account)
    }

    var requiresSignInForCaseAndLabEditing: Bool {
        syncFeatureEnabled && (hasStoredToken || completeSnapshotSyncApproved ||
            defaults.bool(forKey: Self.editingSignInRequiredDefaultsKey))
    }

    private func rememberEditingConnection() {
        // An expired session or an unsaved credential edit leaves the phone connected.
        guard syncFeatureEnabled, !defaults.bool(forKey: Self.editingSignInRequiredDefaultsKey) else { return }
        defaults.set(true, forKey: Self.editingSignInRequiredDefaultsKey)
    }

    var signedInIdentity: CaseLabAuditActor? {
        guard let scope = archiveRoleScope else { return nil }
        if let credentialScope = savedEditingCredentialScope(for: scope),
           let saved = savedEditingIdentity,
           saved.credentialScope == credentialScope {
            return CaseLabAuditActor(id: saved.actorID, name: saved.name)
        }
        // Legacy OIDC sessions without a refresh token can edit after verification
        // while their access token remains valid. They cannot resume offline.
        guard let verification = verifiedArchiveRole, verification.scope == scope,
              let session = try? oidcSessionStore.loadSession(), !hasRefreshableOIDCSession,
              session.usableAccessToken(now: now(), refreshLeeway: 0) == bearerToken else { return nil }
        return verification.identity?.actor
    }

    private var savedEditingIdentity: SavedEditingIdentity? {
        guard let data = defaults.data(forKey: Self.editingIdentityDefaultsKey) else {
            cachedEditingIdentityBytes = nil
            cachedEditingIdentityDecoded = nil
            return nil
        }
        if cachedEditingIdentityBytes == data {
            return cachedEditingIdentityDecoded
        }
        let decoded = try? JSONDecoder().decode(SavedEditingIdentity.self, from: data)
        cachedEditingIdentityBytes = data
        cachedEditingIdentityDecoded = decoded
        return decoded
    }

    private func savedEditingCredentialScope(for scope: ArchiveRoleScope) -> Data? {
        let savedBackend = defaults.string(forKey: Self.backendURLDefaultsKey) ?? WebCDLSyncClient.defaultBackendURLString
        guard scope.backendURL == savedBackend,
              scope.accountIdentifier == defaults.string(forKey: Self.accountIdentifierDefaultsKey) else { return nil }

        let cacheKey: CredentialScopeHashCacheKey
        let credential: [String]
        if let session = try? oidcSessionStore.loadSession(), session.accessToken == bearerToken {
            guard let refreshToken = session.refreshToken,
                  !refreshToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
            // Validated against the verified OIDC actor when the identity is cached.
            // Access and refresh tokens can rotate without changing this account.
            cacheKey = CredentialScopeHashCacheKey(
                backendURL: scope.backendURL,
                accountIdentifier: scope.accountIdentifier,
                isOIDC: true,
                tokenValue: ""
            )
            credential = ["oidc"]
        } else {
            guard (try? tokenStore.loadToken()) == bearerToken else { return nil }
            cacheKey = CredentialScopeHashCacheKey(
                backendURL: scope.backendURL,
                accountIdentifier: scope.accountIdentifier,
                isOIDC: false,
                tokenValue: bearerToken
            )
            credential = ["token", bearerToken]
        }

        if cachedCredentialScopeKey == cacheKey, let cachedHash = cachedCredentialScopeHash {
            return cachedHash
        }
        guard let encoded = try? JSONEncoder().encode([scope.backendURL, scope.accountIdentifier] + credential) else { return nil }
        let hash = Data(SHA256.hash(data: encoded))
        cachedCredentialScopeKey = cacheKey
        cachedCredentialScopeHash = hash
        return hash
    }

    var caseAndLabEditor: CaseLabAuditActor? {
        guard requiresSignInForCaseAndLabEditing else {
            return CaseLabAuditActor(id: nil, name: CDLCaseAuditService.actorName)
        }
        return signedInIdentity
    }

    var caseAndLabEditingDeniedMessage: String? {
        caseAndLabEditor == nil ? SignedInIdentityStore.editingDeniedMessage : nil
    }

    var canDeleteCDLCase: Bool {
        guard requiresSignInForCaseAndLabEditing else { return true }
        return currentArchiveRole == "admin"
    }

    var staffVisibility: StaffVisibility {
        let requiresSignIn = requiresSignInForCaseAndLabEditing
        guard requiresSignIn,
              let role = currentArchiveRole,
              let staffAccessExpiresAt = verifiedArchiveRole?.staffAccessExpiresAt,
              staffAccessExpiresAt > now(),
              let verifiedID = verifiedArchiveRole?.identity?.actor.id,
              signedInIdentity?.id == verifiedID else {
            return StaffVisibility(requiresSignIn: requiresSignIn, verifiedRole: nil)
        }
        return StaffVisibility(requiresSignIn: true, verifiedRole: role)
    }

    var canResolveSyncConflicts: Bool {
        archiveRoleScope != nil && staffVisibility.canResolveSyncConflicts
    }

    @MainActor
    func conflictResolutionAuthorization() -> @MainActor () -> Bool {
        let scope = archiveRoleScope
        let generation = archiveRoleCredentialGeneration
        let actorID = signedInIdentity?.id
        return {
            guard scope != nil, actorID != nil else { return false }
            return self.archiveRoleScope == scope &&
                self.archiveRoleCredentialGeneration == generation &&
                self.signedInIdentity?.id == actorID &&
                self.canResolveSyncConflicts
        }
    }

    @MainActor
    func deviceRecordPushAuthorization() -> @MainActor () -> Bool {
        let canWrite = conflictResolutionAuthorization()
        return {
            self.deviceRecordPushEnabled && self.completeSnapshotSyncApproved && !self.isPaused && canWrite()
        }
    }

    var caseDeletionDeniedMessage: String? {
        guard !canDeleteCDLCase else { return nil }
        if currentArchiveRole == nil {
            return "Couldn’t verify case deletion permissions. Try again in a moment."
        }
        return "Only sync admins can delete cases on this iPhone."
    }

    private var currentArchiveRole: String? {
        guard let verifiedArchiveRole,
              verifiedArchiveRole.scope == archiveRoleScope,
              verifiedArchiveRole.expiresAt > now() else { return nil }
        return verifiedArchiveRole.role
    }

    @MainActor
    func monitorArchiveRole() async {
        await refreshArchiveRole(force: true)
        while !Task.isCancelled {
            do {
                try await Task.sleep(for: .seconds(Self.archiveRoleRetryInterval))
            } catch {
                return
            }
            await refreshArchiveRole()
        }
    }

    @MainActor
    func refreshArchiveRole(force: Bool = false) async {
        guard let scope = archiveRoleScope, !Task.isCancelled else { return }
        if let expiresAt = verifiedArchiveRole?.staffAccessExpiresAt, expiresAt <= now() {
            // Publish the visibility change before awaiting revalidation on foreground entry.
            verifiedArchiveRole?.staffAccessExpiresAt = nil
        }
        if !force, let archiveRoleRefreshAfter, archiveRoleRefreshAfter > now() { return }
        archiveRoleRefreshAfter = now().addingTimeInterval(Self.archiveRoleRetryInterval)
        let initialCredentialGeneration = archiveRoleCredentialGeneration
        let check = UUID()
        activeArchiveRoleCheck = check
        defer {
            if activeArchiveRoleCheck == check { activeArchiveRoleCheck = nil }
        }
        var attemptedCredential: (token: String, generation: UUID)?
        do {
            let accessToken = try await validAccessTokenForSync()
            guard archiveRoleScope == scope, activeArchiveRoleCheck == check, !Task.isCancelled else { return }
            guard let token = accessToken else {
                if archiveRoleCredentialGeneration == initialCredentialGeneration {
                    verifiedArchiveRole?.staffAccessExpiresAt = nil
                }
                return
            }
            guard bearerToken == token else { return }
            let credentialGeneration = archiveRoleCredentialGeneration
            attemptedCredential = (token, credentialGeneration)
            let client = try WebCDLSyncClient(
                baseURLString: scope.backendURL,
                allowTestHosts: AppUITestConfiguration.usesFirstRunSetup,
                httpClient: syncHTTPClient,
                authTokenProvider: { token }
            )
            let actor = try await client.me()
            guard archiveRoleScope == scope, archiveRoleCredentialGeneration == credentialGeneration,
                  activeArchiveRoleCheck == check, bearerToken == token, !Task.isCancelled else { return }
            if let session = try oidcSessionStore.loadSession(), session.accessToken == token,
               (actor.authMode != "oidc" || actor.id != scope.accountIdentifier) {
                clearEditingIdentity(for: scope)
                invalidateArchiveRole()
                return
            }
            cacheArchiveRole(actor, for: scope)
        } catch let error as WebCDLSyncError where error == .unauthorized || error == .insufficientRole {
            if let attemptedCredential, archiveRoleScope == scope,
               activeArchiveRoleCheck == check, !Task.isCancelled,
               archiveRoleCredentialGeneration == attemptedCredential.generation,
               bearerToken == attemptedCredential.token {
                clearEditingIdentity(for: scope)
                invalidateArchiveRole()
            }
        } catch {
            // Local attribution survives a failed check. Role-based controls need live verification.
            let generation = attemptedCredential?.generation ?? initialCredentialGeneration
            if !Task.isCancelled, archiveRoleScope == scope,
               activeArchiveRoleCheck == check, archiveRoleCredentialGeneration == generation {
                verifiedArchiveRole?.staffAccessExpiresAt = nil
            }
        }
    }

    private func cacheArchiveRole(_ actor: WebCDLSyncAuthenticatedActor, for scope: ArchiveRoleScope) {
        let identity = SignedInIdentityStore(actor)
        if let identity, let actorID = identity.actor.id,
           let credentialScope = savedEditingCredentialScope(for: scope) {
            let saved = SavedEditingIdentity(credentialScope: credentialScope, actorID: actorID, name: identity.actor.name)
            if let data = try? JSONEncoder().encode(saved) {
                defaults.set(data, forKey: Self.editingIdentityDefaultsKey)
            }
        } else if identity == nil {
            clearEditingIdentity(for: scope)
            // Ignore responses still in flight from before this denial.
            archiveRoleCredentialGeneration = UUID()
        }
        let verifiedAt = now()
        let expiresAt = verifiedAt.addingTimeInterval(Self.archiveRoleLifetime)
        var staffAccessExpiresAt = expiresAt
        var refreshAfter = verifiedAt.addingTimeInterval(Self.archiveRoleRefreshInterval)
        if let oidcSession = try? oidcSessionStore.loadSession(), oidcSession.accessToken == bearerToken {
            staffAccessExpiresAt = min(oidcSession.expiresAt, expiresAt)
            let refreshLead = Self.archiveRoleRetryInterval + WebCDLSyncOIDCTokenSession.defaultRefreshLeeway
            refreshAfter = min(refreshAfter, staffAccessExpiresAt.addingTimeInterval(-refreshLead))
        }
        if verifiedArchiveRole?.role == "admin",
           actor.role != "admin" || verifiedArchiveRole?.identity?.actor.id != identity?.actor.id {
            engineeringDraftRevision = UUID()
        }
        activeArchiveRoleCheck = nil
        verifiedArchiveRole = (scope, actor.role, identity, expiresAt, staffAccessExpiresAt)
        archiveRoleRefreshAfter = refreshAfter
    }

    private func clearEditingIdentity(for scope: ArchiveRoleScope? = nil) {
        if let scope {
            guard let credentialScope = savedEditingCredentialScope(for: scope),
                  savedEditingIdentity?.credentialScope == credentialScope else { return }
        }
        defaults.removeObject(forKey: Self.editingIdentityDefaultsKey)
    }

    private func invalidateArchiveRole() {
        engineeringDraftRevision = UUID()
        verifiedArchiveRole = nil
        archiveRoleRefreshAfter = nil
        activeArchiveRoleCheck = nil
        archiveRoleCredentialGeneration = UUID()
    }

    private func adoptRotatedOIDCToken(_ token: String) {
        isAdoptingRotatedToken = true
        bearerToken = token
        isAdoptingRotatedToken = false
    }

    private func reloadSavedOIDCCredentials(previousAccessToken: String?) {
        guard backendURL == (defaults.string(forKey: Self.backendURLDefaultsKey) ?? WebCDLSyncClient.defaultBackendURLString),
              accountIdentifier == (defaults.string(forKey: Self.accountIdentifierDefaultsKey) ?? ""),
              let storedToken = try? tokenStore.loadToken() else { return }
        if let previousAccessToken {
            guard bearerToken == previousAccessToken, storedToken != previousAccessToken, !storedToken.isEmpty else { return }
            adoptRotatedOIDCToken(storedToken)
        } else if bearerToken != storedToken {
            bearerToken = storedToken
        }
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
        try saveSettings(backendURL: backendURL, accountIdentifier: accountIdentifier, bearerToken: bearerToken)
    }

    func saveSettings(backendURL proposedURL: String, accountIdentifier proposedAccount: String, bearerToken proposedToken: String) throws {
        let normalizedBackendURL = try normalizedBackendURL(from: proposedURL)
        let normalizedAccount = proposedAccount.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedAccount.isEmpty else {
            throw WebCDLSyncConnectionError.missingAccountIdentifier
        }
        let normalizedToken = proposedToken.trimmingCharacters(in: .whitespacesAndNewlines)
        resetCompleteSnapshotApprovalIfScopeChanged(
            normalizedBackendURL: normalizedBackendURL,
            normalizedAccount: normalizedAccount
        )

        // Clear before replacing durable credentials so a partial save cannot
        // make attribution from a previous account available to a new session.
        if normalizedBackendURL != defaults.string(forKey: Self.backendURLDefaultsKey) ||
            normalizedAccount != defaults.string(forKey: Self.accountIdentifierDefaultsKey) ||
            normalizedToken != (try? tokenStore.loadToken()) {
            clearEditingIdentity()
        }
        try tokenStore.saveToken(normalizedToken)
        if !normalizedToken.isEmpty { rememberEditingConnection() }
        if let existingOIDCSession = try oidcSessionStore.loadSession(),
           existingOIDCSession.accessToken != normalizedToken {
            try oidcSessionStore.deleteSession()
        }
        backendURL = normalizedBackendURL
        accountIdentifier = normalizedAccount
        bearerToken = normalizedToken
        defaults.set(normalizedBackendURL, forKey: Self.backendURLDefaultsKey)
        defaults.set(normalizedAccount, forKey: Self.accountIdentifierDefaultsKey)
        if defaults === UserDefaults.standard { ClinicSettingsCache.shared.reload() }
        defaults.set(isPaused, forKey: Self.pausedDefaultsKey)
        defaults.set(foregroundAutoSyncEnabled, forKey: Self.foregroundAutoSyncEnabledDefaultsKey)
        defaults.set(backgroundPullRefreshEnabled, forKey: Self.backgroundPullRefreshEnabledDefaultsKey)
        defaults.set(backgroundUploadRetryEnabled, forKey: Self.backgroundUploadRetryEnabledDefaultsKey)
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

    func prepareOIDCSignIn(backendURL proposedURL: String? = nil) throws {
        let normalizedBackendURL = try normalizedBackendURL(from: proposedURL ?? backendURL)
        resetCompleteSnapshotApprovalIfScopeChanged(normalizedBackendURL: normalizedBackendURL)
        if normalizedBackendURL != defaults.string(forKey: Self.backendURLDefaultsKey) {
            clearEditingIdentity()
        }
        backendURL = normalizedBackendURL
        defaults.set(normalizedBackendURL, forKey: Self.backendURLDefaultsKey)
        if defaults === UserDefaults.standard { ClinicSettingsCache.shared.reload() }
        defaults.set(isPaused, forKey: Self.pausedDefaultsKey)
        tokenStorageMessage = nil
    }

    func validatedFirstRunAddress(_ address: String) throws -> String {
        guard !address.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw WebCDLSyncConnectionError.invalidBackendURL
        }
        return try normalizedBackendURL(from: address)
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
        let session = try await exchangeOIDCDeviceCode(challenge)
        clearEditingIdentity()
        invalidateArchiveRole()
        try saveOIDCSession(session)
        return session
    }

    func exchangeOIDCDeviceCode(
        _ challenge: WebCDLSyncOIDCDeviceCodeChallenge
    ) async throws -> WebCDLSyncOIDCTokenSession {
        guard syncFeatureEnabled else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }
        return try await oidcAuthenticator.pollForToken(challenge: challenge)
    }

    @MainActor
    func verifyFirstRunOIDCSession(_ session: WebCDLSyncOIDCTokenSession, backendURL: String) async throws {
        let address = try validatedFirstRunAddress(backendURL)
        // Allow a retry if saving this same session failed partway through.
        func canSaveSession() -> Bool {
            !hasConfiguredConnection || ((try? oidcSessionStore.loadSession()) == session &&
                (address == self.backendURL || defaults.string(forKey: Self.backendURLDefaultsKey) == nil))
        }
        guard syncFeatureEnabled, canSaveSession() else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        guard let token = session.usableAccessToken(now: now(), refreshLeeway: 0) else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        }
        let actor = try await fetchOIDCActor(backendURL: address, token: token)
        guard canSaveSession() else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        try saveOIDCSession(session)
        try prepareOIDCSignIn(backendURL: address)
        try approveVerifiedOIDCActor(actor, enableBackgroundSync: false)
        guard completeSnapshotSyncApproved else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
    }

    func firstRunStateStore() -> WebCDLSyncStateStore {
        WebCDLSyncStateStore(defaults: defaults, backendIdentifier: backendURL, accountIdentifier: accountIdentifier)
    }

    @MainActor
    func firstRunSyncClient() throws -> WebCDLSyncClient {
        try WebCDLSyncClient(
            baseURLString: backendURL,
            allowTestHosts: AppUITestConfiguration.usesFirstRunSetup,
            httpClient: syncHTTPClient,
            authTokenProvider: { try await self.validAccessTokenForSync() }
        )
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
              backendURL == originalBackendURL, accountIdentifier == originalAccount,
              bearerToken == token else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        let credentialGeneration = archiveRoleCredentialGeneration
        let actor: WebCDLSyncAuthenticatedActor
        do {
            actor = try await fetchOIDCActor(backendURL: originalBackendURL, token: token)
        } catch let error as WebCDLSyncError where error == .unauthorized || error == .insufficientRole {
            if backendURL == originalBackendURL, accountIdentifier == originalAccount,
               archiveRoleCredentialGeneration == credentialGeneration, bearerToken == token {
                if let scope = archiveRoleScope { clearEditingIdentity(for: scope) }
                invalidateArchiveRole()
            }
            throw error
        }
        guard backendURL == originalBackendURL, accountIdentifier == originalAccount,
              archiveRoleCredentialGeneration == credentialGeneration, bearerToken == token else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        try approveVerifiedOIDCActor(actor, enableBackgroundSync: true)
        return actor
    }

    @MainActor
    private func fetchOIDCActor(backendURL: String, token: String) async throws -> WebCDLSyncAuthenticatedActor {
        let client = try WebCDLSyncClient(
            baseURLString: backendURL,
            allowTestHosts: AppUITestConfiguration.usesFirstRunSetup,
            httpClient: syncHTTPClient,
            authTokenProvider: { token }
        )
        let actor = try await client.me()
        guard actor.authMode == "oidc",
              !actor.id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
        }
        return actor
    }

    @MainActor
    private func approveVerifiedOIDCActor(_ actor: WebCDLSyncAuthenticatedActor, enableBackgroundSync: Bool) throws {
        accountIdentifier = actor.id.trimmingCharacters(in: .whitespacesAndNewlines)
        try saveSettings()
        if let verifiedScope = archiveRoleScope {
            cacheArchiveRole(actor, for: verifiedScope)
        }
        setCompleteSnapshotSyncApproved(true)
        resume()
        clearStoredSyncStatus()
        setForegroundAutoSyncEnabled(true)
        if enableBackgroundSync {
            setBackgroundPullRefreshEnabled(true)
            setBackgroundUploadRetryEnabled(true)
        }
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

    /// Improvement uploads require a saved OIDC session and map a connection change to their own error.
    @MainActor
    func validOIDCAccessTokenForImprovementUpload() async throws -> String? {
        guard let session = try oidcSessionStore.loadSession() else { return nil }
        do {
            return try await validOIDCAccessToken(from: session)
        } catch WebCDLSyncConnectionError.backendIdentityVerificationFailed {
            throw ImprovementUploadConnectionChangedError()
        }
    }

    @MainActor
    private func validOIDCAccessToken(from session: WebCDLSyncOIDCTokenSession) async throws -> String? {
        if let accessToken = session.usableAccessToken(now: now()) {
            if bearerToken != accessToken { bearerToken = accessToken }
            return accessToken
        }
        guard let refreshToken = session.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines),
              !refreshToken.isEmpty else { return nil }

        let initialBackendURL = backendURL
        let initialAccount = accountIdentifier
        let initialToken = bearerToken
        let savedBackendURL = defaults.string(forKey: Self.backendURLDefaultsKey)
        let savedAccount = defaults.string(forKey: Self.accountIdentifierDefaultsKey)
        let key = ArchiveRoleScope(
            backendURL: savedBackendURL ?? initialBackendURL,
            accountIdentifier: savedAccount ?? initialAccount
        )
        @MainActor func connectionIsCurrent() -> Bool {
            backendURL == initialBackendURL && accountIdentifier == initialAccount &&
                defaults.string(forKey: Self.backendURLDefaultsKey) == savedBackendURL &&
                defaults.string(forKey: Self.accountIdentifierDefaultsKey) == savedAccount
        }

        let task: Task<WebCDLSyncOIDCTokenSession, Error>
        if let inFlight = Self.oidcRefreshes[key] {
            guard inFlight.session == session else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
            task = inFlight.task
        } else {
            task = Task { @MainActor in
                defer { Self.oidcRefreshes[key] = nil }
                // Joined callers on other instances share this result, so only durable
                // state shared by every instance (saved defaults and the stored session)
                // decides whether the rotated session is kept. The creating instance's
                // unsaved in-memory Settings edits only decide whether it adopts the
                // token itself; each caller re-checks its own state after the await.
                @MainActor func durableStateIsCurrent() -> Bool {
                    defaults.string(forKey: Self.backendURLDefaultsKey) == savedBackendURL &&
                        defaults.string(forKey: Self.accountIdentifierDefaultsKey) == savedAccount &&
                        (try? oidcSessionStore.loadSession()) == session
                }
                @MainActor func creatorMayAdopt() -> Bool {
                    connectionIsCurrent() && bearerToken == initialToken
                }
                guard durableStateIsCurrent() else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
                do {
                    let refreshed = try await oidcAuthenticator.refreshAccessToken(refreshToken: refreshToken)
                    guard durableStateIsCurrent() else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
                    if creatorMayAdopt() {
                        try saveOIDCSession(refreshed, replacing: session)
                    } else {
                        let normalizedToken = refreshed.accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !normalizedToken.isEmpty else { throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse }
                        try oidcSessionStore.saveSession(refreshed)
                        try tokenStore.saveToken(normalizedToken)
                        postOIDCCredentialsChanged(previousAccessToken: session.accessToken)
                    }
                    // Keychain serialization rounds the expiry date to milliseconds.
                    guard let stored = try oidcSessionStore.loadSession() else {
                        throw WebCDLSyncConnectionError.tokenStorageFailed
                    }
                    return stored
                } catch WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn {
                    guard durableStateIsCurrent() else { throw WebCDLSyncConnectionError.backendIdentityVerificationFailed }
                    clearEditingIdentity()
                    try? oidcSessionStore.deleteSession()
                    try? tokenStore.deleteToken()
                    if creatorMayAdopt() {
                        bearerToken = ""
                        tokenStorageMessage = WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn.userMessage
                    }
                    postOIDCCredentialsChanged()
                    throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
                }
            }
            Self.oidcRefreshes[key] = OIDCRefresh(session: session, task: task)
        }

        do {
            let refreshed = try await task.value
            let accessToken = refreshed.accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
            guard connectionIsCurrent(), (bearerToken == initialToken || bearerToken == accessToken),
                  (try? oidcSessionStore.loadSession()) == refreshed else {
                throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
            }
            if bearerToken != accessToken { adoptRotatedOIDCToken(accessToken) }
            tokenStorageMessage = nil
            return accessToken
        } catch WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn {
            guard connectionIsCurrent(), (bearerToken == initialToken || bearerToken.isEmpty),
                  try oidcSessionStore.loadSession() == nil else {
                throw WebCDLSyncConnectionError.backendIdentityVerificationFailed
            }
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
        defaults.set(enabled, forKey: Self.deviceRecordPushPreferenceDefaultsKey)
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
        rememberEditingConnection()
        persistCompleteSnapshotApproval(
            backendURL: savedBackendURL,
            accountIdentifier: savedAccount
        )
        postReadinessChangedIfForegroundAutoSyncEnabled()
    }

    func disconnectAndClearLocalState() throws {
        clearEditingIdentity()
        try tokenStore.deleteToken()
        try oidcSessionStore.deleteSession()
        defaults.removeObject(forKey: Self.editingSignInRequiredDefaultsKey)
        for scope in stateScopesForDisconnect() {
            WebCDLSyncStateStore(
                defaults: defaults,
                backendIdentifier: scope.backendIdentifier,
                accountIdentifier: scope.accountIdentifier
            ).clear()
        }
        if bearerToken.isEmpty {
            invalidateArchiveRole()
        } else {
            bearerToken = ""
        }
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
    private func saveOIDCSession(
        _ session: WebCDLSyncOIDCTokenSession,
        replacing previousSession: WebCDLSyncOIDCTokenSession? = nil
    ) throws {
        let normalizedToken = session.accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedToken.isEmpty else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
        }
        try oidcSessionStore.saveSession(session)
        try tokenStore.saveToken(normalizedToken)
        rememberEditingConnection()
        if let previousSession, bearerToken == previousSession.accessToken {
            adoptRotatedOIDCToken(normalizedToken)
        } else {
            bearerToken = normalizedToken
        }
        tokenStorageMessage = nil
        postOIDCCredentialsChanged(previousAccessToken: previousSession?.accessToken)
    }

    @MainActor
    private func postOIDCCredentialsChanged(previousAccessToken: String? = nil) {
        NotificationCenter.default.post(
            name: Self.oidcCredentialsChanged,
            object: defaults,
            userInfo: previousAccessToken.map { ["previousAccessToken": $0] }
        )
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
            url = try WebCDLSyncClient.validatedBaseURL(
                Self.migratedBackendURLString(from: rawValue),
                allowTestHosts: AppUITestConfiguration.usesFirstRunSetup
            )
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

// UI-test launches must never inherit or modify simulator Keychain credentials.
private final class WebCDLSyncUITestCredentialStore: WebCDLSyncSecureTokenStoring, WebCDLSyncOIDCSessionStoring {
    private var token = ""
    private var session: WebCDLSyncOIDCTokenSession?

    func loadToken() -> String { token }
    func saveToken(_ token: String) { self.token = token }
    func deleteToken() { token = "" }

    func loadSession() -> WebCDLSyncOIDCTokenSession? { session }
    func saveSession(_ session: WebCDLSyncOIDCTokenSession) { self.session = session }
    func deleteSession() { session = nil }
}
