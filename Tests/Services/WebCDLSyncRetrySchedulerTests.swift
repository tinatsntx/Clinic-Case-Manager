import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncRetrySchedulerTests: XCTestCase {
    func testRetrySchedulerSkipsWhenFeatureDisabledWithoutCallingSync() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: false,
            runGate: WebCDLSyncRunGate(),
            retryAction: { _, _ in
                retryCallCount += 1
                return makeRetrySchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: makeRetrySchedulerSettings())

        XCTAssertEqual(result, .skipped(.featureDisabled))
        XCTAssertEqual(retryCallCount, 0)
    }

    func testRetrySchedulerSkipsUntilNextRetryTime() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let settings = makeRetrySchedulerSettings()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        let retryAt = makeRetrySchedulerDate(130)
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeRetrySchedulerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: retryAt,
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            now: { makeRetrySchedulerDate(120) },
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, _ in store },
            retryAction: { _, _ in
                retryCallCount += 1
                return makeRetrySchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings)

        XCTAssertEqual(result, .skipped(.retryNotDue(retryAt)))
        XCTAssertEqual(retryCallCount, 0)
    }

    func testRetrySchedulerRunsWhenRetriableChangeIsDue() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let settings = makeRetrySchedulerSettings()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        let summary = makeRetrySchedulerSummary(accepted: 1)
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeRetrySchedulerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeRetrySchedulerDate(90),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            now: { makeRetrySchedulerDate(120) },
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, _ in store },
            retryAction: { _, _ in
                retryCallCount += 1
                return summary
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings)

        XCTAssertEqual(result, .retried(summary))
        XCTAssertEqual(retryCallCount, 1)
    }

    func testRetrySchedulerRecoversOIDCScopeBeforeMissingAccountGate() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeRetrySchedulerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeRetrySchedulerDate(90),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        let sessionStore = RetrySchedulerOIDCSessionStore(session: WebCDLSyncOIDCTokenSession(
            accessToken: "entra-access-token",
            refreshToken: nil,
            expiresAt: Date(timeIntervalSince1970: 10_000),
            tokenType: "Bearer",
            scope: "ClinicCaseManager.Access"
        ))
        let httpClient = RetrySchedulerHTTPClient(body: """
        {
          "id": "verified-entra-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """)
        let suiteName = "WebCDLSyncRetrySchedulerOIDC-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        let settings = WebCDLSyncConnectionSettings(
            defaults: defaults,
            tokenStore: RetrySchedulerTokenStore(token: ""),
            oidcSessionStore: sessionStore,
            syncHTTPClient: httpClient,
            now: { makeRetrySchedulerDate(120) },
            syncFeatureEnabled: true
        )
        settings.backendURL = "https://api.cliniccasemanager.app/"
        settings.accountIdentifier = ""
        settings.isPaused = false
        settings.foregroundAutoSyncEnabled = true
        settings.completeSnapshotSyncApproved = false
        let summary = makeRetrySchedulerSummary(accepted: 1)
        var capturedAccount = ""
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            now: { makeRetrySchedulerDate(120) },
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, account in
                capturedAccount = account
                return store
            },
            retryAction: { _, recoveredSettings in
                retryCallCount += 1
                XCTAssertEqual(recoveredSettings.accountIdentifier, "verified-entra-subject")
                XCTAssertTrue(recoveredSettings.completeSnapshotSyncApproved)
                return summary
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings)

        XCTAssertEqual(result, .retried(summary))
        XCTAssertEqual(retryCallCount, 1)
        XCTAssertEqual(capturedAccount, "verified-entra-subject")
        XCTAssertEqual(settings.accountIdentifier, "verified-entra-subject")
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
    }

    func testRetrySchedulerSkipsRetriableChangeWithoutSuccessfulBaselineBeforeNetwork() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let settings = makeRetrySchedulerSettings()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeRetrySchedulerDate(90),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        ))
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            now: { makeRetrySchedulerDate(120) },
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, _ in store },
            retryAction: { _, _ in
                retryCallCount += 1
                return makeRetrySchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings)

        XCTAssertEqual(result, .skipped(.requiresManualSyncBaseline))
        XCTAssertEqual(retryCallCount, 0)
    }

    func testRetrySchedulerSkipsUnsafeStatesBeforeNetwork() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            retryAction: { _, _ in
                retryCallCount += 1
                return makeRetrySchedulerSummary()
            }
        )

        let foregroundOff = await scheduler.runIfDue(
            in: context,
            settings: makeRetrySchedulerSettings(foregroundAutoSyncEnabled: false)
        )
        let paused = await scheduler.runIfDue(
            in: context,
            settings: makeRetrySchedulerSettings(paused: true)
        )
        let missingAccount = await scheduler.runIfDue(
            in: context,
            settings: makeRetrySchedulerSettings(account: " ")
        )
        let missingToken = await scheduler.runIfDue(
            in: context,
            settings: makeRetrySchedulerSettings(token: " ")
        )
        let missingApproval = await scheduler.runIfDue(
            in: context,
            settings: makeRetrySchedulerSettings(completeSnapshotSyncApproved: false)
        )

        XCTAssertEqual(foregroundOff, .skipped(.foregroundAutoSyncDisabled))
        XCTAssertEqual(paused, .skipped(.paused))
        XCTAssertEqual(missingAccount, .skipped(.missingAccountIdentifier))
        XCTAssertEqual(missingToken, .skipped(.missingAuthToken))
        XCTAssertEqual(missingApproval, .skipped(.syncTargetNotApproved))
        XCTAssertEqual(retryCallCount, 0)
    }

    func testRetrySchedulerSkipsPendingReviewItemsAndNonRetryableChanges() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    lastRetryReason: WebCDLSyncRetryCategory.conflict.rawValue,
                    lastRetryCategory: .conflict
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: rowId,
                    operation: .upsert,
                    reason: "backend_newer",
                    serverSyncVersion: 4,
                    localBaseSyncVersion: 3
                )
            ]
        ))
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, _ in store }
        )

        let pendingReview = await scheduler.runIfDue(in: context, settings: makeRetrySchedulerSettings())
        var state = store.load()
        state.pendingItems = []
        try store.save(state)
        let nonRetryable = await scheduler.runIfDue(in: context, settings: makeRetrySchedulerSettings())

        XCTAssertEqual(pendingReview, .skipped(.pendingReviewItems(1)))
        XCTAssertEqual(nonRetryable, .skipped(.noRetriablePendingChanges))
    }

    func testRetrySchedulerRunsPendingReviewRecoveryBeforeSkipGate() async throws {
        let container = try makeRetrySchedulerContainer()
        let context = ModelContext(container)
        let store = makeRetrySchedulerStateStore()
        let settings = makeRetrySchedulerSettings()
        let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeRetrySchedulerDate(10),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: rowId,
                    dirtySince: makeRetrySchedulerDate(1),
                    pendingOperation: .upsert,
                    lastRetryReason: WebCDLSyncRetryCategory.conflict.rawValue,
                    lastRetryCategory: .conflict
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: rowId,
                    operation: .upsert,
                    reason: "backend_newer",
                    serverSyncVersion: 4,
                    localBaseSyncVersion: 3
                )
            ]
        ))
        var recoveryCallCount = 0
        var retryCallCount = 0
        let scheduler = WebCDLSyncRetryScheduler(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            stateStoreFactory: { _, _ in store },
            pendingReviewRecoveryAction: { _, _, stateStore, _ in
                recoveryCallCount += 1
                var state = stateStore.load()
                state.pendingItems = []
                try? stateStore.save(state)
            },
            retryAction: { _, _ in
                retryCallCount += 1
                return makeRetrySchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings)

        XCTAssertEqual(result, .skipped(.noRetriablePendingChanges))
        XCTAssertEqual(recoveryCallCount, 1)
        XCTAssertEqual(retryCallCount, 0)
    }
}

private final class RetrySchedulerTokenStore: WebCDLSyncSecureTokenStoring {
    var token: String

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
}

private final class RetrySchedulerOIDCSessionStore: WebCDLSyncOIDCSessionStoring {
    var session: WebCDLSyncOIDCTokenSession?

    init(session: WebCDLSyncOIDCTokenSession?) {
        self.session = session
    }

    func loadSession() throws -> WebCDLSyncOIDCTokenSession? {
        session
    }

    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws {
        self.session = session
    }

    func deleteSession() throws {
        session = nil
    }
}

private final class RetrySchedulerHTTPClient: WebCDLSyncHTTPClient {
    private(set) var requests: [URLRequest] = []
    private let body: String

    init(body: String) {
        self.body = body
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://api.cliniccasemanager.app")!,
            statusCode: 200,
            httpVersion: nil,
            headerFields: nil
        )!
        return (Data(body.utf8), response)
    }
}

@MainActor
private func makeRetrySchedulerSettings(
    account: String = "synthetic-account",
    token: String = "synthetic-local-token",
    paused: Bool = false,
    foregroundAutoSyncEnabled: Bool = true,
    completeSnapshotSyncApproved: Bool = true
) -> WebCDLSyncConnectionSettings {
    let suiteName = "WebCDLSyncRetrySchedulerSettings-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    let settings = WebCDLSyncConnectionSettings(
        defaults: defaults,
        tokenStore: RetrySchedulerTokenStore(token: token)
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

private func makeRetrySchedulerStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncRetrySchedulerStore-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func makeRetrySchedulerContainer() throws -> ModelContainer {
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

private func makeRetrySchedulerSummary(accepted: Int = 0) -> WebCDLSyncSummary {
    WebCDLSyncSummary(
        status: .synced,
        pulledCases: 0,
        pulledTombstones: 0,
        pulledChangesPendingApply: 0,
        preparedLocalChanges: 0,
        accepted: accepted,
        conflicts: 0,
        rejected: 0,
        lastCursor: "retry-cursor",
        completedAt: makeRetrySchedulerDate(120)
    )
}

private func makeRetrySchedulerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
