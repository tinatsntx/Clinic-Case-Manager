import Foundation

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

    init(
        stableId: UUID,
        dirtySince: Date? = nil,
        lastKnownLocalUpdatedAt: Date? = nil,
        lastKnownServerSyncVersion: Int? = nil,
        pendingOperation: WebCDLSyncOperation? = nil,
        lastAttemptedAt: Date? = nil,
        lastErrorReason: String? = nil,
        conflictState: ConflictState = .none
    ) {
        self.stableId = stableId
        self.dirtySince = dirtySince
        self.lastKnownLocalUpdatedAt = lastKnownLocalUpdatedAt
        self.lastKnownServerSyncVersion = lastKnownServerSyncVersion
        self.pendingOperation = pendingOperation
        self.lastAttemptedAt = lastAttemptedAt
        self.lastErrorReason = lastErrorReason
        self.conflictState = conflictState
    }
}

struct WebCDLSyncChangeLedgerPlan: Equatable {
    var changes: [WebCDLSyncPushChange]
    var localCasesScanned: Int
    var unchangedLocalCasesNotSent: Int
    var projectionFingerprintsByStableId: [String: String]
    var localOnlyFingerprintsByStableId: [String: String]
    var changeLedger: [String: WebCDLSyncChangeLedgerEntry]
}

enum WebCDLSyncChangeLedger {
    static func preparePushChanges(
        localCases: [CDLCaseLog],
        state: WebCDLSyncState,
        sourceDeviceId: String?,
        clientId: String,
        localCasesAreCompleteSnapshot: Bool,
        maxChanges: Int,
        now: () -> Date,
        isSyncable: (CDLCaseLog) -> Bool
    ) -> WebCDLSyncChangeLedgerPlan {
        var ledger = state.changeLedger
        var changes: [WebCDLSyncPushChange] = []
        var projectionFingerprints: [String: String] = [:]
        var localOnlyFingerprints: [String: String] = [:]
        var unchangedNotSent = 0
        var localCasesByStableId: [String: CDLCaseLog] = [:]

        for row in localCases {
            let stableId = key(for: row.id)
            localCasesByStableId[stableId] = row
            var entry = ledger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: row.id)
            entry.lastKnownLocalUpdatedAt = row.updatedAt
            entry.lastKnownServerSyncVersion = state.perCaseServerSyncVersion[stableId]

            guard isSyncable(row) else {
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
                ledger[stableId] = entry
                continue
            }

            entry.dirtySince = entry.dirtySince ?? row.updatedAt
            entry.pendingOperation = .upsert
            entry.lastErrorReason = nil
            entry.conflictState = .none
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
            for (stableId, baseSyncVersion) in state.perCaseServerSyncVersion.sorted(by: { $0.key < $1.key }) {
                guard !localStableIds.contains(stableId),
                      let uuid = UUID(uuidString: stableId) else {
                    continue
                }
                var entry = ledger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: uuid)
                if entry.conflictState == .conflicted || entry.conflictState == .rejected {
                    ledger[stableId] = entry
                    continue
                }
                entry.dirtySince = entry.dirtySince ?? now()
                entry.lastKnownLocalUpdatedAt = nil
                entry.lastKnownServerSyncVersion = baseSyncVersion
                entry.pendingOperation = .archive
                entry.lastErrorReason = nil
                entry.conflictState = .none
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
        state.changeLedger[stableId] = entry
    }

    static func markRejected(_ rejected: WebCDLSyncRejectedChange, in state: inout WebCDLSyncState, at attemptedAt: Date) {
        guard let rejectedStableId = rejected.stableId else { return }
        let stableId = key(for: rejectedStableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: rejectedStableId)
        entry.dirtySince = entry.dirtySince ?? attemptedAt
        entry.pendingOperation = rejected.operation.flatMap(WebCDLSyncOperation.init(rawValue:))
            ?? entry.pendingOperation
        entry.lastAttemptedAt = attemptedAt
        entry.lastErrorReason = rejected.error
        entry.conflictState = .rejected
        state.changeLedger[stableId] = entry
    }

    static func markPulledCaseClean(
        _ change: WebCDLSyncPulledCaseChange,
        localRow _: CDLCaseLog,
        in state: inout WebCDLSyncState
    ) {
        let stableId = key(for: change.stableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: change.stableId)
        entry.dirtySince = nil
        entry.lastKnownLocalUpdatedAt = change.caseRecord.sync.updatedAt
        entry.lastKnownServerSyncVersion = change.serverSyncVersion
        entry.pendingOperation = nil
        entry.lastErrorReason = nil
        entry.conflictState = .none
        state.changeLedger[stableId] = entry
    }

    static func markPulledTombstoneClean(_ change: WebCDLSyncPulledTombstoneChange, in state: inout WebCDLSyncState) {
        state.changeLedger.removeValue(forKey: key(for: change.stableId))
    }

    static func markPulledConflict(_ conflict: WebCDLSyncApplyConflict, in state: inout WebCDLSyncState) {
        let stableId = key(for: conflict.stableId)
        var entry = state.changeLedger[stableId] ?? WebCDLSyncChangeLedgerEntry(stableId: conflict.stableId)
        entry.lastKnownServerSyncVersion = conflict.serverSyncVersion
        entry.pendingOperation = conflict.operation
        entry.lastErrorReason = conflict.reason
        entry.conflictState = .conflicted
        state.changeLedger[stableId] = entry
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }
}
