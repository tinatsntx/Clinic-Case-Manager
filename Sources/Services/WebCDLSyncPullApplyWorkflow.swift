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

        let restored = try await WebCDLSyncConflictResolutionService(
            clientId: clientId,
            client: client,
            stateStore: stateStore,
            now: now
        ).restoreDeniedArchives(in: context)
        var pagesPulled = 0
        var pulledCases = restored
        var pulledTombstones = 0
        var accepted = restored
        var conflicts = 0
        var rejected = 0
        var pendingSummary = WebCDLSyncPendingSummary.empty
        var pendingItems: [WebCDLSyncPendingItem] = []
        var advancedAtLeastOnePage = false

        while true {
            pagesPulled += 1
            let state = stateStore.load()
            let pullResponse = try await client.pull(WebCDLSyncPullRequest(
                clientId: clientId,
                sinceCursor: state.lastPullCursor,
                limit: nil
            ))
            pulledCases += pullResponse.cases.count
            pulledTombstones += pullResponse.tombstones.count

            let localCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let applyPlan = WebCDLSyncApplyPlanner().plan(
                pullResponse: pullResponse,
                localCases: localCases,
                state: state
            )
            var effectivePullResponse = pullResponse
            if effectivePullResponse.nextCursor == nil {
                effectivePullResponse.nextCursor = state.lastPullCursor
            }
            let applyResult = try WebCDLSyncLocalApplyService.apply(
                plan: applyPlan,
                pullResponse: effectivePullResponse,
                context: context,
                stateStore: stateStore
            )

            accepted += applyResult.inserted + applyResult.updated + applyResult.archived
            conflicts += applyPlan.conflicts.count + applyResult.skippedLocallyChangedUpdates
            rejected += applyResult.skippedExistingInserts + applyResult.skippedMissingUpdates + applyResult.skippedArchives
            advancedAtLeastOnePage = advancedAtLeastOnePage || applyResult.cursorAdvanced

            let pagePendingSummary = WebCDLSyncPendingSummary.fromApplyResult(
                applyResult,
                additionalPullPages: 0
            )
            let hasContinuationCursor = pullResponse.nextCursor != nil &&
                pullResponse.nextCursor != state.lastPullCursor
            let reachedPageLimit = pullResponse.hasMore && pagesPulled >= maxPullPagesPerRun
            let cannotContinuePaging = pullResponse.hasMore && !hasContinuationCursor
            let hasPagePendingWork = pagePendingSummary.hasIssues
            if hasPagePendingWork || reachedPageLimit || cannotContinuePaging {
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

        let pendingApplyCount = pendingSummary.issueCount
        let completedAt = now()
        let finalState = stateStore.load()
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
            completedAt: completedAt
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
}
