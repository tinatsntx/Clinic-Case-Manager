import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncStateStoreTests: XCTestCase {
    func testLegacyStateWithoutEpochOrReplayFieldsStillDecodes() throws {
        let key = "00000000-0000-0000-0000-000000000109"
        let data = Data(#"{"lastPullCursor":"synthetic-old","perCaseServerSyncVersion":{"\#(key)":6}}"#.utf8)
        let state = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncState.self, from: data)

        XCTAssertEqual(state.lastPullCursor, "synthetic-old")
        XCTAssertNil(state.feedEpoch)
        XCTAssertFalse(state.rebaselinePending)
        XCTAssertFalse(state.cursorResetAttempted)
        XCTAssertTrue(state.rebaselineReviewStableIds.isEmpty)
        XCTAssertEqual(state.perCaseServerSyncVersion[key], 6)
        var replay = state
        replay.beginRebaseline(epoch: "synthetic-restored")
        XCTAssertEqual(replay.rebaselineUnseenStableIds, [key])
    }

    func testSaveLoadAndClearState() throws {
        let suiteName = "WebCDLSyncStateStoreTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer {
            defaults.removePersistentDomain(forName: suiteName)
        }
        let store = WebCDLSyncStateStore(defaults: defaults, key: "state")
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: 1,
            pulledTombstones: 2,
            pulledChangesPendingApply: 3,
            preparedLocalChanges: 4,
            accepted: 5,
            conflicts: 6,
            rejected: 7,
            conflictsResolved: 8,
            resolvedUsingIPhone: 3,
            resolvedUsingWeb: 5,
            retriablePending: 1,
            nonRetriablePending: 2,
            nextRetryAt: Date(timeIntervalSince1970: 1_780_000_006),
            lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
            lastCursor: "cursor-2",
            completedAt: Date(timeIntervalSince1970: 1_780_000_000)
        )
        let state = WebCDLSyncState(
            lastPullCursor: "cursor-1",
            lastSuccessfulSyncAt: Date(timeIntervalSince1970: 1_780_000_001),
            lastSyncSummary: summary,
            perCaseServerSyncVersion: ["00000000-0000-0000-0000-000000000001": 3],
            perCaseLastSyncedAt: ["00000000-0000-0000-0000-000000000001": Date(timeIntervalSince1970: 1_780_000_002)],
            perCaseProjectionFingerprint: ["00000000-0000-0000-0000-000000000001": "synthetic-fingerprint"],
            perCaseLocalOnlyFingerprint: ["00000000-0000-0000-0000-000000000001": "local-only-fingerprint"],
            changeLedger: [
                "00000000-0000-0000-0000-000000000001": WebCDLSyncChangeLedgerEntry(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
                    dirtySince: Date(timeIntervalSince1970: 1_780_000_003),
                    lastKnownLocalUpdatedAt: Date(timeIntervalSince1970: 1_780_000_004),
                    lastKnownServerSyncVersion: 3,
                    pendingOperation: .upsert,
                    lastAttemptedAt: Date(timeIntervalSince1970: 1_780_000_005),
                    lastErrorReason: "backend_newer",
                    conflictState: .conflicted,
                    retryCount: 2,
                    nextRetryAfter: Date(timeIntervalSince1970: 1_780_000_006),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000001"),
                    operation: .archive,
                    reason: "server_archive_waiting_for_local_review",
                    serverSyncVersion: 4,
                    localBaseSyncVersion: 3,
                    fieldNamesChanged: ["status"]
                )
            ]
        )

        try store.save(state)

        XCTAssertEqual(store.load(), state)
        store.clear()
        XCTAssertEqual(store.load(), .empty)
    }

    func testStorageKeyIsScopedByBackendAndAccount() {
        let first = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "admin-role-user"
        )
        let second = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "viewer-role-user"
        )
        let third = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api-alt.cliniccasemanager.app",
            accountIdentifier: "admin-role-user"
        )
        let fourth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "auth0|abc"
        )
        let fifth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "auth0-abc"
        )
        let sixth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "Admin-Role-User"
        )

        XCTAssertNotEqual(first, second)
        XCTAssertNotEqual(first, third)
        XCTAssertNotEqual(fourth, fifth)
        XCTAssertNotEqual(first, sixth)
        XCTAssertTrue(first.hasPrefix("WebCDLSyncState.v1."))
        XCTAssertFalse(first.contains("https://"))
        XCTAssertFalse(first.contains("api.cliniccasemanager.app"))
        XCTAssertFalse(first.contains("admin-role-user"))
    }

    func testSummaryDecodesLegacyStateWithoutPendingSummary() throws {
        let data = Data("""
        {
          "status": "synced",
          "pulledCases": 1,
          "pulledTombstones": 1,
          "pulledChangesPendingApply": 2,
          "preparedLocalChanges": 3,
          "accepted": 4,
          "conflicts": 5,
          "rejected": 6,
          "lastCursor": "cursor-1",
          "completedAt": null
        }
        """.utf8)

        let summary = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncSummary.self, from: data)

        XCTAssertEqual(summary.pulledChangesPendingApply, 2)
        XCTAssertEqual(summary.pendingSummary, .empty)
        XCTAssertEqual(summary.unsyncableLocalCasesNotSent, 0)
        XCTAssertEqual(summary.conflictsResolved, 0)
        XCTAssertEqual(summary.resolvedUsingIPhone, 0)
        XCTAssertEqual(summary.resolvedUsingWeb, 0)
        XCTAssertEqual(summary.retriablePending, 0)
        XCTAssertEqual(summary.nonRetriablePending, 0)
        XCTAssertNil(summary.nextRetryAt)
        XCTAssertNil(summary.lastRetryReason)
    }

    func testStateDecodesLegacyStateWithoutPendingItems() throws {
        let data = Data("""
        {
          "lastPullCursor": "cursor-1",
          "lastSuccessfulSyncAt": null,
          "lastSyncSummary": null,
          "perCaseServerSyncVersion": {},
          "perCaseLastSyncedAt": {},
          "perCaseProjectionFingerprint": {},
          "perCaseLocalOnlyFingerprint": {}
        }
        """.utf8)

        let state = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncState.self, from: data)

        XCTAssertEqual(state.lastPullCursor, "cursor-1")
        XCTAssertTrue(state.changeLedger.isEmpty)
        XCTAssertTrue(state.pendingItems.isEmpty)
    }

    func testPendingItemDecodesLegacyItemWithoutFieldNames() throws {
        let data = Data("""
        {
          "stableId": "00000000-0000-0000-0000-000000000001",
          "operation": "upsert",
          "reason": "local_changes_pending",
          "serverSyncVersion": 5,
          "localBaseSyncVersion": 4
        }
        """.utf8)

        let item = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncPendingItem.self, from: data)

        XCTAssertEqual(item.reason, "local_changes_pending")
        XCTAssertTrue(item.fieldNamesChanged.isEmpty)
    }

    func testFollowUpFieldsDoNotCountAsLocalOnlyValues() {
        let base = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown"
        )
        let followedUp = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            cdlLastStatusRequestSentAt: Date(timeIntervalSince1970: 1_780_000_010),
            cdlFollowUpResponseSummary: "Synthetic CDL ETA moved.",
            cdlPromisedReturnDate: Date(timeIntervalSince1970: 1_780_086_400),
            cdlFollowUpAfterDate: Date(timeIntervalSince1970: 1_780_172_800),
            cdlFollowUpRecordedAt: Date(timeIntervalSince1970: 1_780_000_020)
        )

        XCTAssertFalse(WebCDLSyncLocalOnlyProjection.hasValues(for: base))
        XCTAssertFalse(WebCDLSyncLocalOnlyProjection.hasValues(for: followedUp))
        XCTAssertEqual(
            WebCDLSyncLocalOnlyProjection.fingerprint(for: base),
            WebCDLSyncLocalOnlyProjection.fingerprint(for: followedUp)
        )
    }

    func testDoctorNumberCountsAsLocalOnlyValue() throws {
        let row = CDLCaseLog(direction: "Outgoing", status: "intake", provider: "Synthetic Doctor",
                             patientId: "SYNTHETIC, A9999", caseType: "Crown")
        // The pre-field local-only projection encodes {} and {"notes":"Original note"}.
        XCTAssertFalse(WebCDLSyncLocalOnlyProjection.hasValues(for: row))
        XCTAssertEqual(WebCDLSyncLocalOnlyProjection.fingerprint(for: row), "08f44b07b5901a25")
        let uploadBefore = WebCDLCaseSyncEnvelope.Record(row: row)
        row.notes = "Original note"
        XCTAssertEqual(WebCDLSyncLocalOnlyProjection.fingerprint(for: row), "887fdfefb753552f")

        row.notes = nil
        row.doctorNumber = "DOC00987"
        XCTAssertTrue(WebCDLSyncLocalOnlyProjection.hasValues(for: row))
        row.notes = "Original note"
        let uploadAfter = WebCDLCaseSyncEnvelope.Record(row: row)
        let encoder = WebCDLSyncCoding.makeEncoder()
        XCTAssertEqual(try encoder.encode(uploadBefore), try encoder.encode(uploadAfter))
        row.notes = nil
        XCTAssertNotEqual(WebCDLSyncLocalOnlyProjection.fingerprint(for: row), "08f44b07b5901a25")
    }

    func testPhotoRecordsDoNotChangeLocalOnlyProjection() {
        let photographed = CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            attachments: ["synthetic-receive.jpg"]
        )
        let recorded = CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            attachments: ["synthetic-receive.jpg"]
        )
        CDLCasePhotoRecordService.appendRecord(
            filename: "synthetic-receive.jpg",
            kind: .received,
            recordedAt: Date(timeIntervalSince1970: 1_790_000_000),
            to: recorded
        )
        CDLCasePhotoRecordService.stampReported(
            filenames: ["synthetic-receive.jpg"],
            at: Date(timeIntervalSince1970: 1_790_003_600),
            on: recorded
        )

        XCTAssertNotNil(recorded.photoRecords)
        XCTAssertEqual(
            WebCDLSyncLocalOnlyProjection.hasValues(for: photographed),
            WebCDLSyncLocalOnlyProjection.hasValues(for: recorded)
        )
        XCTAssertEqual(
            WebCDLSyncLocalOnlyProjection.fingerprint(for: photographed),
            WebCDLSyncLocalOnlyProjection.fingerprint(for: recorded)
        )
    }

    func testChangeLedgerEntryDecodesLegacyEntryWithoutRetryMetadata() throws {
        let data = Data("""
        {
          "stableId": "00000000-0000-0000-0000-000000000001",
          "dirtySince": null,
          "lastKnownLocalUpdatedAt": null,
          "lastKnownServerSyncVersion": 4,
          "pendingOperation": "upsert",
          "lastAttemptedAt": null,
          "lastErrorReason": null,
          "conflictState": "none"
        }
        """.utf8)

        let entry = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncChangeLedgerEntry.self, from: data)

        XCTAssertEqual(entry.pendingOperation, .upsert)
        XCTAssertEqual(entry.retryCount, 0)
        XCTAssertNil(entry.nextRetryAfter)
        XCTAssertNil(entry.lastRetryReason)
        XCTAssertNil(entry.lastRetryCategory)
    }
}
