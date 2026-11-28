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
    var rawReason: String
    var reason: String
    var fieldNamesChanged: [String]
    var serverSyncVersion: Int?
    var localKnownSyncVersion: Int?
    var detectedAt: Date?
    var availableActions: [WebCDLSyncConflictResolutionChoice]
    var isRestoredArchive = false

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
        case archivedOnWeb
        case rejected(String)
        case newConflict(String)
    }

    var outcome: Outcome
    var message: String
    var pendingItemsRemaining: Int
    var accepted: Int
    var conflicts: Int
    var rejected: Int
    var replayedFeed = false
}

struct WebCDLSyncAutomaticConflictResolutionResult: Equatable {
    var attempted: Int
    var resolvedUsingIPhone: Int
    var resolvedUsingWeb: Int
    var skipped: Int
    var pendingItemsRemaining: Int

    var resolved: Int {
        resolvedUsingIPhone + resolvedUsingWeb
    }
}

protocol WebCDLActiveCaseLookupClienting {
    func activeCaseExists(_ stableId: UUID) async throws -> Bool
}

extension WebCDLSyncClient: WebCDLActiveCaseLookupClienting {}

struct WebCDLSyncConflictAuthorizationError: LocalizedError {
    var errorDescription: String? {
        "Sync permissions or the signed-in account changed. The conflict is still pending review."
    }
}

@MainActor
struct WebCDLSyncConflictResolutionService {
    private static let automaticResolutionPullPageLimit = 5
    private static let automaticResolutionTargetedPullBatchSize = 100

    private let clientId: String
    private let sourceDeviceId: String?
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date
    private let canApplyConflictResolution: @MainActor () -> Bool

    init(
        clientId: String,
        sourceDeviceId: String? = nil,
        client: WebCDLSyncClienting,
        stateStore: WebCDLSyncStateStore,
        now: @escaping () -> Date = Date.init,
        canApplyConflictResolution: @escaping @MainActor () -> Bool = { false }
    ) {
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.client = client
        self.stateStore = stateStore
        self.now = now
        self.canApplyConflictResolution = canApplyConflictResolution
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
                rawReason: pending.reason,
                reason: friendlyReason(pending.reason),
                fieldNamesChanged: friendlyFieldNames(pending.fieldNamesChanged),
                serverSyncVersion: pending.serverSyncVersion,
                localKnownSyncVersion: pending.localBaseSyncVersion ?? state.perCaseServerSyncVersion[key],
                detectedAt: entry?.lastAttemptedAt ?? state.lastSyncSummary?.completedAt,
                availableActions: [.useIPhoneVersion, .useWebVersion, .leaveUnresolved],
                isRestoredArchive: pending.reason == "server_restored" && pending.operation == .archive
            )
        }
        .sorted {
            if $0.caseDisplayLabel == $1.caseDisplayLabel {
                return $0.stableId.uuidString < $1.stableId.uuidString
            }
            return $0.caseDisplayLabel < $1.caseDisplayLabel
        }
    }

    private var feed: WebCDLSyncFeed {
        WebCDLSyncFeed(client: client, stateStore: stateStore)
    }

    private func requireConflictResolutionPermission() throws {
        guard canApplyConflictResolution() else { throw WebCDLSyncConflictAuthorizationError() }
    }

    func resolve(
        _ choice: WebCDLSyncConflictResolutionChoice,
        stableId: UUID,
        in context: ModelContext,
        confirmedMissingCaseArchive: Bool = false
    ) async throws -> WebCDLSyncConflictResolutionResult {
        do {
            return try await resolveChoice(
                choice, stableId: stableId, in: context,
                confirmedMissingCaseArchive: confirmedMissingCaseArchive
            )
        } catch {
            if choice != .leaveUnresolved { try requireConflictResolutionPermission() }
            _ = try await WebCDLSyncPullApplyWorkflow(
                clientId: clientId, client: client, stateStore: stateStore, now: now
            ).recover(from: error, in: context)
            let pendingItems = stateStore.load().pendingItems
            let stillPending = pendingItems.contains { $0.stableId == stableId }
            return WebCDLSyncConflictResolutionResult(
                outcome: .needsFreshPull,
                message: stillPending
                    ? "Web sync started a full refresh. The selected change is still pending review."
                    : "Web sync refreshed after the selected change was cleared.",
                pendingItemsRemaining: pendingItems.count,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                replayedFeed: true
            )
        }
    }

    private func resolveChoice(
        _ choice: WebCDLSyncConflictResolutionChoice,
        stableId: UUID,
        in context: ModelContext,
        confirmedMissingCaseArchive: Bool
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
            try requireConflictResolutionPermission()
            return try await useIPhoneVersion(stableId: stableId, in: context)
        case .useWebVersion:
            try requireConflictResolutionPermission()
            return try await useWebVersion(
                stableId: stableId, in: context, confirmedMissingCaseArchive: confirmedMissingCaseArchive
            )
        }
    }

    func resolveAutomaticallyByLatestUpdate(
        in context: ModelContext
    ) async throws -> WebCDLSyncAutomaticConflictResolutionResult {
        let state = stateStore.load()
        let pendingItems = state.pendingItems.filter { item in
            guard let id = item.stableId else { return false }
            return !state.rebaselineReviewStableIds.contains(id)
        }
        guard !state.rebaselinePending, !pendingItems.isEmpty, canApplyConflictResolution() else {
            return WebCDLSyncAutomaticConflictResolutionResult(
                attempted: 0,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 0,
                skipped: state.pendingItems.count,
                pendingItemsRemaining: state.pendingItems.count
            )
        }

        let response = try await pullFreshConflictPages(for: pendingItems, state: state)
        let localRows = try Self.localRowsByStableId(in: context)
        let serverCases = Dictionary(
            response.cases.map { (Self.key(for: $0.sync.stableId), $0) },
            uniquingKeysWith: { _, latest in latest }
        )
        let tombstones = Dictionary(
            response.tombstones.map { (Self.key(for: $0.stableId), $0) },
            uniquingKeysWith: { _, latest in latest }
        )

        var attempted = 0
        var resolvedUsingIPhone = 0
        var resolvedUsingWeb = 0
        var skipped = 0

        for pending in pendingItems {
            guard canApplyConflictResolution(), let stableId = pending.stableId else {
                skipped += 1
                continue
            }
            let choice = Self.automaticResolutionChoice(
                for: pending,
                state: state,
                localRows: localRows,
                serverCases: serverCases,
                tombstones: tombstones,
                localSourceDeviceId: sourceDeviceId
            )
            guard let choice else {
                skipped += 1
                continue
            }

            attempted += 1
            let result: WebCDLSyncConflictResolutionResult
            do {
                switch choice {
                case .useIPhoneVersion:
                    result = try await useIPhoneVersion(stableId: stableId, in: context)
                case .useWebVersion:
                    result = try await applyWebVersion(
                        stableId: stableId,
                        in: context,
                        response: response
                    )
                case .leaveUnresolved:
                    skipped += 1
                    continue
                }
            } catch is WebCDLSyncConflictAuthorizationError {
                skipped += 1
                continue
            }

            switch result.outcome {
            case .resolvedUsingIPhone:
                resolvedUsingIPhone += 1
            case .resolvedUsingWeb:
                resolvedUsingWeb += 1
            default:
                skipped += 1
            }
        }

        return WebCDLSyncAutomaticConflictResolutionResult(
            attempted: attempted,
            resolvedUsingIPhone: resolvedUsingIPhone,
            resolvedUsingWeb: resolvedUsingWeb,
            skipped: skipped,
            pendingItemsRemaining: stateStore.load().pendingItems.count
        )
    }

    private func pullFreshConflictPages(
        for pendingItems: [WebCDLSyncPendingItem],
        state: WebCDLSyncState
    ) async throws -> WebCDLSyncPullResponse {
        // Tombstone-conflict items (operation == .archive) are never auto-resolved and
        // do not need a targeted pull; exclude them so they do not trigger an extra
        // network round-trip.
        let pendingKeys = Set(pendingItems.compactMap { pending -> String? in
            guard let stableId = pending.stableId,
                  pending.operation != .archive else { return nil }
            return Self.key(for: stableId)
        })
        var foundKeys = Set<String>()
        var allCases: [WebCDLCaseSyncEnvelope] = []
        var allTombstones: [WebCDLSyncTombstone] = []
        var cursor = state.lastPullCursor
        var pagesPulled = 0
        var latestResponse: WebCDLSyncPullResponse?

        repeat {
            let response = try await feed.pullForReview(WebCDLSyncPullRequest(
                clientId: clientId,
                sinceCursor: cursor,
                limit: nil
            ))
            pagesPulled += 1
            latestResponse = response
            allCases.append(contentsOf: response.cases)
            allTombstones.append(contentsOf: response.tombstones)
            foundKeys.formUnion(response.cases.map { Self.key(for: $0.sync.stableId) })
            foundKeys.formUnion(response.tombstones.map { Self.key(for: $0.stableId) })

            guard !pendingKeys.isSubset(of: foundKeys),
                  response.hasMore,
                  let nextCursor = response.nextCursor,
                  nextCursor != cursor,
                  pagesPulled < Self.automaticResolutionPullPageLimit else {
                break
            }
            cursor = nextCursor
        } while true

        if !pendingKeys.isSubset(of: foundKeys) {
            let missingStableIds = pendingItems.compactMap(\.stableId).filter { stableId in
                !foundKeys.contains(Self.key(for: stableId))
            }
            let targetedResponse = try await pullTargetedCases(
                missingStableIds,
                state: state,
                allCases: &allCases,
                allTombstones: &allTombstones,
                foundKeys: &foundKeys
            )
            latestResponse = targetedResponse ?? latestResponse
        }

        guard let latestResponse else {
            return WebCDLSyncPullResponse(
                serverTime: now(),
                nextCursor: state.lastPullCursor,
                hasMore: false,
                cases: [],
                tombstones: []
            )
        }

        return WebCDLSyncPullResponse(
            serverTime: latestResponse.serverTime,
            nextCursor: latestResponse.nextCursor,
            hasMore: latestResponse.hasMore,
            cases: allCases,
            tombstones: allTombstones
        )
    }

    private func pullTargetedCases(
        _ stableIds: [UUID],
        state: WebCDLSyncState,
        allCases: inout [WebCDLCaseSyncEnvelope],
        allTombstones: inout [WebCDLSyncTombstone],
        foundKeys: inout Set<String>
    ) async throws -> WebCDLSyncPullResponse? {
        guard !stableIds.isEmpty else { return nil }
        var latestResponse: WebCDLSyncPullResponse?
        var startIndex = 0
        while startIndex < stableIds.count {
            let endIndex = min(
                startIndex + Self.automaticResolutionTargetedPullBatchSize,
                stableIds.count
            )
            let batch = Array(stableIds[startIndex..<endIndex])
            let response = try await feed.pullForReview(WebCDLSyncPullRequest(
                clientId: clientId,
                sinceCursor: state.lastPullCursor,
                limit: nil,
                stableIds: batch
            ))
            latestResponse = response
            allCases.append(contentsOf: response.cases)
            allTombstones.append(contentsOf: response.tombstones)
            foundKeys.formUnion(response.cases.map { Self.key(for: $0.sync.stableId) })
            foundKeys.formUnion(response.tombstones.map { Self.key(for: $0.stableId) })
            startIndex = endIndex
        }
        return latestResponse
    }

    // A targeted pull can omit a case that is still behind the server's sync fence.
    // Keep its ID queued until the server supplies a record or tombstone.
    @discardableResult
    func restoreDeniedArchives(
        in context: ModelContext,
        requiresConflictResolutionPermission: Bool = false
    ) async throws -> Int {
        let snapshot = stateStore.load()
        let ids = snapshot.pendingArchiveRestores.sorted { $0.uuidString < $1.uuidString }
        guard !ids.isEmpty else { return 0 }
        var cases: [WebCDLCaseSyncEnvelope] = []
        var tombstones: [WebCDLSyncTombstone] = []
        var foundKeys: Set<String> = []
        do {
            _ = try await pullTargetedCases(
                ids,
                state: snapshot,
                allCases: &cases,
                allTombstones: &tombstones,
                foundKeys: &foundKeys
            )
        } catch WebCDLSyncError.cursorReset {
            throw WebCDLSyncError.cursorReset
        } catch WebCDLSyncFeedChange.rebaselineRequired {
            throw WebCDLSyncFeedChange.rebaselineRequired
        } catch {
            try Task.checkCancellation()
            // Keep the recovery queued and let the ordinary sync feed proceed.
            return 0
        }

        if requiresConflictResolutionPermission { try requireConflictResolutionPermission() }
        var state = stateStore.load()
        let localRows = try Self.localRowsByStableId(in: context)
        var rowsToInsert: [CDLCaseLog] = []
        for record in cases {
            let id = record.sync.stableId
            guard state.pendingArchiveRestores.remove(id) != nil else { continue }
            let change = WebCDLSyncPulledCaseChange(
                stableId: id,
                serverSyncVersion: record.sync.syncVersion,
                caseRecord: record
            )
            if let existing = localRows[Self.key(for: id)] {
                // A prior save or local action may have restored the row during the pull.
                // Preserve its edits and let normal sync compare them against the baseline.
                if WebCDLCaseSyncEnvelope.Record(row: existing) == record.record {
                    markWebCaseResolved(change, localRow: existing, state: &state)
                }
                continue
            }
            let row = try WebCDLSyncLocalCaseMapper.makeLocalCase(from: change)
            markWebCaseResolved(change, localRow: row, state: &state)
            rowsToInsert.append(row)
        }
        for tombstone in tombstones {
            let id = tombstone.stableId
            guard state.pendingArchiveRestores.remove(id) != nil else { continue }
            if localRows[Self.key(for: id)] == nil {
                removeSidecar(for: id, state: &state)
            }
        }

        guard !foundKeys.isEmpty else { return 0 }
        for row in rowsToInsert {
            context.insert(row)
        }
        try persist(context: context, state: state)
        return rowsToInsert.count
    }

    private func useIPhoneVersion(
        stableId: UUID,
        in context: ModelContext
    ) async throws -> WebCDLSyncConflictResolutionResult {
        var state = stateStore.load()
        guard let reviewed = state.pendingItems.first(where: { $0.stableId == stableId }) else {
            return missingConflictResult(state: state)
        }

        let needsTargetedPull = state.rebaselineReviewStableIds.contains(stableId) ||
            reviewed.reason == "server_missing_after_rebaseline"
        let prePushPull: WebCDLSyncPullResponse
        if needsTargetedPull {
            prePushPull = try await pullSelectedCase(stableId, state: state)
        } else {
            prePushPull = try await feed.pullForReview(WebCDLSyncPullRequest(
                clientId: clientId, sinceCursor: state.lastPullCursor, limit: nil
            ))
        }
        try requireConflictResolutionPermission()
        state = stateStore.load()
        guard let pending = state.pendingItems.first(where: { $0.stableId == stableId }) else {
            return missingConflictResult(state: state)
        }

        if needsTargetedPull, pending != reviewed {
            return WebCDLSyncConflictResolutionResult(
                outcome: .newConflict(pending.reason),
                message: "The conflict changed while checking the web. Review it again before resolving.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 0,
                conflicts: 1,
                rejected: 0
            )
        }

        let key = Self.key(for: stableId)
        let localRows = try Self.localRowsByStableId(in: context)
        let missingAfterReplay = pending.reason == "server_missing_after_rebaseline"
        let baseSyncVersion: Int?
        if missingAfterReplay {
            // A re-send is a create. An existing server copy must go through conflict review.
            baseSyncVersion = 0
        } else if needsTargetedPull {
            let reviewedVersion = pending.serverSyncVersion ?? state.changeLedger[key]?.lastKnownServerSyncVersion
            if let tombstone = prePushPull.tombstones.last(where: { $0.stableId == stableId }) {
                if pending.operation == .archive, tombstone.syncVersion == reviewedVersion {
                    return WebCDLSyncConflictResolutionResult(
                        outcome: .archivedOnWeb,
                        message: "This case was archived on the web. Use Web Version to accept the archive, or ask a web admin to restore the case before sending the iPhone version.",
                        pendingItemsRemaining: state.pendingItems.count,
                        accepted: 0,
                        conflicts: 0,
                        rejected: 0
                    )
                }
                return try recordPrePushConflict(WebCDLSyncApplyConflict(
                    stableId: stableId,
                    operation: .archive,
                    reason: "server_archive_waiting_for_local_review",
                    serverSyncVersion: tombstone.syncVersion,
                    localBaseSyncVersion: pending.localBaseSyncVersion,
                    fieldNamesChanged: ["deletedAt"]
                ), state: &state)
            }
            let pulledVersion = prePushPull.cases.last { $0.sync.stableId == stableId }?.sync.syncVersion
            if let pulledVersion, pulledVersion != reviewedVersion {
                return try recordPrePushConflict(WebCDLSyncApplyConflict(
                    stableId: stableId,
                    operation: .upsert,
                    reason: "rebaseline_version_needs_review",
                    serverSyncVersion: pulledVersion,
                    localBaseSyncVersion: pending.localBaseSyncVersion
                ), state: &state)
            }
            // A selected pull can omit a row behind the snapshot fence.
            baseSyncVersion = pulledVersion == nil ? nil : reviewedVersion
        } else {
            baseSyncVersion = pending.serverSyncVersion ??
                state.changeLedger[key]?.lastKnownServerSyncVersion ??
                state.perCaseServerSyncVersion[key] ??
                validationRejectedLocalInsertBaseSyncVersion(
                    pending: pending,
                    entry: state.changeLedger[key],
                    localRow: localRows[key]
                )
        }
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
        } else if !missingAfterReplay,
                  pending.operation == .archive ||
                  (needsTargetedPull && state.changeLedger[key]?.pendingOperation == .archive) {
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
        let request = WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: state.lastPullCursor,
            changes: [change],
            baseFeedEpoch: prePushPull.feedEpoch
        )
        let response = try await client.pushConflictResolution(request, authorize: canApplyConflictResolution)

        try requireConflictResolutionPermission()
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
            try feed.checkEpoch(response.feedEpoch)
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
            if rejected.deniedArchiveStableId != nil {
                state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
                state.rebaselineReviewStableIds.remove(stableId)
                try stateStore.save(state)
                try feed.checkEpoch(response.feedEpoch)
                try await restoreDeniedArchives(in: context, requiresConflictResolutionPermission: true)
                let restored = stateStore.load()
                let stillQueued = restored.pendingArchiveRestores.contains(stableId)
                return WebCDLSyncConflictResolutionResult(
                    outcome: stillQueued ? .needsFreshPull : .resolvedUsingWeb,
                    message: stillQueued
                        ? "This account cannot delete the case. Sync will retry checking the web copy."
                        : "This account cannot delete the case. The web version was kept.",
                    pendingItemsRemaining: restored.pendingItems.count,
                    accepted: 0,
                    conflicts: 0,
                    rejected: response.rejected.count
                )
            }
            if !missingAfterReplay {
                let item = WebCDLSyncPendingItem.rejectedPush(
                    rejected, serverSyncVersion: needsTargetedPull ? baseSyncVersion : nil
                )
                state.pendingItems = replacePendingItem(for: stableId, with: item, in: state.pendingItems)
            }
            state.lastSyncSummary = makeResolutionSummary(
                state: state,
                accepted: response.accepted.count,
                conflicts: response.conflicts.count,
                rejected: response.rejected.count,
                resolvedUsingIPhone: 0,
                resolvedUsingWeb: 0
            )
            try stateStore.save(state)
            try feed.checkEpoch(response.feedEpoch)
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
            if !missingAfterReplay {
                let item = WebCDLSyncPendingItem.rejectedPush(
                    rejected, serverSyncVersion: needsTargetedPull ? baseSyncVersion : nil
                )
                state.pendingItems = replacePendingItem(for: stableId, with: item, in: state.pendingItems)
            }
            try stateStore.save(state)
            try feed.checkEpoch(response.feedEpoch)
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
        state.rebaselineReviewStableIds.remove(stableId)
        state.rebaselineUnseenStableIds.remove(key)
        state.lastSyncSummary = makeResolutionSummary(
            state: state,
            accepted: response.accepted.count,
            conflicts: response.conflicts.count,
            rejected: response.rejected.count,
            resolvedUsingIPhone: 1,
            resolvedUsingWeb: 0
        )
        try stateStore.save(state)
        try feed.checkEpoch(response.feedEpoch)
        return WebCDLSyncConflictResolutionResult(
            outcome: .resolvedUsingIPhone,
            message: "Conflict resolved. Sync again to verify both sides match.",
            pendingItemsRemaining: state.pendingItems.count,
            accepted: response.accepted.count,
            conflicts: response.conflicts.count,
            rejected: response.rejected.count
        )
    }

    private func recordPrePushConflict(
        _ conflict: WebCDLSyncApplyConflict,
        state: inout WebCDLSyncState
    ) throws -> WebCDLSyncConflictResolutionResult {
        WebCDLSyncChangeLedger.markPulledConflict(conflict, in: &state)
        state.pendingItems = replacePendingItem(
            for: conflict.stableId, with: .applyConflict(conflict), in: state.pendingItems
        )
        state.lastSyncSummary = makeResolutionSummary(
            state: state, accepted: 0, conflicts: 1, rejected: 0, resolvedUsingIPhone: 0, resolvedUsingWeb: 0
        )
        try stateStore.save(state)
        return WebCDLSyncConflictResolutionResult(
            outcome: .newConflict(conflict.reason),
            message: "The web case changed again. Review the latest conflict before resolving.",
            pendingItemsRemaining: state.pendingItems.count,
            accepted: 0,
            conflicts: 1,
            rejected: 0
        )
    }

    private func pullSelectedCase(
        _ stableId: UUID,
        state: WebCDLSyncState
    ) async throws -> WebCDLSyncPullResponse {
        let request = WebCDLSyncPullRequest(
            clientId: clientId, sinceCursor: state.lastPullCursor, limit: nil, stableIds: [stableId]
        )
        guard state.rebaselinePending else { return try await feed.pullForReview(request) }
        guard state.rebaselineReviewStableIds.contains(stableId) else {
            throw WebCDLSyncFeedChange.rebaselineRequired
        }
        let response = try await client.pull(request)
        let current = stateStore.load()
        guard current.rebaselinePending, current.rebaselineEpoch == state.rebaselineEpoch else {
            throw WebCDLSyncFeedChange.rebaselineRequired
        }
        try feed.checkEpoch(response.feedEpoch)
        guard response.feedEpoch == current.rebaselineEpoch else {
            throw WebCDLSyncFeedChange.rebaselineRequired
        }
        return response
    }

    private func useWebVersion(
        stableId: UUID,
        in context: ModelContext,
        confirmedMissingCaseArchive: Bool
    ) async throws -> WebCDLSyncConflictResolutionResult {
        let response = try await pullSelectedCase(stableId, state: stateStore.load())
        return try await applyWebVersion(
            stableId: stableId, in: context, response: response,
            confirmedMissingCaseArchive: confirmedMissingCaseArchive
        )
    }

    private func applyWebVersion(
        stableId: UUID,
        in context: ModelContext,
        response: WebCDLSyncPullResponse,
        confirmedMissingCaseArchive: Bool = false
    ) async throws -> WebCDLSyncConflictResolutionResult {
        try requireConflictResolutionPermission()
        var state = stateStore.load()
        guard let pending = state.pendingItems.first(where: { $0.stableId == stableId }) else {
            return missingConflictResult(state: state)
        }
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
            state.rebaselineReviewStableIds.remove(stableId)
            state.rebaselineUnseenStableIds.remove(key)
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

        let missingAfterReplay = pending.reason == "server_missing_after_rebaseline"
        if missingAfterReplay, !state.rebaselinePending, !response.hasMore {
            guard confirmedMissingCaseArchive else {
                return WebCDLSyncConflictResolutionResult(
                    outcome: .needsFreshPull,
                    message: "This case is missing from the web feed. Confirm its removal in Web Sync settings on this iPhone.",
                    pendingItemsRemaining: state.pendingItems.count,
                    accepted: 0,
                    conflicts: 0,
                    rejected: 0
                )
            }

            // Sync reads can omit an active case behind the fence. Verify via the case endpoint.
            guard let lookup = client as? WebCDLActiveCaseLookupClienting else {
                throw WebCDLSyncError.invalidResponse
            }
            let caseExists: Bool
            do {
                caseExists = try await lookup.activeCaseExists(stableId)
            } catch WebCDLSyncError.syncDisabled {
                return WebCDLSyncConflictResolutionResult(
                    outcome: .needsFreshPull,
                    message: "Could not verify whether the case is active on the web. Refresh from web and try again.",
                    pendingItemsRemaining: stateStore.load().pendingItems.count,
                    accepted: 0,
                    conflicts: 0,
                    rejected: 0
                )
            }
            try requireConflictResolutionPermission()
            if caseExists {
                return WebCDLSyncConflictResolutionResult(
                    outcome: .needsFreshPull,
                    message: "This case is still active on the web. Refresh from web and try again.",
                    pendingItemsRemaining: stateStore.load().pendingItems.count,
                    accepted: 0,
                    conflicts: 0,
                    rejected: 0
                )
            }
            let current = stateStore.load()
            guard !current.rebaselinePending, current.feedEpoch == state.feedEpoch,
                  current.pendingItems.first(where: { $0.stableId == stableId }) == pending else {
                throw WebCDLSyncError.invalidResponse
            }
            state = current

            let existing = try Self.localRowsByStableId(in: context)[key]
            let photoFiles = existing.map { CasePhotoFileCleanupService.photoFilenames(of: $0) } ?? []
            if let existing { context.delete(existing) }
            removeSidecar(for: stableId, state: &state)
            state.pendingArchiveRestores.remove(stableId)
            state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
            state.rebaselineReviewStableIds.remove(stableId)
            state.lastSyncSummary = makeResolutionSummary(
                state: state, accepted: 1, conflicts: 0, rejected: 0, resolvedUsingIPhone: 0, resolvedUsingWeb: 1
            )
            try persist(context: context, state: state)
            if existing != nil {
                CDLCaseAuditService.log(
                    caseID: stableId, action: "archived", details: "Archived on this iPhone after web sync review"
                )
                CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(photoFiles, in: context)
            }
            return WebCDLSyncConflictResolutionResult(
                outcome: .resolvedUsingWeb,
                message: "The case was archived on this iPhone.",
                pendingItemsRemaining: state.pendingItems.count,
                accepted: 1,
                conflicts: 0,
                rejected: 0
            )
        }

        if !missingAfterReplay, response.tombstones.contains(where: { $0.stableId == stableId }) {
            var deletedPhotoFiles: [String] = []
            if let existing = localRows[key] {
                deletedPhotoFiles = CasePhotoFileCleanupService.photoFilenames(of: existing)
                context.delete(existing)
            }
            removeSidecar(for: stableId, state: &state)
            state.pendingItems = removingPendingItem(for: stableId, from: state.pendingItems)
            state.rebaselineReviewStableIds.remove(stableId)
            state.rebaselineUnseenStableIds.remove(key)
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
            CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(deletedPhotoFiles, in: context)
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

    private func validationRejectedLocalInsertBaseSyncVersion(
        pending: WebCDLSyncPendingItem,
        entry: WebCDLSyncChangeLedgerEntry?,
        localRow: CDLCaseLog?
    ) -> Int? {
        guard pending.operation == .upsert,
              WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(pending.reason),
              let localRow,
              WebCDLSyncCanonicalCaseValues.syncProjectionIsServerContractSafe(localRow) else {
            return nil
        }
        if let entry {
            guard entry.pendingOperation == nil || entry.pendingOperation == .upsert,
                  entry.conflictState != .conflicted else {
                return nil
            }
            if let reason = entry.lastErrorReason, reason != pending.reason {
                return nil
            }
        }
        return 0
    }

    private static func automaticResolutionChoice(
        for pending: WebCDLSyncPendingItem,
        state: WebCDLSyncState,
        localRows: [String: CDLCaseLog],
        serverCases: [String: WebCDLCaseSyncEnvelope],
        tombstones: [String: WebCDLSyncTombstone],
        localSourceDeviceId: String?
    ) -> WebCDLSyncConflictResolutionChoice? {
        guard let stableId = pending.stableId else { return nil }
        let key = key(for: stableId)
        let localUpdatedAt = localRows[key]?.updatedAt

        // Tombstone conflicts (operation == .archive) require human review regardless
        // of timestamps: the user must decide whether to discard their local edits
        // or keep them against a server-side deletion.
        guard pending.operation != .archive else { return nil }

        if let serverCase = serverCases[key] {
            // Determine if there is a strict timestamp winner without tie-breaking.
            // Passing no timestampTieChoice means a tie returns nil, allowing the
            // blocks below to handle that case correctly per conflict type.
            if let choice = newerSideChoice(
                localUpdatedAt: localUpdatedAt,
                serverUpdatedAt: serverCase.sync.updatedAt,
                localMissingChoice: .useWebVersion
            ) {
                return choice
            }
            // Timestamps are equal (tie). For safe validation-rejection retries the
            // repair path takes priority over source-attribution tie-breaking: the
            // server copy at the same timestamp is the previously rejected iPhone
            // payload, so re-pushing with a normalized projection is safe.
            if canSafelyRetryRejectedIPhoneVersion(
                pending: pending,
                state: state,
                key: key,
                localRow: localRows[key]
            ) {
                return .useIPhoneVersion
            }
            // Genuine both-sides-changed conflicts (local_changes_pending) on a tie
            // are ambiguous; keep them for human review instead of applying
            // source-attribution heuristics.
            if pending.reason == "local_changes_pending" {
                return nil
            }
            // For other pending reasons on a tie, fall back to source attribution.
            return timestampTieChoice(
                for: serverCase.sync,
                localSourceDeviceId: localSourceDeviceId
            )
        }

        if let tombstone = tombstones[key] {
            return newerSideChoice(
                localUpdatedAt: localUpdatedAt,
                serverUpdatedAt: tombstone.updatedAt,
                localMissingChoice: .useWebVersion
            )
        }

        if canSafelyRetryRejectedIPhoneVersion(
            pending: pending,
            state: state,
            key: key,
            localRow: localRows[key]
        ) {
            return .useIPhoneVersion
        }

        return nil
    }

    private static func canSafelyRetryRejectedIPhoneVersion(
        pending: WebCDLSyncPendingItem,
        state: WebCDLSyncState,
        key: String,
        localRow: CDLCaseLog?
    ) -> Bool {
        guard pending.operation == .upsert,
              WebCDLSyncCanonicalCaseValues.validationRejectionCanBeRepairedByProjectionNormalization(pending.reason),
              let localRow,
              WebCDLSyncCanonicalCaseValues.syncProjectionIsServerContractSafe(localRow) else {
            return false
        }
        if let entry = state.changeLedger[key] {
            guard entry.conflictState != .conflicted,
                  entry.pendingOperation == nil || entry.pendingOperation == .upsert else {
                return false
            }
            if let reason = entry.lastErrorReason, reason != pending.reason {
                return false
            }
        }
        return true
    }

    private static func newerSideChoice(
        localUpdatedAt: Date?,
        serverUpdatedAt: Date,
        localMissingChoice: WebCDLSyncConflictResolutionChoice,
        timestampTieChoice: WebCDLSyncConflictResolutionChoice? = nil
    ) -> WebCDLSyncConflictResolutionChoice? {
        guard let localUpdatedAt else {
            return localMissingChoice
        }
        if localUpdatedAt > serverUpdatedAt {
            return .useIPhoneVersion
        }
        if serverUpdatedAt > localUpdatedAt {
            return .useWebVersion
        }
        return timestampTieChoice
    }

    private static func timestampTieChoice(
        for serverSync: WebCDLCaseSyncEnvelope.SyncMetadata,
        localSourceDeviceId: String?
    ) -> WebCDLSyncConflictResolutionChoice? {
        if serverSync.updateSource == "web" {
            return .useWebVersion
        }

        guard serverSync.updateSource == "iphone" else {
            return .useWebVersion
        }

        let serverDevice = serverSync.sourceDeviceId?.trimmingCharacters(in: .whitespacesAndNewlines)
        let localDevice = localSourceDeviceId?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let serverDevice,
           let localDevice,
           !serverDevice.isEmpty,
           serverDevice == localDevice {
            return .useIPhoneVersion
        }
        if let serverDevice, !serverDevice.isEmpty {
            return .useWebVersion
        }
        return nil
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
        case "server_restored", "rebaseline_version_needs_review":
            return "The restored web version needs review"
        case "server_missing_after_rebaseline":
            return "The case is missing from the restored web feed"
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
        case "invalid_case":
            return "Invalid iPhone sync change"
        case "invalid_case_record":
            return "Invalid iPhone case record"
        default:
            let prefix = "invalid_case_record_"
            if reason.hasPrefix(prefix) {
                let field = String(reason.dropFirst(prefix.count))
                return "Invalid iPhone case \(friendlyFieldName(field))"
            }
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
