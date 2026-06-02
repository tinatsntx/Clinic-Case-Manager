import Foundation
import SwiftData

enum WebCDLSyncConflictResolutionChoice: String, Equatable {
    case useIPhoneVersion
    case useWebVersion
    case leaveUnresolved

    var actionTitle: String {
        switch self {
        case .useIPhoneVersion:
            return "Use iPhone Version"
        case .useWebVersion:
            return "Use Web Version"
        case .leaveUnresolved:
            return "Leave Unresolved"
        }
    }

    var confirmationMessage: String? {
        switch self {
        case .useIPhoneVersion:
            return "Use iPhone Version will update the web case with your iPhone copy."
        case .useWebVersion:
            return "Use Web Version will update the iPhone case with the web copy."
        case .leaveUnresolved:
            return nil
        }
    }
}

struct WebCDLSyncConflictReviewItem: Identifiable, Equatable {
    var stableId: UUID
    var caseDisplayLabel: String
    var reason: String
    var fieldNamesChanged: [String]
    var serverSyncVersion: Int?
    var localKnownSyncVersion: Int?
    var detectedAt: Date?
    var availableActions: [WebCDLSyncConflictResolutionChoice]

    var id: String {
        stableId.uuidString.lowercased()
    }
}

struct WebCDLSyncConflictResolutionResult: Equatable {
    enum Outcome: Equatable {
        case resolvedUsingIPhone
        case resolvedUsingWeb
        case leftUnresolved
        case needsFreshPull
        case missingConflict
        case missingLocalCase
        case missingServerVersion
        case rejected(String)
        case newConflict(String)
    }

    var outcome: Outcome
    var message: String
    var pendingItemsRemaining: Int
    var accepted: Int
    var conflicts: Int
    var rejected: Int
}

@MainActor
struct WebCDLSyncConflictResolutionService {
    private let clientId: String
    private let sourceDeviceId: String?
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date

    init(
        clientId: String,
        sourceDeviceId: String? = nil,
        client: WebCDLSyncClienting,
        stateStore: WebCDLSyncStateStore,
        now: @escaping () -> Date = Date.init
    ) {
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.client = client
        self.stateStore = stateStore
        self.now = now
    }

    static func reviewItems(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore
    ) throws -> [WebCDLSyncConflictReviewItem] {
        let state = stateStore.load()
        return try reviewItems(in: context, state: state)
    }

    static func reviewItems(
        in context: ModelContext,
        state: WebCDLSyncState
    ) throws -> [WebCDLSyncConflictReviewItem] {
        let localRows = try localRowsByStableId(in: context)
        return state.pendingItems.compactMap { pending in
            guard let stableId = pending.stableId else { return nil }
            let key = key(for: stableId)
            let entry = state.changeLedger[key]
            let row = localRows[key]
            return WebCDLSyncConflictReviewItem(
                stableId: stableId,
                caseDisplayLabel: displayLabel(for: row, stableId: stableId),
                reason: friendlyReason(pending.reason),
                fieldNamesChanged: friendlyFieldNames(pending.fieldNamesChanged),
                serverSyncVersion: pending.serverSyncVersion,
                localKnownSyncVersion: pending.localBaseSyncVersion ?? state.perCaseServerSyncVersion[key],
                detectedAt: entry?.lastAttemptedAt ?? state.lastSyncSummary?.completedAt,
                availableActions: [.useIPhoneVersion, .useWebVersion, .leaveUnresolved]
            )
        }
        .sorted {
            if $0.caseDisplayLabel == $1.caseDisplayLabel {
                return $0.stableId.uuidString < $1.stableId.uuidString
            }
            return $0.caseDisplayLabel < $1.caseDisplayLabel
        }
    }

    func resolve(
        _ choice: WebCDLSyncConflictResolutionChoice,
        stableId: UUID,
        in context: ModelContext
    ) async throws -> WebCDLSyncConflictResolutionResult {
        switch choice {
        case .leaveUnresolved:
            let state = stateStore.load()
            guard state.pendingItems.contains(where: { $0.stableId == stableId }) else {
                return missingConflictResult(state: state)
            }
            return WebCDLSyncConflictResolutionResult(
                outcome: .leftUnresolved,
                message: "Conflict left unresolved. Sync will keep this item pending review.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 0,
                conflicts: 0,
                rejected: 0
            )
        case .useIPhoneVersion:
            return try await useIPhoneVersion(stableId: stableId, in: context)
        case .useWebVersion:
            return try await useWebVersion(stableId: stableId, in: context)
        }
    }

    private func useIPhoneVersion(
        stableId: UUID,
        in context: ModelContext
    ) async throws -> WebCDLSyncConflictResolutionResult {
        var state = stateStore.load()
        guard let pending = state.pendingItems.first(where: { $0.stableId == stableId }) else {
            return missingConflictResult(state: state)
        }
        let key = Self.key(for: stableId)
        let baseSyncVersion = pending.serverSyncVersion ??
            state.changeLedger[key]?.lastKnownServerSyncVersion ??
            state.perCaseServerSyncVersion[key]
        guard let baseSyncVersion else {
            return WebCDLSyncConflictResolutionResult(
                outcome: .missingServerVersion,
                message: "The latest web sync version is not available yet. Refresh from web and try again.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 0,
                conflicts: 0,
                rejected: 0
            )
        }

        let localRows = try Self.localRowsByStableId(in: context)
        let change: WebCDLSyncPushChange
        if let row = localRows[key] {
            let caseRecord = WebCDLCaseSyncEnvelope(
                row: row,
                sourceDeviceId: sourceDeviceId ?? clientId,
                syncVersion: baseSyncVersion,
                baseSyncVersion: baseSyncVersion,
                lastSyncedAt: state.perCaseLastSyncedAt[key] ?? state.lastSuccessfulSyncAt
            )
            change = WebCDLSyncPushChange(
                stableId: stableId,
                baseSyncVersion: baseSyncVersion,
                clientUpdatedAt: row.updatedAt,
                operation: .upsert,
                caseRecord: caseRecord
            )
        } else if pending.operation == .archive {
            change = WebCDLSyncPushChange(
                stableId: stableId,
                baseSyncVersion: baseSyncVersion,
                clientUpdatedAt: state.perCaseLastSyncedAt[key] ?? state.lastSuccessfulSyncAt ?? now(),
                operation: .archive,
                caseRecord: nil
            )
        } else {
            return WebCDLSyncConflictResolutionResult(
                outcome: .missingLocalCase,
                message: "The iPhone case is no longer available. Refresh from web before resolving this conflict.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 0,
                conflicts: 0,
                rejected: 0
            )
        }

        let attemptedAt = now()
        WebCDLSyncChangeLedger.markAttempted([change], in: &state, at: attemptedAt)
        let response = try await client.push(WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: state.lastPullCursor,
            changes: [change]
        ))

        if let conflict = response.conflicts.first(where: { $0.stableId == stableId }) {
            WebCDLSyncChangeLedger.markConflict(conflict, in: &state, at: attemptedAt)
            state.pendingItems = replacePendingItem(for: stableId, with: .pushConflict(conflict), in: state.pendingItems)
            state.lastSyncSummary = makeResolutionSummary(
                state: state,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 0
            )
            try stateStore.save(state)
            return WebCDLSyncConflictResolutionResult(
                outcome: .newConflict(conflict.reason),
                message: "The web case changed again. Review the latest conflict before resolving.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count
            )
        }

        if let rejected = response.rejected.first(where: { $0.stableId == stableId }) {
            WebCDLSyncChangeLedger.markRejected(rejected, in: &state, at: attemptedAt)
            state.pendingItems = replacePendingItem(for: stableId, with: .rejectedPush(rejected), in: state.pendingItems)
            state.lastSyncSummary = makeResolutionSummary(
                state: state,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 0
            )
            try stateStore.save(state)
            return WebCDLSyncConflictResolutionResult(
                outcome: .rejected(rejected.error),
                message: "The web backend rejected the iPhone version. The conflict is still pending review.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count
            )
        }

        guard let accepted = response.accepted.first(where: { $0.stableId == stableId }) else {
            let rejected = WebCDLSyncRejectedChange(
                stableId: stableId,
                operation: change.operation.rawValue,
                error: "backend_response_missing_resolution"
            )
            WebCDLSyncChangeLedger.markRejected(rejected, in: &state, at: attemptedAt)
            state.pendingItems = replacePendingItem(for: stableId, with: .rejectedPush(rejected), in: state.pendingItems)
            try stateStore.save(state)
            return WebCDLSyncConflictResolutionResult(
                outcome: .rejected(rejected.error),
                message: "The web backend did not confirm the selected resolution. The conflict is still pending review.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count + 1
            )
        }

        markAcceptedIPhoneResolution(accepted, change: change, localRows: localRows, state: &state, at: attemptedAt)
        state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
        advanceCursorIfSafe(to: response.nextCursor, state: &state)
        state.lastSyncSummary = makeResolutionSummary(
            state: state,
            accepted: response.accepted.count,
            conflicts: response.conflicts.count,
            rejected: response.rejected.count,
            resolvedUsingIPhone: 1,
            resolvedUsingWeb: 0
        )
        try stateStore.save(state)
        return WebCDLSyncConflictResolutionResult(
            outcome: .resolvedUsingIPhone,
            message: "Conflict resolved. Sync again to verify both sides match.",
            pendingItemsRemaining: state.pendingItems.count,
            accepted: response.accepted.count,
            conflicts: response.conflicts.count,
            rejected: response.rejected.count
        )
    }

    private func useWebVersion(
        stableId: UUID,
        in context: ModelContext
    ) async throws -> WebCDLSyncConflictResolutionResult {
        var state = stateStore.load()
        guard state.pendingItems.contains(where: { $0.stableId == stableId }) else {
            return missingConflictResult(state: state)
        }
        let response = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        let key = Self.key(for: stableId)
        let localRows = try Self.localRowsByStableId(in: context)

        if let serverCase = response.cases.last(where: { $0.sync.stableId == stableId }) {
            let change = WebCDLSyncPulledCaseChange(
                stableId: stableId,
                serverSyncVersion: serverCase.sync.syncVersion,
                caseRecord: serverCase
            )
            try WebCDLSyncLocalCaseMapper.validateStableIds(change)
            var rowsByStableId = localRows
            let existing = rowsByStableId[key]
            if existing == nil {
                let row = try WebCDLSyncLocalCaseMapper.makeLocalCase(from: change)
                rowsByStableId[key] = row
                context.insert(row)
            } else if let existing {
                try WebCDLSyncLocalCaseMapper.apply(change, to: existing)
            }
            guard let resolvedRow = rowsByStableId[key] else {
                throw WebCDLSyncLocalCaseMapperError.stableIdMismatch
            }
            markWebCaseResolved(change, localRow: resolvedRow, state: &state)
            state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
            advanceCursorIfSafe(to: response.hasMore ? nil : response.nextCursor, state: &state)
            state.lastSyncSummary = makeResolutionSummary(
                state: state,
                accepted: 1,
                conflicts: 0,
                rejected: 0,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 1,
                pulledCases: 1
            )
            try persist(context: context, state: state)
            return WebCDLSyncConflictResolutionResult(
                outcome: .resolvedUsingWeb,
                message: "Conflict resolved. Sync again to verify both sides match.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 1,
                conflicts: 0,
                rejected: 0
            )
        }

        if response.tombstones.contains(where: { $0.stableId == stableId }) {
            if let existing = localRows[key] {
                context.delete(existing)
            }
            removeSidecar(for: stableId, state: &state)
            state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
            advanceCursorIfSafe(to: response.hasMore ? nil : response.nextCursor, state: &state)
            state.lastSyncSummary = makeResolutionSummary(
                state: state,
                accepted: 1,
                conflicts: 0,
                rejected: 0,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 1,
                pulledTombstones: 1
            )
            try persist(context: context, state: state)
            return WebCDLSyncConflictResolutionResult(
                outcome: .resolvedUsingWeb,
                message: "Conflict resolved. Sync again to verify both sides match.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 1,
                conflicts: 0,
                rejected: 0
            )
        }

        return WebCDLSyncConflictResolutionResult(
            outcome: .needsFreshPull,
            message: "The latest web copy was not available yet. Refresh from web and try again.",
            pendingItemsRemaining: state.pendingItems.count,
            accepted: 0,
            conflicts: 0,
            rejected: 0
        )
    }

    private func markAcceptedIPhoneResolution(
        _ accepted: WebCDLSyncAcceptedChange,
        change: WebCDLSyncPushChange,
        localRows: [String: CDLCaseLog],
        state: inout WebCDLSyncState,
        at attemptedAt: Date
    ) {
        let stableId = Self.key(for: accepted.stableId)
        if accepted.tombstone != nil, accepted.caseRecord == nil {
            removeSidecar(for: accepted.stableId, state: &state)
            WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
            return
        }
        state.perCaseServerSyncVersion[stableId] = accepted.syncVersion
        if let updatedAt = accepted.caseRecord?.sync.updatedAt ?? localRows[stableId]?.updatedAt {
            state.perCaseLastSyncedAt[stableId] = updatedAt
        }
        if let record = change.caseRecord?.record {
            state.perCaseProjectionFingerprint[stableId] = WebCDLSyncProjection.fingerprint(for: record)
        }
        if let row = localRows[stableId] {
            state.perCaseLocalOnlyFingerprint[stableId] = WebCDLSyncLocalOnlyProjection.fingerprint(for: row)
        }
        WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
    }

    private func markWebCaseResolved(
        _ change: WebCDLSyncPulledCaseChange,
        localRow: CDLCaseLog,
        state: inout WebCDLSyncState
    ) {
        let stableId = Self.key(for: change.stableId)
        state.perCaseServerSyncVersion[stableId] = change.serverSyncVersion
        state.perCaseLastSyncedAt[stableId] = change.caseRecord.sync.updatedAt
        state.perCaseProjectionFingerprint[stableId] = WebCDLSyncProjection.fingerprint(for: change.caseRecord.record)
        state.perCaseLocalOnlyFingerprint[stableId] = WebCDLSyncLocalOnlyProjection.fingerprint(for: localRow)
        WebCDLSyncChangeLedger.markPulledCaseClean(change, localRow: localRow, in: &state)
    }

    private func removeSidecar(for stableId: UUID, state: inout WebCDLSyncState) {
        let key = Self.key(for: stableId)
        state.perCaseServerSyncVersion.removeValue(forKey: key)
        state.perCaseLastSyncedAt.removeValue(forKey: key)
        state.perCaseProjectionFingerprint.removeValue(forKey: key)
        state.perCaseLocalOnlyFingerprint.removeValue(forKey: key)
        state.changeLedger.removeValue(forKey: key)
    }

    private func persist(context: ModelContext, state: WebCDLSyncState) throws {
        _ = try WebCDLSyncCoding.makeEncoder().encode(state)
        do {
            try context.save()
            try stateStore.save(state)
        } catch {
            context.rollback()
            throw error
        }
    }

    private func makeResolutionSummary(
        state: WebCDLSyncState,
        accepted: Int,
        conflicts: Int,
        rejected: Int,
        resolvedUsingIPhone: Int,
        resolvedUsingWeb: Int,
        pulledCases: Int = 0,
        pulledTombstones: Int = 0
    ) -> WebCDLSyncSummary {
        WebCDLSyncSummary(
            status: .synced,
            pulledCases: pulledCases,
            pulledTombstones: pulledTombstones,
            pulledChangesPendingApply: state.pendingItems.count,
            localCasesScanned: 0,
            preparedLocalChanges: 0,
            unchangedLocalCasesNotSent: 0,
            accepted: accepted,
            conflicts: conflicts,
            rejected: rejected,
            pendingSummary: .empty,
            conflictsResolved: resolvedUsingIPhone + resolvedUsingWeb,
            resolvedUsingIPhone: resolvedUsingIPhone,
            resolvedUsingWeb: resolvedUsingWeb,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )
    }

    private func advanceCursorIfSafe(to nextCursor: String?, state: inout WebCDLSyncState) {
        guard state.pendingItems.isEmpty, let nextCursor else { return }
        state.lastPullCursor = nextCursor
    }

    private func missingConflictResult(state: WebCDLSyncState) -> WebCDLSyncConflictResolutionResult {
        WebCDLSyncConflictResolutionResult(
            outcome: .missingConflict,
            message: "This conflict is no longer pending review.",
            pendingItemsRemaining: state.pendingItems.count,
            accepted: 0,
            conflicts: 0,
            rejected: 0
        )
    }

    private func removingPendingItem(
        for stableId: UUID,
        from pendingItems: [WebCDLSyncPendingItem]
    ) -> [WebCDLSyncPendingItem] {
        pendingItems.filter { $0.stableId != stableId }
    }

    private func replacePendingItem(
        for stableId: UUID,
        with item: WebCDLSyncPendingItem,
        in pendingItems: [WebCDLSyncPendingItem]
    ) -> [WebCDLSyncPendingItem] {
        removingPendingItem(for: stableId, from: pendingItems) + [item]
    }

    private static func localRowsByStableId(in context: ModelContext) throws -> [String: CDLCaseLog] {
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        var rowsByStableId: [String: CDLCaseLog] = [:]
        for row in rows where rowsByStableId[key(for: row.id)] == nil {
            rowsByStableId[key(for: row.id)] = row
        }
        return rowsByStableId
    }

    private static func displayLabel(for row: CDLCaseLog?, stableId: UUID) -> String {
        guard let row else {
            return "Case \(stableId.uuidString.prefix(8))"
        }
        let patientId = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
        let caseType = row.caseType.trimmingCharacters(in: .whitespacesAndNewlines)
        if !patientId.isEmpty && !caseType.isEmpty {
            return "\(patientId) - \(caseType)"
        }
        if !patientId.isEmpty {
            return patientId
        }
        return "Case \(stableId.uuidString.prefix(8))"
    }

    private static func friendlyReason(_ reason: String) -> String {
        switch reason {
        case "local_changes_pending", "local_changes_pending_before_apply":
            return "Web and iPhone both changed this case"
        case "local_record_not_tracked":
            return "Web case matched an untracked iPhone case"
        case "local_record_missing_before_apply", "local_record_missing_after_previous_sync":
            return "Web update could not find its iPhone case"
        case "server_archive_waiting_for_local_review":
            return "Web archived this case while this iPhone has local data"
        case "server_archived_untracked_local_record":
            return "Web archive matched an untracked iPhone case"
        case "server_change_after_push":
            return "Web changed this case after the iPhone pushed changes"
        case "server_archive_after_push":
            return "Web archived this case after the iPhone pushed changes"
        default:
            return reason.replacingOccurrences(of: "_", with: " ")
        }
    }

    private static func friendlyFieldNames(_ fields: [String]) -> [String] {
        Array(Set(fields.map(friendlyFieldName))).sorted()
    }

    private static func friendlyFieldName(_ field: String) -> String {
        switch field {
        case "caseDate":
            return "case date"
        case "providerName":
            return "provider"
        case "patientIdentifier":
            return "patient identifier"
        case "caseType":
            return "case type"
        case "labName":
            return "lab"
        case "doctorCaseId":
            return "doctor case ID"
        case "digitalCase":
            return "digital case flag"
        case "deliveryMode":
            return "delivery mode"
        case "shipDate":
            return "ship date"
        case "estimatedArrivalAtCdl":
            return "estimated arrival at CDL"
        case "requestedReturnDate":
            return "requested return date"
        case "nextWalkoverDate":
            return "next walkover date"
        case "sentToCdlAt":
            return "sent to CDL date"
        case "receivedFromCdlAt":
            return "received date"
        case "completedAt":
            return "completed date"
        case "needsReview":
            return "review flag"
        default:
            return field.replacingOccurrences(of: "_", with: " ")
        }
    }

    private static func key(for stableId: UUID) -> String {
        stableId.uuidString.lowercased()
    }
}
