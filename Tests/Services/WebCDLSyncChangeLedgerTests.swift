import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncChangeLedgerTests: XCTestCase {
    func testFirstSyncMarksExistingSyncableRowsDirty() {
        let row = makeLedgerCase(id: 1)

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: .empty,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        let key = row.id.uuidString.lowercased()
        XCTAssertEqual(plan.localCasesScanned, 1)
        XCTAssertEqual(plan.unchangedLocalCasesNotSent, 0)
        XCTAssertEqual(plan.changes.map(\.stableId), [row.id])
        XCTAssertEqual(plan.changes.first?.operation, .upsert)
        XCTAssertEqual(plan.changeLedger[key]?.pendingOperation, .upsert)
        XCTAssertEqual(plan.changeLedger[key]?.dirtySince, row.updatedAt)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
    }

    func testLedgerEncodingDoesNotStoreCasePayloadValues() throws {
        let row = makeLedgerCase(id: 1)
        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: .empty,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        let data = try WebCDLSyncCoding.makeEncoder().encode(plan.changeLedger)
        let json = String(data: data, encoding: .utf8) ?? ""

        XCTAssertFalse(json.contains("SYNTHETIC"))
        XCTAssertFalse(json.contains("Synthetic Provider"))
        XCTAssertFalse(json.contains("Crown"))
        XCTAssertFalse(json.contains("A2"))
        XCTAssertFalse(json.contains("SYNC"))
    }

    func testUnsyncableRowsAreCountedWithoutPreparingPayloads() {
        let row = makeLedgerCase(id: 1)

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: .empty,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in false }
        )

        let key = row.id.uuidString.lowercased()
        XCTAssertEqual(plan.localCasesScanned, 1)
        XCTAssertEqual(plan.unsyncableLocalCasesNotSent, 1)
        XCTAssertEqual(plan.unchangedLocalCasesNotSent, 0)
        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertEqual(plan.changeLedger[key]?.lastKnownLocalUpdatedAt, row.updatedAt)
        XCTAssertNil(plan.changeLedger[key]?.dirtySince)
        XCTAssertNil(plan.changeLedger[key]?.pendingOperation)
    }

    func testCleanFingerprintSkipsUnchangedRow() {
        let row = makeLedgerCase(id: 1)
        let record = WebCDLCaseSyncEnvelope(
            row: row,
            sourceDeviceId: "iphone-device",
            syncVersion: 4,
            baseSyncVersion: 4,
            lastSyncedAt: makeLedgerDate(4)
        ).record
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeLedgerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            perCaseLastSyncedAt: [key: makeLedgerDate(4)],
            perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: record)],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(3),
                    lastKnownLocalUpdatedAt: makeLedgerDate(3),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertEqual(plan.localCasesScanned, 1)
        XCTAssertEqual(plan.unchangedLocalCasesNotSent, 1)
        XCTAssertNil(plan.changeLedger[key]?.dirtySince)
        XCTAssertNil(plan.changeLedger[key]?.pendingOperation)
        XCTAssertNil(plan.changeLedger[key]?.lastErrorReason)
    }

    func testChangedFingerprintMarksPreviouslyCleanRowDirty() {
        let syncedRow = makeLedgerCase(id: 1)
        let editedRow = makeLedgerCase(id: 1)
        editedRow.status = "completed"
        editedRow.updatedAt = makeLedgerDate(12)
        let key = syncedRow.id.uuidString.lowercased()
        let syncedRecord = WebCDLCaseSyncEnvelope(
            row: syncedRow,
            sourceDeviceId: "iphone-device",
            syncVersion: 4,
            baseSyncVersion: 4,
            lastSyncedAt: makeLedgerDate(4)
        ).record
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeLedgerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            perCaseLastSyncedAt: [key: makeLedgerDate(4)],
            perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: syncedRecord)]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [editedRow],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(20) },
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [editedRow.id])
        XCTAssertEqual(plan.changes.first?.operation, .upsert)
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 4)
        XCTAssertEqual(plan.changeLedger[key]?.dirtySince, makeLedgerDate(12))
        XCTAssertEqual(plan.changeLedger[key]?.pendingOperation, .upsert)
    }

    func testConflictEntryDoesNotPushAgainUntilCleared() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "backend_newer",
                    conflictState: .conflicted
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, .conflicted)
        XCTAssertEqual(plan.changeLedger[key]?.lastErrorReason, "backend_newer")
    }

    func testRejectedEntryDoesNotPushAgainUntilCleared() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "validation_failed",
                    conflictState: .rejected
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, .rejected)
        XCTAssertEqual(plan.changeLedger[key]?.lastErrorReason, "validation_failed")
    }

    func testLegacyValidationRejectedEntryIsRecheckedOnceAfterNormalization() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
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
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )
        let recoveredState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: [row],
            in: state,
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [row.id])
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 4)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(plan.changeLedger[key]?.retryCount, 1)
        XCTAssertNil(plan.changeLedger[key]?.lastErrorReason)
        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
    }

    func testLegacyValidationRejectedEntryDoesNotLoopAfterRecoveryFailsAgain() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "invalid_case_status",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, .rejected)
        XCTAssertEqual(plan.changeLedger[key]?.retryCount, 1)
        XCTAssertEqual(plan.changeLedger[key]?.lastErrorReason, "invalid_case_status")
    }

    func testToothValidationRejectedEntryGetsOneNormalizedRetryAfterProjectionFix() {
        let row = makeLedgerCase(id: 1)
        row.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "invalid_case_record_tooth",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: row.id,
                    operation: .upsert,
                    reason: "invalid_case_record_tooth",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )
        let recoveredState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: [row],
            in: state,
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [row.id])
        XCTAssertNil(plan.changes.first?.caseRecord?.record.tooth)
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 4)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(plan.changeLedger[key]?.retryCount, 2)
        XCTAssertNil(plan.changeLedger[key]?.lastErrorReason)
        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
        XCTAssertEqual(row.tooth, String(repeating: "synthetic-tooth-value-", count: 3))
    }

    func testGenericInvalidCaseRecordCanRecoverAfterOptionalProjectionNormalization() {
        let row = makeLedgerCase(id: 1)
        row.product = String(repeating: "synthetic-product-value-", count: 10)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "invalid_case_record",
                    conflictState: .rejected,
                    retryCount: 1
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: row.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { WebCDLSyncCanonicalCaseValues.caseIsSyncable($0) }
        )
        let recoveredState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: [row],
            in: state,
            isSyncable: { WebCDLSyncCanonicalCaseValues.caseIsSyncable($0) }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [row.id])
        XCTAssertNil(plan.changes.first?.caseRecord?.record.product)
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 4)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(plan.changeLedger[key]?.retryCount, 2)
        XCTAssertNil(plan.changeLedger[key]?.lastErrorReason)
        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
        XCTAssertEqual(row.product, String(repeating: "synthetic-product-value-", count: 10))
    }

    func testRepairableInvalidCasePendingItemCanRecoverWithoutRejectedLedgerEntry() {
        let row = makeLedgerCase(id: 1)
        row.product = String(repeating: "synthetic-product-value-", count: 10)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [:],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: row.id,
                    operation: .upsert,
                    reason: "invalid_case_record",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [row],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { WebCDLSyncCanonicalCaseValues.caseIsSyncable($0) }
        )
        let recoveredState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: [row],
            in: state,
            isSyncable: { WebCDLSyncCanonicalCaseValues.caseIsSyncable($0) }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [row.id])
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 0)
        XCTAssertNil(plan.changes.first?.caseRecord?.record.product)
        XCTAssertEqual(plan.changeLedger[key]?.pendingOperation, .upsert)
        XCTAssertEqual(plan.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(plan.changeLedger[key]?.retryCount, 1)
        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
        XCTAssertEqual(recoveredState.changeLedger[key]?.pendingOperation, .upsert)
        XCTAssertEqual(recoveredState.changeLedger[key]?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
        XCTAssertEqual(row.product, String(repeating: "synthetic-product-value-", count: 10))
    }

    func testToothValidationRejectedEntryRecoversAfterLegacyRetryLimit() {
        let row = makeLedgerCase(id: 1)
        row.tooth = String(repeating: "synthetic-tooth-value-", count: 3)
        let key = row.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownLocalUpdatedAt: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(5),
                    lastErrorReason: "invalid_case_record_tooth",
                    conflictState: .rejected,
                    retryCount: WebCDLSyncCanonicalCaseValues.maxValidationRepairRetryCount
                )
            ],
            pendingItems: [
                WebCDLSyncPendingItem(
                    stableId: row.id,
                    operation: .upsert,
                    reason: "invalid_case_record_tooth",
                    serverSyncVersion: nil,
                    localBaseSyncVersion: nil
                )
            ]
        )

        let recoveredState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: [row],
            in: state,
            isSyncable: { _ in true }
        )

        XCTAssertTrue(recoveredState.pendingItems.isEmpty)
        XCTAssertEqual(
            recoveredState.changeLedger[key]?.conflictState,
            WebCDLSyncChangeLedgerEntry.ConflictState.none
        )
        XCTAssertEqual(
            recoveredState.changeLedger[key]?.retryCount,
            WebCDLSyncCanonicalCaseValues.maxValidationRepairRetryCount + 1
        )
        XCTAssertNil(recoveredState.changeLedger[key]?.lastErrorReason)
        XCTAssertEqual(row.tooth, String(repeating: "synthetic-tooth-value-", count: 3))
    }

    func testRetryableFailureKeepsPendingAndSchedulesNextRetry() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        var state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    pendingOperation: .upsert
                )
            ]
        )

        let marked = WebCDLSyncChangeLedger.markFailureForPendingChanges(
            in: &state,
            category: .networkUnavailable,
            reason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
            policy: WebCDLSyncRetryPolicy(
                firstDelay: 15,
                secondDelay: 30,
                thirdDelay: 60,
                maximumDelay: 300
            ),
            at: makeLedgerDate(10)
        )

        XCTAssertEqual(marked, 1)
        XCTAssertEqual(state.changeLedger[key]?.pendingOperation, .upsert)
        XCTAssertEqual(state.changeLedger[key]?.retryCount, 1)
        XCTAssertEqual(state.changeLedger[key]?.lastAttemptedAt, makeLedgerDate(10))
        XCTAssertEqual(state.changeLedger[key]?.nextRetryAfter, makeLedgerDate(25))
        XCTAssertEqual(state.changeLedger[key]?.lastRetryReason, WebCDLSyncRetryCategory.networkUnavailable.rawValue)
        XCTAssertEqual(state.changeLedger[key]?.lastRetryCategory, .networkUnavailable)
    }

    func testNonRetryableFailureKeepsPendingWithoutNextRetry() {
        let row = makeLedgerCase(id: 1)
        let key = row.id.uuidString.lowercased()
        var state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: makeLedgerDate(4),
                    pendingOperation: .upsert
                )
            ]
        )

        let marked = WebCDLSyncChangeLedger.markFailureForPendingChanges(
            in: &state,
            category: .payloadTooLarge,
            reason: WebCDLSyncRetryCategory.payloadTooLarge.rawValue,
            at: makeLedgerDate(10)
        )

        XCTAssertEqual(marked, 1)
        XCTAssertEqual(state.changeLedger[key]?.pendingOperation, .upsert)
        XCTAssertEqual(state.changeLedger[key]?.retryCount, 0)
        XCTAssertNil(state.changeLedger[key]?.nextRetryAfter)
        XCTAssertEqual(state.changeLedger[key]?.lastRetryCategory, .payloadTooLarge)
    }

    func testForegroundAutoBackoffSkipsWaitingRetryButStillPreparesFreshLocalChange() {
        let waitingRow = makeLedgerCase(id: 1)
        let freshRow = makeLedgerCase(id: 2)
        let waitingKey = waitingRow.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:],
            changeLedger: [
                waitingKey: WebCDLSyncChangeLedgerEntry(
                    stableId: waitingRow.id,
                    dirtySince: makeLedgerDate(4),
                    pendingOperation: .upsert,
                    lastAttemptedAt: makeLedgerDate(10),
                    retryCount: 1,
                    nextRetryAfter: makeLedgerDate(50),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        )

        let foregroundPlan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [waitingRow, freshRow],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(20) },
            honorRetryBackoff: true,
            isSyncable: { _ in true }
        )
        let manualPlan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [waitingRow, freshRow],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(20) },
            honorRetryBackoff: false,
            isSyncable: { _ in true }
        )

        XCTAssertEqual(foregroundPlan.changes.map(\.stableId), [freshRow.id])
        XCTAssertEqual(foregroundPlan.changeLedger[waitingKey]?.nextRetryAfter, makeLedgerDate(50))
        XCTAssertEqual(manualPlan.changes.map(\.stableId), [waitingRow.id, freshRow.id])
    }

    func testTrackedPendingRetryPlanOnlyUsesDueLedgerEntries() {
        let dueRow = makeLedgerCase(id: 1)
        let freshRow = makeLedgerCase(id: 2)
        let waitingRow = makeLedgerCase(id: 3)
        let dueKey = dueRow.id.uuidString.lowercased()
        let freshKey = freshRow.id.uuidString.lowercased()
        let waitingKey = waitingRow.id.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [dueKey: 4, waitingKey: 5],
            changeLedger: [
                dueKey: WebCDLSyncChangeLedgerEntry(
                    stableId: dueRow.id,
                    dirtySince: makeLedgerDate(4),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeLedgerDate(10),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                ),
                freshKey: WebCDLSyncChangeLedgerEntry(
                    stableId: freshRow.id,
                    dirtySince: makeLedgerDate(12),
                    pendingOperation: .upsert
                ),
                waitingKey: WebCDLSyncChangeLedgerEntry(
                    stableId: waitingRow.id,
                    dirtySince: makeLedgerDate(4),
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeLedgerDate(50),
                    lastRetryReason: WebCDLSyncRetryCategory.networkUnavailable.rawValue,
                    lastRetryCategory: .networkUnavailable
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.prepareTrackedPendingPushChanges(
            localCasesByStableId: [
                dueKey: dueRow,
                freshKey: freshRow,
                waitingKey: waitingRow
            ],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            maxChanges: 100,
            now: { makeLedgerDate(20) },
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.stableId), [dueRow.id])
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 4)
        XCTAssertEqual(plan.localCasesScanned, 3)
        XCTAssertEqual(plan.changeLedger[freshKey]?.pendingOperation, .upsert)
        XCTAssertEqual(plan.changeLedger[waitingKey]?.nextRetryAfter, makeLedgerDate(50))
    }

    func testTrackedPendingRetryPlanDoesNotInferArchiveFromMissingLocalRows() {
        let trackedRow = makeLedgerCase(id: 1)
        let missingId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let trackedKey = trackedRow.id.uuidString.lowercased()
        let missingKey = missingId.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeLedgerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [trackedKey: 6, missingKey: 9],
            perCaseLastSyncedAt: [missingKey: makeLedgerDate(4)],
            changeLedger: [
                trackedKey: WebCDLSyncChangeLedgerEntry(
                    stableId: trackedRow.id,
                    dirtySince: makeLedgerDate(5),
                    lastKnownServerSyncVersion: 6,
                    pendingOperation: .upsert,
                    retryCount: 1,
                    nextRetryAfter: makeLedgerDate(6),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.prepareTrackedPendingPushChanges(
            localCasesByStableId: [trackedKey: trackedRow],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.operation), [.upsert])
        XCTAssertFalse(plan.changes.contains { $0.stableId == missingId })
    }

    func testTrackedPendingRetryPlanCanRetryExplicitArchiveLedgerEntry() {
        let archiveId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let archiveKey = archiveId.uuidString.lowercased()
        let state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeLedgerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [archiveKey: 6],
            perCaseLastSyncedAt: [archiveKey: makeLedgerDate(4)],
            changeLedger: [
                archiveKey: WebCDLSyncChangeLedgerEntry(
                    stableId: archiveId,
                    dirtySince: makeLedgerDate(5),
                    lastKnownServerSyncVersion: 6,
                    pendingOperation: .archive,
                    retryCount: 1,
                    nextRetryAfter: makeLedgerDate(6),
                    lastRetryReason: WebCDLSyncRetryCategory.serverUnavailable.rawValue,
                    lastRetryCategory: .serverUnavailable
                )
            ]
        )

        let plan = WebCDLSyncChangeLedger.prepareTrackedPendingPushChanges(
            localCasesByStableId: [:],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.map(\.operation), [.archive])
        XCTAssertEqual(plan.changes.first?.stableId, archiveId)
        XCTAssertEqual(plan.changes.first?.baseSyncVersion, 6)
        XCTAssertNil(plan.changes.first?.caseRecord)
    }

    func testArchiveChangeRequiresCompleteSnapshotAndRemovesLedgerAfterAcceptance() {
        let archiveId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let key = archiveId.uuidString.lowercased()
        var state = WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: makeLedgerDate(4),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 6],
            perCaseLastSyncedAt: [key: makeLedgerDate(4)]
        )

        let incompletePlan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )
        let completePlan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: true,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(incompletePlan.changes.isEmpty)
        XCTAssertEqual(completePlan.changes.map(\.operation), [.archive])
        XCTAssertEqual(completePlan.changeLedger[key]?.pendingOperation, .archive)

        state.changeLedger = completePlan.changeLedger
        WebCDLSyncChangeLedger.markAccepted(
            WebCDLSyncAcceptedChange(
                stableId: archiveId,
                operation: .archive,
                status: "archived",
                syncVersion: 7,
                caseRecord: nil,
                tombstone: WebCDLSyncTombstone(
                    stableId: archiveId,
                    syncVersion: 7,
                    updatedAt: makeLedgerDate(11),
                    deletedAt: makeLedgerDate(11)
                )
            ),
            in: &state,
            at: makeLedgerDate(12)
        )

        XCTAssertNil(state.changeLedger[key])
    }

    // Incident 2026-11-30: an iPhone that opened with an empty database archived 600 clinic cases.
    func testEmptyCompleteSnapshotDoesNotArchiveServerCases() {
        let state = makeKnownServerCasesState(ids: 101...103)

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: true,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertTrue(plan.changes.isEmpty)
        XCTAssertFalse(plan.changeLedger.values.contains { $0.pendingOperation == .archive })
    }

    func testBulkMissingCasesAreNotArchivedFromCompleteSnapshot() {
        let limit = WebCDLSyncChangeLedger.maxSnapshotArchivesPerPlan
        let state = makeKnownServerCasesState(ids: 201...(201 + limit))

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [makeLedgerCase(id: 999)],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: true,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertFalse(plan.changes.contains { $0.operation == .archive })
        XCTAssertFalse(plan.changeLedger.values.contains { $0.pendingOperation == .archive })
    }

    func testFewMissingCasesStillArchiveFromCompleteSnapshot() {
        let state = makeKnownServerCasesState(ids: 301...302)

        let plan = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [makeLedgerCase(id: 999)],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: true,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )

        XCTAssertEqual(plan.changes.filter { $0.operation == .archive }.count, 2)
    }

    @MainActor
    func testEmptyDatabaseWithCaseLedgerReplaysFromTheClinic() throws {
        let suiteName = "WebCDLSyncChangeLedgerTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let store = WebCDLSyncStateStore(defaults: defaults, key: "WebCDLSyncState.v1.synthetic.account")
        try store.save(makeKnownServerCasesState(ids: 401...403))
        XCTAssertEqual(store.knownServerCaseCount(), 3)

        let populated = try StoreRecoveryService.makeMemoryContainer()
        populated.mainContext.insert(makeLedgerCase(id: 401))
        try populated.mainContext.save()
        XCTAssertFalse(StoreRecoveryService.rebaselineIfCasesMissing(in: populated.mainContext, syncStateStore: store))
        XCTAssertEqual(store.load().perCaseServerSyncVersion.count, 3)

        let empty = try StoreRecoveryService.makeMemoryContainer()
        XCTAssertTrue(StoreRecoveryService.rebaselineIfCasesMissing(in: empty.mainContext, syncStateStore: store))
        let replay = store.load()
        XCTAssertTrue(replay.perCaseServerSyncVersion.isEmpty)
        XCTAssertTrue(replay.rebaselinePending)
        XCTAssertNil(replay.lastPullCursor)
        XCTAssertEqual(store.knownServerCaseCount(), 0)
        XCTAssertFalse(StoreRecoveryService.rebaselineIfCasesMissing(in: empty.mainContext, syncStateStore: store))
    }

    @MainActor
    func testFewLocalCasesWithManyMissingAlsoReplaysFromTheClinic() throws {
        let suiteName = "WebCDLSyncChangeLedgerTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let store = WebCDLSyncStateStore(defaults: defaults, key: "WebCDLSyncState.v1.synthetic.account")
        try store.save(makeKnownServerCasesState(ids: 501...560))

        let container = try StoreRecoveryService.makeMemoryContainer()
        container.mainContext.insert(makeLedgerCase(id: 501))
        container.mainContext.insert(DeviceRecordLocalDeletion(recordType: "patient", stableID: UUID()))
        try container.mainContext.save()

        XCTAssertTrue(StoreRecoveryService.rebaselineIfCasesMissing(in: container.mainContext, syncStateStore: store))
        XCTAssertTrue(store.load().perCaseServerSyncVersion.isEmpty)
        XCTAssertEqual(try container.mainContext.fetchCount(FetchDescriptor<DeviceRecordLocalDeletion>()), 0)
        XCTAssertEqual(try container.mainContext.fetchCount(FetchDescriptor<CDLCaseLog>()), 1)
    }

    func testTrackedRetryDoesNotSendBulkQueuedArchives() {
        var state = makeKnownServerCasesState(ids: 601...(601 + WebCDLSyncChangeLedger.maxSnapshotArchivesPerPlan))
        let queued = WebCDLSyncChangeLedger.preparePushChanges(
            localCases: [makeLedgerCase(id: 999)],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            localCasesAreCompleteSnapshot: false,
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            isSyncable: { _ in true }
        )
        state.changeLedger = queued.changeLedger
        for key in state.perCaseServerSyncVersion.keys {
            var entry = state.changeLedger[key] ?? WebCDLSyncChangeLedgerEntry(stableId: UUID(uuidString: key)!)
            entry.pendingOperation = .archive
            entry.lastKnownServerSyncVersion = 6
            entry.dirtySince = makeLedgerDate(5)
            state.changeLedger[key] = entry
        }

        let plan = WebCDLSyncChangeLedger.prepareTrackedPendingPushChanges(
            localCasesByStableId: [:],
            state: state,
            sourceDeviceId: "iphone-device",
            clientId: "iphone-account",
            maxChanges: 100,
            now: { makeLedgerDate(10) },
            honorRetryBackoff: false,
            requireRetriableFailure: false,
            isSyncable: { _ in true }
        )

        XCTAssertFalse(plan.changes.contains { $0.operation == .archive })
    }
}

private func makeKnownServerCasesState(ids: ClosedRange<Int>) -> WebCDLSyncState {
    var versions: [String: Int] = [:]
    var syncedAt: [String: Date] = [:]
    for id in ids {
        let key = "00000000-0000-0000-0000-\(String(format: "%012d", id))"
        versions[key] = 6
        syncedAt[key] = makeLedgerDate(4)
    }
    return WebCDLSyncState(
        lastPullCursor: "synthetic-cursor",
        lastSuccessfulSyncAt: makeLedgerDate(4),
        lastSyncSummary: nil,
        perCaseServerSyncVersion: versions,
        perCaseLastSyncedAt: syncedAt
    )
}

private func makeLedgerCase(id: Int) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeLedgerDate(1),
        direction: "Outgoing",
        status: "at-CDL",
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeLedgerDate(2),
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeLedgerDate(6),
        needsReview: false,
        createdAt: makeLedgerDate(3),
        updatedAt: makeLedgerDate(4)
    )
}

private func makeLedgerDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
