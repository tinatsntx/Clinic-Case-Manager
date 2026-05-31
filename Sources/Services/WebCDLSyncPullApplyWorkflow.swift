import Foundation
import SwiftData

@MainActor
struct WebCDLSyncPullApplyWorkflow {
    private let isEnabled: Bool
    private let clientId: String
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        clientId: String,
        client: WebCDLSyncClienting,
        backendIdentifier: String = WebCDLSyncClient.defaultBackendURLString,
        stateStore: WebCDLSyncStateStore? = nil,
        now: @escaping () -> Date = Date.init
    ) {
        self.isEnabled = isEnabled
        self.clientId = clientId
        self.client = client
        self.stateStore = stateStore ?? WebCDLSyncStateStore(
            backendIdentifier: backendIdentifier,
            accountIdentifier: clientId
        )
        self.now = now
    }

    func applyPulledChanges(in context: ModelContext) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        let state = stateStore.load()
        let pullResponse = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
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
        let pendingSummary = WebCDLSyncPendingSummary.fromApplyResult(
            applyResult,
            additionalPullPages: pullResponse.hasMore ? 1 : 0
        )
        let pendingApplyCount = pendingSummary.issueCount
        let completedAt = now()
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingApplyCount,
            preparedLocalChanges: 0,
            accepted: applyResult.inserted + applyResult.updated + applyResult.archived,
            conflicts: applyPlan.conflicts.count + applyResult.skippedLocallyChangedUpdates,
            rejected: applyResult.skippedExistingInserts + applyResult.skippedMissingUpdates + applyResult.skippedArchives,
            pendingSummary: pendingSummary,
            lastCursor: applyResult.cursorAdvanced ? effectivePullResponse.nextCursor : state.lastPullCursor,
            completedAt: completedAt
        )

        var nextState = stateStore.load()
        nextState.lastSyncSummary = summary
        nextState.pendingItems = applyResult.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
        if applyResult.cursorAdvanced {
            nextState.lastSuccessfulSyncAt = completedAt
        }
        try stateStore.save(nextState)
        return summary
    }
}
