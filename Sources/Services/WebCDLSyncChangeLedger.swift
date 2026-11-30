import Foundation
import SwiftData

struct WebCDLSyncChangeLedgerEntry: Codable, Equatable {
    enum ConflictState: String, Codable {
        case none
        case conflicted
        case rejected
    }

    var stableId: UUID
    var dirtySince: Date?
    var lastKnownLocalUpdatedAt: Date?
    var lastKnownServerSyncVersion: Int?
    var pendingOperation: WebCDLSyncOperation?
    var lastAttemptedAt: Date?
    var lastErrorReason: String?
    var conflictState: ConflictState
    var retryCount: Int
    var nextRetryAfter: Date?
    var lastRetryReason: String?
    var lastRetryCategory: WebCDLSyncRetryCategory?

    init(
        stableId: UUID,
        dirtySince: Date? = nil,
        lastKnownLocalUpdatedAt: Date? = nil,
        lastKnownServerSyncVersion: Int? = nil,
        pendingOperation: WebCDLSyncOperation? = nil,
        lastAttemptedAt: Date? = nil,
        lastErrorReason: String? = nil,
        conflictState: ConflictState = .none,
        retryCount: Int = 0,
        nextRetryAfter: Date? = nil,
        lastRetryReason: String? = nil,
        lastRetryCategory: WebCDLSyncRetryCategory? = nil
    ) {
        self.stableId = stableId
        self.dirtySince = dirtySince
        self.lastKnownLocalUpdatedAt = lastKnownLocalUpdatedAt
        self.lastKnownServerSyncVersion = lastKnownServerSyncVersion
        self.pendingOperation = pendingOperation
        self.lastAttemptedAt = lastAttemptedAt
        self.lastErrorReason = lastErrorReason
        self.conflictState = conflictState
        self.retryCount = retryCount
        self.nextRetryAfter = nextRetryAfter
        self.lastRetryReason = lastRetryReason
        self.lastRetryCategory = lastRetryCategory
    }

    enum CodingKeys: String, CodingKey {
        case stableId
        case dirtySince
        case lastKnownLocalUpdatedAt
        case lastKnownServerSyncVersion
        case pendingOperation
        case lastAttemptedAt
        case lastErrorReason
        case conflictState
        case retryCount
        case nextRetryAfter
        case lastRetryReason
        case lastRetryCategory
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        stableId = try container.decode(UUID.self, forKey: .stableId)
        dirtySince = try container.decodeIfPresent(Date.self, forKey: .dirtySince)
        lastKnownLocalUpdatedAt = try container.decodeIfPresent(Date.self, forKey: .lastKnownLocalUpdatedAt)
        lastKnownServerSyncVersion = try container.decodeIfPresent(Int.self, forKey: .lastKnownServerSyncVersion)
        pendingOperation = try container.decodeIfPresent(WebCDLSyncOperation.self, forKey: .pendingOperation)
        lastAttemptedAt = try container.decodeIfPresent(Date.self, forKey: .lastAttemptedAt)
        lastErrorReason = try container.decodeIfPresent(String.self, forKey: .lastErrorReason)
        conflictState = try container.decodeIfPresent(ConflictState.self, forKey: .conflictState) ?? .none
        retryCount = try container.decodeIfPresent(Int.self, forKey: .retryCount) ?? 0
        nextRetryAfter = try container.decodeIfPresent(Date.self, forKey: .nextRetryAfter)
        lastRetryReason = try container.decodeIfPresent(String.self, forKey: .lastRetryReason)
        lastRetryCategory = try container.decodeIfPresent(WebCDLSyncRetryCategory.self, forKey: .lastRetryCategory)
    }
}

struct WebCDLSyncChangeLedgerPlan: Equatable {
    var changes: [WebCDLSyncPushChange]
    var localCasesScanned: Int
    var unsyncableLocalCasesNotSent: Int
    var unchangedLocalCasesNotSent: Int
    var projectionFingerprintsByStableId: [String: String]
    var localOnlyFingerprintsByStableId: [String: String]
    var changeLedger: [String: WebCDLSyncChangeLedgerEntry]
}

enum WebCDLSyncChangeLedger {
    /// Most archives a complete-snapshot scan may infer in one plan. Staff archive cases one at a time.
    static let maxSnapshotArchivesPerPlan = 25

    static func preparePushChanges(
        localCases: [CDLCaseLog],
        state: WebCDLSyncState,
        sourceDeviceId: String?,
        clientId: String,
        localCasesAreCompleteSnapshot: Bool,
        maxChanges: Int,
        now: () -> Date,
        honorRetryBackoff: Bool = false,
        isSyncable: (CDLCaseLog) -> Bool
    ) -> WebCDLSyncChangeLedgerPlan {
        let recoveredState = recoverLegacyValidationRejectedEntries(
            localCases: localCases,
            in: state,
            isSyncable: isSyncable
        )
        var ledger = recoveredState.changeLedger
        var changes: [WebCDLSyncPushChange] = []
        var projectionFingerprints: [String: String] = [:]
        var localOnlyFingerprints: [String: String] = [:]
        var unsyncableNotSent = 0
        var unchangedNotSent = 0
        var localCasesByStableId: [String: CDLCaseLog] = [:]
        let referenceDate = now()

        for row in localCases {
            let stableId = key(for: row.id)
            localCasesByStableId[stableId] = row
            guard !state.pendingArchiveRestores.contains(row.id),
                  !state.rebaselineReviewStableIds.contains(row.id) else { continue }
            var entry = ledger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: row.id)
            entry.lastKnownLocalUpdatedAt = row.updatedAt
            entry.lastKnownServerSyncVersion = state.perCaseServerSyncVersion[stableId]

            guard isSyncable(row) else {
                unsyncableNotSent += 1
                ledger[stableId] = entry
                continue
            }

            let caseRecord = WebCDLCaseSyncEnvelope(
                row: row,
                sourceDeviceId: sourceDeviceId ?? clientId,
                syncVersion: state.perCaseServerSyncVersion[stableId] ?? 0,
                baseSyncVersion: state.perCaseServerSyncVersion[stableId] ?? 0,
                lastSyncedAt: state.perCaseLastSyncedAt[stableId] ?? state.lastSuccessfulSyncAt
            )
            let projectionFingerprint = WebCDLSyncProjection.fingerprint(for: caseRecord.record)
            let localOnlyFingerprint = WebCDLSyncLocalOnlyProjection.fingerprint(for: row)
            projectionFingerprints[stableId] = projectionFingerprint
            localOnlyFingerprints[stableId] = localOnlyFingerprint

            if entry.conflictState == .conflicted || entry.conflictState == .rejected {
                ledger[stableId] = entry
                continue
            }

            if state.perCaseProjectionFingerprint[stableId] == projectionFingerprint {
                unchangedNotSent += 1
                entry.dirtySince = nil
                entry.pendingOperation = nil
                entry.lastErrorReason = nil
                entry.conflictState = .none
                entry.retryCount = 0
                entry.nextRetryAfter = nil
                entry.lastRetryReason = nil
                entry.lastRetryCategory = nil
                ledger[stableId] = entry
                continue
            }

            if shouldDeferForRetryBackoff(entry, honorRetryBackoff: honorRetryBackoff, now: referenceDate) {
                ledger[stableId] = entry
                continue
            }

            entry.dirtySince = entry.dirtySince ?? row.updatedAt
            entry.pendingOperation = .upsert
            entry.lastErrorReason = nil
            entry.conflictState = .none
            entry.nextRetryAfter = nil
            entry.lastRetryReason = nil
            entry.lastRetryCategory = nil
            ledger[stableId] = entry

            guard changes.count < maxChanges else { continue }
            changes.append(WebCDLSyncPushChange(
                stableId: row.id,
                baseSyncVersion: state.perCaseServerSyncVersion[stableId] ?? 0,
                clientUpdatedAt: row.updatedAt,
                operation: .upsert,
                caseRecord: caseRecord
            ))
        }

        if localCasesAreCompleteSnapshot {
            let localStableIds = Set(localCasesByStableId.keys)
            let archiveCandidates = state.perCaseServerSyncVersion.sorted(by: { $0.key < $1.key }).filter { stableId, _ in
                guard !localStableIds.contains(stableId), let uuid = UUID(uuidString: stableId) else { return false }
                return !state.pendingArchiveRestores.contains(uuid) && !state.rebaselineReviewStableIds.contains(uuid)
            }
            // Incident 2026-11-30: a phone that opened with an empty database archived 600 clinic
            // cases. Missing rows on an empty phone, or many missing at once, mean the local store
            // was lost or replaced, not that staff archived those cases. Send no archives then.
            let blocksBulkArchive = archiveCandidates.count > maxSnapshotArchivesPerPlan ||
                (localCases.isEmpty && archiveCandidates.count > 1)
            for (stableId, baseSyncVersion) in blocksBulkArchive ? [] : archiveCandidates {
                guard let uuid = UUID(uuidString: stableId) else { continue }
                var entry = ledger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: uuid)
                if entry.conflictState == .conflicted || entry.conflictState == .rejected {
                    ledger[stableId] = entry
                    continue
                }
                if shouldDeferForRetryBackoff(entry, honorRetryBackoff: honorRetryBackoff, now: referenceDate) {
                    ledger[stableId] = entry
                    continue
                }
                entry.dirtySince = entry.dirtySince ?? referenceDate
                entry.lastKnownLocalUpdatedAt = nil
                entry.lastKnownServerSyncVersion = baseSyncVersion
                entry.pendingOperation = .archive
                entry.lastErrorReason = nil
                entry.conflictState = .none
                entry.nextRetryAfter = nil
                entry.lastRetryReason = nil
                entry.lastRetryCategory = nil
                ledger[stableId] = entry

                guard changes.count < maxChanges else { continue }
                changes.append(WebCDLSyncPushChange(
                    stableId: uuid,
                    baseSyncVersion: baseSyncVersion,
                    clientUpdatedAt: state.perCaseLastSyncedAt[stableId]
                        ?? state.lastSuccessfulSyncAt
                        ?? Date(timeIntervalSince1970: 0),
                    operation: .archive,
                    caseRecord: nil
                ))
            }
        }

        return WebCDLSyncChangeLedgerPlan(
            changes: changes,
            localCasesScanned: localCases.count,
            unsyncableLocalCasesNotSent: unsyncableNotSent,
            unchangedLocalCasesNotSent: unchangedNotSent,
            projectionFingerprintsByStableId: projectionFingerprints,
            localOnlyFingerprintsByStableId: localOnlyFingerprints,
            changeLedger: ledger
        )
    }

    static func recoverLegacyValidationRejectedEntriesWithStableIds(
        localCases: [CDLCaseLog],
        in state: WebCDLSyncState,
        isSyncable: (CDLCaseLog) -> Bool
    ) -> (state: WebCDLSyncState, recoveredStableIds: [UUID]) {
        var nextState = state
        var recoveredStableIds = Set<String>()
        var recoveredUUIDs: [UUID] = []
        let repairablePendingItemsByStableId = Dictionary(
            state.pendingItems.compactMap { item -> (String, WebCDLSyncPendingItem)? in
                guard let stableId = item.stableId,
                      item.operation == .upsert,
                      WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(item.reason) else {
                    return nil
                }
                return (key(for: stableId), item)
            },
            uniquingKeysWith: { first, _ in first }
        )

        for row in localCases {
            guard !state.rebaselineReviewStableIds.contains(row.id) else { continue }
            let stableId = key(for: row.id)
            guard var entry = recoverableValidationRejectedEntry(
                nextState.changeLedger[stableId],
                pendingItem: repairablePendingItemsByStableId[stableId],
                row: row,
                fallbackServerSyncVersion: state.perCaseServerSyncVersion[stableId],
                isSyncable: isSyncable
            ) else {
                continue
            }

            entry.lastKnownLocalUpdatedAt = row.updatedAt
            entry.lastKnownServerSyncVersion = entry.lastKnownServerSyncVersion
                ?? repairablePendingItemsByStableId[stableId]?.serverSyncVersion
                ?? state.perCaseServerSyncVersion[stableId]
            entry.pendingOperation = .upsert
            entry.conflictState = .none
            entry.retryCount += 1
            entry.lastErrorReason = nil
            entry.nextRetryAfter = nil
            entry.lastRetryReason = nil
            entry.lastRetryCategory = nil
            nextState.changeLedger[stableId] = entry
            recoveredStableIds.insert(stableId)
            recoveredUUIDs.append(row.id)
        }

        if !recoveredStableIds.isEmpty {
            nextState.pendingItems.removeAll { item in
                guard let itemStableId = item.stableId else { return false }
                return recoveredStableIds.contains(key(for: itemStableId))
                    && isLegacyValidationRejectedReason(item.reason)
            }
        }

        return (nextState, recoveredUUIDs)
    }

    static func recoverLegacyValidationRejectedEntries(
        localCases: [CDLCaseLog],
        in state: WebCDLSyncState,
        isSyncable: (CDLCaseLog) -> Bool
    ) -> WebCDLSyncState {
        recoverLegacyValidationRejectedEntriesWithStableIds(
            localCases: localCases,
            in: state,
            isSyncable: isSyncable
        ).state
    }

    @MainActor
    @discardableResult
    static func recoverLegacyValidationRejectedEntryIds(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        isSyncable: (CDLCaseLog) -> Bool = WebCDLSyncCanonicalCaseValues.caseIsSyncable
    ) -> [UUID] {
        let state = stateStore.load()
        let hasRejectedLedgerEntry = state.changeLedger.values.contains { entry in
            entry.conflictState == .rejected && entry.pendingOperation == .upsert
        }
        let hasRepairablePendingItem = state.pendingItems.contains { item in
            item.operation == .upsert &&
                WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(item.reason)
        }
        guard hasRejectedLedgerEntry || hasRepairablePendingItem else {
            return []
        }

        guard let localCases = try? context.fetch(FetchDescriptor<CDLCaseLog>()) else {
            return []
        }
        let recovery = recoverLegacyValidationRejectedEntriesWithStableIds(
            localCases: localCases,
            in: state,
            isSyncable: isSyncable
        )
        guard recovery.state != state else { return [] }
        try? stateStore.save(recovery.state)
        return recovery.recoveredStableIds
    }

    @MainActor
    @discardableResult
    static func recoverLegacyValidationRejectedEntries(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        isSyncable: (CDLCaseLog) -> Bool = WebCDLSyncCanonicalCaseValues.caseIsSyncable
    ) -> Bool {
        !recoverLegacyValidationRejectedEntryIds(
            in: context,
            stateStore: stateStore,
            isSyncable: isSyncable
        ).isEmpty
    }

    static func pendingRetryUpsertStableIds(
        state: WebCDLSyncState,
        now: Date
    ) -> [UUID] {
        state.changeLedger
            .values
            .filter { entry in
                entry.pendingOperation == .upsert &&
                    entry.conflictState == .none &&
                    entry.lastRetryCategory?.isRetriable == true &&
                    (entry.nextRetryAfter ?? Date(timeIntervalSince1970: 0)) <= now
            }
            .map(\.stableId)
            .sorted { $0.uuidString < $1.uuidString }
    }

    static func prepareTrackedPendingPushChanges(
        localCasesByStableId: [String: CDLCaseLog],
        state: WebCDLSyncState,
        sourceDeviceId: String?,
        clientId: String,
        maxChanges: Int,
        now: () -> Date,
        honorRetryBackoff: Bool = true,
        requireRetriableFailure: Bool = true,
        additionalDueUpsertStableIds: Set<String> = [],
        isSyncable: (CDLCaseLog) -> Bool
    ) -> WebCDLSyncChangeLedgerPlan {
        var ledger = state.changeLedger
        var changes: [WebCDLSyncPushChange] = []
        var projectionFingerprints: [String: String] = [:]
        var localOnlyFingerprints: [String: String] = [:]
        var unchangedNotSent = 0
        let referenceDate = now()
        // Incident 2026-11-30: queued archives left by an empty-store scan must not be retried in bulk.
        let blocksBulkArchiveRetry = state.changeLedger.values.filter { $0.pendingOperation == .archive }.count >
            maxSnapshotArchivesPerPlan

        for stableId in state.changeLedger.keys.sorted() {
            guard var entry = ledger[stableId],
                  let operation = entry.pendingOperation,
                  !(operation == .archive && blocksBulkArchiveRetry),
                  entry.conflictState == .none,
                  !state.pendingArchiveRestores.contains(entry.stableId),
                  !state.rebaselineReviewStableIds.contains(entry.stableId) else {
                continue
            }
            if requireRetriableFailure {
                guard entry.lastRetryCategory?.isRetriable == true || additionalDueUpsertStableIds.contains(stableId) else {
                    continue
                }
            }
            if shouldDeferForRetryBackoff(entry, honorRetryBackoff: honorRetryBackoff, now: referenceDate) {
                ledger[stableId] = entry
                continue
            }

            switch operation {
            case .upsert:
                guard let row = localCasesByStableId[stableId] else {
                    ledger[stableId] = entry
                    continue
                }
                entry.lastKnownLocalUpdatedAt = row.updatedAt
                entry.lastKnownServerSyncVersion = entry.lastKnownServerSyncVersion
                    ?? state.perCaseServerSyncVersion[stableId]

                guard isSyncable(row) else {
                    ledger[stableId] = entry
                    continue
                }

                let baseSyncVersion = entry.lastKnownServerSyncVersion
                    ?? state.perCaseServerSyncVersion[stableId]
                    ?? 0
                let caseRecord = WebCDLCaseSyncEnvelope(
                    row: row,
                    sourceDeviceId: sourceDeviceId ?? clientId,
                    syncVersion: state.perCaseServerSyncVersion[stableId] ?? baseSyncVersion,
                    baseSyncVersion: baseSyncVersion,
                    lastSyncedAt: state.perCaseLastSyncedAt[stableId] ?? state.lastSuccessfulSyncAt
                )
                let projectionFingerprint = WebCDLSyncProjection.fingerprint(for: caseRecord.record)
                let localOnlyFingerprint = WebCDLSyncLocalOnlyProjection.fingerprint(for: row)
                projectionFingerprints[stableId] = projectionFingerprint
                localOnlyFingerprints[stableId] = localOnlyFingerprint

                if state.perCaseProjectionFingerprint[stableId] == projectionFingerprint {
                    unchangedNotSent += 1
                    entry.dirtySince = nil
                    entry.pendingOperation = nil
                    entry.lastErrorReason = nil
                    entry.conflictState = .none
                    entry.retryCount = 0
                    entry.nextRetryAfter = nil
                    entry.lastRetryReason = nil
                    entry.lastRetryCategory = nil
                    ledger[stableId] = entry
                    continue
                }

                entry.lastErrorReason = nil
                entry.conflictState = .none
                entry.nextRetryAfter = nil
                entry.lastRetryReason = nil
                entry.lastRetryCategory = nil
                ledger[stableId] = entry

                guard changes.count < maxChanges else { continue }
                changes.append(WebCDLSyncPushChange(
                    stableId: row.id,
                    baseSyncVersion: baseSyncVersion,
                    clientUpdatedAt: row.updatedAt,
                    operation: .upsert,
                    caseRecord: caseRecord
                ))
            case .archive:
                guard let uuid = UUID(uuidString: stableId),
                      let baseSyncVersion = entry.lastKnownServerSyncVersion
                        ?? state.perCaseServerSyncVersion[stableId] else {
                    ledger[stableId] = entry
                    continue
                }

                entry.lastKnownLocalUpdatedAt = nil
                entry.lastKnownServerSyncVersion = baseSyncVersion
                entry.lastErrorReason = nil
                entry.conflictState = .none
                entry.nextRetryAfter = nil
                entry.lastRetryReason = nil
                entry.lastRetryCategory = nil
                ledger[stableId] = entry

                guard changes.count < maxChanges else { continue }
                changes.append(WebCDLSyncPushChange(
                    stableId: uuid,
                    baseSyncVersion: baseSyncVersion,
                    clientUpdatedAt: entry.dirtySince
                        ?? state.perCaseLastSyncedAt[stableId]
                        ?? state.lastSuccessfulSyncAt
                        ?? referenceDate,
                    operation: .archive,
                    caseRecord: nil
                ))
            }
        }

        return WebCDLSyncChangeLedgerPlan(
            changes: changes,
            localCasesScanned: localCasesByStableId.count,
            unsyncableLocalCasesNotSent: 0,
            unchangedLocalCasesNotSent: unchangedNotSent,
            projectionFingerprintsByStableId: projectionFingerprints,
            localOnlyFingerprintsByStableId: localOnlyFingerprints,
            changeLedger: ledger
        )
    }

    static func markAttempted(_ changes: [WebCDLSyncPushChange], in state: inout WebCDLSyncState, at attemptedAt: Date) {
        for change in changes {
            let stableId = key(for: change.stableId)
            var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: change.stableId)
            entry.lastAttemptedAt = attemptedAt
            state.changeLedger[stableId] = entry
        }
    }

    static func markAccepted(_ accepted: WebCDLSyncAcceptedChange, in state: inout WebCDLSyncState, at attemptedAt: Date) {
        let stableId = key(for: accepted.stableId)
        if accepted.tombstone != nil, accepted.caseRecord == nil {
            state.changeLedger.removeValue(forKey: stableId)
            return
        }
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: accepted.stableId)
        entry.dirtySince = nil
        entry.lastKnownLocalUpdatedAt = accepted.caseRecord?.sync.updatedAt ?? entry.lastKnownLocalUpdatedAt
        entry.lastKnownServerSyncVersion = accepted.syncVersion
        entry.pendingOperation = nil
        entry.lastAttemptedAt = attemptedAt
        entry.lastErrorReason = nil
        entry.conflictState = .none
        entry.retryCount = 0
        entry.nextRetryAfter = nil
        entry.lastRetryReason = nil
        entry.lastRetryCategory = nil
        state.changeLedger[stableId] = entry
    }

    static func markConflict(_ conflict: WebCDLSyncConflict, in state: inout WebCDLSyncState, at attemptedAt: Date) {
        let stableId = key(for: conflict.stableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: conflict.stableId)
        entry.dirtySince = entry.dirtySince ?? conflict.attemptedRecord?.sync.updatedAt ?? attemptedAt
        entry.lastKnownLocalUpdatedAt = conflict.attemptedRecord?.sync.updatedAt ?? entry.lastKnownLocalUpdatedAt
        entry.lastKnownServerSyncVersion = conflict.serverSyncVersion
        entry.pendingOperation = conflict.operation
        entry.lastAttemptedAt = attemptedAt
        entry.lastErrorReason = conflict.reason
        entry.conflictState = .conflicted
        entry.nextRetryAfter = nil
        entry.lastRetryReason = WebCDLSyncRetryCategory.conflict.rawValue
        entry.lastRetryCategory = .conflict
        state.changeLedger[stableId] = entry
    }

    static func markRejected(_ rejected: WebCDLSyncRejectedChange, in state: inout WebCDLSyncState, at attemptedAt: Date) {
        if let id = rejected.deniedArchiveStableId {
            state.recordDeniedArchive(id)
            return
        }
        guard let rejectedStableId = rejected.stableId else { return }
        let stableId = key(for: rejectedStableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: rejectedStableId)
        entry.dirtySince = entry.dirtySince ?? attemptedAt
        entry.pendingOperation = rejected.operation.flatMap(WebCDLSyncOperation.init(rawValue:))
            ?? entry.pendingOperation
        entry.lastAttemptedAt = attemptedAt
        entry.lastErrorReason = rejected.error
        entry.conflictState = .rejected
        entry.nextRetryAfter = nil
        entry.lastRetryReason = WebCDLSyncRetryCategory.validationRejected.rawValue
        entry.lastRetryCategory = .validationRejected
        state.changeLedger[stableId] = entry
    }

    static func markPulledCaseClean(
        _ change: WebCDLSyncPulledCaseChange,
        localRow _: CDLCaseLog,
        in state: inout WebCDLSyncState
    ) {
        state.pendingArchiveRestores.remove(change.stableId)
        let stableId = key(for: change.stableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: change.stableId)
        entry.dirtySince = nil
        entry.lastKnownLocalUpdatedAt = change.caseRecord.sync.updatedAt
        entry.lastKnownServerSyncVersion = change.serverSyncVersion
        entry.pendingOperation = nil
        entry.lastErrorReason = nil
        entry.conflictState = .none
        entry.retryCount = 0
        entry.nextRetryAfter = nil
        entry.lastRetryReason = nil
        entry.lastRetryCategory = nil
        state.changeLedger[stableId] = entry
    }

    static func markPulledTombstoneClean(_ change: WebCDLSyncPulledTombstoneChange, in state: inout WebCDLSyncState) {
        state.pendingArchiveRestores.remove(change.stableId)
        state.changeLedger.removeValue(forKey: key(for: change.stableId))
    }

    static func markPulledConflict(_ conflict: WebCDLSyncApplyConflict, in state: inout WebCDLSyncState) {
        let stableId = key(for: conflict.stableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: conflict.stableId)
        entry.lastKnownServerSyncVersion = conflict.serverSyncVersion
        entry.pendingOperation = conflict.operation
        entry.lastErrorReason = conflict.reason
        entry.conflictState = .conflicted
        entry.nextRetryAfter = nil
        entry.lastRetryReason = WebCDLSyncRetryCategory.conflict.rawValue
        entry.lastRetryCategory = .conflict
        state.changeLedger[stableId] = entry
    }

    @discardableResult
    static func markFailureForPendingChanges(
        in state: inout WebCDLSyncState,
        category: WebCDLSyncRetryCategory,
        reason: String,
        policy: WebCDLSyncRetryPolicy = .default,
        at failedAt: Date
    ) -> Int {
        var marked = 0
        for stableId in state.changeLedger.keys.sorted() {
            guard var entry = state.changeLedger[stableId],
                  entry.pendingOperation != nil,
                  entry.conflictState == .none else {
                continue
            }
            entry.lastAttemptedAt = failedAt
            entry.lastErrorReason = reason
            entry.lastRetryReason = reason
            entry.lastRetryCategory = category
            if category.isRetriable {
                entry.retryCount += 1
                entry.nextRetryAfter = failedAt.addingTimeInterval(
                    policy.retryDelay(afterFailureCount: entry.retryCount)
                )
            } else {
                entry.nextRetryAfter = nil
            }
            state.changeLedger[stableId] = entry
            marked += 1
        }
        return marked
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }

    private static func recoverableValidationRejectedEntry(
        _ entry: WebCDLSyncChangeLedgerEntry?,
        pendingItem: WebCDLSyncPendingItem?,
        row: CDLCaseLog,
        fallbackServerSyncVersion: Int?,
        isSyncable: (CDLCaseLog) -> Bool
    ) -> WebCDLSyncChangeLedgerEntry? {
        guard isSyncable(row) else { return nil }
        if let entry,
           entry.pendingOperation == .upsert,
           entry.conflictState == .rejected,
           canRecoverLegacyValidationRejectedEntry(entry, row: row) {
            return entry
        }
        guard let pendingItem,
              pendingItem.operation == .upsert,
              WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(pendingItem.reason),
              WebCDLSyncCanonicalCaseValues.syncProjectionIsServerContractSafe(row) else {
            return nil
        }
        if let entry {
            guard entry.conflictState != .conflicted,
                  entry.pendingOperation == nil || entry.pendingOperation == .upsert else {
                return nil
            }
            if let reason = entry.lastErrorReason, reason != pendingItem.reason {
                return nil
            }
        }
        var recovered = entry ?? WebCDLSyncChangeLedgerEntry(stableId: row.id)
        recovered.lastKnownServerSyncVersion = recovered.lastKnownServerSyncVersion
            ?? pendingItem.serverSyncVersion
            ?? fallbackServerSyncVersion
        return recovered
    }

    private static func canRecoverLegacyValidationRejectedEntry(_ entry: WebCDLSyncChangeLedgerEntry, row: CDLCaseLog) -> Bool {
        guard let reason = entry.lastErrorReason else {
            return false
        }
        if isSanitizedOptionalFieldRejectedReason(reason) {
            return WebCDLSyncCanonicalCaseValues.syncProjectionIsServerContractSafe(row)
        }
        guard entry.retryCount == 0 else {
            return false
        }
        return isLegacyValidationRejectedReason(reason)
    }

    private static func isLegacyValidationRejectedReason(_ reason: String) -> Bool {
        reason.hasPrefix("invalid_case")
    }

    private static func isSanitizedOptionalFieldRejectedReason(_ reason: String) -> Bool {
        WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(reason)
    }

    private static func shouldDeferForRetryBackoff(
        _ entry: WebCDLSyncChangeLedgerEntry,
        honorRetryBackoff: Bool,
        now: Date
    ) -> Bool {
        guard honorRetryBackoff,
              entry.conflictState == .none,
              entry.lastRetryCategory?.isRetriable == true,
              let nextRetryAfter = entry.nextRetryAfter else {
            return false
        }
        return nextRetryAfter > now
    }
}
