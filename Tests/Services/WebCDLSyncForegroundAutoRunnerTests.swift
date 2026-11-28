import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncForegroundAutoRunnerTests: XCTestCase {
    func testDisabledRunnerSkipsWithoutCallingSync() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: false,
            defaults: defaults,
            now: { makeAutoRunnerDate(100) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.featureDisabled))
        XCTAssertEqual(syncCallCount, 0)
        XCTAssertEqual(
            WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults),
            WebCDLSyncForegroundAutoRunStatus(
                evaluatedAt: makeAutoRunnerDate(100),
                attemptedAt: nil,
                succeededAt: nil,
                outcome: .skipped,
                detail: "Automatic web sync is unavailable by configuration.",
                trigger: "test",
                failureCount: 0
            )
        )
    }

    func testConfiguredRunnerRunsWhenDue() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        let summary = makeAutoRunnerSummary(accepted: 2)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            defaults: defaults,
            now: { makeAutoRunnerDate(100) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return summary
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .synced(summary))
        XCTAssertEqual(syncCallCount, 1)
        XCTAssertEqual(defaults.integer(forKey: WebCDLSyncForegroundAutoRunner.failureCountDefaultsKey), 0)
        XCTAssertEqual(
            defaults.object(forKey: WebCDLSyncForegroundAutoRunner.lastSuccessDefaultsKey) as? Date,
            makeAutoRunnerDate(100)
        )
        XCTAssertEqual(
            WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults),
            WebCDLSyncForegroundAutoRunStatus(
                evaluatedAt: makeAutoRunnerDate(100),
                attemptedAt: makeAutoRunnerDate(100),
                succeededAt: makeAutoRunnerDate(100),
                outcome: .synced,
                detail: "Synced: scanned 0 local cases, prepared 0, not eligible 0, unchanged not sent 0, pulled 0 cases, 0 archives, pending 0, accepted 2, conflicts 0, rejected 0.",
                trigger: "test",
                failureCount: 0
            )
        )
    }

    func testRunnerSkipsUnsafeConnectionStatesBeforeSync() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let foregroundAutoDisabled = await runner.runIfDue(
            in: context,
            settings: makeAutoRunnerSettings(foregroundAutoSyncEnabled: false),
            reason: "test"
        )
        let paused = await runner.runIfDue(
            in: context,
            settings: makeAutoRunnerSettings(paused: true),
            reason: "test"
        )
        let missingAccount = await runner.runIfDue(
            in: context,
            settings: makeAutoRunnerSettings(account: " "),
            reason: "test"
        )
        let missingToken = await runner.runIfDue(
            in: context,
            settings: makeAutoRunnerSettings(token: " "),
            reason: "test"
        )
        let missingApproval = await runner.runIfDue(
            in: context,
            settings: makeAutoRunnerSettings(completeSnapshotSyncApproved: false),
            reason: "test"
        )

        XCTAssertEqual(foregroundAutoDisabled, .skipped(.foregroundAutoSyncDisabled))
        XCTAssertEqual(paused, .skipped(.paused))
        XCTAssertEqual(missingAccount, .skipped(.missingAccountIdentifier))
        XCTAssertEqual(missingToken, .skipped(.missingAuthToken))
        XCTAssertEqual(missingApproval, .skipped(.syncTargetNotApproved))
        XCTAssertEqual(syncCallCount, 0)
    }

    func testRunnerSkipsWhenPendingReviewItemsExist() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            pendingItemsProvider: { _ in [
                WebCDLSyncPendingItem(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                    operation: .upsert,
                    reason: "server_update_waiting_to_apply",
                    serverSyncVersion: 4,
                    localBaseSyncVersion: 3
                )
            ] },
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.pendingReviewItems(1)))
        XCTAssertEqual(syncCallCount, 0)
    }

    func testVerifiedViewerKeepsNewerWebConflictPendingDuringForegroundRecovery() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let local = makeAutoRunnerCase(id: 1)
        local.status = "rework"
        context.insert(local)
        try context.save()

        let server = makeAutoRunnerCase(id: 1)
        server.updatedAt = makeAutoRunnerDate(20)
        let webResponse = WebCDLSyncPullResponse(
            serverTime: makeAutoRunnerDate(20), nextCursor: nil, hasMore: false,
            cases: [WebCDLCaseSyncEnvelope(row: server, sourceDeviceId: "synthetic-web",
                                          syncVersion: 5, baseSyncVersion: 4, lastSyncedAt: nil)],
            tombstones: []
        )
        let http = AutoRunnerViewerHTTPClient(pullBody: try WebCDLSyncCoding.makeEncoder().encode(webResponse))
        let credentials = AutoRunnerTokenStore(token: "synthetic-viewer-token")
        let settings = WebCDLSyncConnectionSettings(
            defaults: makeAutoRunnerDefaults(),
            tokenStore: credentials,
            oidcSessionStore: credentials,
            syncHTTPClient: http, syncFeatureEnabled: true
        )
        settings.accountIdentifier = "synthetic-viewer-\(UUID().uuidString)"
        settings.isPaused = false
        settings.foregroundAutoSyncEnabled = true
        try settings.saveSettings()
        settings.setCompleteSnapshotSyncApproved(true)
        await settings.refreshArchiveRole(force: true)
        XCTAssertFalse(settings.canResolveSyncConflicts)
        XCTAssertEqual(settings.staffVisibility, .staff)

        let store = WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL, accountIdentifier: settings.accountIdentifier
        )
        defer { store.clear() }
        var original = store.load()
        original.pendingItems = [WebCDLSyncPendingItem(
            stableId: local.id, operation: .upsert, reason: "local_changes_pending",
            serverSyncVersion: 5, localBaseSyncVersion: 4
        )]
        try store.save(original)
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true, defaults: makeAutoRunnerDefaults(), runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                XCTFail("Foreground sync should stop for pending review")
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.pendingReviewItems(1)))
        XCTAssertEqual(http.paths, ["/v1/me"])
        XCTAssertEqual(local.status, "rework")
        XCTAssertEqual(store.load(), original)
    }

    func testRunnerRecoversLegacyValidationRejectedPendingItemsBeforeSkipping() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let row = makeAutoRunnerCase(id: 1)
        context.insert(row)
        try context.save()

        let account = "synthetic-account-\(UUID().uuidString)"
        let settings = makeAutoRunnerSettings(account: account)
        settings.backendURL = "https://sync.example.test/\(UUID().uuidString)"
        let key = row.id.uuidString.lowercased()
        let stateStore = WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: settings.accountIdentifier
        )
        try stateStore.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeAutoRunnerDate(4),
                    lastKnownLocalUpdatedAt: makeAutoRunnerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeAutoRunnerDate(5),
                    lastErrorReason: "invalid_case_status",
                    conflictState: .rejected
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: row.id,
                    operation: .upsert,
                    reason: "invalid_case_status",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        ))

        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            defaults: makeAutoRunnerDefaults(),
            now: { makeAutoRunnerDate(100) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary(accepted: 1)
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")
        let recoveredState = stateStore.load()

        XCTAssertEqual(result, .synced(makeAutoRunnerSummary(accepted: 1)))
        XCTAssertEqual(syncCallCount, 1)
        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
        XCTAssertEqual(recoveredState.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(recoveredState.changeLedger[key]?.retryCount, 1)
        XCTAssertNil(recoveredState.changeLedger[key]?.lastErrorReason)
    }

    func testFailureBackoffPreventsImmediateRetry() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        var currentDate = makeAutoRunnerDate(100)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            configuration: WebCDLSyncForegroundAutoRunner.Configuration(
                minimumSuccessInterval: 300,
                initialFailureBackoff: 60,
                maximumFailureBackoff: 600
            ),
            defaults: defaults,
            now: { currentDate },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                throw WebCDLSyncError.serverUnavailable
            }
        )

        let first = await runner.runIfDue(in: context, settings: settings, reason: "test")
        currentDate = makeAutoRunnerDate(120)
        let second = await runner.runIfDue(in: context, settings: settings, reason: "test")
        currentDate = makeAutoRunnerDate(161)
        let third = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(first, .failed(WebCDLSyncError.serverUnavailable.userMessage))
        XCTAssertEqual(second, .skipped(.backoffActive))
        XCTAssertEqual(third, .failed(WebCDLSyncError.serverUnavailable.userMessage))
        XCTAssertEqual(syncCallCount, 2)
        XCTAssertEqual(defaults.integer(forKey: WebCDLSyncForegroundAutoRunner.failureCountDefaultsKey), 2)
        XCTAssertEqual(
            WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults),
            WebCDLSyncForegroundAutoRunStatus(
                evaluatedAt: makeAutoRunnerDate(161),
                attemptedAt: makeAutoRunnerDate(161),
                succeededAt: nil,
                outcome: .failed,
                detail: WebCDLSyncError.serverUnavailable.userMessage,
                trigger: "test",
                failureCount: 2
            )
        )
    }

    func testRecentSuccessPreventsOverFrequentForegroundRuns() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        defaults.set(makeAutoRunnerDate(100), forKey: WebCDLSyncForegroundAutoRunner.lastSuccessDefaultsKey)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            configuration: WebCDLSyncForegroundAutoRunner.Configuration(
                minimumSuccessInterval: 300,
                initialFailureBackoff: 60,
                maximumFailureBackoff: 600
            ),
            defaults: defaults,
            now: { makeAutoRunnerDate(200) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.backoffActive))
        XCTAssertEqual(syncCallCount, 0)
    }

    func testForcedRunBypassesRecentSuccessInterval() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        defaults.set(makeAutoRunnerDate(100), forKey: WebCDLSyncForegroundAutoRunner.lastSuccessDefaultsKey)
        let summary = makeAutoRunnerSummary(accepted: 1)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            configuration: WebCDLSyncForegroundAutoRunner.Configuration(
                minimumSuccessInterval: 300,
                initialFailureBackoff: 60,
                maximumFailureBackoff: 600
            ),
            defaults: defaults,
            now: { makeAutoRunnerDate(200) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return summary
            }
        )

        let result = await runner.runIfDue(
            in: context,
            settings: settings,
            reason: "sync_readiness_changed",
            force: true
        )

        XCTAssertEqual(result, .synced(summary))
        XCTAssertEqual(syncCallCount, 1)
        XCTAssertEqual(
            WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).trigger,
            "sync_readiness_changed"
        )
    }

    func testForcedRunStillHonorsFailureBackoff() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        defaults.set(makeAutoRunnerDate(100), forKey: WebCDLSyncForegroundAutoRunner.lastAttemptDefaultsKey)
        defaults.set(1, forKey: WebCDLSyncForegroundAutoRunner.failureCountDefaultsKey)
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            configuration: WebCDLSyncForegroundAutoRunner.Configuration(
                minimumSuccessInterval: 300,
                initialFailureBackoff: 60,
                maximumFailureBackoff: 600
            ),
            defaults: defaults,
            now: { makeAutoRunnerDate(120) },
            runGate: WebCDLSyncRunGate(),
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(
            in: context,
            settings: settings,
            reason: "local_change",
            force: true
        )

        XCTAssertEqual(result, .skipped(.backoffActive))
        XCTAssertEqual(syncCallCount, 0)
    }

    func testSharedRunGateSkipsAutoRunWhileAnotherSyncIsActive() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let runGate = WebCDLSyncRunGate()
        var releaseRunningSync: CheckedContinuation<Void, Never>?
        let activeSync = Task { @MainActor in
            try? await runGate.run {
                await withCheckedContinuation { continuation in
                    releaseRunningSync = continuation
                }
            }
        }
        while releaseRunningSync == nil {
            try await Task.sleep(nanoseconds: 1_000_000)
        }
        var syncCallCount = 0
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: true,
            runGate: runGate,
            syncAction: { _, _ in
                syncCallCount += 1
                return makeAutoRunnerSummary()
            }
        )

        let result = await runner.runIfDue(in: context, settings: settings, reason: "test")
        releaseRunningSync?.resume()
        releaseRunningSync = nil
        await activeSync.value

        XCTAssertEqual(result, .skipped(.syncAlreadyRunning))
        XCTAssertEqual(syncCallCount, 0)
    }

    func testRunnerSanitizesForegroundStatusTrigger() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: false,
            defaults: defaults,
            runGate: WebCDLSyncRunGate()
        )

        _ = await runner.runIfDue(
            in: context,
            settings: settings,
            reason: "app launch with token eyJ and spaces"
        )

        let snapshot = WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults)
        XCTAssertEqual(snapshot.trigger, "custom")
        XCTAssertFalse(snapshot.detail?.contains("eyJ") ?? true)
    }

    func testRunnerAllowsBackgroundRefreshStatusTrigger() async throws {
        let container = try makeAutoRunnerContainer()
        let context = ModelContext(container)
        let settings = makeAutoRunnerSettings()
        let defaults = makeAutoRunnerDefaults()
        let runner = WebCDLSyncForegroundAutoRunner(
            isEnabled: false,
            defaults: defaults,
            runGate: WebCDLSyncRunGate()
        )

        _ = await runner.runIfDue(
            in: context,
            settings: settings,
            reason: "background_refresh"
        )

        XCTAssertEqual(
            WebCDLSyncForegroundAutoRunner.statusSnapshot(defaults: defaults).trigger,
            "background_refresh"
        )
    }
}

private final class AutoRunnerTokenStore: WebCDLSyncSecureTokenStoring, WebCDLSyncOIDCSessionStoring {
    var token: String
    private var session: WebCDLSyncOIDCTokenSession?

    init(token: String) {
        self.token = token
    }

    func loadToken() throws -> String {
        token
    }

    func saveToken(_ token: String) throws {
        self.token = token
    }

    func deleteToken() throws {
        token = ""
    }

    func loadSession() -> WebCDLSyncOIDCTokenSession? { session }
    func saveSession(_ session: WebCDLSyncOIDCTokenSession) { self.session = session }
    func deleteSession() { session = nil }
}

private final class AutoRunnerViewerHTTPClient: WebCDLSyncHTTPClient {
    private let pullBody: Data
    private(set) var paths: [String] = []

    init(pullBody: Data) {
        self.pullBody = pullBody
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let url = try XCTUnwrap(request.url)
        paths.append(url.path)
        let actor = #"{"id":"synthetic-viewer","role":"viewer","authMode":"token"}"#
        let body = url.path == "/v1/me" ? Data(actor.utf8) : pullBody
        let response = try XCTUnwrap(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil))
        return (body, response)
    }
}

@MainActor
private func makeAutoRunnerSettings(
    account: String = "synthetic-account",
    token: String = "synthetic-local-token",
    paused: Bool = false,
    foregroundAutoSyncEnabled: Bool = true,
    completeSnapshotSyncApproved: Bool = true
) -> WebCDLSyncConnectionSettings {
    let suiteName = "WebCDLSyncForegroundAutoRunnerTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    let credentials = AutoRunnerTokenStore(token: token)
    let settings = WebCDLSyncConnectionSettings(
        defaults: defaults,
        tokenStore: credentials,
        oidcSessionStore: credentials
    )
    settings.backendURL = WebCDLSyncClient.defaultBackendURLString
    settings.accountIdentifier = account
    settings.bearerToken = token
    settings.isPaused = paused
    settings.foregroundAutoSyncEnabled = foregroundAutoSyncEnabled
    settings.completeSnapshotSyncApproved = completeSnapshotSyncApproved
    settings.setDeviceRecordPushEnabled(false)
    return settings
}

private func makeAutoRunnerDefaults() -> UserDefaults {
    let suiteName = "WebCDLSyncForegroundAutoRunnerDefaults-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return defaults
}

private func makeAutoRunnerContainer() throws -> ModelContainer {
    try ModelContainer(
        for: Patient.self,
        CaseRecord.self,
        TaskItem.self,
        CaseNote.self,
        Appointment.self,
        CDLCaseLog.self,
        LabWorkLog.self,
        DoctorContact.self,
        DoctorDailyReportLog.self,
        OperationalAsset.self,
        configurations: ModelConfiguration(isStoredInMemoryOnly: true)
    )
}

private func makeAutoRunnerSummary(accepted: Int = 0) -> WebCDLSyncSummary {
    WebCDLSyncSummary(
        status: .synced,
        pulledCases: 0,
        pulledTombstones: 0,
        pulledChangesPendingApply: 0,
        preparedLocalChanges: 0,
        accepted: accepted,
        conflicts: 0,
        rejected: 0,
        lastCursor: "auto-cursor",
        completedAt: makeAutoRunnerDate(100)
    )
}

private func makeAutoRunnerCase(id: Int) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeAutoRunnerDate(1),
        direction: "Outgoing",
        status: "at-CDL",
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeAutoRunnerDate(2),
        receivedFromCdlAt: nil,
        completedAt: nil,
        notes: nil,
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeAutoRunnerDate(6),
        createdAt: makeAutoRunnerDate(3),
        updatedAt: makeAutoRunnerDate(4)
    )
}

private func makeAutoRunnerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
