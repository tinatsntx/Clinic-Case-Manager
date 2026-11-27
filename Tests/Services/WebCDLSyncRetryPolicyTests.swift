import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncRetryPolicyTests: XCTestCase {
    func testRetryPolicyUsesDeterministicBackoffAndCap() {
        let policy = WebCDLSyncRetryPolicy(
            firstDelay: 15,
            secondDelay: 30,
            thirdDelay: 60,
            maximumDelay: 300
        )

        XCTAssertEqual(policy.retryDelay(afterFailureCount: 1), 15)
        XCTAssertEqual(policy.retryDelay(afterFailureCount: 2), 30)
        XCTAssertEqual(policy.retryDelay(afterFailureCount: 3), 60)
        XCTAssertEqual(policy.retryDelay(afterFailureCount: 4), 120)
        XCTAssertEqual(policy.retryDelay(afterFailureCount: 8), 300)
    }

    func testPolicyClassifiesRetriableAndNonRetriableErrors() {
        let policy = WebCDLSyncRetryPolicy.default

        XCTAssertEqual(policy.category(for: WebCDLSyncError.networkUnavailable), .networkUnavailable)
        XCTAssertTrue(policy.category(for: WebCDLSyncError.networkUnavailable).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.serverUnavailable), .serverUnavailable)
        XCTAssertTrue(policy.category(for: WebCDLSyncError.serverUnavailable).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.rateLimited), .rateLimited)
        XCTAssertTrue(policy.category(for: WebCDLSyncError.rateLimited).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.unauthorized), .authTemporarilyUnavailable)
        XCTAssertTrue(policy.category(for: WebCDLSyncError.unauthorized).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.conflict), .conflict)
        XCTAssertFalse(policy.category(for: WebCDLSyncError.conflict).isRetriable)
        XCTAssertFalse(policy.category(for: WebCDLSyncError.cursorReset).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.payloadTooLarge), .payloadTooLarge)
        XCTAssertFalse(policy.category(for: WebCDLSyncError.payloadTooLarge).isRetriable)
        XCTAssertEqual(policy.category(for: WebCDLSyncError.syncDisabled), .syncDisabled)
        XCTAssertFalse(policy.category(for: WebCDLSyncError.syncDisabled).isRetriable)
        XCTAssertEqual(
            policy.category(for: WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn),
            .validationRejected
        )
        XCTAssertFalse(
            policy.category(for: WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn).isRetriable,
            "invalid_grant (sessionExpiredRequiresSignIn) must not be treated as retriable — user must sign in again"
        )
        XCTAssertTrue(
            policy.category(for: WebCDLSyncOIDCDeviceCodeAuthError.networkUnavailable).isRetriable,
            "Network failure during OIDC refresh must be retriable — session must be kept"
        )
    }

    func testRetrySnapshotCountsDueAndBlockedEntriesWithoutPayloads() throws {
        let dueId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        let waitingId = UUID(uuidString: "00000000-0000-0000-0000-000000000002")!
        let blockedId = UUID(uuidString: "00000000-0000-0000-0000-000000000003")!
        let now = Date(timeIntervalSince1970: 100)
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                dueId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: dueId,
                    dirtySince: now,
                    pendingOperation: .upsert,
                    lastAttemptedAt: now.addingTimeInterval(-20),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                ),
                waitingId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: waitingId,
                    dirtySince: now,
                    pendingOperation: .upsert,
                    lastAttemptedAt: now.addingTimeInterval(-5),
                    nextRetryAfter: now.addingTimeInterval(30),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                ),
                blockedId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: blockedId,
                    dirtySince: now,
                    pendingOperation: .archive,
                    lastAttemptedAt: now,
                    lastRetryReason: WebCDLSyncRetryCategory.conflict.rawValue,
                    lastRetryCategory: .conflict
                )
            ]
        )

        let snapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: now)
        let data = try WebCDLSyncCoding.makeEncoder().encode(state.changeLedger)
        let json = String(data: data, encoding: .utf8) ?? ""

        XCTAssertEqual(snapshot.pendingLocalChanges, 3)
        XCTAssertEqual(snapshot.retriablePending, 2)
        XCTAssertEqual(snapshot.nonRetriablePending, 1)
        XCTAssertEqual(snapshot.dueNow, 1)
        XCTAssertEqual(snapshot.nextRetryAt, now.addingTimeInterval(30))
        XCTAssertEqual(snapshot.lastRetryReason, WebCDLSyncRetryCategory.conflict.rawValue)
        XCTAssertFalse(json.contains("SYNTHETIC"))
        XCTAssertFalse(json.contains("Bearer"))
        XCTAssertFalse(json.contains("eyJ"))
    }

    func testFreshPendingChangeIsNotCountedAsRetryableUntilAFailureIsRecorded() {
        let stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000004")!
        let now = Date(timeIntervalSince1970: 100)
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                stableId.uuidString.lowercased(): WebCDLSyncChangeLedgerEntry(
                    stableId: stableId,
                    dirtySince: now,
                    pendingOperation: .upsert
                )
            ]
        )

        let snapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: now)

        XCTAssertEqual(snapshot.pendingLocalChanges, 1)
        XCTAssertEqual(snapshot.retriablePending, 0)
        XCTAssertEqual(snapshot.nonRetriablePending, 0)
        XCTAssertEqual(snapshot.dueNow, 0)
    }
}
