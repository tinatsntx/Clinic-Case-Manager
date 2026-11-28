import Foundation
import SwiftData

@MainActor
struct WebCDLSyncPullApplyWorkflow {
    private let isEnabled: Bool
    private let clientId: String
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date
    private let maxPullPagesPerRun: Int

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        clientId: String,
        client: WebCDLSyncClienting,
        backendIdentifier: String = WebCDLSyncClient.defaultBackendURLString,
        stateStore: WebCDLSyncStateStore? = nil,
        now: @escaping () -> Date = Date.init,
        maxPullPagesPerRun: Int = 10
    ) {
        self.isEnabled = isEnabled
        self.clientId = clientId
        self.client = client
        self.stateStore = stateStore ?? WebCDLSyncStateStore(
            backendIdentifier: backendIdentifier,
            accountIdentifier: clientId
        )
        self.now = now
        self.maxPullPagesPerRun = max(1, maxPullPagesPerRun)
    }

    func applyPulledChanges(in context: ModelContext) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        do {
            return try await applyPages(in: context)
        } catch {
            return try await recover(from: error, in: context)
        }
    }

    func recover(from error: Error, in context: ModelContext) async throws -> WebCDLSyncSummary {
        let feed = WebCDLSyncFeed(client: client, stateStore: stateStore)
        if (error as? WebCDLSyncError) == .cursorReset {
            guard try feed.recordCursorReset() else { throw WebCDLSyncError.cursorReset }
        } else if !(error is WebCDLSyncFeedChange) {
            throw error
        }
        // No recursive recovery and no pushes in this run, even after a successful replay.
        do {
            return try await applyPages(in: context)
        } catch WebCDLSyncError.cursorReset {
            _ = try feed.recordCursorReset()
            throw WebCDLSyncError.cursorReset
        } catch WebCDLSyncFeedChange.rebaselineRequired {
            throw WebCDLSyncError.cursorReset
        }
    }

    func applyPages(in context: ModelContext) async throws -> WebCDLSyncSummary {
        var restored = 0
        if !stateStore.load().rebaselinePending {
            restored = try await WebCDLSyncConflictResolutionService(
                clientId: clientId,
                client: client,
                stateStore: stateStore,
                now: now
            ).restoreDeniedArchives(in: context)
        }
        var pagesPulled = 0
        var pulledCases = restored
        var pulledTombstones = 0
        var accepted = restored
        var conflicts = 0
        var rejected = 0
        var pendingSummary = WebCDLSyncPendingSummary.empty
        var pendingItems: [WebCDLSyncPendingItem] = []
        var advancedAtLeastOnePage = false
        var replayedFeed = false
        var requestedCursors = Set<String>()

        while true {
            pagesPulled += 1
            let requestState = stateStore.load()
            let cursor = requestState.rebaselinePending ? requestState.rebaselineCursor : requestState.lastPullCursor
            if let cursor { requestedCursors.insert(cursor) }
            let pullResponse = try await client.pull(WebCDLSyncPullRequest(
                clientId: clientId,
                sinceCursor: cursor,
                limit: nil
            ))
            var state = stateStore.load()
            guard state.lastPullCursor == requestState.lastPullCursor,
                  state.rebaselinePending == requestState.rebaselinePending,
                  state.rebaselineCursor == requestState.rebaselineCursor,
                  state.rebaselineEpoch == requestState.rebaselineEpoch,
                  state.feedEpoch == requestState.feedEpoch else {
                throw WebCDLSyncError.invalidResponse
            }
            if state.rebaselinePending {
                if cursor != nil, pullResponse.feedEpoch != state.rebaselineEpoch {
                    state.beginRebaseline(epoch: pullResponse.feedEpoch)
                    try stateStore.save(state)
                    throw WebCDLSyncFeedChange.rebaselineRequired
                }
                if cursor == nil {
                    state.rebaselineEpoch = pullResponse.feedEpoch
                    try stateStore.save(state)
                }
            } else if let epoch = pullResponse.feedEpoch, epoch != state.feedEpoch {
                state.beginRebaseline(epoch: epoch)
                try stateStore.save(state)
                guard cursor == nil else {
                    throw WebCDLSyncFeedChange.rebaselineRequired
                }
            }
            pulledCases += pullResponse.cases.count
            pulledTombstones += pullResponse.tombstones.count

            let localCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let applyPlan = WebCDLSyncApplyPlanner().plan(
                pullResponse: pullResponse,
                localCases: localCases,
                state: state
            )
            let hasContinuationCursor = pullResponse.nextCursor.map {
                !requestedCursors.contains($0)
            } ?? false
            let cannotContinuePaging = pullResponse.hasMore && !hasContinuationCursor
            var effectivePullResponse = pullResponse
            effectivePullResponse.nextCursor = pullResponse.nextCursor ?? cursor
            let applyResult = try WebCDLSyncLocalApplyService.apply(
                plan: applyPlan,
                pullResponse: effectivePullResponse,
                context: context,
                stateStore: stateStore,
                allowsCursorAdvance: !state.rebaselinePending && !cannotContinuePaging
            )

            accepted += applyResult.inserted + applyResult.updated + applyResult.archived
            conflicts += applyPlan.conflicts.count + applyResult.skippedLocallyChangedUpdates
            rejected += applyResult.skippedExistingInserts + applyResult.skippedMissingUpdates + applyResult.skippedArchives
            advancedAtLeastOnePage = advancedAtLeastOnePage || applyResult.cursorAdvanced

            let pagePendingSummary = WebCDLSyncPendingSummary.fromApplyResult(
                applyResult,
                additionalPullPages: 0
            )
            let reachedPageLimit = pullResponse.hasMore && pagesPulled >= maxPullPagesPerRun
            var pageBlocksPaging = pagePendingSummary.hasIssues
            if state.rebaselinePending {
                replayedFeed = true
                var staged = stateStore.load()
                let pageReviewIds = Set(applyResult.pendingItems.compactMap(\.stableId))
                let returnedIds = Set(pullResponse.cases.map { $0.sync.stableId } + pullResponse.tombstones.map(\.stableId))
                let settledReviewIds = staged.rebaselineReviewStableIds.intersection(returnedIds).subtracting(pageReviewIds)
                staged.rebaselineReviewStableIds.subtract(settledReviewIds)
                staged.rebaselineReviewStableIds.formUnion(pageReviewIds)
                let replacedReviewIds = pageReviewIds.union(settledReviewIds)
                staged.pendingItems = staged.pendingItems.filter { item in
                    item.stableId.map { !replacedReviewIds.contains($0) } ?? false
                } + applyResult.pendingItems
                // Case-specific reviews hold the row and its upload while the replay moves on.
                pageBlocksPaging = pagePendingSummary.issueCount != applyResult.pendingItems.count ||
                    applyResult.pendingItems.contains { $0.stableId == nil }
                if !pageBlocksPaging && !cannotContinuePaging {
                    staged.rebaselineUnseenStableIds.subtract(returnedIds.map { $0.uuidString.lowercased() })
                    if pullResponse.hasMore {
                        staged.rebaselineCursor = pullResponse.nextCursor
                    } else {
                        finishRebaseline(&staged, cursor: effectivePullResponse.nextCursor)
                        advancedAtLeastOnePage = true
                    }
                }
                try stateStore.save(staged)
            }
            if pageBlocksPaging || reachedPageLimit || cannotContinuePaging {
                pendingSummary = pendingSummary.adding(WebCDLSyncPendingSummary.fromApplyResult(
                    applyResult,
                    additionalPullPages: pullResponse.hasMore ? 1 : 0
                ))
                pendingItems = applyResult.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
                break
            }
            pendingSummary = pendingSummary.adding(pagePendingSummary)
            pendingItems = applyResult.pendingItems

            guard pullResponse.hasMore else {
                break
            }
        }

        let completedAt = now()
        let finalState = stateStore.load()
        if replayedFeed {
            pendingItems = finalState.pendingItems + pendingItems.filter { $0.stableId == nil }
        } else {
            pendingItems = finalState.retainingRebaselineReview(pendingItems)
        }
        let additionalReviewCount = max(0, pendingItems.count - pendingSummary.issueCount)
        pendingSummary.pulledChangesNeedingApply += additionalReviewCount
        let pendingApplyCount = pendingSummary.issueCount
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pulledCases,
            pulledTombstones: pulledTombstones,
            pulledChangesPendingApply: pendingApplyCount,
            preparedLocalChanges: 0,
            accepted: accepted,
            conflicts: conflicts,
            rejected: rejected,
            pendingSummary: pendingSummary,
            lastCursor: finalState.lastPullCursor,
            completedAt: completedAt,
            replayedFeed: replayedFeed
        )

        var nextState = finalState
        nextState.lastSyncSummary = summary
        nextState.pendingItems = pendingItems
        if advancedAtLeastOnePage {
            nextState.lastSuccessfulSyncAt = completedAt
        }
        try stateStore.save(nextState)
        return summary
    }

    private func finishRebaseline(_ state: inout WebCDLSyncState, cursor: String?) {
        for key in state.rebaselineUnseenStableIds.sorted() {
            guard let id = UUID(uuidString: key) else { continue }
            state.rebaselineReviewStableIds.insert(id)
            let priorOperation = state.pendingItems.first { $0.stableId == id }?.operation
            state.pendingItems.removeAll { $0.stableId == id }
            state.pendingItems.append(WebCDLSyncPendingItem(
                stableId: id,
                operation: state.changeLedger[key]?.pendingOperation ?? priorOperation ?? .upsert,
                reason: "server_missing_after_rebaseline",
                serverSyncVersion: nil,
                localBaseSyncVersion: state.perCaseServerSyncVersion[key]
            ))
        }
        state.lastPullCursor = cursor
        state.feedEpoch = state.rebaselineEpoch ?? state.feedEpoch
        state.rebaselinePending = false
        state.rebaselineEpoch = nil
        state.rebaselineCursor = nil
        state.rebaselineUnseenStableIds = []
        state.cursorResetAttempted = false
    }
}
