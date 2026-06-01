import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncBackgroundRefreshSchedulerTests: XCTestCase {
    func testDisabledSchedulerSkipsWithoutSubmittingRequest() {
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: false,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            }
        )

        let result = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings())

        XCTAssertEqual(result, .skipped(.featureDisabled))
        XCTAssertTrue(submittedRequests.isEmpty)
    }

    func testSchedulerSkipsUnsafeConnectionStates() {
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            }
        )

        let paused = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(paused: true))
        let foregroundAutoDisabled = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(foregroundAutoSyncEnabled: false))
        let missingAccount = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(account: " "))
        let missingToken = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(token: " "))
        let missingApproval = scheduler.scheduleIfEligible(settings: makeBackgroundRefreshSettings(completeSnapshotSyncApproved: false))

        XCTAssertEqual(paused, .skipped(.paused))
        XCTAssertEqual(foregroundAutoDisabled, .skipped(.foregroundAutoSyncDisabled))
        XCTAssertEqual(missingAccount, .skipped(.missingAccountIdentifier))
        XCTAssertEqual(missingToken, .skipped(.missingAuthToken))
        XCTAssertEqual(missingApproval, .skipped(.syncTargetNotApproved))
        XCTAssertTrue(submittedRequests.isEmpty)
    }

    func testSchedulerSkipsWhenPendingReviewItemsExist() {
        var submittedRequests: [(String, Date)] = []
        let scheduler = WebCDLSyncBackgroundRefreshScheduler(
            isEnabled: true,
            submit: { identifier, date in
                submittedRequests.append((identifier, date))
            },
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
        let expectedNow = Date(timeIntervalSince1970: 100)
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

        XCTAssertEqual(result, .failed("Could not schedule background web sync refresh."))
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
    settings.completeSnapshotSyncApproved = completeSnapshotSyncApproved
    return settings
}
