import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncBackgroundRefreshSchedulerTests: XCTestCase {
    func testDisabledSchedulerSkipsWithoutSubmittingRequest() {
        var submittedRequests: [(String, Date)] = []
        var cancelledRequests: [String] = []
        let defaults = makeBackgroundRefreshDefaults()
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: false,
            defaults: defaults,
            now: { makeBackgroundRefreshDate(100) },
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            cancel: { identifier in
                cancelledRequests.append(identifier)
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings())

        XCTAssertEqual(result, .skipped(.featureDisabled))
        XCTAssertTrue(submittedRequests.isEmpty)
        XCTAssertEqual(cancelledRequests, [WebCDLSyncBackgroundRefreshScheduler.taskIdentifier])
        XCTAssertEqual(
            WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults).detail,
            "Background web refresh is unavailable by configuration."
        )
    }

    func testSchedulerSkipsAndCancelsWhenBackgroundRefreshAndUploadSettingsAreOff() {
        var submittedRequests: [(String, Date)] = []
        var cancelledRequests: [String] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            cancel: { identifier in
                cancelledRequests.append(identifier)
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(backgroundPullRefreshEnabled: false))

        XCTAssertEqual(result, .skipped(.backgroundSyncDisabled))
        XCTAssertTrue(submittedRequests.isEmpty)
        XCTAssertEqual(cancelledRequests, [WebCDLSyncBackgroundRefreshScheduler.taskIdentifier])
    }

    func testSchedulerCanRunUploadRetryWhenPullRefreshSettingIsOff() {
        let expectedNow = makeBackgroundRefreshDate(100)
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            now: { expectedNow },
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            stateProvider: { _ in makeBackgroundRefreshState() }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(
            backgroundPullRefreshEnabled: false,
            backgroundUploadRetryEnabled: true
        ))

        let expectedDate = expectedNow.addingTimeInterval(WebCDLSyncBackgroundRefreshScheduler.earliestRefreshInterval)
        XCTAssertEqual(result, .scheduled(expectedDate))
        XCTAssertEqual(submittedRequests.first?.0, WebCDLSyncBackgroundRefreshScheduler.taskIdentifier)
    }

    func testSchedulerSkipsUploadRetryWithoutSuccessfulBaselineBeforeSubmittingRequest() {
        var submittedRequests: [(String, Date)] = []
        var cancelledRequests: [String] = []
        let defaults = makeBackgroundRefreshDefaults()
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeBackgroundRefreshDate(100) },
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            cancel: { identifier in
                cancelledRequests.append(identifier)
            },
            stateProvider: { _ in makeBackgroundRefreshState(hasBaseline: false) }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(
            backgroundPullRefreshEnabled: false,
            backgroundUploadRetryEnabled: true
        ))
        let uploadStatus = WebCDLSyncBackgroundRefreshScheduler.backgroundUploadStatusSnapshot(defaults: defaults)

        XCTAssertEqual(result, .skipped(.requiresManualSyncBaseline))
        XCTAssertTrue(submittedRequests.isEmpty)
        XCTAssertEqual(cancelledRequests, [WebCDLSyncBackgroundRefreshScheduler.taskIdentifier])
        XCTAssertEqual(uploadStatus.outcome, .skipped)
        XCTAssertEqual(
            uploadStatus.detail,
            "Background Upload Pending Changes needs one approved manual or foreground sync baseline first."
        )
    }

    func testSchedulerSkipsUnsafeConnectionStates() {
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            cancel: { _ in }
        )

        let paused = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(paused: true))
        let missingAccount = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(account: " "))
        let missingToken = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(token: " "))
        let missingApproval = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(completeSnapshotSyncApproved: false))

        XCTAssertEqual(paused, .skipped(.paused))
        XCTAssertEqual(missingAccount, .skipped(.missingAccountIdentifier))
        XCTAssertEqual(missingToken, .skipped(.missingAuthToken))
        XCTAssertEqual(missingApproval, .skipped(.syncTargetNotApproved))
        XCTAssertTrue(submittedRequests.isEmpty)
    }

    func testSchedulerDoesNotRequireForegroundAutoSyncSetting() {
        let expectedNow = makeBackgroundRefreshDate(100)
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            now: { expectedNow },
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(foregroundAutoSyncEnabled: false))

        let expectedDate = expectedNow.addingTimeInterval(WebCDLSyncBackgroundRefreshScheduler.earliestRefreshInterval)
        XCTAssertEqual(result, .scheduled(expectedDate))
        XCTAssertEqual(submittedRequests.count, 1)
    }

    func testSchedulerSkipsWhenPendingReviewItemsExist() {
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
            cancel: { _ in },
            pendingItemsProvider: { _ in [
                WebCDLSyncPendingItem(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                    operation: .upsert,
                    reason: "server_update_waiting_to_apply",
                    serverSyncVersion: 4,
                    localBaseSyncVersion: 3
                )
            ] }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings())

        XCTAssertEqual(result, .skipped(.pendingReviewItems(1)))
        XCTAssertTrue(submittedRequests.isEmpty)
    }

    func testSchedulerSubmitsAppRefreshWithExpectedIdentifierAndEarliestDate() {
        let expectedNow = makeBackgroundRefreshDate(100)
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            now: { expectedNow },
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings())

        let expectedDate = expectedNow.addingTimeInterval(WebCDLSyncBackgroundRefreshScheduler.earliestRefreshInterval)
        XCTAssertEqual(result, .scheduled(expectedDate))
        XCTAssertEqual(submittedRequests.count, 1)
        XCTAssertEqual(submittedRequests.first?.0, WebCDLSyncBackgroundRefreshScheduler.taskIdentifier)
        XCTAssertEqual(submittedRequests.first?.1, expectedDate)
    }

    func testCancelPendingRequestUsesExpectedIdentifier() {
        var cancelledRequests: [String] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            cancel: { identifier in
                cancelledRequests.append(identifier)
            }
        )

        let result = scheduler.cancelPendingRequest()

        XCTAssertEqual(result, .cancelled)
        XCTAssertEqual(cancelledRequests, [WebCDLSyncBackgroundRefreshScheduler.taskIdentifier])
    }

    func testSchedulerReturnsSafeFailureMessageWithoutLeakingSubmitError() {
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { _, _ in
                throw NSError(
                    domain: "test",
                    code: 1,
                    userInfo: [NSLocalizedDescriptionKey: "authorization credential value"]
                )
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings())

        XCTAssertEqual(result, .failed("Could not schedule background web refresh."))
    }

    func testRunRefreshRunsPullOnlyActionAndRecordsCountOnlyStatus() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        let settings = makeBackgroundRefreshSettings(token: "synthetic-token-eyJ")
        let defaults = makeBackgroundRefreshDefaults()
        let summary = makeBackgroundRefreshSummary(pulledCases: 2, pulledTombstones: 1, accepted: 3)
        var refreshCallCount = 0
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeBackgroundRefreshDate(100) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return summary
            }
        )

        let result = await scheduler.runRefresh(in: context, settings: settings, reason: "test")
        let snapshot = WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults)

        XCTAssertEqual(result, .refreshed(summary))
        XCTAssertEqual(refreshCallCount, 1)
        XCTAssertEqual(snapshot.attemptedAt, makeBackgroundRefreshDate(100))
        XCTAssertEqual(snapshot.succeededAt, makeBackgroundRefreshDate(100))
        XCTAssertEqual(snapshot.outcome, .refreshed)
        XCTAssertEqual(snapshot.detail, "Background task: pulled 2 cases, 1 archive, prepared 0 tracked uploads, not eligible 0, accepted 3, pending 0, conflicts 0, rejected 0.")
        XCTAssertFalse(String(describing: snapshot).contains("synthetic-token-eyJ"))
    }

    func testRunRefreshRunsTrackedUploadRetryWithoutPullingWhenOnlyUploadSettingIsOn() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        let defaults = makeBackgroundRefreshDefaults()
        let summary = makeBackgroundRefreshSummary(accepted: 1, preparedLocalChanges: 1, scanned: 1)
        var refreshCallCount = 0
        var uploadCallCount = 0
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            runGate: WebCDLSyncRunGate(),
            stateProvider: { _ in makeBackgroundRefreshState() },
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeBackgroundRefreshSummary(pulledCases: 1)
            },
            uploadRetryAction: { _, _ in
                uploadCallCount += 1
                return summary
            }
        )

        let result = await scheduler.runRefresh(
            in: context,
            settings: makeBackgroundRefreshSettings(
                backgroundPullRefreshEnabled: false,
                backgroundUploadRetryEnabled: true
            ),
            reason: "test"
        )

        XCTAssertEqual(result, .refreshed(summary))
        XCTAssertEqual(refreshCallCount, 0)
        XCTAssertEqual(uploadCallCount, 1)
        let uploadStatus = WebCDLSyncBackgroundRefreshScheduler.backgroundUploadStatusSnapshot(defaults: defaults)
        XCTAssertEqual(uploadStatus.outcome, .refreshed)
        XCTAssertEqual(uploadStatus.prepared, 1)
        XCTAssertEqual(uploadStatus.accepted, 1)
        XCTAssertEqual(uploadStatus.detail, "Background pending upload: prepared 1, accepted 1, conflicts 0, rejected 0.")
    }

    func testRunRefreshSkipsUploadRetryWithoutSuccessfulBaselineAndRecordsStatus() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        let defaults = makeBackgroundRefreshDefaults()
        var refreshCallCount = 0
        var uploadCallCount = 0
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeBackgroundRefreshDate(100) },
            runGate: WebCDLSyncRunGate(),
            stateProvider: { _ in makeBackgroundRefreshState(hasBaseline: false) },
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeBackgroundRefreshSummary()
            },
            uploadRetryAction: { _, _ in
                uploadCallCount += 1
                return makeBackgroundRefreshSummary()
            }
        )

        let result = await scheduler.runRefresh(
            in: context,
            settings: makeBackgroundRefreshSettings(
                backgroundPullRefreshEnabled: false,
                backgroundUploadRetryEnabled: true
            ),
            reason: "test"
        )
        let refreshStatus = WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults)
        let uploadStatus = WebCDLSyncBackgroundRefreshScheduler.backgroundUploadStatusSnapshot(defaults: defaults)

        XCTAssertEqual(result, .skipped(.requiresManualSyncBaseline))
        XCTAssertEqual(refreshCallCount, 0)
        XCTAssertEqual(uploadCallCount, 0)
        XCTAssertNil(refreshStatus.attemptedAt)
        XCTAssertEqual(uploadStatus.outcome, .skipped)
        XCTAssertEqual(uploadStatus.prepared, 0)
        XCTAssertEqual(uploadStatus.accepted, 0)
        XCTAssertEqual(
            uploadStatus.detail,
            "Background Upload Pending Changes needs one approved manual or foreground sync baseline first."
        )
    }

    func testRunRefreshSkipsWhenBackgroundSettingsAreOff() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        var refreshCallCount = 0
        var uploadCallCount = 0
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeBackgroundRefreshSummary()
            },
            uploadRetryAction: { _, _ in
                uploadCallCount += 1
                return makeBackgroundRefreshSummary()
            }
        )

        let result = await scheduler.runRefresh(
            in: context,
            settings: makeBackgroundRefreshSettings(backgroundPullRefreshEnabled: false),
            reason: "test"
        )

        XCTAssertEqual(result, .skipped(.backgroundSyncDisabled))
        XCTAssertEqual(refreshCallCount, 0)
        XCTAssertEqual(uploadCallCount, 0)
    }

    func testRunRefreshRunsPendingReviewRecoveryBeforeSkipGate() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        let summary = makeBackgroundRefreshSummary(pulledCases: 1, accepted: 1)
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
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            runGate: WebCDLSyncRunGate(),
            pendingItemsProvider: { _ in pendingItems },
            refreshAction: { _, _ in
                refreshCallCount += 1
                return summary
            },
            pendingReviewRecoveryAction: { _, _, _ in
                recoveryCallCount += 1
                pendingItems = []
            }
        )

        let result = await scheduler.runRefresh(in: context, settings: makeBackgroundRefreshSettings(), reason: "test")

        XCTAssertEqual(result, .refreshed(summary))
        XCTAssertEqual(recoveryCallCount, 1)
        XCTAssertEqual(refreshCallCount, 1)
    }

    func testRunRefreshSkipsWhileAnotherSyncIsActive() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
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
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            runGate: runGate,
            refreshAction: { _, _ in
                refreshCallCount += 1
                return makeBackgroundRefreshSummary()
            }
        )

        let result = await scheduler.runRefresh(in: context, settings: makeBackgroundRefreshSettings(), reason: "test")
        releaseRunningSync?.resume()
        releaseRunningSync = nil
        await activeSync.value

        XCTAssertEqual(result, .skipped(.syncAlreadyRunning))
        XCTAssertEqual(refreshCallCount, 0)
    }

    func testRunRefreshRecordsSafeFailureWithoutPayloadOrToken() async throws {
        let container = try makeBackgroundRefreshContainer()
        let context = ModelContext(container)
        let settings = makeBackgroundRefreshSettings(token: "synthetic-token-eyJ")
        let defaults = makeBackgroundRefreshDefaults()
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            defaults: defaults,
            now: { makeBackgroundRefreshDate(100) },
            runGate: WebCDLSyncRunGate(),
            refreshAction: { _, _ in
                throw WebCDLSyncError.unauthorized
            }
        )

        let result = await scheduler.runRefresh(
            in: context,
            settings: settings,
            reason: "custom trigger token eyJ"
        )
        let snapshot = WebCDLSyncBackgroundRefreshScheduler.statusSnapshot(defaults: defaults)

        XCTAssertEqual(result, .failed(WebCDLSyncError.unauthorized.userMessage))
        XCTAssertEqual(snapshot.detail, WebCDLSyncError.unauthorized.userMessage)
        XCTAssertEqual(snapshot.trigger, "custom")
        XCTAssertFalse(String(describing: snapshot).contains("synthetic-token-eyJ"))
    }
}

private final class BackgroundRefreshTokenStore: WebCDLSyncSecureTokenStoring {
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
private func makeBackgroundRefreshSettings(
    account: String = "synthetic-account",
    token: String = "synthetic-local-token",
    paused: Bool = false,
    foregroundAutoSyncEnabled: Bool = true,
    backgroundPullRefreshEnabled: Bool = true,
    backgroundUploadRetryEnabled: Bool = false,
    completeSnapshotSyncApproved: Bool = true
) -> WebCDLSyncConnectionSettings {
    let suiteName = "WebCDLSyncBackgroundRefreshSchedulerTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    let settings = WebCDLSyncConnectionSettings(
        defaults: defaults,
        tokenStore: BackgroundRefreshTokenStore(token: token)
    )
    settings.backendURL = WebCDLSyncClient.defaultBackendURLString
    settings.accountIdentifier = account
    settings.bearerToken = token
    settings.isPaused = paused
    settings.foregroundAutoSyncEnabled = foregroundAutoSyncEnabled
    settings.backgroundPullRefreshEnabled = backgroundPullRefreshEnabled
    settings.backgroundUploadRetryEnabled = backgroundUploadRetryEnabled
    settings.completeSnapshotSyncApproved = completeSnapshotSyncApproved
    settings.setDeviceRecordPushEnabled(false)
    return settings
}

private func makeBackgroundRefreshDefaults() -> UserDefaults {
    let suiteName = "WebCDLSyncBackgroundRefreshDefaults-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return defaults
}

private func makeBackgroundRefreshContainer() throws -> ModelContainer {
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

private func makeBackgroundRefreshSummary(
    pulledCases: Int = 0,
    pulledTombstones: Int = 0,
    accepted: Int = 0,
    preparedLocalChanges: Int = 0,
    scanned: Int = 0
) -> WebCDLSyncSummary {
    WebCDLSyncSummary(
        status: .synced,
        pulledCases: pulledCases,
        pulledTombstones: pulledTombstones,
        pulledChangesPendingApply: 0,
        localCasesScanned: scanned,
        preparedLocalChanges: preparedLocalChanges,
        accepted: accepted,
        conflicts: 0,
        rejected: 0,
        lastCursor: "background-cursor",
        completedAt: makeBackgroundRefreshDate(100)
    )
}

private func makeBackgroundRefreshState(
    hasBaseline: Bool = true,
    hasRetriablePendingChange: Bool = true,
    retryAt: Date? = nil
) -> WebCDLSyncState {
    let rowId = UUID(uuidString: "00000000-0000-0000-0000-000000000901")!
    let effectiveRetryAt = retryAt ?? makeBackgroundRefreshDate(90)
    let ledger: [String: WebCDLSyncChangeLedgerEntry]
    if hasRetriablePendingChange {
        ledger = [
            rowId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                stableId: rowId,
                dirtySince: makeBackgroundRefreshDate(10),
                pendingOperation: .upsert,
                retryCount: 1,
                nextRetryAfter: effectiveRetryAt,
                lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                lastRetryCategory: .networkUnavailable
            )
        ]
    } else {
        ledger = [:]
    }

    return WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: hasBaseline ? makeBackgroundRefreshDate(20) : nil,
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [:],
        changeLedger: ledger
    )
}

private func makeBackgroundRefreshDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
