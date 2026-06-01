import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncApplyPlannerTests: XCTestCase {
    func testPlannerClassifiesInsertUpdateArchiveAndNoop() {
        let insertCase = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 1),
            sourceDeviceId: "web",
            syncVersion: 1,
            baseSyncVersion: 0
        )
        let updateLocal = makeApplyPlannerCase(id: 2)
        let updateCase = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 2, status: "completed"),
            sourceDeviceId: "web",
            syncVersion: 4,
            baseSyncVersion: 3
        )
        let archiveLocal = makeApplyPlannerCase(id: 3)
        let tombstone = WebCDLSyncTombstone(
            stableId: archiveLocal.id,
            syncVersion: 7,
            updatedAt: makeApplyPlannerDate(7),
            deletedAt: makeApplyPlannerDate(7)
        )
        let staleCase = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 4),
            sourceDeviceId: "web",
            syncVersion: 2,
            baseSyncVersion: 2
        )
        let staleLocal = makeApplyPlannerCase(id: 4)
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeApplyPlannerDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [
                updateLocal.id.uuidString.lowercased(): 3,
                archiveLocal.id.uuidString.lowercased(): 6,
                staleLocal.id.uuidString.lowercased(): 2
            ],
            perCaseLastSyncedAt: [
                updateLocal.id.uuidString.lowercased(): updateLocal.updatedAt,
                archiveLocal.id.uuidString.lowercased(): archiveLocal.updatedAt,
                staleLocal.id.uuidString.lowercased(): staleLocal.updatedAt
            ],
            perCaseProjectionFingerprint: [
                updateLocal.id.uuidString.lowercased(): fingerprint(for: updateLocal, syncVersion: 3),
                archiveLocal.id.uuidString.lowercased(): fingerprint(for: archiveLocal, syncVersion: 6),
                staleLocal.id.uuidString.lowercased(): fingerprint(for: staleLocal, syncVersion: 2)
            ]
        )
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [insertCase, updateCase, staleCase],
            tombstones: [tombstone]
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [updateLocal, archiveLocal, staleLocal],
            state: state
        )

        XCTAssertEqual(plan.inserts.map(\.stableId), [insertCase.sync.stableId])
        XCTAssertEqual(plan.updates.map(\.stableId), [updateCase.sync.stableId])
        XCTAssertEqual(plan.archives.map(\.stableId), [tombstone.stableId])
        XCTAssertEqual(plan.noops.map(\.stableId), [staleCase.sync.stableId])
        XCTAssertTrue(plan.conflicts.isEmpty)
        XCTAssertEqual(plan.pendingApplyCount, 3)
    }

    func testPlannerConflictsWhenPulledCaseWouldOverwriteLocalChanges() {
        let local = makeApplyPlannerCase(id: 1, status: "at-CDL")
        let server = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 1, status: "completed"),
            sourceDeviceId: "web",
            syncVersion: 5,
            baseSyncVersion: 4
        )
        let changedLocal = makeApplyPlannerCase(id: 1, status: "rework")
        let state = trackedState(for: local, syncVersion: 4)
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [server],
            tombstones: []
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [changedLocal],
            state: state
        )

        XCTAssertTrue(plan.inserts.isEmpty)
        XCTAssertTrue(plan.updates.isEmpty)
        XCTAssertEqual(plan.conflicts.count, 1)
        XCTAssertEqual(plan.conflicts.first?.reason, "local_changes_pending")
        XCTAssertEqual(plan.conflicts.first?.localBaseSyncVersion, 4)
        XCTAssertEqual(plan.conflicts.first?.fieldNamesChanged, ["status"])
    }

    func testPlannerConflictsWhenTombstoneWouldArchiveLocalChanges() {
        let local = makeApplyPlannerCase(id: 1, status: "at-CDL")
        let changedLocal = makeApplyPlannerCase(id: 1, status: "rework")
        let tombstone = WebCDLSyncTombstone(
            stableId: local.id,
            syncVersion: 5,
            updatedAt: makeApplyPlannerDate(5),
            deletedAt: makeApplyPlannerDate(5)
        )
        let state = trackedState(for: local, syncVersion: 4)
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [],
            tombstones: [tombstone]
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [changedLocal],
            state: state
        )

        XCTAssertTrue(plan.archives.isEmpty)
        XCTAssertEqual(plan.conflicts.count, 1)
        XCTAssertEqual(plan.conflicts.first?.operation, .archive)
        XCTAssertEqual(plan.conflicts.first?.reason, "local_changes_pending")
    }

    func testPlannerTreatsStaleServerChangeAsNoopEvenWhenLocalHasNewChanges() {
        let local = makeApplyPlannerCase(id: 1, status: "at-CDL")
        let changedLocal = makeApplyPlannerCase(id: 1, status: "rework")
        let staleServer = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 1, status: "completed"),
            sourceDeviceId: "web",
            syncVersion: 4,
            baseSyncVersion: 4
        )
        let state = trackedState(for: local, syncVersion: 4)
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [staleServer],
            tombstones: []
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [changedLocal],
            state: state
        )

        XCTAssertEqual(plan.noops.count, 1)
        XCTAssertTrue(plan.conflicts.isEmpty)
        XCTAssertEqual(plan.noops.first?.reason, "server_change_already_seen")
    }

    func testPlannerConflictsBeforeOverwritingUntrackedLocalRecord() {
        let local = makeApplyPlannerCase(id: 1, status: "at-CDL")
        let server = WebCDLCaseSyncEnvelope(
            row: makeApplyPlannerCase(id: 1, status: "completed"),
            sourceDeviceId: "web",
            syncVersion: 2,
            baseSyncVersion: 1
        )
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [server],
            tombstones: []
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [local],
            state: .empty
        )

        XCTAssertTrue(plan.updates.isEmpty)
        XCTAssertEqual(plan.conflicts.count, 1)
        XCTAssertEqual(plan.conflicts.first?.reason, "local_record_not_tracked")
        XCTAssertEqual(plan.conflicts.first?.fieldNamesChanged, ["status"])
    }

    func testPlannerNoopsTombstoneWhenLocalRecordAlreadyAbsent() {
        let tombstone = WebCDLSyncTombstone(
            stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
            syncVersion: 2,
            updatedAt: makeApplyPlannerDate(2),
            deletedAt: makeApplyPlannerDate(2)
        )
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [],
            tombstones: [tombstone]
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [],
            state: .empty
        )

        XCTAssertEqual(plan.noops.count, 1)
        XCTAssertEqual(plan.noops.first?.reason, "local_record_already_absent")
        XCTAssertTrue(plan.conflicts.isEmpty)
    }

    func testPlannerKeepsTrackedAbsentTombstonePendingForSidecarCleanup() {
        let stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
        let tombstone = WebCDLSyncTombstone(
            stableId: stableId,
            syncVersion: 5,
            updatedAt: makeApplyPlannerDate(5),
            deletedAt: makeApplyPlannerDate(5)
        )
        let response = WebCDLSyncPullResponse(
            serverTime: makeApplyPlannerDate(9),
            nextCursor: "after-pull",
            hasMore: false,
            cases: [],
            tombstones: [tombstone]
        )
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeApplyPlannerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [stableId.uuidString.lowercased(): 4],
            perCaseLastSyncedAt: [stableId.uuidString.lowercased(): makeApplyPlannerDate(4)]
        )

        let plan = WebCDLSyncApplyPlanner().plan(
            pullResponse: response,
            localCases: [],
            state: state
        )

        XCTAssertEqual(plan.archives.map(\.stableId), [stableId])
        XCTAssertEqual(plan.pendingApplyCount, 1)
        XCTAssertTrue(plan.noops.isEmpty)
    }

    private func trackedState(for row: CDLCaseLog, syncVersion: Int) -> WebCDLSyncState {
        let key = row.id.uuidString.lowercased()
        return WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeApplyPlannerDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: syncVersion],
            perCaseLastSyncedAt: [key: row.updatedAt],
            perCaseProjectionFingerprint: [key: fingerprint(for: row, syncVersion: syncVersion)]
        )
    }

    private func fingerprint(for row: CDLCaseLog, syncVersion: Int) -> String {
        let envelope = WebCDLCaseSyncEnvelope(
            row: row,
            sourceDeviceId: nil,
            syncVersion: syncVersion,
            baseSyncVersion: syncVersion
        )
        return WebCDLSyncProjection.fingerprint(for: envelope.record)
    }
}

private func makeApplyPlannerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}

private func makeApplyPlannerCase(
    id: Int = 1,
    status: String = "at-CDL",
    patientId: String = "SYNTHETIC, S0001"
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeApplyPlannerDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: patientId,
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeApplyPlannerDate(2),
        receivedFromCdlAt: nil,
        completedAt: nil,
        notes: "Synthetic local note excluded from sync.",
        label: "Synthetic label",
        digitalCase: true,
        deliveryMode: "pickup",
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeApplyPlannerDate(6),
        needsReview: false,
        createdAt: makeApplyPlannerDate(3),
        updatedAt: makeApplyPlannerDate(4)
    )
}
