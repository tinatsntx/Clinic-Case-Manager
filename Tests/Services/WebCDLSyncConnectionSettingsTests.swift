import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncConnectionSettingsTests: XCTestCase {
    #if !WEB_CDL_SYNC_PILOT
    func testFeatureGateDefaultsOffWithoutPilotCompilerFlag() {
        XCTAssertFalse(WebCDLSyncFeature.isEnabled)
    }
    #endif

    func testDefaultsToPausedDisabledConnectionShell() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )

        XCTAssertEqual(settings.backendURL, WebCDLSyncClient.defaultBackendURLString)
        XCTAssertTrue(settings.isPaused)
        #if WEB_CDL_SYNC_PILOT
        XCTAssertTrue(settings.syncFeatureEnabled)
        XCTAssertEqual(settings.statusTitle, "Paused")
        #else
        XCTAssertFalse(settings.syncFeatureEnabled)
        XCTAssertEqual(settings.statusTitle, "Disabled in this build")
        #endif
        XCTAssertFalse(settings.hasStoredToken)
    }

    func testSaveRejectsUnapprovedBackendWithoutSavingToken() throws {
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: tokenStore
        )
        settings.backendURL = "https://sync.example.com"
        settings.accountIdentifier = "synthetic-admin"
        settings.bearerToken = "local-secret-token"

        XCTAssertThrowsError(try settings.saveSettings()) { error in
            XCTAssertEqual(error as? WebCDLSyncConnectionError, .invalidBackendURL)
        }
        XCTAssertEqual(tokenStore.token, "")
    }

    func testSaveRequiresLocalAccountLabel() throws {
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = "   "
        settings.bearerToken = "local-secret-token"

        XCTAssertThrowsError(try settings.saveSettings()) { error in
            XCTAssertEqual(error as? WebCDLSyncConnectionError, .missingAccountIdentifier)
        }
    }

    func testSaveStoresTrimmedConnectionSettingsAndToken() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = "  synthetic-admin  "
        settings.bearerToken = "  local-secret-token  "
        settings.isPaused = false

        try settings.saveSettings()

        XCTAssertEqual(settings.backendURL, "https://api.cliniccasemanager.app")
        XCTAssertEqual(settings.accountIdentifier, "synthetic-admin")
        XCTAssertEqual(settings.bearerToken, "local-secret-token")
        XCTAssertEqual(tokenStore.token, "local-secret-token")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey), "https://api.cliniccasemanager.app")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey), "synthetic-admin")
        XCTAssertEqual(defaults.bool(forKey: WebCDLSyncConnectionSettings.pausedDefaultsKey), false)
        XCTAssertNil(defaults.string(forKey: "web-cdl-sync-bearer-token"))
    }

    func testDisconnectClearsTokenAndScopedSyncState() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "local-secret-token")
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "synthetic-admin"
        settings.isPaused = false
        try settings.saveSettings()

        let stateStore = WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "synthetic-admin"
        )
        try stateStore.save(WebCDLSyncState(
            lastPullCursor: "opaque-cursor",
            lastSuccessfulSyncAt: Date(timeIntervalSince1970: 1),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: ["00000000-0000-0000-0000-000000000001": 2]
        ))
        defaults.set(Date(timeIntervalSince1970: 3), forKey: WebCDLSyncForegroundAutoRunner.lastEvaluationDefaultsKey)
        defaults.set(
            WebCDLSyncForegroundAutoRunStatus.Outcome.synced.rawValue,
            forKey: WebCDLSyncForegroundAutoRunner.lastOutcomeDefaultsKey
        )

        try settings.disconnectAndClearLocalState()

        XCTAssertEqual(settings.bearerToken, "")
        XCTAssertEqual(tokenStore.token, "")
        XCTAssertTrue(settings.isPaused)
        XCTAssertEqual(stateStore.load(), .empty)
        XCTAssertEqual(WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).outcome, .none)
    }

    func testDisconnectClearsSavedStateWhenFieldsHaveUnsavedEdits() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "local-secret-token")
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = "synthetic-admin"
        settings.bearerToken = "local-secret-token"
        try settings.saveSettings()

        let savedStateStore = WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "synthetic-admin"
        )
        try savedStateStore.save(WebCDLSyncState(
            lastPullCursor: "saved-cursor",
            lastSuccessfulSyncAt: Date(timeIntervalSince1970: 2),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: ["00000000-0000-0000-0000-000000000002": 3]
        ))

        settings.backendURL = "https://api.cliniccasemanager.app/draft"
        settings.accountIdentifier = "draft-account"

        try settings.disconnectAndClearLocalState()

        XCTAssertEqual(savedStateStore.load(), .empty)
        XCTAssertEqual(tokenStore.token, "")
        XCTAssertTrue(settings.isPaused)
    }

    private func makeDefaults() -> UserDefaults {
        let suiteName = "WebCDLSyncConnectionSettingsTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        return defaults
    }
}

private final class MemoryWebCDLSyncTokenStore: WebCDLSyncSecureTokenStoring {
    var token: String

    init(initialToken: String = "") {
        token = initialToken
    }

    func loadToken() throws -> String {
        token
    }

    func saveToken(_ token: String) throws {
        self.token = token.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func deleteToken() throws {
        token = ""
    }
}
