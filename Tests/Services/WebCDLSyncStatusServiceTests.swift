import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncStatusServiceTests: XCTestCase {
    func testCaseWithoutLedgerEntryIsNotTracked() {
        let row = makeStatusCase(id: 1)

        let status = WebCDLSyncStatusService.status(for: row, state: .empty, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .notTracked)
        XCTAssertEqual(status.title, "Not synced yet")
        XCTAssertFalse(status.hasPendingLocalChange)
    }

    func testUnsyncableCaseWithoutLedgerEntryIsNotEligible() {
        let row = makeStatusCase(id: 1, patientId: "missing-id")

        let status = WebCDLSyncStatusService.status(for: row, state: .empty, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .notEligible)
        XCTAssertEqual(status.title, "Not eligible for web sync")
        XCTAssertEqual(status.detail, "Fix patient ID before this case can upload.")
        XCTAssertTrue(status.needsReview)
        XCTAssertFalse(status.hasPendingLocalChange)
    }

    func testUnsyncablePendingUploadIsReportedAsNotEligible() {
        let row = makeStatusCase(id: 1, direction: "bad direction", status: "bad status", priority: "bad priority")
        let key = row.id.uuidString.lowercased()
        let state = makeState(
            perCaseServerSyncVersion: [key: 3],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeStatusDate(4),
                    lastKnownLocalUpdatedAt: makeStatusDate(4),
                    lastKnownServerSyncVersion: 3,
                    pendingOperation: .upsert
                )
            ]
        )

        let status = WebCDLSyncStatusService.status(for: row, state: state, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .notEligible)
        XCTAssertEqual(status.serverSyncVersion, 3)
        XCTAssertEqual(status.detail, "Fix direction, status, priority before this case can upload.")
        XCTAssertTrue(status.needsReview)
        XCTAssertFalse(status.hasPendingLocalChange)
    }

    func testCleanCaseWithServerVersionIsSynced() {
        let row = makeStatusCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = makeState(
            perCaseServerSyncVersion: [key: 7],
            perCaseLastSyncedAt: [key: makeStatusDate(11)]
        )

        let status = WebCDLSyncStatusService.status(for: row, state: state, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .synced)
        XCTAssertEqual(status.serverSyncVersion, 7)
        XCTAssertEqual(status.lastSyncedAt, makeStatusDate(11))
        XCTAssertFalse(status.hasPendingLocalChange)
    }

    func testDirtyUpsertIsPendingUpload() {
        let row = makeStatusCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = makeState(
            perCaseServerSyncVersion: [key: 3],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeStatusDate(4),
                    lastKnownLocalUpdatedAt: makeStatusDate(4),
                    lastKnownServerSyncVersion: 3,
                    pendingOperation: .upsert
                )
            ]
        )

        let status = WebCDLSyncStatusService.status(for: row, state: state, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .pendingUpload)
        XCTAssertEqual(status.pendingOperation, .upsert)
        XCTAssertTrue(status.hasPendingLocalChange)
    }

    func testRetryableBackoffIsWaitingToRetry() {
        let row = makeStatusCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = makeState(changeLedger: [
            key: WebCDLSyncChangeLedgerEntry(
                stableId: row.id,
                dirtySince: makeStatusDate(4),
                lastKnownLocalUpdatedAt: makeStatusDate(4),
                lastKnownServerSyncVersion: 3,
                pendingOperation: .upsert,
                lastAttemptedAt: makeStatusDate(6),
                lastErrorReason: "network_unavailable",
                retryCount: 1,
                nextRetryAfter: makeStatusDate(30),
                lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                lastRetryCategory: .networkUnavailable
            )
        ])

        let status = WebCDLSyncStatusService.status(for: row, state: state, now: makeStatusDate(20))

        XCTAssertEqual(status.kind, .waitingRetry)
        XCTAssertEqual(status.nextRetryAfter, makeStatusDate(30))
        XCTAssertTrue(status.hasPendingLocalChange)
    }

    func testConflictAndRejectedNeedReview() {
        let conflictRow = makeStatusCase(id: 1)
        let rejectedRow = makeStatusCase(id: 2)
        let conflictKey = conflictRow.id.uuidString.lowercased()
        let rejectedKey = rejectedRow.id.uuidString.lowercased()
        let state = makeState(changeLedger: [
            conflictKey: WebCDLSyncChangeLedgerEntry(
                stableId: conflictRow.id,
                pendingOperation: .upsert,
                conflictState: .conflicted
            ),
            rejectedKey: WebCDLSyncChangeLedgerEntry(
                stableId: rejectedRow.id,
                pendingOperation: .upsert,
                conflictState: .rejected
            )
        ])

        let conflict = WebCDLSyncStatusService.status(for: conflictRow, state: state)
        let rejected = WebCDLSyncStatusService.status(for: rejectedRow, state: state)

        XCTAssertEqual(conflict.kind, .conflict)
        XCTAssertEqual(conflict.title, "Needs review")
        XCTAssertTrue(conflict.needsReview)
        XCTAssertEqual(rejected.kind, .rejected)
        XCTAssertTrue(rejected.needsReview)
    }

    func testPendingItemIsWebUpdatePending() {
        let row = makeStatusCase(id: 1)
        let state = makeState(pendingItems: [
            WebCDLSyncPendingItem(
                stableId: row.id,
                operation: .upsert,
                reason: "server_update_waiting_for_local_review",
                serverSyncVersion: 9,
                localBaseSyncVersion: 8,
                fieldNamesChanged: ["status"]
            )
        ])

        let status = WebCDLSyncStatusService.status(for: row, state: state)

        XCTAssertEqual(status.kind, .webUpdatePending)
        XCTAssertEqual(status.serverSyncVersion, 9)
        XCTAssertTrue(status.needsReview)
    }

    private func makeState(
        perCaseServerSyncVersion: [String: Int] = [:],
        perCaseLastSyncedAt: [String: Date] = [:],
        changeLedger: [String: WebCDLSyncChangeLedgerEntry] = [:],
        pendingItems: [WebCDLSyncPendingItem] = []
    ) -> WebCDLSyncState {
        WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: perCaseServerSyncVersion,
            perCaseLastSyncedAt: perCaseLastSyncedAt,
            changeLedger: changeLedger,
            pendingItems: pendingItems
        )
    }

    private func makeStatusCase(
        id: Int,
        direction: String = "Outgoing",
        status: String = "at-CDL",
        patientId: String? = nil,
        priority: String = "routine"
    ) -> CDLCaseLog {
        CDLCaseLog(
            id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
            date: makeStatusDate(1),
            direction: direction,
            status: status,
            provider: "Synthetic Provider",
            patientId: patientId ?? "SYNTHETIC, S\(String(format: "%04d", id))",
            caseType: "Crown",
            priority: priority,
            sentToCdlAt: makeStatusDate(2),
            labName: "CDL",
            docCaseId: "SYN-\(id)",
            requestedReturnDate: makeStatusDate(6),
            needsReview: false,
            createdAt: makeStatusDate(3),
            updatedAt: makeStatusDate(4)
        )
    }

    private func makeStatusDate(_ offset: TimeInterval) -> Date {
        Date(timeIntervalSince1970: offset)
    }
}
