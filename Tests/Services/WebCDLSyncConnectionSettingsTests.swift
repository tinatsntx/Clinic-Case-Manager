import Combine
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncConnectionSettingsTests: XCTestCase {
    func testVerifiedPersonIsRecordedInCaseAndLabHistorySeparatelyFromTechnician() async throws {
        let now = Date(timeIntervalSince1970: 1_000)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "synthetic-access", refreshToken: nil,
            expiresAt: now.addingTimeInterval(3_600), tokenType: "Bearer", scope: nil
        )
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: session),
            syncHTTPClient: MemoryWebCDLSyncHTTPClient(
                responses: [
                    (200, """
                    {"id":"sample-staff","role":"operator","email":"staff@example.invalid","displayName":" Sample Staff ","authMode":"oidc"}
                    """),
                    (200, """
                    {"id":"sample-staff","role":"operator","email":"staff@example.invalid","authMode":"oidc"}
                    """),
                    (401, "{}")
                ]
            ),
            now: { now },
            syncFeatureEnabled: true
        )
        settings.accountIdentifier = "sample-staff"
        XCTAssertNil(settings.caseAndLabEditor)
        await settings.refreshArchiveRole()
        let editor = try XCTUnwrap(settings.caseAndLabEditor)
        XCTAssertEqual(editor, CaseLabAuditActor(id: "sample-staff", name: "Sample Staff"))

        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let fictionalCaseID = UUID()
        CDLCaseAuditService.log(
            caseID: fictionalCaseID, action: "received", details: "Fictional case received",
            actor: editor, in: directory
        )
        let row = LabWorkLog(
            doctorName: "Sample Doctor", patientDisplayKey: "FICTIONAL, A0001",
            taskTypeKeys: ["customTray"], createdByTech: "Bench Technician"
        )
        row.updateStatus(.completed, actorName: "Bench Technician", timestamp: now)
        LabWorkAuditService.log(
            workID: row.id, action: "completed", details: "Fictional lab work completed",
            actor: editor, in: directory
        )

        let caseEvent = try XCTUnwrap(CDLCaseAuditService.backupEvents(in: directory).first)
        let labEvent = try XCTUnwrap(LabWorkAuditService.backupEvents(in: directory).first)
        XCTAssertEqual(caseEvent.caseID, fictionalCaseID)
        XCTAssertEqual(caseEvent.actorID, "sample-staff")
        XCTAssertEqual(caseEvent.actor, "Sample Staff")
        XCTAssertEqual(labEvent.workID, row.id)
        XCTAssertEqual(labEvent.actorID, "sample-staff")
        XCTAssertEqual(labEvent.actor, "Sample Staff")
        XCTAssertEqual(row.createdByTech, "Bench Technician")
        XCTAssertEqual(row.completedByTech, "Bench Technician")

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(settings.caseAndLabEditor?.name, "staff@example.invalid")
        await settings.refreshArchiveRole(force: true)
        XCTAssertNil(settings.caseAndLabEditor)
        XCTAssertEqual(settings.caseAndLabEditingDeniedMessage, SignedInIdentityStore.editingDeniedMessage)
    }

    func testApprovedConnectionRefusesEditsUntilDisconnectThenKeepsFreeText() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "synthetic-token")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore()
        func loadSettings() -> WebCDLSyncConnectionSettings {
            WebCDLSyncConnectionSettings(
                defaults: defaults, tokenStore: tokenStore, oidcSessionStore: sessionStore,
                syncFeatureEnabled: true
            )
        }

        let setup = loadSettings()
        setup.accountIdentifier = "sample-staff"
        try setup.saveSettings()
        setup.setCompleteSnapshotSyncApproved(true)
        XCTAssertTrue(setup.completeSnapshotSyncApproved)
        try tokenStore.deleteToken()

        let connected = loadSettings()
        XCTAssertTrue(connected.requiresSignInForCaseAndLabEditing)
        XCTAssertNil(connected.caseAndLabEditor)
        XCTAssertEqual(connected.caseAndLabEditingDeniedMessage, SignedInIdentityStore.editingDeniedMessage)

        try connected.disconnectAndClearLocalState()
        let local = loadSettings()
        XCTAssertEqual(local.accountIdentifier, "sample-staff")
        XCTAssertFalse(local.requiresSignInForCaseAndLabEditing)
        XCTAssertEqual(local.caseAndLabEditor, CaseLabAuditActor(id: nil, name: CDLCaseAuditService.actorName))
        XCTAssertNil(local.caseAndLabEditingDeniedMessage)
        XCTAssertEqual(local.staffVisibility, .engineering)
    }

    func testColdStartOfflineRetainsAttributionFromRefreshableOIDCSession() async throws {
        let defaults = makeDefaults()
        var now = Date(timeIntervalSince1970: 1_000)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "fictional-access", refreshToken: "fictional-refresh",
            expiresAt: now.addingTimeInterval(900), tokenType: "Bearer", scope: nil
        )
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: session.accessToken)
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: session)
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        let online = MemoryWebCDLSyncHTTPClient(
            statusCode: 200,
            body: #"{"id":"sample-staff","role":"admin","email":"staff@example.invalid","authMode":"oidc"}"#
        )
        func loadSettings(httpClient: MemoryWebCDLSyncHTTPClient) -> WebCDLSyncConnectionSettings {
            WebCDLSyncConnectionSettings(
                defaults: defaults, tokenStore: tokenStore, oidcSessionStore: sessionStore,
                oidcAuthenticator: authenticator, syncHTTPClient: httpClient,
                now: { now }, syncFeatureEnabled: true
            )
        }

        let initial = loadSettings(httpClient: online)
        _ = try await initial.verifyOIDCSessionWithBackend()
        let expected = CaseLabAuditActor(id: "sample-staff", name: "staff@example.invalid")
        XCTAssertEqual(initial.caseAndLabEditor, expected)
        XCTAssertTrue(initial.canDeleteCDLCase)
        XCTAssertEqual(initial.staffVisibility, .engineering)
        initial.setCompleteSnapshotSyncApproved(false)

        now = session.expiresAt.addingTimeInterval(1)
        authenticator.refreshError = WebCDLSyncOIDCDeviceCodeAuthError.networkUnavailable
        let offline = MemoryWebCDLSyncHTTPClient(statusCode: 503, body: "{}")
        let relaunched = loadSettings(httpClient: offline)
        XCTAssertEqual(relaunched.caseAndLabEditor, expected)
        XCTAssertFalse(relaunched.canDeleteCDLCase)
        XCTAssertEqual(relaunched.staffVisibility, .staff)
        await relaunched.refreshArchiveRole(force: true)
        XCTAssertEqual(relaunched.caseAndLabEditor, expected)
        XCTAssertEqual(relaunched.staffVisibility, .staff)
        XCTAssertEqual(authenticator.refreshTokens, ["fictional-refresh"])
        XCTAssertTrue(offline.requests.isEmpty)

        authenticator.refreshError = WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        await relaunched.refreshArchiveRole(force: true)
        XCTAssertNil(relaunched.caseAndLabEditor)
        XCTAssertFalse(relaunched.completeSnapshotSyncApproved)
        XCTAssertTrue(relaunched.requiresSignInForCaseAndLabEditing)
        XCTAssertNil(loadSettings(httpClient: offline).caseAndLabEditor)
        XCTAssertNil(sessionStore.session)
        try sessionStore.saveSession(session)
        try tokenStore.saveToken(session.accessToken)
        XCTAssertNil(loadSettings(httpClient: offline).caseAndLabEditor)
    }

    func testTokenIdentityWithoutEmailSurvivesBackendFailureAndClearsOnDefinitiveDenial() async throws {
        for denial in [(401, "{}"), (403, "{}"), (200, #"{"id":"staff-3f9a2c","role":"viewer","authMode":"token"}"#)] {
            let defaults = makeDefaults()
            let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "fictional-token")
            let sessionStore = MemoryWebCDLSyncOIDCSessionStore()
            var now = Date(timeIntervalSince1970: 1_000)
            let responses = MemoryWebCDLSyncHTTPClient(responses: [
                (200, #"{"id":"staff-3f9a2c","role":"operator","authMode":"token"}"#),
                (503, "{}"),
                denial
            ])
            func loadSettings() -> WebCDLSyncConnectionSettings {
                WebCDLSyncConnectionSettings(
                    defaults: defaults, tokenStore: tokenStore, oidcSessionStore: sessionStore,
                    syncHTTPClient: responses, now: { now }, syncFeatureEnabled: true
                )
            }
            let initial = loadSettings()
            initial.accountIdentifier = "synthetic token account"
            try initial.saveSettings()
            await initial.refreshArchiveRole()
            let expected = CaseLabAuditActor(id: "staff-3f9a2c", name: "operator · 3f9a2c")
            XCTAssertEqual(initial.caseAndLabEditor, expected)

            now.addTimeInterval(601)
            let relaunched = loadSettings()
            XCTAssertEqual(relaunched.caseAndLabEditor, expected)
            await relaunched.refreshArchiveRole(force: true)
            XCTAssertEqual(relaunched.caseAndLabEditor, expected)

            await relaunched.refreshArchiveRole(force: true)
            XCTAssertNil(relaunched.caseAndLabEditor)
            XCTAssertNil(initial.caseAndLabEditor)
            XCTAssertNil(loadSettings().caseAndLabEditor)
            XCTAssertTrue(relaunched.requiresSignInForCaseAndLabEditing)
        }
    }

    func testSavedTokenIdentityIsBoundToAccountAndUnchangedCredential() async throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "fictional-token")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore()
        let responses = MemoryWebCDLSyncHTTPClient(
            statusCode: 200, body: #"{"id":"sample-staff","role":"operator","authMode":"token"}"#
        )
        func loadSettings() -> WebCDLSyncConnectionSettings {
            WebCDLSyncConnectionSettings(
                defaults: defaults, tokenStore: tokenStore, oidcSessionStore: sessionStore,
                syncHTTPClient: responses, syncFeatureEnabled: true
            )
        }
        let settings = loadSettings()
        settings.accountIdentifier = "synthetic token account"
        try settings.saveSettings()
        await settings.refreshArchiveRole()
        XCTAssertEqual(settings.caseAndLabEditor?.id, "sample-staff")

        settings.bearerToken = ""
        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertTrue(settings.requiresSignInForCaseAndLabEditing)
        XCTAssertNil(settings.caseAndLabEditor)
        XCTAssertFalse(settings.canDeleteCDLCase)
        settings.bearerToken = "fictional-token"
        XCTAssertEqual(settings.caseAndLabEditor?.id, "sample-staff")

        try tokenStore.saveToken("replacement-fictional-token")
        XCTAssertNil(settings.caseAndLabEditor)
        XCTAssertNil(loadSettings().caseAndLabEditor)
        try tokenStore.saveToken("fictional-token")

        settings.accountIdentifier = "different synthetic account"
        XCTAssertNil(settings.caseAndLabEditor)
        try settings.saveSettings()
        XCTAssertNil(loadSettings().caseAndLabEditor)
        settings.accountIdentifier = "synthetic token account"
        try settings.saveSettings()
        XCTAssertNil(loadSettings().caseAndLabEditor)
    }

    func testLegacyCaseAndLabEventsDecodeWithoutActorIDs() throws {
        let recordID = UUID()
        let eventID = UUID()
        func legacyEvent(recordKey: String) -> Data {
            Data("""
                {"id":"\(eventID)","\(recordKey)":"\(recordID)","timestamp":0,"actor":"Sample Initials","action":"saved","details":"Legacy event"}
                """.utf8)
        }

        let decoder = JSONDecoder()
        let caseEvent = try decoder.decode(CDLCaseAuditEvent.self, from: legacyEvent(recordKey: "caseID"))
        let labEvent = try decoder.decode(LabWorkAuditEvent.self, from: legacyEvent(recordKey: "workID"))
        XCTAssertEqual(caseEvent.caseID, recordID)
        XCTAssertEqual(labEvent.workID, recordID)
        XCTAssertEqual(caseEvent.actor, "Sample Initials")
        XCTAssertEqual(labEvent.actor, "Sample Initials")
        XCTAssertNil(caseEvent.actorID)
        XCTAssertNil(labEvent.actorID)
    }

    @MainActor
    func testCaseDeletionRequiresVerifiedAdminForConnectedPhonesEvenWhilePaused() async {
        for role in ["admin", "operator", "viewer", "unknown"] {
            let httpClient = MemoryWebCDLSyncHTTPClient(
                statusCode: 200,
                body: """
                {"id":"synthetic-staff","role":"\(role)","authMode":"oidc"}
                """
            )
            let settings = WebCDLSyncConnectionSettings(
                defaults: makeDefaults(),
                tokenStore: MemoryWebCDLSyncTokenStore(),
                oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
                syncHTTPClient: httpClient,
                syncFeatureEnabled: true
            )
            XCTAssertTrue(settings.canDeleteCDLCase)
            settings.accountIdentifier = "synthetic-staff"
            settings.bearerToken = "sample-token"
            XCTAssertTrue(settings.isPaused)
            XCTAssertFalse(settings.canDeleteCDLCase)

            await settings.refreshArchiveRole()

            XCTAssertEqual(settings.canDeleteCDLCase, role == "admin")
            XCTAssertEqual(httpClient.requests.count, 1)
            settings.accountIdentifier = "other-synthetic-staff"
            XCTAssertFalse(settings.canDeleteCDLCase)
            settings.accountIdentifier = "synthetic-staff"
            settings.bearerToken = "sample-replacement-token"
            XCTAssertFalse(settings.canDeleteCDLCase)
        }
    }

    @MainActor
    func testPausedAdminCanVerifyRoleWithAnExpiredRefreshableSession() async {
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "expired-sample-token",
            refreshToken: "sample-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 100),
            tokenType: "Bearer",
            scope: nil
        ))
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.refreshedSession = WebCDLSyncOIDCTokenSession(
            accessToken: "fresh-sample-token",
            refreshToken: "sample-rotated-token",
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: nil
        )
        let httpClient = MemoryWebCDLSyncHTTPClient(
            statusCode: 200,
            body: """
            {"id":"synthetic-admin","role":"admin","authMode":"oidc"}
            """
        )
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            syncHTTPClient: httpClient,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )
        settings.accountIdentifier = "synthetic-admin"

        await settings.refreshArchiveRole()

        XCTAssertEqual(httpClient.requests.first?.value(forHTTPHeaderField: "Authorization"), "Bearer fresh-sample-token")
        XCTAssertTrue(settings.isPaused)
        XCTAssertTrue(settings.canDeleteCDLCase)
    }

    func testArchiveRoleOutlivesAccessTokenAndObserverAdoptsAnotherInstancesRotation() async throws {
        let defaults = makeDefaults()
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        var now = Date(timeIntervalSince1970: 1_000)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "initial-synthetic-token",
            refreshToken: "initial-synthetic-refresh",
            expiresAt: now.addingTimeInterval(301),
            tokenType: "Bearer",
            scope: nil
        )
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: session.accessToken)
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: session)
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        let httpClient = MemoryWebCDLSyncHTTPClient(
            statusCode: 200,
            body: #"{"id":"synthetic-admin","role":"admin","authMode":"oidc"}"#
        )
        let observer = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            syncHTTPClient: httpClient,
            now: { now },
            observesSavedOIDCCredentials: true
        )
        let writer = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            now: { now }
        )
        await observer.refreshArchiveRole()
        let scope = observer.archiveRoleScope
        XCTAssertTrue(observer.canDeleteCDLCase)
        XCTAssertEqual(observer.staffVisibility, .engineering)
        now = session.expiresAt.addingTimeInterval(1)

        XCTAssertTrue(observer.canDeleteCDLCase)
        XCTAssertEqual(observer.staffVisibility, .staff)
        let freshToken = try await writer.validAccessTokenForSync()

        XCTAssertEqual(freshToken, authenticator.refreshedSession.accessToken)
        XCTAssertEqual(observer.bearerToken, freshToken)
        XCTAssertEqual(observer.archiveRoleScope, scope)
        XCTAssertTrue(observer.canDeleteCDLCase)
        XCTAssertEqual(observer.staffVisibility, .staff)
        XCTAssertEqual(httpClient.requests.count, 1)
    }

    func testScheduledRoleRefreshHidesEngineeringAndKeepsDraftRevisionAcrossOIDCExpiry() async {
        let defaults = makeDefaults()
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let verifiedAt = Date(timeIntervalSince1970: 1_000)
        var now = verifiedAt
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "initial-fictional-token",
            refreshToken: "initial-fictional-refresh",
            expiresAt: verifiedAt.addingTimeInterval(420),
            tokenType: "Bearer",
            scope: nil
        )
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        let actor = #"{"id":"synthetic-admin","role":"admin","authMode":"oidc"}"#
        let httpClient = MemoryWebCDLSyncHTTPClient(responses: [(200, actor), (200, actor), (200, actor)])
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: session.accessToken),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: session),
            oidcAuthenticator: authenticator,
            syncHTTPClient: httpClient,
            now: { now },
            syncFeatureEnabled: true
        )
        await settings.refreshArchiveRole()
        XCTAssertTrue(settings.staffVisibility.showsEngineering)
        let draftRevision = settings.engineeringDraftRevision
        let authorizeResolution = settings.conflictResolutionAuthorization()

        now = session.expiresAt.addingTimeInterval(-331)
        await settings.refreshArchiveRole()
        XCTAssertEqual(httpClient.requests.count, 1)

        now = session.expiresAt.addingTimeInterval(-330)
        await settings.refreshArchiveRole()
        XCTAssertEqual(httpClient.requests.count, 2)
        XCTAssertTrue(authenticator.refreshTokens.isEmpty)

        authenticator.beforeRefreshResponse = {
            now = session.expiresAt.addingTimeInterval(1)
            XCTAssertFalse(settings.staffVisibility.showsEngineering)
            XCTAssertFalse(authorizeResolution())
            XCTAssertEqual(settings.engineeringDraftRevision, draftRevision)
        }
        defer { authenticator.beforeRefreshResponse = nil }
        now = session.expiresAt.addingTimeInterval(-300)
        await settings.refreshArchiveRole()

        XCTAssertEqual(authenticator.refreshTokens, ["initial-fictional-refresh"])
        XCTAssertEqual(httpClient.requests.last?.value(forHTTPHeaderField: "Authorization"),
                       "Bearer \(authenticator.refreshedSession.accessToken)")
        XCTAssertEqual(httpClient.requests.count, 3)
        XCTAssertTrue(settings.staffVisibility.showsEngineering)
        XCTAssertTrue(authorizeResolution())
        XCTAssertEqual(settings.engineeringDraftRevision, draftRevision)
    }

    func testBackgroundExpiryKeepsDraftUntilForegroundRevalidationConfirmsDemotion() async {
        let defaults = makeDefaults()
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        var now = Date(timeIntervalSince1970: 1_000)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "fictional-access", refreshToken: "fictional-refresh",
            expiresAt: now.addingTimeInterval(420), tokenType: "Bearer", scope: nil
        )
        let admin = #"{"id":"synthetic-admin","role":"admin","authMode":"oidc"}"#
        let viewer = #"{"id":"synthetic-admin","role":"viewer","authMode":"oidc"}"#
        let httpClient = MemoryWebCDLSyncHTTPClient(responses: [(200, admin), (503, "{}"), (200, viewer)])
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: session.accessToken),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: session),
            oidcAuthenticator: FakeWebCDLSyncOIDCAuthenticator(),
            syncHTTPClient: httpClient, now: { now }, syncFeatureEnabled: true
        )
        await settings.refreshArchiveRole()
        let draftRevision = settings.engineeringDraftRevision
        let authorizeResolution = settings.conflictResolutionAuthorization()
        XCTAssertTrue(authorizeResolution())

        now = session.expiresAt.addingTimeInterval(1)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertEqual(settings.engineeringDraftRevision, draftRevision)
        XCTAssertFalse(authorizeResolution())

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertEqual(settings.engineeringDraftRevision, draftRevision)

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(httpClient.requests.count, 3)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertNotEqual(settings.engineeringDraftRevision, draftRevision)
        XCTAssertFalse(authorizeResolution())
    }

    func testDenialAccountChangeAndDisconnectDiscardEngineeringDrafts() async throws {
        let defaults = makeDefaults()
        let admin = #"{"id":"synthetic-admin","role":"admin","authMode":"token"}"#
        let httpClient = MemoryWebCDLSyncHTTPClient(responses: [(200, admin), (401, "{}"), (200, admin), (403, "{}"), (200, admin)])
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "fictional-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: httpClient, syncFeatureEnabled: true
        )
        settings.accountIdentifier = "synthetic-admin"
        try settings.saveSettings()

        for _ in 0..<2 {
            await settings.refreshArchiveRole(force: true)
            let draftRevision = settings.engineeringDraftRevision
            let authorizeResolution = settings.conflictResolutionAuthorization()
            XCTAssertTrue(authorizeResolution())
            await settings.refreshArchiveRole(force: true)
            XCTAssertFalse(authorizeResolution())
            XCTAssertNotEqual(settings.engineeringDraftRevision, draftRevision)
        }

        await settings.refreshArchiveRole(force: true)
        let draftRevision = settings.engineeringDraftRevision
        let authorizeResolution = settings.conflictResolutionAuthorization()
        XCTAssertTrue(authorizeResolution())
        settings.accountIdentifier = "synthetic-other-account"
        XCTAssertFalse(authorizeResolution())
        XCTAssertNotEqual(settings.engineeringDraftRevision, draftRevision)

        let revisionBeforeDisconnect = settings.engineeringDraftRevision
        try settings.disconnectAndClearLocalState()
        XCTAssertNotEqual(settings.engineeringDraftRevision, revisionBeforeDisconnect)
        XCTAssertTrue(settings.staffVisibility.showsEngineering)
        XCTAssertFalse(settings.canResolveSyncConflicts)
    }

    func testArchiveRoleRetriesSameScopeAndForegroundCheckDetectsDemotion() async throws {
        let httpClient = MemoryWebCDLSyncHTTPClient(responses: [
            (503, "{}"),
            (200, #"{"id":"synthetic-staff","role":"admin","authMode":"token"}"#),
            (503, "{}"),
            (200, #"{"id":"synthetic-staff","role":"admin","authMode":"token"}"#),
            (200, #"{"id":"synthetic-staff","role":"operator","authMode":"token"}"#),
            (200, #"{"id":"synthetic-staff","role":"viewer","authMode":"token"}"#)
        ])
        var now = Date(timeIntervalSince1970: 1_000)
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-synthetic-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: httpClient,
            now: { now }
        )
        settings.accountIdentifier = "synthetic-staff"
        try settings.saveSettings()

        await settings.refreshArchiveRole()
        XCTAssertFalse(settings.canDeleteCDLCase)
        XCTAssertTrue(settings.caseDeletionDeniedMessage?.contains("verify") == true)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertFalse(settings.staffVisibility.canResolveSyncConflicts)

        now.addTimeInterval(31)
        await settings.refreshArchiveRole()
        XCTAssertTrue(settings.canDeleteCDLCase)
        XCTAssertNil(settings.caseDeletionDeniedMessage)
        XCTAssertEqual(settings.staffVisibility, .engineering)
        XCTAssertTrue(settings.staffVisibility.canResolveSyncConflicts)

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertFalse(settings.staffVisibility.canResolveSyncConflicts)
        XCTAssertEqual(settings.signedInIdentity?.id, "synthetic-staff")

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(settings.staffVisibility, .engineering)

        await settings.refreshArchiveRole(force: true)
        XCTAssertFalse(settings.canDeleteCDLCase)
        XCTAssertEqual(settings.staffVisibility, .editingStaff)
        XCTAssertFalse(settings.staffVisibility.showsEngineering)
        XCTAssertTrue(settings.staffVisibility.canResolveSyncConflicts)
        XCTAssertEqual(settings.caseDeletionDeniedMessage, "Only sync admins can delete cases on this iPhone.")

        await settings.refreshArchiveRole(force: true)
        XCTAssertEqual(httpClient.requests.count, 6)
        XCTAssertEqual(settings.staffVisibility, .staff)
        XCTAssertFalse(settings.staffVisibility.canResolveSyncConflicts)
    }

    func testManualTokenRoleExpiresIfRevalidationKeepsFailing() async {
        let httpClient = MemoryWebCDLSyncHTTPClient(
            statusCode: 200,
            body: #"{"id":"synthetic-admin","role":"admin","authMode":"token"}"#
        )
        var now = Date(timeIntervalSince1970: 1_000)
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-synthetic-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: httpClient,
            now: { now }
        )
        settings.accountIdentifier = "synthetic-admin"
        await settings.refreshArchiveRole()
        XCTAssertTrue(settings.canDeleteCDLCase)

        now.addTimeInterval(301)
        await settings.refreshArchiveRole()
        XCTAssertTrue(settings.canDeleteCDLCase)
        now.addTimeInterval(300)
        await settings.refreshArchiveRole()

        XCTAssertEqual(httpClient.requests.count, 3)
        XCTAssertFalse(settings.canDeleteCDLCase)
        XCTAssertNotNil(settings.caseDeletionDeniedMessage)
    }

    func testSyncAndImprovementUploadShareOneRotatingRefreshAcrossInstances() async throws {
        let defaults = makeDefaults()
        defaults.set("synthetic-refresh-account", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "expired-synthetic-token",
            refreshToken: "one-use-synthetic-refresh",
            expiresAt: Date(timeIntervalSince1970: 100),
            tokenType: "Bearer",
            scope: nil
        )
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: session.accessToken)
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: session)
        sessionStore.roundTripsUsingKeychainCodec = true
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.refreshedSession.expiresAt.addTimeInterval(0.0001234)
        let refreshStarted = expectation(description: "First OIDC refresh is suspended")
        var releaseRefresh: CheckedContinuation<Void, Never>?
        authenticator.beforeRefreshResponse = {
            await withCheckedContinuation { continuation in
                if releaseRefresh == nil {
                    releaseRefresh = continuation
                    refreshStarted.fulfill()
                } else {
                    continuation.resume()
                }
            }
        }
        func makeSettings() -> WebCDLSyncConnectionSettings {
            WebCDLSyncConnectionSettings(
                defaults: defaults,
                tokenStore: tokenStore,
                oidcSessionStore: sessionStore,
                oidcAuthenticator: authenticator,
                now: { Date(timeIntervalSince1970: 1_000) }
            )
        }
        let syncSettings = makeSettings()
        let uploadSettings = makeSettings()
        let sync = Task { try await syncSettings.validAccessTokenForSync() }
        await fulfillment(of: [refreshStarted], timeout: 2)
        let release = try XCTUnwrap(releaseRefresh)
        var upload: Task<String?, Error>?
        await withCheckedContinuation { (callerStarted: CheckedContinuation<Void, Never>) in
            upload = Task { @MainActor in
                // The test resumes on this actor after the caller enters token lookup.
                callerStarted.resume()
                return try await uploadSettings.validOIDCAccessTokenForImprovementUpload()
            }
        }
        release.resume()
        let syncToken = try await sync.value
        let uploadTask = try XCTUnwrap(upload)
        let uploadToken = try await uploadTask.value

        XCTAssertEqual(authenticator.refreshTokens, ["one-use-synthetic-refresh"])
        XCTAssertEqual(syncToken, authenticator.refreshedSession.accessToken)
        XCTAssertEqual(uploadToken, syncToken)
        XCTAssertEqual(uploadSettings.bearerToken, syncToken)
        XCTAssertEqual(sessionStore.session?.refreshToken, authenticator.refreshedSession.refreshToken)
        XCTAssertNotEqual(sessionStore.session?.expiresAt, authenticator.refreshedSession.expiresAt)
    }

    func testCreatorsUnsavedSettingsEditDoesNotDiscardSharedRotatedRefresh() async throws {
        let defaults = makeDefaults()
        defaults.set("synthetic-refresh-account", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "expired-synthetic-token",
            refreshToken: "one-use-synthetic-refresh",
            expiresAt: Date(timeIntervalSince1970: 100),
            tokenType: "Bearer",
            scope: nil
        )
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: session.accessToken)
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: session)
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        let refreshStarted = expectation(description: "First OIDC refresh is suspended")
        var releaseRefresh: CheckedContinuation<Void, Never>?
        authenticator.beforeRefreshResponse = {
            await withCheckedContinuation { continuation in
                if releaseRefresh == nil {
                    releaseRefresh = continuation
                    refreshStarted.fulfill()
                } else {
                    continuation.resume()
                }
            }
        }
        func makeSettings() -> WebCDLSyncConnectionSettings {
            WebCDLSyncConnectionSettings(
                defaults: defaults,
                tokenStore: tokenStore,
                oidcSessionStore: sessionStore,
                oidcAuthenticator: authenticator,
                now: { Date(timeIntervalSince1970: 1_000) }
            )
        }
        let editingSettings = makeSettings()
        let syncSettings = makeSettings()
        let creator = Task { try await editingSettings.validAccessTokenForSync() }
        await fulfillment(of: [refreshStarted], timeout: 2)
        let release = try XCTUnwrap(releaseRefresh)
        var joiner: Task<String?, Error>?
        await withCheckedContinuation { (callerStarted: CheckedContinuation<Void, Never>) in
            joiner = Task { @MainActor in
                callerStarted.resume()
                return try await syncSettings.validAccessTokenForSync()
            }
        }
        // The creating instance's Settings field changes in memory only (not saved).
        editingSettings.backendURL = "https://synthetic-unsaved-edit.example.invalid"
        release.resume()

        do {
            _ = try await creator.value
            XCTFail("The instance with unsaved Settings edits must not adopt the refreshed token.")
        } catch WebCDLSyncConnectionError.backendIdentityVerificationFailed {
        }
        let joinerTask = try XCTUnwrap(joiner)
        let joinedToken = try await joinerTask.value

        XCTAssertEqual(authenticator.refreshTokens, ["one-use-synthetic-refresh"])
        XCTAssertEqual(joinedToken, authenticator.refreshedSession.accessToken)
        XCTAssertEqual(sessionStore.session?.refreshToken, authenticator.refreshedSession.refreshToken)
        XCTAssertEqual(try tokenStore.loadToken(), authenticator.refreshedSession.accessToken)
    }

    func testCaseDeletionStaysAvailableWithSyncDisabled() {
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncFeatureEnabled: false
        )
        settings.accountIdentifier = "synthetic-staff"
        settings.bearerToken = "sample-token"
        XCTAssertTrue(settings.canDeleteCDLCase)
    }

    func testFeatureGateDefaultsOnForLiveSyncControls() {
        XCTAssertTrue(WebCDLSyncFeature.isEnabled)
    }

    func testDefaultsToPausedDisabledConnectionShell() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )

        XCTAssertEqual(settings.backendURL, WebCDLSyncClient.defaultBackendURLString)
        XCTAssertTrue(settings.isPaused)
        XCTAssertFalse(settings.foregroundAutoSyncEnabled)
        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
        XCTAssertTrue(settings.syncFeatureEnabled)
        XCTAssertEqual(settings.statusTitle, "Paused")
        XCTAssertFalse(settings.hasStoredToken)
    }

    func testImprovementUploadGateRequiresSavedBackendAndRecoverableOIDCButNotSnapshotApprovalOrAccountLabel() throws {
        let defaults = makeDefaults()
        defaults.set(WebCDLSyncClient.defaultBackendURLString, forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("verified-account", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let session = WebCDLSyncOIDCTokenSession(
            accessToken: "oidc-access-token",
            refreshToken: "oidc-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 3_600),
            tokenType: "Bearer",
            scope: nil
        )
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: session.accessToken),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: session),
            now: { Date(timeIntervalSince1970: 100) },
            syncFeatureEnabled: true
        )

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertTrue(settings.hasSavedOIDCConfigurationForImprovementUpload)
        settings.accountIdentifier = "untrusted-edited-label"
        XCTAssertTrue(settings.hasSavedOIDCConfigurationForImprovementUpload)

        defaults.removeObject(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        XCTAssertFalse(settings.hasSavedOIDCConfigurationForImprovementUpload)
        defaults.set(WebCDLSyncClient.defaultBackendURLString, forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)

        let tokenOnlySettings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            now: { Date(timeIntervalSince1970: 100) },
            syncFeatureEnabled: true
        )
        XCTAssertFalse(tokenOnlySettings.hasSavedOIDCConfigurationForImprovementUpload)
    }

    func testImprovementAccessTokenProviderNeverFallsBackToManualToken() async throws {
        let tokenOnlySettings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            now: { Date(timeIntervalSince1970: 100) },
            syncFeatureEnabled: true
        )
        let tokenOnlyAccessToken = try await tokenOnlySettings.validOIDCAccessTokenForImprovementUpload()
        XCTAssertNil(tokenOnlyAccessToken)

        let oidcSession = WebCDLSyncOIDCTokenSession(
            accessToken: "oidc-access-token",
            refreshToken: "oidc-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 3_600),
            tokenType: "Bearer",
            scope: nil
        )
        let oidcSettings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: oidcSession),
            now: { Date(timeIntervalSince1970: 100) },
            syncFeatureEnabled: true
        )
        let oidcAccessToken = try await oidcSettings.validOIDCAccessTokenForImprovementUpload()
        XCTAssertEqual(oidcAccessToken, "oidc-access-token")
    }

    func testMigratesLegacyProdRehearsalBackendToCustomApiOnLoad() throws {
        let defaults = makeDefaults()
        defaults.set(
            "https://clinic-case-manager-sync-backend-prod.onrender.com",
            forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey
        )
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey)
        defaults.set(
            "https://clinic-case-manager-sync-backend-prod.onrender.com",
            forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey
        )
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey)

        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )

        XCTAssertEqual(settings.backendURL, WebCDLSyncClient.defaultBackendURLString)
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
            WebCDLSyncClient.defaultBackendURLString
        )
        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
    }

    func testPrepareOIDCSignInMigratesLegacyProdRehearsalBackend() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        settings.backendURL = "https://clinic-case-manager-sync-backend-prod-rehearsal.onrender.com/"

        try settings.prepareOIDCSignIn()

        XCTAssertEqual(settings.backendURL, WebCDLSyncClient.defaultBackendURLString)
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
            WebCDLSyncClient.defaultBackendURLString
        )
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
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey)
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey)
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = "  synthetic-admin  "
        settings.bearerToken = "  local-secret-token  "
        settings.isPaused = false
        settings.foregroundAutoSyncEnabled = true
        settings.backgroundPullRefreshEnabled = true
        settings.backgroundUploadRetryEnabled = true

        try settings.saveSettings()

        XCTAssertEqual(settings.backendURL, "https://api.cliniccasemanager.app")
        XCTAssertEqual(settings.accountIdentifier, "synthetic-admin")
        XCTAssertEqual(settings.bearerToken, "local-secret-token")
        XCTAssertEqual(tokenStore.token, "local-secret-token")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey), "https://api.cliniccasemanager.app")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey), "synthetic-admin")
        XCTAssertEqual(defaults.bool(forKey: WebCDLSyncConnectionSettings.pausedDefaultsKey), false)
        XCTAssertEqual(defaults.bool(forKey: WebCDLSyncConnectionSettings.foregroundAutoSyncEnabledDefaultsKey), true)
        XCTAssertEqual(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey), true)
        XCTAssertEqual(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey), true)
        XCTAssertNil(defaults.string(forKey: "web-cdl-sync-bearer-token"))
    }

    func testForegroundAutoSyncTogglePersistsAndPostsNotifications() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        var enableNotificationCount = 0
        var disableNotificationCount = 0
        let enableObserver = NotificationCenter.default.addObserver(
            forName: .webCDLSyncForegroundAutoSyncEnabled,
            object: nil,
            queue: nil
        ) { _ in
            enableNotificationCount += 1
        }
        let observer = NotificationCenter.default.addObserver(
            forName: .webCDLSyncForegroundAutoSyncDisabled,
            object: nil,
            queue: nil
        ) { _ in
            disableNotificationCount += 1
        }
        defer {
            NotificationCenter.default.removeObserver(enableObserver)
            NotificationCenter.default.removeObserver(observer)
        }

        settings.setForegroundAutoSyncEnabled(true)
        XCTAssertTrue(settings.foregroundAutoSyncEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.foregroundAutoSyncEnabledDefaultsKey))
        XCTAssertEqual(enableNotificationCount, 1)
        XCTAssertEqual(disableNotificationCount, 0)

        settings.setForegroundAutoSyncEnabled(false)

        XCTAssertFalse(settings.foregroundAutoSyncEnabled)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.foregroundAutoSyncEnabledDefaultsKey))
        XCTAssertEqual(disableNotificationCount, 1)
    }

    func testResumePostsReadinessChangedWhenForegroundAutoSyncIsOn() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        settings.setForegroundAutoSyncEnabled(true)
        settings.pause()
        var readinessNotificationCount = 0
        let observer = NotificationCenter.default.addObserver(
            forName: .webCDLSyncReadinessChanged,
            object: nil,
            queue: nil
        ) { _ in
            readinessNotificationCount += 1
        }
        defer {
            NotificationCenter.default.removeObserver(observer)
        }

        settings.resume()

        XCTAssertFalse(settings.isPaused)
        XCTAssertEqual(readinessNotificationCount, 1)
    }

    func testApprovalPostsReadinessChangedWhenForegroundAutoSyncIsOn() throws {
        let defaults = makeDefaults()
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("verified-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "verified-admin"
        settings.setForegroundAutoSyncEnabled(true)
        var readinessNotificationCount = 0
        let observer = NotificationCenter.default.addObserver(
            forName: .webCDLSyncReadinessChanged,
            object: nil,
            queue: nil
        ) { _ in
            readinessNotificationCount += 1
        }
        defer {
            NotificationCenter.default.removeObserver(observer)
        }

        settings.setCompleteSnapshotSyncApproved(true)

        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertEqual(readinessNotificationCount, 1)
    }

    func testBackgroundPullRefreshTogglePersistsAndPostsNotifications() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        var enableNotificationCount = 0
        var disableNotificationCount = 0
        let enableObserver = NotificationCenter.default.addObserver(
            forName: .webCDLSyncBackgroundPullRefreshEnabled,
            object: nil,
            queue: nil
        ) { _ in
            enableNotificationCount += 1
        }
        let disableObserver = NotificationCenter.default.addObserver(
            forName: .webCDLSyncBackgroundPullRefreshDisabled,
            object: nil,
            queue: nil
        ) { _ in
            disableNotificationCount += 1
        }
        defer {
            NotificationCenter.default.removeObserver(enableObserver)
            NotificationCenter.default.removeObserver(disableObserver)
        }

        settings.setBackgroundPullRefreshEnabled(true)
        XCTAssertTrue(settings.backgroundPullRefreshEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey))
        XCTAssertEqual(enableNotificationCount, 1)
        XCTAssertEqual(disableNotificationCount, 0)

        settings.setBackgroundPullRefreshEnabled(false)

        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey))
        XCTAssertEqual(disableNotificationCount, 1)
    }

    func testBackgroundUploadRetryTogglePersistsAndPostsNotifications() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )
        var enableNotificationCount = 0
        var disableNotificationCount = 0
        let enableObserver = NotificationCenter.default.addObserver(
            forName: .webCDLSyncBackgroundUploadRetryEnabled,
            object: nil,
            queue: nil
        ) { _ in
            enableNotificationCount += 1
        }
        let disableObserver = NotificationCenter.default.addObserver(
            forName: .webCDLSyncBackgroundUploadRetryDisabled,
            object: nil,
            queue: nil
        ) { _ in
            disableNotificationCount += 1
        }
        defer {
            NotificationCenter.default.removeObserver(enableObserver)
            NotificationCenter.default.removeObserver(disableObserver)
        }

        settings.setBackgroundUploadRetryEnabled(true)
        XCTAssertTrue(settings.backgroundUploadRetryEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey))
        XCTAssertEqual(enableNotificationCount, 1)
        XCTAssertEqual(disableNotificationCount, 0)

        settings.setBackgroundUploadRetryEnabled(false)

        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey))
        XCTAssertEqual(disableNotificationCount, 1)
    }

    func testBackgroundPullRefreshResetsWhenSavedTargetApprovalIsMissing() throws {
        let defaults = makeDefaults()
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey)

        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore()
        )

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey))
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey))
    }

    func testCompleteSnapshotApprovalPersistsAndResetsWhenScopeChanges() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "synthetic-admin"
        settings.bearerToken = "local-secret-token"
        settings.backgroundPullRefreshEnabled = true
        settings.backgroundUploadRetryEnabled = true

        try settings.saveSettings()

        settings.setCompleteSnapshotSyncApproved(true)
        try settings.saveSettings()

        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey), "https://api.cliniccasemanager.app")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey), "synthetic-admin")

        settings.accountIdentifier = "different-admin"
        try settings.saveSettings()

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey))
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey))
    }

    func testCompleteSnapshotApprovalResetsOnFirstPersistedScope() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "synthetic-admin"
        settings.bearerToken = "local-secret-token"
        settings.setCompleteSnapshotSyncApproved(true)

        try settings.saveSettings()

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
    }

    func testCompletingOIDCSignInStoresAccessTokenAndRefreshableSession() async throws {
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore()
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.tokenSession = WebCDLSyncOIDCTokenSession(
            accessToken: "entra-access-token",
            refreshToken: "entra-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 3_600),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        )
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            syncFeatureEnabled: true
        )

        let delivery = SettingsThreadDeliveryRecorder(settings: settings)
        let challenge = WebCDLSyncOIDCDeviceCodeChallenge(
            userCode: "ABCD-EFGH",
            deviceCode: "device-code",
            verificationURL: URL(string: "https://microsoft.com/devicelogin")!,
            expiresAt: Date(timeIntervalSince1970: 900),
            interval: 5,
            message: nil
        )
        let session = try await Task.detached {
            try await settings.completeOIDCDeviceCodeSignIn(challenge: challenge)
        }.value

        delivery.assertPublishedOnMainThread()
        XCTAssertEqual(session.accessToken, "entra-access-token")
        XCTAssertEqual(settings.bearerToken, "entra-access-token")
        XCTAssertEqual(tokenStore.token, "entra-access-token")
        XCTAssertEqual(sessionStore.session?.refreshToken, "entra-refresh-token")
        XCTAssertTrue(settings.hasRefreshableOIDCSession)
    }

    func testPrepareOIDCSignInSavesBackendWithoutAccountLabel() throws {
        let defaults = makeDefaults()
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = ""

        try settings.prepareOIDCSignIn()

        XCTAssertEqual(settings.backendURL, "https://api.cliniccasemanager.app")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey), "https://api.cliniccasemanager.app")
    }

    func testPrepareOIDCSignInResetsApprovalWhenBackendScopeChanges() throws {
        let defaults = makeDefaults()
        defaults.set("https://previous-approved.example.invalid", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey)
        defaults.set("https://previous-approved.example.invalid", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncFeatureEnabled: true
        )
        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        settings.backendURL = "https://api.cliniccasemanager.app"

        try settings.prepareOIDCSignIn()

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
    }

    func testLegacyPushDefaultTurnsOnAndExplicitAdminOptOutPersists() async throws {
        let defaults = makeDefaults()
        defaults.set(false, forKey: "WebCDLDeviceRecordPushEnabled")
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let adminReply = #"{"id":"synthetic-admin","role":"admin","authMode":"token"}"#
        let viewerReply = #"{"id":"synthetic-admin","role":"viewer","authMode":"token"}"#
        let http = MemoryWebCDLSyncHTTPClient(responses: [(200, adminReply), (200, adminReply), (200, viewerReply)])
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "fictional-token")
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults, tokenStore: tokenStore, oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: http, syncFeatureEnabled: true
        )
        XCTAssertTrue(settings.deviceRecordPushEnabled)
        XCTAssertFalse(settings.deviceRecordPushAuthorization()())
        try settings.saveSettings()
        XCTAssertNil(defaults.object(forKey: WebCDLSyncConnectionSettings.deviceRecordPushPreferenceDefaultsKey))
        XCTAssertEqual(defaults.object(forKey: "WebCDLDeviceRecordPushEnabled") as? Bool, false)
        await settings.refreshArchiveRole(force: true)
        XCTAssertFalse(settings.deviceRecordPushAuthorization()())

        settings.setCompleteSnapshotSyncApproved(true)
        settings.isPaused = false
        XCTAssertTrue(settings.deviceRecordPushAuthorization()())
        let authorize = settings.deviceRecordPushAuthorization()
        settings.isPaused = true
        XCTAssertFalse(authorize())
        settings.isPaused = false
        XCTAssertTrue(authorize())
        settings.setDeviceRecordPushEnabled(false)
        XCTAssertFalse(authorize())
        try settings.saveSettings()

        let reloaded = WebCDLSyncConnectionSettings(
            defaults: defaults, tokenStore: tokenStore, oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: http, syncFeatureEnabled: true
        )
        await reloaded.refreshArchiveRole(force: true)
        XCTAssertTrue(reloaded.completeSnapshotSyncApproved)
        XCTAssertTrue(reloaded.canResolveSyncConflicts)
        XCTAssertFalse(reloaded.deviceRecordPushEnabled)
        XCTAssertFalse(reloaded.deviceRecordPushAuthorization()())
        settings.setDeviceRecordPushEnabled(true)
        XCTAssertTrue(authorize())
        await settings.refreshArchiveRole(force: true)
        XCTAssertFalse(authorize())
        XCTAssertFalse(settings.deviceRecordPushAuthorization()())
    }

    func testCompleteSnapshotApprovalTogglePersistsRevocationImmediately() throws {
        let defaults = makeDefaults()
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey)
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        XCTAssertTrue(settings.completeSnapshotSyncApproved)

        settings.setCompleteSnapshotSyncApproved(false)

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))

        let reloadedSettings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        XCTAssertFalse(reloadedSettings.completeSnapshotSyncApproved)
    }

    func testCompleteSnapshotApprovalRevocationAllowedWithUnsavedScopeEdits() throws {
        let defaults = makeDefaults()
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        defaults.set(true, forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey)
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )

        settings.backendURL = "https://api.unsaved.example.invalid"

        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(settings.canApproveCompleteSnapshotSyncTarget)
        XCTAssertTrue(settings.canChangeCompleteSnapshotSyncApproval)

        settings.setCompleteSnapshotSyncApproved(false)

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
    }

    func testCompleteSnapshotApprovalRequiresSavedCurrentScope() throws {
        let defaults = makeDefaults()
        defaults.set("https://api.cliniccasemanager.app", forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-admin", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
        )
        settings.accountIdentifier = "unsaved-admin"

        settings.setCompleteSnapshotSyncApproved(true)

        XCTAssertFalse(settings.completeSnapshotSyncApproved)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
        XCTAssertNil(defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey))
        XCTAssertNil(defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey))
    }

    func testVerifyOIDCSessionWithBackendStoresBackendVerifiedActorScope() async throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "entra-access-token",
            refreshToken: "entra-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        ))
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "entra-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            syncHTTPClient: httpClient,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        defaults.set(Date(timeIntervalSince1970: 500), forKey: WebCDLSyncForegroundAutoRunner.lastEvaluationDefaultsKey)
        defaults.set(
            WebCDLSyncForegroundAutoRunStatus.Outcome.skipped.rawValue,
            forKey: WebCDLSyncForegroundAutoRunner.lastOutcomeDefaultsKey
        )
        defaults.set(
            "Automatic web sync needs Microsoft sign-in or a saved backend account scope.",
            forKey: WebCDLSyncForegroundAutoRunner.lastDetailDefaultsKey
        )
        defaults.set(Date(timeIntervalSince1970: 500), forKey: WebCDLSyncBackgroundRefreshScheduler.lastEvaluationDefaultsKey)
        defaults.set(
            WebCDLSyncBackgroundRefreshStatus.Outcome.skipped.rawValue,
            forKey: WebCDLSyncBackgroundRefreshScheduler.lastOutcomeDefaultsKey
        )

        let actor = try await settings.verifyOIDCSessionWithBackend()

        XCTAssertEqual(actor.id, "entra-subject")
        XCTAssertEqual(actor.role, "admin")
        XCTAssertEqual(actor.authMode, "oidc")
        XCTAssertEqual(settings.accountIdentifier, "entra-subject")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey), "entra-subject")
        XCTAssertFalse(settings.isPaused)
        XCTAssertFalse(defaults.bool(forKey: WebCDLSyncConnectionSettings.pausedDefaultsKey))
        XCTAssertTrue(settings.foregroundAutoSyncEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.foregroundAutoSyncEnabledDefaultsKey))
        XCTAssertTrue(settings.backgroundPullRefreshEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundPullRefreshEnabledDefaultsKey))
        XCTAssertTrue(settings.backgroundUploadRetryEnabled)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.backgroundUploadRetryEnabledDefaultsKey))
        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertEqual(WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).outcome, .none)
        XCTAssertEqual(WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults).outcome, .none)
        XCTAssertTrue(defaults.bool(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalDefaultsKey))
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey),
            "https://api.cliniccasemanager.app"
        )
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey),
            "entra-subject"
        )
        XCTAssertEqual(tokenStore.token, "entra-access-token")
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
        let authHeader = httpClient.requests.first?.value(forHTTPHeaderField: "Authorization")
        XCTAssertTrue(authHeader?.hasPrefix("Bearer ") == true)
        XCTAssertEqual(authHeader.map { String($0.dropFirst("Bearer ".count)) }, "entra-access-token")
    }

    func testVerifyOIDCSessionRejectsNonOIDCBackendIdentity() async throws {
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "token-actor",
          "role": "admin",
          "authMode": "token"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "fallback-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: httpClient,
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app"

        do {
            _ = try await settings.verifyOIDCSessionWithBackend()
            XCTFail("Expected non-OIDC backend identity to be rejected")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncConnectionError, .backendIdentityVerificationFailed)
        }
        XCTAssertEqual(settings.accountIdentifier, "")
    }

    func testRecoverOIDCSyncScopeUsesRefreshableSessionWhenSavedScopeIsMissing() async throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "entra-access-token",
            refreshToken: "entra-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        ))
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "verified-entra-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            syncHTTPClient: httpClient,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = ""
        settings.completeSnapshotSyncApproved = false
        settings.foregroundAutoSyncEnabled = true

        let recovered = await settings.recoverOIDCSyncScopeIfPossible()

        XCTAssertTrue(recovered)
        XCTAssertEqual(settings.accountIdentifier, "verified-entra-subject")
        XCTAssertEqual(defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey), "verified-entra-subject")
        XCTAssertEqual(tokenStore.token, "entra-access-token")
        XCTAssertFalse(settings.isPaused)
        XCTAssertTrue(settings.foregroundAutoSyncEnabled)
        XCTAssertTrue(settings.backgroundPullRefreshEnabled)
        XCTAssertTrue(settings.backgroundUploadRetryEnabled)
        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalBackendDefaultsKey),
            "https://api.cliniccasemanager.app"
        )
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.completeSnapshotApprovalAccountDefaultsKey),
            "verified-entra-subject"
        )
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
    }

    func testRecoverOIDCSyncScopeUsesUsableAccessTokenWhenRefreshTokenIsMissing() async throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore()
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "entra-access-token",
            refreshToken: nil,
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        ))
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "verified-access-token-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            syncHTTPClient: httpClient,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = ""
        settings.completeSnapshotSyncApproved = false
        XCTAssertFalse(settings.hasRefreshableOIDCSession)

        let recovered = await settings.recoverOIDCSyncScopeIfPossible()

        XCTAssertTrue(recovered)
        XCTAssertEqual(settings.accountIdentifier, "verified-access-token-subject")
        XCTAssertEqual(
            defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey),
            "verified-access-token-subject"
        )
        XCTAssertEqual(tokenStore.token, "entra-access-token")
        XCTAssertFalse(settings.isPaused)
        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
    }

    func testRecoverOIDCSyncScopeDoesNotTreatManualTokenAsBackendVerifiedIdentity() async throws {
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "manual-token-actor",
          "role": "admin",
          "authMode": "token"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "manual-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(),
            syncHTTPClient: httpClient,
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = ""

        let recovered = await settings.recoverOIDCSyncScopeIfPossible()

        XCTAssertFalse(recovered)
        XCTAssertEqual(settings.accountIdentifier, "")
        XCTAssertTrue(httpClient.requests.isEmpty)
    }

    func testRecoverOIDCSyncScopeReverifiesBeforeApprovingSavedTarget() async throws {
        let defaults = makeDefaults()
        let httpClient = MemoryWebCDLSyncHTTPClient(statusCode: 200, body: """
        {
          "id": "verified-entra-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "entra-access-token"),
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
                accessToken: "entra-access-token",
                refreshToken: "entra-refresh-token",
                expiresAt: Date(timeIntervalSince1970: 10_000),
                tokenType: "Bearer",
                scope: "ClinicCaseManager.Access"
            )),
            syncHTTPClient: httpClient,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "verified-entra-subject"
        settings.bearerToken = "entra-access-token"
        settings.completeSnapshotSyncApproved = false
        defaults.set(Date(timeIntervalSince1970: 500), forKey: WebCDLSyncForegroundAutoRunner.lastEvaluationDefaultsKey)
        defaults.set(
            WebCDLSyncForegroundAutoRunStatus.Outcome.skipped.rawValue,
            forKey: WebCDLSyncForegroundAutoRunner.lastOutcomeDefaultsKey
        )
        defaults.set(
            "Automatic web sync needs target approval.",
            forKey: WebCDLSyncForegroundAutoRunner.lastDetailDefaultsKey
        )

        let notifications: [Notification.Name] = [
            .webCDLSyncForegroundAutoSyncEnabled,
            .webCDLSyncBackgroundPullRefreshEnabled,
            .webCDLSyncBackgroundUploadRetryEnabled
        ]
        let delivery = SettingsThreadDeliveryRecorder(settings: settings, notifications: notifications)
        let recovered = await Task.detached {
            await settings.recoverOIDCSyncScopeIfPossible()
        }.value

        delivery.assertPublishedOnMainThread(expectedNotifications: notifications)
        XCTAssertTrue(recovered)
        XCTAssertTrue(settings.completeSnapshotSyncApproved)
        XCTAssertEqual(settings.accountIdentifier, "verified-entra-subject")
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
        XCTAssertEqual(WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).outcome, .none)
    }

    func testValidAccessTokenRefreshesExpiredOIDCSession() async throws {
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "expired-access-token")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "expired-access-token",
            refreshToken: "refresh-token-value",
            expiresAt: Date(timeIntervalSince1970: 100),
            tokenType: "Bearer",
            scope: nil
        ))
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.refreshedSession = WebCDLSyncOIDCTokenSession(
            accessToken: "fresh-access-token",
            refreshToken: "rotated-refresh-token",
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        )
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )

        let delivery = SettingsThreadDeliveryRecorder(settings: settings)
        let accessToken = try await Task.detached {
            try await settings.validAccessTokenForSync()
        }.value

        delivery.assertPublishedOnMainThread()
        XCTAssertEqual(accessToken, "fresh-access-token")
        XCTAssertEqual(tokenStore.token, "fresh-access-token")
        XCTAssertEqual(settings.bearerToken, "fresh-access-token")
        XCTAssertEqual(sessionStore.session?.refreshToken, "rotated-refresh-token")
        XCTAssertEqual(authenticator.refreshTokens, ["refresh-token-value"])
    }

    func testValidAccessTokenInvalidGrantClearsSessionAndRequiresSignIn() async throws {
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "synthetic-access-token-1")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "synthetic-access-token-1",
            refreshToken: "synthetic-refresh-token-1",
            expiresAt: Date(timeIntervalSince1970: 50),
            tokenType: "Bearer",
            scope: nil
        ))
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.refreshError = WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )

        let delivery = SettingsThreadDeliveryRecorder(settings: settings)
        do {
            _ = try await Task.detached {
                try await settings.validAccessTokenForSync()
            }.value
            XCTFail("Expected sessionExpiredRequiresSignIn to be rethrown")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertEqual(error, .sessionExpiredRequiresSignIn)
        }
        delivery.assertPublishedOnMainThread()
        XCTAssertNil(sessionStore.session, "Session must be deleted on invalid_grant so re-login is required")
        XCTAssertEqual(tokenStore.token, "", "Bearer token must be cleared on invalid_grant")
        XCTAssertEqual(settings.bearerToken, "")
        XCTAssertNotNil(settings.tokenStorageMessage,
                        "User-facing message must be surfaced after invalid_grant clears the session")
    }

    func testValidAccessTokenTransientRefreshFailureKeepsSession() async throws {
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "synthetic-access-token-1")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "synthetic-access-token-1",
            refreshToken: "synthetic-refresh-token-1",
            expiresAt: Date(timeIntervalSince1970: 50),
            tokenType: "Bearer",
            scope: nil
        ))
        let authenticator = FakeWebCDLSyncOIDCAuthenticator()
        authenticator.refreshError = WebCDLSyncOIDCDeviceCodeAuthError.networkUnavailable
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeDefaults(),
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore,
            oidcAuthenticator: authenticator,
            now: { Date(timeIntervalSince1970: 1_000) },
            syncFeatureEnabled: true
        )

        do {
            _ = try await settings.validAccessTokenForSync()
            XCTFail("Expected networkUnavailable to be rethrown")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertEqual(error, .networkUnavailable)
        }
        XCTAssertNotNil(sessionStore.session,
                        "Session must be kept on transient network failure so next sync can retry")
        XCTAssertEqual(tokenStore.token, "synthetic-access-token-1",
                       "Bearer token must not be cleared on transient refresh failure")
    }

    func testUsableOIDCTokenPublishesOnMainThreadForBackgroundSyncAndImprovementUpload() async throws {
        for improvementUpload in [false, true] {
            let session = WebCDLSyncOIDCTokenSession(
                accessToken: "usable-access-token",
                refreshToken: nil,
                expiresAt: Date(timeIntervalSince1970: 10_000),
                tokenType: "Bearer",
                scope: nil
            )
            let settings = WebCDLSyncConnectionSettings(
                defaults: makeDefaults(),
                tokenStore: MemoryWebCDLSyncTokenStore(initialToken: "old-access-token"),
                oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore(initialSession: session),
                now: { Date(timeIntervalSince1970: 1_000) },
                syncFeatureEnabled: true
            )
            let delivery = SettingsThreadDeliveryRecorder(settings: settings)

            let token = try await Task.detached {
                if improvementUpload {
                    return try await settings.validOIDCAccessTokenForImprovementUpload()
                }
                return try await settings.validAccessTokenForSync()
            }.value

            delivery.assertPublishedOnMainThread()
            XCTAssertEqual(token, session.accessToken)
            XCTAssertEqual(settings.bearerToken, session.accessToken)
        }
    }

    func testDisconnectClearsTokenAndScopedSyncState() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "local-secret-token")
        let sessionStore = MemoryWebCDLSyncOIDCSessionStore(initialSession: WebCDLSyncOIDCTokenSession(
            accessToken: "local-secret-token",
            refreshToken: "refresh-token-value",
            expiresAt: Date(timeIntervalSince1970: 3_600),
            tokenType: "Bearer",
            scope: nil
        ))
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: sessionStore
        )
        settings.backendURL = "https://api.cliniccasemanager.app"
        settings.accountIdentifier = "synthetic-admin"
        settings.isPaused = false
        settings.foregroundAutoSyncEnabled = true
        settings.backgroundPullRefreshEnabled = true
        settings.backgroundUploadRetryEnabled = true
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
        try stateStore.updateClinicState { $0.contacts = ClinicContactProgress(checkpoint: "clinic-checkpoint") }
        stateStore.setClinicCursor("clinic-page")
        let anotherAccount = WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "synthetic-other-account"
        )
        let anotherBackend = WebCDLSyncStateStore(
            defaults: defaults,
            backendIdentifier: "https://api.cliniccasemanager.app/other",
            accountIdentifier: "synthetic-admin"
        )
        XCTAssertNil(anotherAccount.loadClinicState().contacts)
        XCTAssertNil(anotherBackend.loadClinicState().contacts)
        try anotherAccount.updateClinicState { $0.contacts = ClinicContactProgress(checkpoint: "other-checkpoint") }
        var deviceRecords = WebCDLDeviceRecordSyncState()
        deviceRecords[.taskItem, "00000000-0000-4000-8000-000000000001"] = .init(serverSyncVersion: 7)
        for store in [stateStore, anotherAccount, anotherBackend] {
            try store.deviceRecordStore.save(deviceRecords)
        }

        defaults.set(Date(timeIntervalSince1970: 3), forKey: WebCDLSyncForegroundAutoRunner.lastEvaluationDefaultsKey)
        defaults.set(
            WebCDLSyncForegroundAutoRunStatus.Outcome.synced.rawValue,
            forKey: WebCDLSyncForegroundAutoRunner.lastOutcomeDefaultsKey
        )

        try settings.disconnectAndClearLocalState()

        XCTAssertEqual(settings.bearerToken, "")
        XCTAssertEqual(tokenStore.token, "")
        XCTAssertNil(sessionStore.session)
        XCTAssertTrue(settings.isPaused)
        XCTAssertFalse(settings.foregroundAutoSyncEnabled)
        XCTAssertFalse(settings.backgroundPullRefreshEnabled)
        XCTAssertFalse(settings.backgroundUploadRetryEnabled)
        XCTAssertEqual(stateStore.load(), .empty)
        XCTAssertNil(stateStore.loadClinicState().contacts)
        XCTAssertNil(defaults.data(forKey: stateStore.deviceRecordStore.sessionScope))
        XCTAssertEqual(try anotherAccount.deviceRecordStore.load(), deviceRecords)
        XCTAssertEqual(try anotherBackend.deviceRecordStore.load(), deviceRecords)
        XCTAssertNil(defaults.string(forKey: "\(stateStore.clinicScope).cursor"))
        XCTAssertEqual(anotherAccount.loadClinicState().contacts?.checkpoint, "other-checkpoint")
        XCTAssertEqual(WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).outcome, .none)
        XCTAssertEqual(WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults).outcome, .none)
    }

    func testDisconnectClearsSavedStateWhenFieldsHaveUnsavedEdits() throws {
        let defaults = makeDefaults()
        let tokenStore = MemoryWebCDLSyncTokenStore(initialToken: "local-secret-token")
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: tokenStore,
            oidcSessionStore: MemoryWebCDLSyncOIDCSessionStore()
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

// Record delivery without dispatching it to the main queue: doing so would hide
// the regression. The lock keeps the recorder safe when the tested code is wrong.
private final class SettingsThreadDeliveryRecorder {
    private let lock = NSLock()
    private var publishedChanges = 0
    private var receivedNotifications: Set<Notification.Name> = []
    private var backgroundDeliveries = 0
    private var subscriptions: Set<AnyCancellable> = []

    init(settings: WebCDLSyncConnectionSettings, notifications: [Notification.Name] = []) {
        settings.objectWillChange.sink { [weak self] _ in
            self?.record(notification: nil)
        }.store(in: &subscriptions)
        for name in notifications {
            NotificationCenter.default.publisher(for: name).sink { [weak self] notification in
                self?.record(notification: notification.name)
            }.store(in: &subscriptions)
        }
    }

    private func record(notification: Notification.Name?) {
        lock.lock()
        defer { lock.unlock() }
        if let notification {
            receivedNotifications.insert(notification)
        } else {
            publishedChanges += 1
        }
        if !Thread.isMainThread { backgroundDeliveries += 1 }
    }

    @MainActor
    func assertPublishedOnMainThread(
        expectedNotifications: [Notification.Name] = [],
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        lock.lock()
        let changes = publishedChanges
        let notifications = receivedNotifications
        let offMain = backgroundDeliveries
        lock.unlock()
        XCTAssertGreaterThan(changes, 0, "Expected observable settings to change", file: file, line: line)
        XCTAssertEqual(notifications, Set(expectedNotifications), file: file, line: line)
        XCTAssertEqual(offMain, 0, "Settings and UI notifications must publish on the main thread", file: file, line: line)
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

private final class MemoryWebCDLSyncOIDCSessionStore: WebCDLSyncOIDCSessionStoring {
    var session: WebCDLSyncOIDCTokenSession?
    var roundTripsUsingKeychainCodec = false

    init(initialSession: WebCDLSyncOIDCTokenSession? = nil) {
        session = initialSession
    }

    func loadSession() throws -> WebCDLSyncOIDCTokenSession? {
        session
    }

    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws {
        if roundTripsUsingKeychainCodec {
            let data = try WebCDLSyncCoding.makeEncoder().encode(session)
            self.session = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncOIDCTokenSession.self, from: data)
        } else {
            self.session = session
        }
    }

    func deleteSession() throws {
        session = nil
    }
}

private final class MemoryWebCDLSyncHTTPClient: WebCDLSyncHTTPClient {
    private(set) var requests: [URLRequest] = []
    private var responses: [(Int, String)]

    convenience init(statusCode: Int, body: String) {
        self.init(responses: [(statusCode, body)])
    }

    init(responses: [(Int, String)]) {
        self.responses = responses
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let responsePair = responses.isEmpty ? (500, "{}") : responses.removeFirst()
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://api.cliniccasemanager.app")!,
            statusCode: responsePair.0,
            httpVersion: nil,
            headerFields: nil
        )!
        return (Data(responsePair.1.utf8), response)
    }
}

private final class FakeWebCDLSyncOIDCAuthenticator: WebCDLSyncOIDCAuthenticating {
    var tokenSession = WebCDLSyncOIDCTokenSession(
        accessToken: "access-token",
        refreshToken: "refresh-token",
        expiresAt: Date(timeIntervalSince1970: 3_600),
        tokenType: "Bearer",
        scope: nil
    )
    var refreshedSession = WebCDLSyncOIDCTokenSession(
        accessToken: "refreshed-access-token",
        refreshToken: "refreshed-refresh-token",
        expiresAt: Date(timeIntervalSince1970: 7_200),
        tokenType: "Bearer",
        scope: nil
    )
    var refreshError: Error?
    var beforeRefreshResponse: (@MainActor () async -> Void)?
    private(set) var refreshTokens: [String] = []

    func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge {
        WebCDLSyncOIDCDeviceCodeChallenge(
            userCode: "ABCD-EFGH",
            deviceCode: "device-code",
            verificationURL: URL(string: "https://microsoft.com/devicelogin")!,
            expiresAt: Date(timeIntervalSince1970: 900),
            interval: 5,
            message: nil
        )
    }

    func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
        tokenSession
    }

    @MainActor
    func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession {
        refreshTokens.append(refreshToken)
        await beforeRefreshResponse?()
        if let refreshError = refreshError {
            throw refreshError
        }
        return refreshedSession
    }
}
