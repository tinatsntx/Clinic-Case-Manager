import Foundation

struct WebCDLSyncApplyPlan: Equatable {
    var inserts: [WebCDLSyncPulledCaseChange] = []
    var updates: [WebCDLSyncPulledCaseChange] = []
    var archives: [WebCDLSyncPulledTombstoneChange] = []
    var noops: [WebCDLSyncApplyNoop] = []
    var conflicts: [WebCDLSyncApplyConflict] = []

    var pendingApplyCount: Int {
        inserts.count + updates.count + archives.count + conflicts.count
    }

    var pendingItems: [WebCDLSyncPendingItem] {
        inserts.map { WebCDLSyncPendingItem.pulledCase($0, reason: "server_insert_waiting_to_apply") } +
            updates.map { WebCDLSyncPendingItem.pulledCase($0, reason: "server_update_waiting_to_apply") } +
            archives.map { WebCDLSyncPendingItem.pulledTombstone($0, reason: "server_archive_waiting_to_apply") } +
            conflicts.map(WebCDLSyncPendingItem.applyConflict)
    }

    var hasConflicts: Bool {
        !conflicts.isEmpty
    }
}

struct WebCDLSyncPulledCaseChange: Equatable {
    var stableId: UUID
    var serverSyncVersion: Int
    var caseRecord: WebCDLCaseSyncEnvelope
}

struct WebCDLSyncPulledTombstoneChange: Equatable {
    var stableId: UUID
    var serverSyncVersion: Int
    var tombstone: WebCDLSyncTombstone
}

struct WebCDLSyncApplyConflict: Equatable {
    var stableId: UUID
    var operation: WebCDLSyncOperation
    var reason: String
    var serverSyncVersion: Int
    var localBaseSyncVersion: Int?
    var fieldNamesChanged: [String] = []
}

struct WebCDLSyncApplyNoop: Equatable {
    var stableId: UUID
    var operation: WebCDLSyncOperation
    var reason: String
    var serverSyncVersion: Int
}

struct WebCDLSyncApplyPlanner {
    func plan(
        pullResponse: WebCDLSyncPullResponse,
        localCases: [CDLCaseLog],
        state: WebCDLSyncState
    ) -> WebCDLSyncApplyPlan {
        var localByStableId: [String: CDLCaseLog] = [:]
        for row in localCases {
            let key = row.id.uuidString.lowercased()
            if localByStableId[key] == nil {
                localByStableId[key] = row
            }
        }
        var plan = WebCDLSyncApplyPlan()

        for caseRecord in pullResponse.cases {
            planCaseChange(caseRecord, localByStableId: localByStableId, state: state, plan: &plan)
        }

        for tombstone in pullResponse.tombstones {
            planTombstoneChange(tombstone, localByStableId: localByStableId, state: state, plan: &plan)
        }

        return plan
    }

    private func planCaseChange(
        _ caseRecord: WebCDLCaseSyncEnvelope,
        localByStableId: [String: CDLCaseLog],
        state: WebCDLSyncState,
        plan: inout WebCDLSyncApplyPlan
    ) {
        let stableId = caseRecord.sync.stableId
        let key = stableId.uuidString.lowercased()
        let serverSyncVersion = caseRecord.sync.syncVersion
        let localBaseSyncVersion = state.perCaseServerSyncVersion[key]
        if state.rebaselinePending || state.rebaselineReviewStableIds.contains(stableId) {
            let matchesBaseline = serverSyncVersion == localBaseSyncVersion &&
                WebCDLSyncProjection.fingerprint(for: caseRecord.record) == state.perCaseProjectionFingerprint[key]
            if !matchesBaseline, let reason = rebaselineReviewReason(
                key: key, serverSyncVersion: serverSyncVersion, state: state
            ) {
                plan.conflicts.append(WebCDLSyncApplyConflict(
                    stableId: stableId,
                    operation: .upsert,
                    reason: reason,
                    serverSyncVersion: serverSyncVersion,
                    localBaseSyncVersion: localBaseSyncVersion
                ))
                return
            }
        }

        if localByStableId[key] == nil, state.pendingArchiveRestores.contains(stableId) {
            plan.inserts.append(WebCDLSyncPulledCaseChange(
                stableId: stableId,
                serverSyncVersion: serverSyncVersion,
                caseRecord: caseRecord
            ))
            return
        }

        if let localBaseSyncVersion, serverSyncVersion <= localBaseSyncVersion {
            plan.noops.append(WebCDLSyncApplyNoop(
                stableId: stableId,
                operation: .upsert,
                reason: "server_change_already_seen",
                serverSyncVersion: serverSyncVersion
            ))
            return
        }

        guard let localRow = localByStableId[key] else {
            if localBaseSyncVersion == nil {
                plan.inserts.append(WebCDLSyncPulledCaseChange(
                    stableId: stableId,
                    serverSyncVersion: serverSyncVersion,
                    caseRecord: caseRecord
                ))
            } else {
                plan.conflicts.append(WebCDLSyncApplyConflict(
                    stableId: stableId,
                    operation: .upsert,
                    reason: "local_record_missing_after_previous_sync",
                    serverSyncVersion: serverSyncVersion,
                    localBaseSyncVersion: localBaseSyncVersion
                ))
            }
            return
        }

        guard let localBaseSyncVersion else {
            plan.conflicts.append(WebCDLSyncApplyConflict(
                stableId: stableId,
                operation: .upsert,
                reason: "local_record_not_tracked",
                serverSyncVersion: serverSyncVersion,
                localBaseSyncVersion: nil,
                fieldNamesChanged: changedFieldNames(localRow: localRow, serverRecord: caseRecord.record)
            ))
            return
        }

        if hasLocalChanges(localRow, key: key, state: state) {
            plan.conflicts.append(WebCDLSyncApplyConflict(
                stableId: stableId,
                operation: .upsert,
                reason: "local_changes_pending",
                serverSyncVersion: serverSyncVersion,
                localBaseSyncVersion: localBaseSyncVersion,
                fieldNamesChanged: changedFieldNames(localRow: localRow, serverRecord: caseRecord.record)
            ))
            return
        }

        plan.updates.append(WebCDLSyncPulledCaseChange(
            stableId: stableId,
            serverSyncVersion: serverSyncVersion,
            caseRecord: caseRecord
        ))
    }

    private func planTombstoneChange(
        _ tombstone: WebCDLSyncTombstone,
        localByStableId: [String: CDLCaseLog],
        state: WebCDLSyncState,
        plan: inout WebCDLSyncApplyPlan
    ) {
        let stableId = tombstone.stableId
        let key = stableId.uuidString.lowercased()
        let serverSyncVersion = tombstone.syncVersion
        let localBaseSyncVersion = state.perCaseServerSyncVersion[key]

        if state.rebaselinePending || state.rebaselineReviewStableIds.contains(stableId),
           let reason = rebaselineReviewReason(
            key: key, serverSyncVersion: serverSyncVersion, state: state
        ) {
            plan.conflicts.append(WebCDLSyncApplyConflict(
                stableId: stableId,
                operation: .archive,
                reason: reason,
                serverSyncVersion: serverSyncVersion,
                localBaseSyncVersion: localBaseSyncVersion
            ))
            return
        }

        if let localBaseSyncVersion, serverSyncVersion <= localBaseSyncVersion {
            plan.noops.append(WebCDLSyncApplyNoop(
                stableId: stableId,
                operation: .archive,
                reason: "server_tombstone_already_seen",
                serverSyncVersion: serverSyncVersion
            ))
            return
        }

        guard let localRow = localByStableId[key] else {
            if localBaseSyncVersion != nil {
                plan.archives.append(WebCDLSyncPulledTombstoneChange(
                    stableId: stableId,
                    serverSyncVersion: serverSyncVersion,
                    tombstone: tombstone
                ))
                return
            }
            plan.noops.append(WebCDLSyncApplyNoop(
                stableId: stableId,
                operation: .archive,
                reason: "local_record_already_absent",
                serverSyncVersion: serverSyncVersion
            ))
            return
        }

        guard let localBaseSyncVersion else {
            plan.conflicts.append(WebCDLSyncApplyConflict(
                stableId: stableId,
                operation: .archive,
                reason: "server_archived_untracked_local_record",
                serverSyncVersion: serverSyncVersion,
                localBaseSyncVersion: nil
            ))
            return
        }

        if hasLocalChanges(localRow, key: key, state: state) {
            plan.conflicts.append(WebCDLSyncApplyConflict(
                stableId: stableId,
                operation: .archive,
                reason: "local_changes_pending",
                serverSyncVersion: serverSyncVersion,
                localBaseSyncVersion: localBaseSyncVersion
            ))
            return
        }

        plan.archives.append(WebCDLSyncPulledTombstoneChange(
            stableId: stableId,
            serverSyncVersion: serverSyncVersion,
            tombstone: tombstone
        ))
    }

    private func rebaselineReviewReason(
        key: String,
        serverSyncVersion: Int,
        state: WebCDLSyncState
    ) -> String? {
        if state.changeLedger[key]?.pendingOperation != nil ||
            state.pendingItems.contains(where: { $0.stableId?.uuidString.lowercased() == key }) {
            return "local_changes_pending"
        }
        // Restored versions need IP-09 reconciliation. They cannot be treated as already seen.
        if let version = state.perCaseServerSyncVersion[key], serverSyncVersion <= version {
            return "rebaseline_version_needs_review"
        }
        return nil
    }

    private func hasLocalChanges(_ row: CDLCaseLog, key: String, state: WebCDLSyncState) -> Bool {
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

    private func changedFieldNames(
        localRow: CDLCaseLog,
        serverRecord: WebCDLCaseSyncEnvelope.Record
    ) -> [String] {
        let localRecord = WebCDLCaseSyncEnvelope.Record(row: localRow)
        var fields: [String] = []
        appendChangedField(&fields, "caseDate", localRecord.caseDate, serverRecord.caseDate)
        appendChangedField(&fields, "direction", localRecord.direction, serverRecord.direction)
        appendChangedField(&fields, "status", localRecord.status, serverRecord.status)
        appendChangedField(&fields, "providerName", localRecord.providerName, serverRecord.providerName)
        appendChangedField(&fields, "patientIdentifier", localRecord.patientIdentifier, serverRecord.patientIdentifier)
        appendChangedField(&fields, "caseType", localRecord.caseType, serverRecord.caseType)
        appendChangedField(&fields, "priority", localRecord.priority, serverRecord.priority)
        appendChangedField(&fields, "labName", localRecord.labName, serverRecord.labName)
        appendChangedField(&fields, "doctorCaseId", localRecord.doctorCaseId, serverRecord.doctorCaseId)
        appendChangedField(&fields, "product", localRecord.product, serverRecord.product)
        appendChangedField(&fields, "tooth", localRecord.tooth, serverRecord.tooth)
        appendChangedField(&fields, "shade", localRecord.shade, serverRecord.shade)
        appendChangedField(&fields, "requestedReturnDate", localRecord.requestedReturnDate, serverRecord.requestedReturnDate)
        appendChangedField(&fields, "sentToCdlAt", localRecord.sentToCdlAt, serverRecord.sentToCdlAt)
        appendChangedField(&fields, "receivedFromCdlAt", localRecord.receivedFromCdlAt, serverRecord.receivedFromCdlAt)
        appendChangedField(&fields, "completedAt", localRecord.completedAt, serverRecord.completedAt)
        appendChangedField(&fields, "cdlLastStatusRequestSentAt", localRecord.cdlLastStatusRequestSentAt, serverRecord.cdlLastStatusRequestSentAt)
        appendChangedField(&fields, "cdlFollowUpResponseSummary", localRecord.cdlFollowUpResponseSummary, serverRecord.cdlFollowUpResponseSummary)
        appendChangedField(&fields, "cdlPromisedReturnDate", localRecord.cdlPromisedReturnDate, serverRecord.cdlPromisedReturnDate)
        appendChangedField(&fields, "cdlFollowUpAfterDate", localRecord.cdlFollowUpAfterDate, serverRecord.cdlFollowUpAfterDate)
        appendChangedField(&fields, "cdlFollowUpRecordedAt", localRecord.cdlFollowUpRecordedAt, serverRecord.cdlFollowUpRecordedAt)
        appendChangedField(&fields, "needsReview", localRecord.needsReview, serverRecord.needsReview)
        return fields.sorted()
    }

    private func appendChangedField<Value: Equatable>(
        _ fields: inout [String],
        _ fieldName: String,
        _ localValue: Value,
        _ serverValue: Value
    ) {
        if localValue != serverValue {
            fields.append(fieldName)
        }
    }
}
