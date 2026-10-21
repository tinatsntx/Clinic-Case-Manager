import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncLocalApplyServiceTests: XCTestCase {
    func testApplyInsertsUpdatesAndAdvancesCursorWhenNothingPending() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let existing = makeApplyServiceCase(id: 2, status: "at-CDL", notes: "Keep local note.")
        context.insert(existing)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: existing, syncVersion: 3, cursor: "before-pull"))
        let insert = makeApplyServicePulledCaseChange(id: 1, status: "intake", syncVersion: 1)
        let update = makeApplyServicePulledCaseChange(id: 2, status: "completed", syncVersion: 4)
        let pullResponse = makeApplyServicePullResponse(
            cases: [insert.caseRecord, update.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [insert],
            updates: [update],
            archives: [],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>()).sorted { $0.id.uuidString < $1.id.uuidString }
        XCTAssertEqual(result.inserted, 1)
        XCTAssertEqual(result.updated, 1)
        XCTAssertEqual(result.archived, 0)
        XCTAssertEqual(result.skippedExistingInserts, 0)
        XCTAssertEqual(result.skippedMissingUpdates, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertEqual(result.skippedArchives, 0)
        XCTAssertEqual(result.conflicts, 0)
        XCTAssertTrue(result.cursorAdvanced)
        XCTAssertEqual(rows.count, 2)
        XCTAssertEqual(rows.first?.patientId, "SYNTHETIC, S0001")
        XCTAssertEqual(rows.last?.status, "completed")
        XCTAssertEqual(rows.last?.notes, "Keep local note.")
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertEqual(store.load().lastSuccessfulSyncAt, makeApplyServiceDate(20))
        XCTAssertEqual(store.load().perCaseServerSyncVersion[insert.stableId.uuidString.lowercased()], 1)
        XCTAssertEqual(store.load().perCaseServerSyncVersion[update.stableId.uuidString.lowercased()], 4)
        XCTAssertEqual(
            store.load().perCaseProjectionFingerprint[update.stableId.uuidString.lowercased()],
            WebCDLSyncProjection.fingerprint(for: update.caseRecord.record)
        )
        XCTAssertNotNil(store.load().perCaseLocalOnlyFingerprint[insert.stableId.uuidString.lowercased()])
        XCTAssertNotNil(store.load().perCaseLocalOnlyFingerprint[update.stableId.uuidString.lowercased()])
    }

    func testApplyAcceptsTrackedMissingTombstoneAndAdvancesCursor() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let insert = makeApplyServicePulledCaseChange(id: 1, status: "intake", syncVersion: 2)
        let archiveId = UUID(uuidString: "00000000-0000-0000-0000-000000000009")!
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeApplyServiceDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [archiveId.uuidString.lowercased(): 6],
            perCaseLastSyncedAt: [archiveId.uuidString.lowercased(): makeApplyServiceDate(6)],
            perCaseProjectionFingerprint: [archiveId.uuidString.lowercased(): "old-fingerprint"]
        ))
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: archiveId,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: archiveId,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            cases: [insert.caseRecord],
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [insert],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.inserted, 1)
        XCTAssertEqual(result.archived, 1)
        XCTAssertEqual(result.skippedExistingInserts, 0)
        XCTAssertEqual(result.skippedMissingUpdates, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertEqual(result.skippedArchives, 0)
        XCTAssertTrue(result.cursorAdvanced)
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertNil(store.load().perCaseServerSyncVersion[archiveId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLastSyncedAt[archiveId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[archiveId.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLocalOnlyFingerprint[archiveId.uuidString.lowercased()])
        XCTAssertEqual(store.load().perCaseServerSyncVersion[insert.stableId.uuidString.lowercased()], 2)
    }

    func testApplyDeletesTrackedUnchangedLocalRowForTombstoneOnlyPlan() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 9, includeLocalOnlyFields: false)
        context.insert(local)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: local, syncVersion: 6, cursor: "before-pull"))
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.inserted, 0)
        XCTAssertEqual(result.updated, 0)
        XCTAssertEqual(result.archived, 1)
        XCTAssertEqual(result.skippedExistingInserts, 0)
        XCTAssertEqual(result.skippedMissingUpdates, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertEqual(result.skippedArchives, 0)
        XCTAssertTrue(rows.isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertNil(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLastSyncedAt[local.id.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[local.id.uuidString.lowercased()])
        XCTAssertNil(store.load().perCaseLocalOnlyFingerprint[local.id.uuidString.lowercased()])
    }

    func testApplyPreservesCaseWithOnlyLocalQC() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 9, includeLocalOnlyFields: false)
        local.qcChecks = ["synthetic-local-qc"]
        context.insert(local)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: local, syncVersion: 6, cursor: "before-pull"))
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.archived, 0)
        XCTAssertEqual(result.skippedArchives, 1)
        XCTAssertEqual(rows.map(\.id), [local.id])
        XCTAssertEqual(rows.first?.qcChecks, ["synthetic-local-qc"])
        XCTAssertNil(rows.first?.notes)
        XCTAssertNil(rows.first?.attachments)
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
    }

    func testApplySkipsArchiveWhenLocalOnlyFieldsExistBeforeApply() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 9, notes: "Synced local-only note.")
        context.insert(local)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: local, syncVersion: 6, cursor: "before-pull"))
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.archived, 0)
        XCTAssertEqual(result.skippedArchives, 1)
        XCTAssertEqual(rows.map(\.id), [local.id])
        XCTAssertEqual(rows.first?.notes, "Synced local-only note.")
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
    }

    func testApplySkipsArchiveWhenLocalRowChangedBeforeApply() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 9)
        context.insert(local)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: local, syncVersion: 6, cursor: "before-pull"))
        local.status = "rework"
        try context.save()
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.archived, 0)
        XCTAssertEqual(result.skippedArchives, 1)
        XCTAssertEqual(rows.map(\.id), [local.id])
        XCTAssertEqual(rows.first?.status, "rework")
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
    }

    func testApplySkipsArchiveWhenLocalOnlyFieldsChangedBeforeApply() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 9, notes: "Synced note.")
        context.insert(local)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: local, syncVersion: 6, cursor: "before-pull"))
        local.notes = "Unsynced iPhone-only note."
        local.attachments = (local.attachments ?? []) + ["new-local-photo.jpg"]
        local.updatedAt = makeApplyServiceDate(10)
        try context.save()
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.archived, 0)
        XCTAssertEqual(result.skippedArchives, 1)
        XCTAssertEqual(rows.map(\.id), [local.id])
        XCTAssertEqual(rows.first?.notes, "Unsynced iPhone-only note.")
        XCTAssertEqual(rows.first?.attachments ?? [], ["local-photo.jpg", "new-local-photo.jpg"])
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[local.id.uuidString.lowercased()], 6)
    }

    func testApplyBackfillsLegacyEmptyLocalOnlyFingerprintAndArchives() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let local = makeApplyServiceCase(id: 8, includeLocalOnlyFields: false)
        context.insert(local)
        try context.save()
        let key = local.id.uuidString.lowercased()
        let legacyEnvelope = WebCDLCaseSyncEnvelope(
            row: local,
            sourceDeviceId: nil,
            syncVersion: 6,
            baseSyncVersion: 6
        )
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: makeApplyServiceDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 6],
            perCaseLastSyncedAt: [key: local.updatedAt],
            perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: legacyEnvelope.record)]
        ))
        let tombstone = WebCDLSyncPulledTombstoneChange(
            stableId: local.id,
            serverSyncVersion: 7,
            tombstone: WebCDLSyncTombstone(
                stableId: local.id,
                syncVersion: 7,
                updatedAt: makeApplyServiceDate(7),
                deletedAt: makeApplyServiceDate(7)
            )
        )
        let pullResponse = makeApplyServicePullResponse(
            tombstones: [tombstone.tombstone],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [],
            archives: [tombstone],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        XCTAssertEqual(result.archived, 1)
        XCTAssertEqual(result.skippedArchives, 0)
        XCTAssertTrue(result.cursorAdvanced)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertNil(store.load().perCaseLocalOnlyFingerprint[key])
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
    }

    func testApplyLeavesCursorUnadvancedWhenConflictsRemain() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let insert = makeApplyServicePulledCaseChange(id: 1, status: "intake", syncVersion: 1)
        let conflictId = UUID(uuidString: "00000000-0000-0000-0000-000000000002")!
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let conflict = WebCDLSyncApplyConflict(
            stableId: conflictId,
            operation: .upsert,
            reason: "local_changes_pending",
            serverSyncVersion: 5,
            localBaseSyncVersion: 4
        )
        let pullResponse = makeApplyServicePullResponse(
            cases: [insert.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [insert],
            updates: [],
            archives: [],
            noops: [],
            conflicts: [conflict]
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        XCTAssertEqual(result.inserted, 1)
        XCTAssertEqual(result.skippedExistingInserts, 0)
        XCTAssertEqual(result.skippedMissingUpdates, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertEqual(result.conflicts, 1)
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[insert.stableId.uuidString.lowercased()], 1)
    }

    func testApplyThrowsBeforeSavingWhenPulledChangeStableIdsDisagree() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        var change = makeApplyServicePulledCaseChange(id: 1, status: "intake", syncVersion: 1)
        change.stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!
        let plan = WebCDLSyncApplyPlan(
            inserts: [change],
            updates: [],
            archives: [],
            noops: [],
            conflicts: []
        )

        XCTAssertThrowsError(try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: makeApplyServicePullResponse(cases: [change.caseRecord], nextCursor: "after-pull"),
            context: context,
            stateStore: store
        )) { error in
            XCTAssertEqual(error as? WebCDLSyncLocalCaseMapperError, .stableIdMismatch)
        }
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertTrue(store.load().perCaseServerSyncVersion.isEmpty)
    }

    func testApplyValidatesWholeBatchBeforeMutatingContext() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let valid = makeApplyServicePulledCaseChange(id: 1, status: "intake", syncVersion: 1)
        var invalid = makeApplyServicePulledCaseChange(id: 2, status: "intake", syncVersion: 2)
        invalid.stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!
        let plan = WebCDLSyncApplyPlan(
            inserts: [valid, invalid],
            updates: [],
            archives: [],
            noops: [],
            conflicts: []
        )

        XCTAssertThrowsError(try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: makeApplyServicePullResponse(
                cases: [valid.caseRecord, invalid.caseRecord],
                nextCursor: "after-pull"
            ),
            context: context,
            stateStore: store
        )) { error in
            XCTAssertEqual(error as? WebCDLSyncLocalCaseMapperError, .stableIdMismatch)
        }
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertTrue(store.load().perCaseServerSyncVersion.isEmpty)
    }

    func testApplyKeepsCursorWhenUpdateTargetDisappearsBeforeApply() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let update = makeApplyServicePulledCaseChange(id: 3, status: "completed", syncVersion: 5)
        let pullResponse = makeApplyServicePullResponse(
            cases: [update.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [update],
            archives: [],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        XCTAssertEqual(result.updated, 0)
        XCTAssertEqual(result.skippedMissingUpdates, 1)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertNil(store.load().perCaseServerSyncVersion[update.stableId.uuidString.lowercased()])
    }

    func testApplyKeepsCursorWhenInsertTargetAppearsBeforeApply() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let existing = makeApplyServiceCase(id: 4, status: "rework", notes: "Local race wins.")
        context.insert(existing)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(WebCDLSyncState(
            lastPullCursor: "before-pull",
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [:]
        ))
        let insert = makeApplyServicePulledCaseChange(id: 4, status: "completed", syncVersion: 5)
        let pullResponse = makeApplyServicePullResponse(
            cases: [insert.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [insert],
            updates: [],
            archives: [],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.inserted, 0)
        XCTAssertEqual(result.skippedExistingInserts, 1)
        XCTAssertEqual(result.skippedMissingUpdates, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.status, "rework")
        XCTAssertEqual(rows.first?.notes, "Local race wins.")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertNil(store.load().perCaseServerSyncVersion[insert.stableId.uuidString.lowercased()])
    }

    func testApplyRevalidatesCurrentLocalFingerprintBeforeUpdating() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let original = makeApplyServiceCase(id: 5, status: "at-CDL", notes: "Keep local note.")
        context.insert(original)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: original, syncVersion: 3, cursor: "before-pull"))
        original.status = "rework"
        original.updatedAt = makeApplyServiceDate(10)
        try context.save()
        let update = makeApplyServicePulledCaseChange(id: 5, status: "completed", syncVersion: 4)
        let pullResponse = makeApplyServicePullResponse(
            cases: [update.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [update],
            archives: [],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.updated, 0)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 1)
        XCTAssertFalse(result.cursorAdvanced)
        XCTAssertEqual(rows.first?.status, "rework")
        XCTAssertEqual(rows.first?.notes, "Keep local note.")
        XCTAssertEqual(store.load().lastPullCursor, "before-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[update.stableId.uuidString.lowercased()], 3)
    }

    func testApplyPreservesLocalOnlyFieldsWhenApplyingServerUpdate() throws {
        let container = try makeApplyServiceContainer()
        let context = ModelContext(container)
        let original = makeApplyServiceCase(id: 5, status: "at-CDL", notes: "Synced note.")
        context.insert(original)
        try context.save()
        let store = makeApplyServiceStateStore()
        try store.save(trackedState(for: original, syncVersion: 3, cursor: "before-pull"))
        original.notes = "Unsynced iPhone-only note."
        original.attachments = (original.attachments ?? []) + ["new-local-photo.jpg"]
        original.updatedAt = makeApplyServiceDate(10)
        try context.save()
        let update = makeApplyServicePulledCaseChange(id: 5, status: "completed", syncVersion: 4)
        let pullResponse = makeApplyServicePullResponse(
            cases: [update.caseRecord],
            nextCursor: "after-pull"
        )
        let plan = WebCDLSyncApplyPlan(
            inserts: [],
            updates: [update],
            archives: [],
            noops: [],
            conflicts: []
        )

        let result = try WebCDLSyncLocalApplyService.apply(
            plan: plan,
            pullResponse: pullResponse,
            context: context,
            stateStore: store
        )

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(result.updated, 1)
        XCTAssertEqual(result.skippedLocallyChangedUpdates, 0)
        XCTAssertTrue(result.cursorAdvanced)
        XCTAssertEqual(rows.first?.status, "completed")
        XCTAssertEqual(rows.first?.notes, "Unsynced iPhone-only note.")
        XCTAssertEqual(rows.first?.attachments ?? [], ["local-photo.jpg", "new-local-photo.jpg"])
        XCTAssertEqual(store.load().lastPullCursor, "after-pull")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[update.stableId.uuidString.lowercased()], 4)
        XCTAssertEqual(
            store.load().perCaseLocalOnlyFingerprint[update.stableId.uuidString.lowercased()],
            WebCDLSyncLocalOnlyProjection.fingerprint(for: original)
        )
    }

    private func trackedState(
        for row: CDLCaseLog,
        syncVersion: Int,
        cursor: String?
    ) -> WebCDLSyncState {
        let key = row.id.uuidString.lowercased()
        let envelope = WebCDLCaseSyncEnvelope(
            row: row,
            sourceDeviceId: nil,
            syncVersion: syncVersion,
            baseSyncVersion: syncVersion
        )
        return WebCDLSyncState(
            lastPullCursor: cursor,
            lastSuccessfulSyncAt: makeApplyServiceDate(8),
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: syncVersion],
            perCaseLastSyncedAt: [key: row.updatedAt],
            perCaseProjectionFingerprint: [key: WebCDLSyncProjection.fingerprint(for: envelope.record)],
            perCaseLocalOnlyFingerprint: [key: WebCDLSyncLocalOnlyProjection.fingerprint(for: row)]
        )
    }
}

private func makeApplyServiceContainer() throws -> ModelContainer {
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

private func makeApplyServiceStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncLocalApplyServiceTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func makeApplyServicePullResponse(
    cases: [WebCDLCaseSyncEnvelope] = [],
    tombstones: [WebCDLSyncTombstone] = [],
    nextCursor: String? = "after-pull"
) -> WebCDLSyncPullResponse {
    WebCDLSyncPullResponse(
        serverTime: makeApplyServiceDate(20),
        nextCursor: nextCursor,
        hasMore: false,
        cases: cases,
        tombstones: tombstones
    )
}

private func makeApplyServicePulledCaseChange(
    id: Int,
    status: String,
    syncVersion: Int
) -> WebCDLSyncPulledCaseChange {
    let row = makeApplyServiceCase(id: id, status: status)
    let envelope = WebCDLCaseSyncEnvelope(
        row: row,
        sourceDeviceId: "web",
        syncVersion: syncVersion,
        baseSyncVersion: syncVersion - 1,
        lastSyncedAt: makeApplyServiceDate(4)
    )
    return WebCDLSyncPulledCaseChange(
        stableId: envelope.sync.stableId,
        serverSyncVersion: syncVersion,
        caseRecord: envelope
    )
}

private func makeApplyServiceCase(
    id: Int,
    status: String = "at-CDL",
    notes: String? = nil,
    includeLocalOnlyFields: Bool = true
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeApplyServiceDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeApplyServiceDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeApplyServiceDate(5) : nil,
        notes: notes,
        label: includeLocalOnlyFields ? "Local Label" : nil,
        digitalCase: includeLocalOnlyFields ? true : nil,
        deliveryMode: includeLocalOnlyFields ? "pickup" : nil,
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeApplyServiceDate(6),
        needsReview: false,
        attachments: includeLocalOnlyFields ? ["local-photo.jpg"] : nil,
        createdAt: makeApplyServiceDate(3),
        updatedAt: makeApplyServiceDate(4)
    )
}

private func makeApplyServiceDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}
