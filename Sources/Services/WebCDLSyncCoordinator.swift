import Foundation

protocol WebCDLSyncClienting {
    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse
    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse
    func pushConflictResolution(
        _ request: WebCDLSyncPushRequest,
        authorize: @escaping @MainActor () -> Bool
    ) async throws -> WebCDLSyncPushResponse
}

extension WebCDLSyncClienting {
    func pushConflictResolution(
        _ request: WebCDLSyncPushRequest,
        authorize: @escaping @MainActor () -> Bool
    ) async throws -> WebCDLSyncPushResponse {
        guard await authorize() else { throw WebCDLSyncConflictAuthorizationError() }
        return try await push(request)
    }
}

protocol WebCDLSyncDashboardSnapshotClienting {
    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse
}

protocol WebCDLResolutionCommandClienting {
    func fetchPendingReviewResolutionRequests() async throws -> WebCDLPendingReviewResolutionRequestsResponse
    func acknowledgePendingReviewResolutionRequests(stableIds: [String]) async throws
}

extension WebCDLSyncClient: WebCDLSyncClienting {}
extension WebCDLSyncClient: WebCDLSyncDashboardSnapshotClienting {}
extension WebCDLSyncClient: WebCDLDeviceRecordPushClienting {}
extension WebCDLSyncClient: WebCDLResolutionCommandClienting {}

struct WebCDLSyncCoordinator {
    private let isEnabled: Bool
    private let clientId: String
    private let sourceDeviceId: String?
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date
    private let maxPushChangesPerRequest: Int
    private let honorRetryBackoff: Bool

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        clientId: String,
        sourceDeviceId: String? = nil,
        client: WebCDLSyncClienting,
        backendIdentifier: String = WebCDLSyncClient.defaultBackendURLString,
        stateStore: WebCDLSyncStateStore? = nil,
        now: @escaping () -> Date = Date.init,
        maxPushChangesPerRequest: Int = 100,
        honorRetryBackoff: Bool = false
    ) {
        self.isEnabled = isEnabled
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.client = client
        self.stateStore = stateStore ?? WebCDLSyncStateStore(
            backendIdentifier: backendIdentifier,
            accountIdentifier: clientId
        )
        self.now = now
        self.maxPushChangesPerRequest = max(1, maxPushChangesPerRequest)
        self.honorRetryBackoff = honorRetryBackoff
    }

    private var feed: WebCDLSyncFeed {
        WebCDLSyncFeed(client: client, stateStore: stateStore)
    }

    func previewSync(
        localCases: [CDLCaseLog],
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        let state = stateStore.load()
        let pullResponse: WebCDLSyncPullResponse
        do {
            pullResponse = try await feed.pullForReview(WebCDLSyncPullRequest(
                clientId: clientId,
                sinceCursor: state.lastPullCursor,
                limit: nil
            ))
        } catch WebCDLSyncError.cursorReset {
            _ = try feed.recordCursorReset()
            throw WebCDLSyncError.cursorReset
        } catch WebCDLSyncFeedChange.rebaselineRequired {
            throw WebCDLSyncError.cursorReset
        }
        let applyPlan = WebCDLSyncApplyPlanner().plan(
            pullResponse: pullResponse,
            localCases: localCases,
            state: state
        )
        let localChangePlan = makePushChangePlan(
            localCases: localCases,
            state: state,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let pendingSummary = WebCDLSyncPendingSummary.fromApplyPlan(
            applyPlan,
            hasMore: pullResponse.hasMore
        )
        let pendingItems = applyPlan.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
        let pendingPulledChanges = pendingSummary.issueCount
        var nextState = state
        nextState.changeLedger = localChangePlan.changeLedger
        nextState.pendingItems = state.retainingRebaselineReview(pendingItems)
        let summary = WebCDLSyncSummary(
            status: .previewed,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges,
            localCasesScanned: localChangePlan.localCasesScanned,
            preparedLocalChanges: localChangePlan.changes.count,
            unsyncableLocalCasesNotSent: localChangePlan.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: localChangePlan.unchangedLocalCasesNotSent,
            accepted: 0,
            conflicts: 0,
            rejected: 0,
            pendingSummary: pendingSummary,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        ).withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: nextState, now: now()))
        nextState.lastSyncSummary = summary
        try stateStore.save(nextState)
        return summary
    }

    func syncNow(
        localCases: [CDLCaseLog],
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        var state = stateStore.load()
        let pullResponse = try await feed.pullForReview(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        state = stateStore.load()
        let applyPlan = WebCDLSyncApplyPlanner().plan(
            pullResponse: pullResponse,
            localCases: localCases,
            state: state
        )
        let localChangePlan = makePushChangePlan(
            localCases: localCases,
            state: state,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let pendingSummary = WebCDLSyncPendingSummary.fromApplyPlan(
            applyPlan,
            hasMore: pullResponse.hasMore
        )
        let pendingItems = applyPlan.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
        let pendingPulledChanges = pendingSummary.issueCount
        if pendingPulledChanges > 0 {
            state.changeLedger = localChangePlan.changeLedger
            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: pullResponse.cases.count,
                pulledTombstones: pullResponse.tombstones.count,
                pulledChangesPendingApply: pendingPulledChanges,
                localCasesScanned: localChangePlan.localCasesScanned,
                preparedLocalChanges: localChangePlan.changes.count,
                unsyncableLocalCasesNotSent: localChangePlan.unsyncableLocalCasesNotSent,
                unchangedLocalCasesNotSent: localChangePlan.unchangedLocalCasesNotSent,
                accepted: 0,
                conflicts: applyPlan.conflicts.count,
                rejected: 0,
                pendingSummary: pendingSummary,
                lastCursor: state.lastPullCursor,
                completedAt: now()
            ).withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: state, now: now()))
            state.lastSyncSummary = summary
            state.pendingItems = state.retainingRebaselineReview(pendingItems)
            try stateStore.save(state)
            return summary
        }
        state.changeLedger = localChangePlan.changeLedger
        let attemptedAt = now()
        WebCDLSyncChangeLedger.markAttempted(localChangePlan.changes, in: &state, at: attemptedAt)
        try stateStore.save(state)
        let baseCursor = pullResponse.nextCursor ?? state.lastPullCursor
        let pushResponse = try await client.push(WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: baseCursor,
            changes: localChangePlan.changes,
            baseFeedEpoch: pullResponse.feedEpoch
        ))
        let reviewRejections = pushResponse.rejected.filter { $0.deniedArchiveStableId == nil }
        var pushPendingSummary = WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: 0,
            conflictingPulledChanges: 0,
            skippedExistingInserts: 0,
            skippedMissingUpdates: 0,
            skippedLocallyChangedUpdates: 0,
            skippedArchives: 0,
            additionalPullPages: 0,
            postPushServerChanges: 0,
            pushConflicts: pushResponse.conflicts.count,
            pushRejected: reviewRejections.count
        )
        let pushPendingItems = pushResponse.conflicts.map(WebCDLSyncPendingItem.pushConflict) +
            reviewRejections.map(WebCDLSyncPendingItem.rejectedPush)
        var summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges,
            localCasesScanned: localChangePlan.localCasesScanned,
            preparedLocalChanges: localChangePlan.changes.count,
            unsyncableLocalCasesNotSent: localChangePlan.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: localChangePlan.unchangedLocalCasesNotSent,
            accepted: pushResponse.accepted.count,
            conflicts: pushResponse.conflicts.count,
            rejected: pushResponse.rejected.count,
            pendingSummary: pushPendingSummary,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )

        state.lastSuccessfulSyncAt = summary.completedAt
        state.pendingItems = state.retainingRebaselineReview(pushPendingItems)
        for accepted in pushResponse.accepted {
            let stableId = accepted.stableId.uuidString.lowercased()
            if accepted.tombstone != nil, accepted.caseRecord == nil {
                state.perCaseServerSyncVersion.removeValue(forKey: stableId)
                state.perCaseLastSyncedAt.removeValue(forKey: stableId)
                state.perCaseProjectionFingerprint.removeValue(forKey: stableId)
                state.perCaseLocalOnlyFingerprint.removeValue(forKey: stableId)
                WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
                continue
            }
            state.perCaseServerSyncVersion[stableId] = accepted.syncVersion
            if let updatedAt = accepted.caseRecord?.sync.updatedAt ?? accepted.tombstone?.updatedAt {
                state.perCaseLastSyncedAt[stableId] = updatedAt
            }
            if let fingerprint = localChangePlan.projectionFingerprintsByStableId[stableId] {
                state.perCaseProjectionFingerprint[stableId] = fingerprint
            }
            if let fingerprint = localChangePlan.localOnlyFingerprintsByStableId[stableId] {
                state.perCaseLocalOnlyFingerprint[stableId] = fingerprint
            }
            WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
        }
        for conflict in pushResponse.conflicts {
            WebCDLSyncChangeLedger.markConflict(conflict, in: &state, at: attemptedAt)
        }
        for rejected in pushResponse.rejected {
            WebCDLSyncChangeLedger.markRejected(rejected, in: &state, at: attemptedAt)
        }
        summary = summary.withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: state, now: now()))
        state.lastSyncSummary = summary
        try stateStore.save(state)
        try feed.checkEpoch(pushResponse.feedEpoch)
        let postPushPullResponse = try await pullAfterAcceptedPushesIfSafe(
            pullCursor: baseCursor,
            pushResponse: pushResponse,
            pendingPulledChanges: pendingPulledChanges
        )
        let postPushPendingChanges: Int
        let safeCursor: String?
        if let postPushPullResponse {
            postPushPendingChanges = postPushPullResponse.cases.count +
                postPushPullResponse.tombstones.count +
                (postPushPullResponse.hasMore ? 1 : 0)
            safeCursor = postPushPendingChanges == 0
                ? (postPushPullResponse.nextCursor ?? pullResponse.nextCursor ?? state.lastPullCursor)
                : state.lastPullCursor
        } else {
            postPushPendingChanges = 0
            safeCursor = state.lastPullCursor
        }
        pushPendingSummary.postPushServerChanges = postPushPendingChanges
        summary.pendingSummary = pushPendingSummary
        summary.pulledChangesPendingApply += postPushPendingChanges
        summary.lastCursor = safeCursor
        state = stateStore.load()
        state.lastPullCursor = safeCursor
        state.pendingItems = state.retainingRebaselineReview(
            pushPendingItems + postPushPendingItems(from: postPushPullResponse)
        )
        state.lastSyncSummary = summary
        try stateStore.save(state)
        return summary
    }

    func syncTrackedPendingChanges(
        localCasesByStableId: [String: CDLCaseLog],
        additionalDueUpsertStableIds: Set<String> = [],
        preservingPendingItems preservedPendingItems: [WebCDLSyncPendingItem] = []
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        var state = stateStore.load()
        let pullResponse = try await feed.pullForReview(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))

        state = stateStore.load()
        let pulledChanges = pullResponse.cases.count +
            pullResponse.tombstones.count +
            (pullResponse.hasMore ? 1 : 0)
        if pulledChanges > 0 {
            let pendingSummary = WebCDLSyncPendingSummary(
                pulledChangesNeedingApply: pullResponse.cases.count + pullResponse.tombstones.count,
                conflictingPulledChanges: 0,
                skippedExistingInserts: 0,
                skippedMissingUpdates: 0,
                skippedLocallyChangedUpdates: 0,
                skippedArchives: 0,
                additionalPullPages: pullResponse.hasMore ? 1 : 0,
                postPushServerChanges: 0,
                pushConflicts: 0,
                pushRejected: 0
            )
            state.pendingItems = preservedPendingItems + pullResponse.cases.map { caseRecord in
                WebCDLSyncPendingItem(
                    stableId: caseRecord.sync.stableId,
                    operation: .upsert,
                    reason: "server_change_before_background_upload",
                    serverSyncVersion: caseRecord.sync.syncVersion,
                    localBaseSyncVersion: nil
                )
            } + pullResponse.tombstones.map { tombstone in
                WebCDLSyncPendingItem(
                    stableId: tombstone.stableId,
                    operation: .archive,
                    reason: "server_archive_before_background_upload",
                    serverSyncVersion: tombstone.syncVersion,
                    localBaseSyncVersion: nil
                )
            } + (pullResponse.hasMore ? [.additionalPullPage()] : [])

            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: pullResponse.cases.count,
                pulledTombstones: pullResponse.tombstones.count,
                pulledChangesPendingApply: pulledChanges + preservedPendingItems.count,
                localCasesScanned: localCasesByStableId.count,
                preparedLocalChanges: 0,
                unchangedLocalCasesNotSent: 0,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                pendingSummary: pendingSummary,
                lastCursor: state.lastPullCursor,
                completedAt: now()
            ).withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: state, now: now()))
            state.lastSyncSummary = summary
            try stateStore.save(state)
            return summary
        }

        let localChangePlan = makeTrackedPendingPushChangePlan(
            localCasesByStableId: localCasesByStableId,
            state: state,
            additionalDueUpsertStableIds: additionalDueUpsertStableIds
        )
        state.changeLedger = localChangePlan.changeLedger

        guard !localChangePlan.changes.isEmpty else {
            let completedAt = now()
            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: 0,
                pulledTombstones: 0,
                pulledChangesPendingApply: preservedPendingItems.count,
                localCasesScanned: localChangePlan.localCasesScanned,
                preparedLocalChanges: 0,
                unsyncableLocalCasesNotSent: localChangePlan.unsyncableLocalCasesNotSent,
                unchangedLocalCasesNotSent: localChangePlan.unchangedLocalCasesNotSent,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                pendingSummary: .empty,
                lastCursor: pullResponse.nextCursor ?? state.lastPullCursor,
                completedAt: completedAt
            ).withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: state, now: completedAt))
            state.lastPullCursor = summary.lastCursor
            state.lastSuccessfulSyncAt = completedAt
            state.pendingItems = preservedPendingItems
            state.lastSyncSummary = summary
            try stateStore.save(state)
            return summary
        }

        let attemptedAt = now()
        WebCDLSyncChangeLedger.markAttempted(localChangePlan.changes, in: &state, at: attemptedAt)
        try stateStore.save(state)
        let baseCursor = pullResponse.nextCursor ?? state.lastPullCursor
        let pushResponse = try await client.push(WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: baseCursor,
            changes: localChangePlan.changes,
            baseFeedEpoch: pullResponse.feedEpoch
        ))
        let reviewRejections = pushResponse.rejected.filter { $0.deniedArchiveStableId == nil }
        var pushPendingSummary = WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: 0,
            conflictingPulledChanges: 0,
            skippedExistingInserts: 0,
            skippedMissingUpdates: 0,
            skippedLocallyChangedUpdates: 0,
            skippedArchives: 0,
            additionalPullPages: 0,
            postPushServerChanges: 0,
            pushConflicts: pushResponse.conflicts.count,
            pushRejected: reviewRejections.count
        )
        let pushPendingItems = pushResponse.conflicts.map(WebCDLSyncPendingItem.pushConflict) +
            reviewRejections.map(WebCDLSyncPendingItem.rejectedPush)
        var summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: 0,
            pulledTombstones: 0,
            pulledChangesPendingApply: preservedPendingItems.count,
            localCasesScanned: localChangePlan.localCasesScanned,
            preparedLocalChanges: localChangePlan.changes.count,
            unsyncableLocalCasesNotSent: localChangePlan.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: localChangePlan.unchangedLocalCasesNotSent,
            accepted: pushResponse.accepted.count,
            conflicts: pushResponse.conflicts.count,
            rejected: pushResponse.rejected.count,
            pendingSummary: pushPendingSummary,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )

        state.lastSuccessfulSyncAt = summary.completedAt
        state.pendingItems = state.retainingRebaselineReview(preservedPendingItems + pushPendingItems)
        for accepted in pushResponse.accepted {
            let stableId = accepted.stableId.uuidString.lowercased()
            if accepted.tombstone != nil, accepted.caseRecord == nil {
                state.perCaseServerSyncVersion.removeValue(forKey: stableId)
                state.perCaseLastSyncedAt.removeValue(forKey: stableId)
                state.perCaseProjectionFingerprint.removeValue(forKey: stableId)
                state.perCaseLocalOnlyFingerprint.removeValue(forKey: stableId)
                WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
                continue
            }
            state.perCaseServerSyncVersion[stableId] = accepted.syncVersion
            if let updatedAt = accepted.caseRecord?.sync.updatedAt ?? accepted.tombstone?.updatedAt {
                state.perCaseLastSyncedAt[stableId] = updatedAt
            }
            if let fingerprint = localChangePlan.projectionFingerprintsByStableId[stableId] {
                state.perCaseProjectionFingerprint[stableId] = fingerprint
            }
            if let fingerprint = localChangePlan.localOnlyFingerprintsByStableId[stableId] {
                state.perCaseLocalOnlyFingerprint[stableId] = fingerprint
            }
            WebCDLSyncChangeLedger.markAccepted(accepted, in: &state, at: attemptedAt)
        }
        for conflict in pushResponse.conflicts {
            WebCDLSyncChangeLedger.markConflict(conflict, in: &state, at: attemptedAt)
        }
        for rejected in pushResponse.rejected {
            WebCDLSyncChangeLedger.markRejected(rejected, in: &state, at: attemptedAt)
        }
        summary = summary.withRetrySnapshot(WebCDLSyncRetryQueue.snapshot(state: state, now: now()))
        state.lastSyncSummary = summary
        try stateStore.save(state)
        try feed.checkEpoch(pushResponse.feedEpoch)
        let postPushPullResponse = try await pullAfterAcceptedPushesIfSafe(
            pullCursor: baseCursor,
            pushResponse: pushResponse,
            pendingPulledChanges: 0
        )
        let postPushPendingChanges: Int
        let safeCursor: String?
        if let postPushPullResponse {
            postPushPendingChanges = postPushPullResponse.cases.count +
                postPushPullResponse.tombstones.count +
                (postPushPullResponse.hasMore ? 1 : 0)
            safeCursor = postPushPendingChanges == 0
                ? (postPushPullResponse.nextCursor ?? pullResponse.nextCursor ?? state.lastPullCursor)
                : state.lastPullCursor
        } else {
            postPushPendingChanges = 0
            safeCursor = state.lastPullCursor
        }
        pushPendingSummary.postPushServerChanges = postPushPendingChanges
        summary.pendingSummary = pushPendingSummary
        summary.pulledChangesPendingApply += postPushPendingChanges
        summary.lastCursor = safeCursor
        state = stateStore.load()
        state.lastPullCursor = safeCursor
        state.pendingItems = state.retainingRebaselineReview(
            preservedPendingItems + pushPendingItems + postPushPendingItems(from: postPushPullResponse)
        )
        state.lastSyncSummary = summary
        try stateStore.save(state)
        return summary
    }

    private func postPushPendingItems(from response: WebCDLSyncPullResponse?) -> [WebCDLSyncPendingItem] {
        guard let response else { return [] }
        let caseItems = response.cases.map { caseRecord in
            WebCDLSyncPendingItem(
                stableId: caseRecord.sync.stableId,
                operation: .upsert,
                reason: "server_change_after_push",
                serverSyncVersion: caseRecord.sync.syncVersion,
                localBaseSyncVersion: nil
            )
        }
        let tombstoneItems = response.tombstones.map { tombstone in
            WebCDLSyncPendingItem(
                stableId: tombstone.stableId,
                operation: .archive,
                reason: "server_archive_after_push",
                serverSyncVersion: tombstone.syncVersion,
                localBaseSyncVersion: nil
            )
        }
        let pageItems: [WebCDLSyncPendingItem] = response.hasMore ? [.additionalPullPage()] : []
        return caseItems + tombstoneItems + pageItems
    }

    func makePushChanges(
        localCases: [CDLCaseLog],
        state: WebCDLSyncState,
        localCasesAreCompleteSnapshot: Bool = false
    ) -> [WebCDLSyncPushChange] {
        makePushChangePlan(
            localCases: localCases,
            state: state,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        ).changes
    }

    func makePushChangePlan(
        localCases: [CDLCaseLog],
        state: WebCDLSyncState,
        localCasesAreCompleteSnapshot: Bool = false
    ) -> WebCDLSyncChangeLedgerPlan {
        WebCDLSyncChangeLedger.preparePushChanges(
            localCases: localCases,
            state: state,
            sourceDeviceId: sourceDeviceId,
            clientId: clientId,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot,
            maxChanges: maxPushChangesPerRequest,
            now: now,
            honorRetryBackoff: honorRetryBackoff,
            isSyncable: isSyncable
        )
    }

    func makeTrackedPendingPushChangePlan(
        localCasesByStableId: [String: CDLCaseLog],
        state: WebCDLSyncState,
        additionalDueUpsertStableIds: Set<String> = []
    ) -> WebCDLSyncChangeLedgerPlan {
        WebCDLSyncChangeLedger.prepareTrackedPendingPushChanges(
            localCasesByStableId: localCasesByStableId,
            state: state,
            sourceDeviceId: sourceDeviceId,
            clientId: clientId,
            maxChanges: maxPushChangesPerRequest,
            now: now,
            honorRetryBackoff: true,
            requireRetriableFailure: true,
            additionalDueUpsertStableIds: additionalDueUpsertStableIds,
            isSyncable: isSyncable
        )
    }

    private func pullAfterAcceptedPushesIfSafe(
        pullCursor: String?,
        pushResponse: WebCDLSyncPushResponse,
        pendingPulledChanges: Int
    ) async throws -> WebCDLSyncPullResponse? {
        guard pendingPulledChanges == 0,
              pushResponse.conflicts.isEmpty,
              !pushResponse.rejected.contains(where: { $0.deniedArchiveStableId != nil }) else {
            return nil
        }
        guard !pushResponse.accepted.isEmpty else {
            return WebCDLSyncPullResponse(
                serverTime: pushResponse.serverTime,
                nextCursor: pullCursor,
                hasMore: false,
                cases: [],
                tombstones: []
            )
        }
        let acceptedVersions = Dictionary(
            uniqueKeysWithValues: pushResponse.accepted.map { accepted in
                (accepted.stableId, accepted.syncVersion)
            }
        )
        let followUp = try await feed.pullForReview(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: pullCursor,
            limit: nil
        ))
        let serverCases = followUp.cases.filter { acceptedVersions[$0.sync.stableId] != $0.sync.syncVersion }
        let serverTombstones = followUp.tombstones.filter { acceptedVersions[$0.stableId] != $0.syncVersion }
        guard serverCases.isEmpty, serverTombstones.isEmpty else {
            return WebCDLSyncPullResponse(
                serverTime: followUp.serverTime,
                nextCursor: nil,
                hasMore: followUp.hasMore,
                cases: serverCases,
                tombstones: serverTombstones
            )
        }
        return WebCDLSyncPullResponse(
            serverTime: followUp.serverTime,
            nextCursor: followUp.nextCursor ?? pullCursor,
            hasMore: followUp.hasMore,
            cases: [],
            tombstones: []
        )
    }

    private func isSyncable(_ row: CDLCaseLog) -> Bool {
        WebCDLSyncCanonicalCaseValues.caseIsSyncable(row)
    }
}
