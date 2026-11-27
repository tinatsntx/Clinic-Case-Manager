import Foundation
import SwiftData

@MainActor
struct WebCDLSyncLocalApplyResult: Equatable {
    var inserted: Int
    var updated: Int
    var archived: Int
    var skippedExistingInserts: Int
    var skippedMissingUpdates: Int
    var skippedLocallyChangedUpdates: Int
    var skippedArchives: Int
    var conflicts: Int
    var noops: Int
    var cursorAdvanced: Bool
    var pendingItems: [WebCDLSyncPendingItem]
}

@MainActor
enum WebCDLSyncLocalApplyService {
    private struct PendingUpdate {
        var change: WebCDLSyncPulledCaseChange
        var row: CDLCaseLog
    }

    static func apply(
        plan: WebCDLSyncApplyPlan,
        pullResponse: WebCDLSyncPullResponse,
        context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        allowsCursorAdvance: Bool = true
    ) throws -> WebCDLSyncLocalApplyResult {
        var localByStableId = try fetchLocalCasesByStableId(context: context)
        var inserted = 0
        var updated = 0
        var archived = 0
        var skippedExistingInserts = 0
        var skippedMissingUpdates = 0
        var skippedLocallyChangedUpdates = 0
        var skippedArchives = 0
        var nextState = stateStore.load()
        var rowsToInsert: [CDLCaseLog] = []
        var updatesToApply: [PendingUpdate] = []
        var rowsToDelete: [CDLCaseLog] = []
        var pendingItems = plan.conflicts.map(WebCDLSyncPendingItem.applyConflict)
        if !nextState.rebaselinePending {
            let heldIds = nextState.rebaselineReviewStableIds
            for conflict in plan.conflicts where !heldIds.contains(conflict.stableId) {
                WebCDLSyncChangeLedger.markPulledConflict(conflict, in: &nextState)
            }
        }

        for change in plan.inserts {
            let key = key(for: change.stableId)
            guard localByStableId[key] == nil else {
                skippedExistingInserts += 1
                pendingItems.append(WebCDLSyncPendingItem.pulledCase(
                    change,
                    reason: "local_record_already_exists_before_apply"
                ))
                WebCDLSyncChangeLedger.markPulledConflict(
                    WebCDLSyncApplyConflict(
                        stableId: change.stableId,
                        operation: .upsert,
                        reason: "local_record_already_exists_before_apply",
                        serverSyncVersion: change.serverSyncVersion,
                        localBaseSyncVersion: nextState.perCaseServerSyncVersion[key]
                    ),
                    in: &nextState
                )
                continue
            }
            let row = try WebCDLSyncLocalCaseMapper.makeLocalCase(from: change)
            rowsToInsert.append(row)
            localByStableId[key] = row
            inserted += 1
            updateSidecar(for: change, localRow: row, state: &nextState)
        }

        for change in plan.updates {
            let key = key(for: change.stableId)
            guard let existing = localByStableId[key] else {
                skippedMissingUpdates += 1
                pendingItems.append(WebCDLSyncPendingItem.pulledCase(
                    change,
                    reason: "local_record_missing_before_apply"
                ))
                WebCDLSyncChangeLedger.markPulledConflict(
                    WebCDLSyncApplyConflict(
                        stableId: change.stableId,
                        operation: .upsert,
                        reason: "local_record_missing_before_apply",
                        serverSyncVersion: change.serverSyncVersion,
                        localBaseSyncVersion: nextState.perCaseServerSyncVersion[key]
                    ),
                    in: &nextState
                )
                continue
            }
            guard !hasLocalChanges(existing, key: key, state: nextState) else {
                skippedLocallyChangedUpdates += 1
                pendingItems.append(WebCDLSyncPendingItem.pulledCase(
                    change,
                    reason: "local_changes_pending_before_apply"
                ))
                WebCDLSyncChangeLedger.markPulledConflict(
                    WebCDLSyncApplyConflict(
                        stableId: change.stableId,
                        operation: .upsert,
                        reason: "local_changes_pending_before_apply",
                        serverSyncVersion: change.serverSyncVersion,
                        localBaseSyncVersion: nextState.perCaseServerSyncVersion[key]
                    ),
                    in: &nextState
                )
                continue
            }
            try WebCDLSyncLocalCaseMapper.validateStableIds(change)
            guard existing.id == change.caseRecord.sync.stableId else {
                throw WebCDLSyncLocalCaseMapperError.stableIdMismatch
            }
            updatesToApply.append(PendingUpdate(change: change, row: existing))
            updateSidecar(for: change, localRow: existing, state: &nextState)
            updated += 1
        }

        for change in plan.archives {
            let key = key(for: change.stableId)
            if let existing = localByStableId[key] {
                guard !hasLocalChanges(existing, key: key, state: nextState),
                      !hasUnsyncedLocalOnlyChanges(existing, key: key, state: &nextState),
                      !WebCDLSyncLocalOnlyProjection.hasValues(for: existing) else {
                    skippedArchives += 1
                    pendingItems.append(WebCDLSyncPendingItem.pulledTombstone(
                        change,
                        reason: "server_archive_waiting_for_local_review"
                    ))
                    WebCDLSyncChangeLedger.markPulledConflict(
                        WebCDLSyncApplyConflict(
                            stableId: change.stableId,
                            operation: .archive,
                            reason: "server_archive_waiting_for_local_review",
                            serverSyncVersion: change.serverSyncVersion,
                            localBaseSyncVersion: nextState.perCaseServerSyncVersion[key]
                        ),
                        in: &nextState
                    )
                    continue
                }
                rowsToDelete.append(existing)
                localByStableId.removeValue(forKey: key)
            }
            updateTombstoneSidecar(for: change, state: &nextState)
            archived += 1
        }

        let cursorCanAdvance = allowsCursorAdvance && plan.conflicts.isEmpty &&
            skippedExistingInserts == 0 &&
            skippedMissingUpdates == 0 &&
            skippedLocallyChangedUpdates == 0 &&
            skippedArchives == 0
        if cursorCanAdvance {
            nextState.lastPullCursor = pullResponse.nextCursor
            nextState.lastSuccessfulSyncAt = pullResponse.serverTime
        }

        _ = try WebCDLSyncCoding.makeEncoder().encode(nextState)
        do {
            for row in rowsToInsert {
                context.insert(row)
            }
            for update in updatesToApply {
                try WebCDLSyncLocalCaseMapper.apply(update.change, to: update.row)
            }
            for row in rowsToDelete {
                context.delete(row)
            }
            try context.save()
            try stateStore.save(nextState)
        } catch {
            context.rollback()
            throw error
        }

        return WebCDLSyncLocalApplyResult(
            inserted: inserted,
            updated: updated,
            archived: archived,
            skippedExistingInserts: skippedExistingInserts,
            skippedMissingUpdates: skippedMissingUpdates,
            skippedLocallyChangedUpdates: skippedLocallyChangedUpdates,
            skippedArchives: skippedArchives,
            conflicts: plan.conflicts.count,
            noops: plan.noops.count,
            cursorAdvanced: cursorCanAdvance,
            pendingItems: pendingItems
        )
    }

    private static func fetchLocalCasesByStableId(context: ModelContext) throws -> [String: CDLCaseLog] {
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        var rowsByStableId: [String: CDLCaseLog] = [:]
        for row in rows {
            rowsByStableId[key(for: row.id)] = row
        }
        return rowsByStableId
    }

    private static func updateSidecar(
        for change: WebCDLSyncPulledCaseChange,
        localRow: CDLCaseLog,
        state: inout WebCDLSyncState
    ) {
        let stableId = key(for: change.stableId)
        state.perCaseServerSyncVersion[stableId] = change.serverSyncVersion
        state.perCaseLastSyncedAt[stableId] = change.caseRecord.sync.updatedAt
        state.perCaseProjectionFingerprint[stableId] = WebCDLSyncProjection.fingerprint(
            for: change.caseRecord.record
        )
        state.perCaseLocalOnlyFingerprint[stableId] = WebCDLSyncLocalOnlyProjection.fingerprint(
            for: localRow
        )
        WebCDLSyncChangeLedger.markPulledCaseClean(change, localRow: localRow, in: &state)
    }

    private static func updateTombstoneSidecar(
        for change: WebCDLSyncPulledTombstoneChange,
        state: inout WebCDLSyncState
    ) {
        let stableId = key(for: change.stableId)
        state.perCaseServerSyncVersion.removeValue(forKey: stableId)
        state.perCaseLastSyncedAt.removeValue(forKey: stableId)
        state.perCaseProjectionFingerprint.removeValue(forKey: stableId)
        state.perCaseLocalOnlyFingerprint.removeValue(forKey: stableId)
        WebCDLSyncChangeLedger.markPulledTombstoneClean(change, in: &state)
    }

    private static func hasLocalChanges(
        _ row: CDLCaseLog,
        key: String,
        state: WebCDLSyncState
    ) -> Bool {
        guard let previousFingerprint = state.perCaseProjectionFingerprint[key] else {
            return true
        }
        let localRecord = WebCDLCaseSyncEnvelope(
            row: row,
            sourceDeviceId: nil,
            syncVersion: state.perCaseServerSyncVersion[key] ?? 0,
            baseSyncVersion: state.perCaseServerSyncVersion[key] ?? 0,
            lastSyncedAt: state.perCaseLastSyncedAt[key] ?? state.lastSuccessfulSyncAt
        ).record
        return WebCDLSyncProjection.fingerprint(for: localRecord) != previousFingerprint
    }

    private static func hasUnsyncedLocalOnlyChanges(
        _ row: CDLCaseLog,
        key: String,
        state: inout WebCDLSyncState
    ) -> Bool {
        let currentFingerprint = WebCDLSyncLocalOnlyProjection.fingerprint(for: row)
        guard let previousFingerprint = state.perCaseLocalOnlyFingerprint[key] else {
            state.perCaseLocalOnlyFingerprint[key] = currentFingerprint
            return WebCDLSyncLocalOnlyProjection.hasValues(for: row)
        }
        return currentFingerprint != previousFingerprint
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }
}
