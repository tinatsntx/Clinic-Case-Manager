import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncForegroundRefreshSchedulerTests: XCTestCase {
    func testDisabledSchedulerSkipsWithoutRefreshing() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
        let defaults = makeRefreshSchedulerDefaults()
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: false,
            defaults: defaults,
            now: { makeRefreshSchedulerDate(100) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeRefreshSchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.featureDisabled))
        XCTAssertEqual(refreshCallCount, 0)
        XCTAssertEqual(
            WebCDLSyncForegroundRefreshScheduler.statusSnapshot(defaults: defaults),
            WebCDLSyncForegroundRefreshStatus(
                evaluatedAt: makeRefreshSchedulerDate(100),
                attemptedAt: nil,
                succeededAt: nil,
                outcome: .skipped,
                detail: "Foreground web refresh is unavailable by configuration.",
                trigger: "test",
                failureCount: 0
            )
        )
    }

    func testSchedulerSkipsUnsafeConnectionStatesBeforeRefresh() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: makeRefreshSchedulerDefaults(),
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeRefreshSchedulerSummary()
            }
        )

        let foregroundAutoDisabled = await scheduler.runIfDue(
            in: context,
            settings: makeRefreshSchedulerSettings(foregroundAutoSyncEnabled: false),
            reason: "test"
        )
        let paused = await scheduler.runIfDue(
            in: context,
            settings: makeRefreshSchedulerSettings(paused: true),
            reason: "test"
        )
        let missingAccount = await scheduler.runIfDue(
            in: context,
            settings: makeRefreshSchedulerSettings(account: " "),
            reason: "test"
        )
        let missingToken = await scheduler.runIfDue(
            in: context,
            settings: makeRefreshSchedulerSettings(token: " "),
            reason: "test"
        )
        let missingApproval = await scheduler.runIfDue(
            in: context,
            settings: makeRefreshSchedulerSettings(completeSnapshotSyncApproved: false),
            reason: "test"
        )

        XCTAssertEqual(foregroundAutoDisabled, .skipped(.foregroundAutoSyncDisabled))
        XCTAssertEqual(paused, .skipped(.paused))
        XCTAssertEqual(missingAccount, .skipped(.missingAccountIdentifier))
        XCTAssertEqual(missingToken, .skipped(.missingAuthToken))
        XCTAssertEqual(missingApproval, .skipped(.syncTargetNotApproved))
        XCTAssertEqual(refreshCallCount, 0)
    }

    func testSchedulerRunsPullOnlyRefreshWhenDue() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
        let defaults = makeRefreshSchedulerDefaults()
        let summary = makeRefreshSchedulerSummary(pulledCases: 2, accepted: 2)
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeRefreshSchedulerDate(100) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return summary
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .refreshed(summary))
        XCTAssertEqual(refreshCallCount, 1)
        XCTAssertEqual(defaults.integer(forKey: WebCDLSyncForegroundRefreshScheduler.failureCountDefaultsKey), 0)
        XCTAssertEqual(
            WebCDLSyncForegroundRefreshScheduler.statusSnapshot(defaults: defaults),
            WebCDLSyncForegroundRefreshStatus(
                evaluatedAt: makeRefreshSchedulerDate(100),
                attemptedAt: makeRefreshSchedulerDate(100),
                succeededAt: makeRefreshSchedulerDate(100),
                outcome: .refreshed,
                detail: "Web refresh: pulled 2 cases, 0 archives, applied 2, pending 0, conflicts 0, rejected 0.",
                trigger: "test",
                failureCount: 0
            )
        )
    }

    func testSchedulerDoesNotRefreshFasterThanInterval() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
        let defaults = makeRefreshSchedulerDefaults()
        defaults.set(makeRefreshSchedulerDate(100), forKey: WebCDLSyncForegroundRefreshScheduler.lastSuccessDefaultsKey)
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            configuration: WebCDLSyncForegroundRefreshScheduler.Configuration(refreshInterval: 60),
            defaults: defaults,
            now: { makeRefreshSchedulerDate(120) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeRefreshSchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.refreshNotDue))
        XCTAssertEqual(refreshCallCount, 0)
    }

    func testSchedulerSkipsWhenPendingReviewItemsExist() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: makeRefreshSchedulerDefaults(),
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
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeRefreshSchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .skipped(.pendingReviewItems(1)))
        XCTAssertEqual(refreshCallCount, 0)
    }

    func testSchedulerRunsPendingReviewRecoveryBeforeSkipGate() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
        let summary = makeRefreshSchedulerSummary(pulledCases: 1, accepted: 1)
        var pendingItems = [
            WebCDLSyncPendingItem(
                stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                operation: .upsert,
                reason: "server_update_waiting_to_apply",
                serverSyncVersion: 4,
                localBaseSyncVersion: 3
            )
        ]
        var recoveryCallCount = 0
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: makeRefreshSchedulerDefaults(),
            runGate: WebCDLSyncRunGate(),
            pendingItemsProvider: { _ in pendingItems },
            pendingReviewRecoveryAction: { _, _, _ in
                recoveryCallCount += 1
                pendingItems = []
            },
            refreshAction: { _, _ in
                refreshCallCount += 1
                return summary
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")

        XCTAssertEqual(result, .refreshed(summary))
        XCTAssertEqual(recoveryCallCount, 1)
        XCTAssertEqual(refreshCallCount, 1)
    }

    func testSharedRunGateSkipsRefreshWhileAnotherSyncIsActive() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings()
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
        var refreshCallCount = 0
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: makeRefreshSchedulerDefaults(),
            runGate: runGate,
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeRefreshSchedulerSummary()
            }
        )

        let result = await scheduler.runIfDue(in: context, settings: settings, reason: "test")
        releaseRunningSync?.resume()
        releaseRunningSync = nil
        await activeSync.value

        XCTAssertEqual(result, .skipped(.syncAlreadyRunning))
        XCTAssertEqual(refreshCallCount, 0)
    }

    func testSchedulerRecordsSafeFailureWithoutPayloadOrToken() async throws {
        let container = try makeRefreshSchedulerContainer()
        let context = ModelContext(container)
        let settings = makeRefreshSchedulerSettings(token: "synthetic-token-eyJ")
        let defaults = makeRefreshSchedulerDefaults()
        let scheduler = WebCDLSyncForegroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeRefreshSchedulerDate(100) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                throw WebCDLSyncError.unauthorized
            }
        )

        let result = await scheduler.runIfDue(
            in: context,
            settings: settings,
            reason: "custom trigger token eyJ"
        )
        let snapshot = WebCDLSyncForegroundRefreshScheduler.statusSnapshot(defaults: defaults)

        XCTAssertEqual(result, .failed(WebCDLSyncError.unauthorized.userMessage))
        XCTAssertEqual(snapshot.detail, WebCDLSyncError.unauthorized.userMessage)
        XCTAssertEqual(snapshot.trigger, "custom")
        XCTAssertFalse(String(describing: snapshot).contains("synthetic-token-eyJ"))
    }
}

private final class RefreshSchedulerTokenStore: WebCDLSyncSecureTokenStoring {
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

@MainActor
private func makeRefreshSchedulerSettings(
    account: String = "synthetic-account",
    token: String = "synthetic-local-token",
    paused: Bool = false,
    foregroundAutoSyncEnabled: Bool = true,
    completeSnapshotSyncApproved: Bool = true
) -> WebCDLSyncConnectionSettings {
    let suiteName = "WebCDLSyncForegroundRefreshSchedulerTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    let settings = WebCDLSyncConnectionSettings(
        defaults: defaults,
        tokenStore: RefreshSchedulerTokenStore(token: token)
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

private func makeRefreshSchedulerDefaults() -> UserDefaults {
    let suiteName = "WebCDLSyncForegroundRefreshSchedulerDefaults-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return defaults
}

private func makeRefreshSchedulerContainer() throws -> ModelContainer {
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

private func makeRefreshSchedulerSummary(
    pulledCases: Int = 0,
    pulledTombstones: Int = 0,
    accepted: Int = 0
) -> WebCDLSyncSummary {
    WebCDLSyncSummary(
        status: .synced,
        pulledCases: pulledCases,
        pulledTombstones: pulledTombstones,
        pulledChangesPendingApply: 0,
        preparedLocalChanges: 0,
        accepted: accepted,
        conflicts: 0,
        rejected: 0,
        lastCursor: "refresh-cursor",
        completedAt: makeRefreshSchedulerDate(100)
    )
}

private func makeRefreshSchedulerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
