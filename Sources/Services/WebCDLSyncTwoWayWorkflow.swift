import Foundation
import SwiftData

@MainActor
struct WebCDLSyncTwoWayWorkflow {
    private let isEnabled: Bool
    private let clientId: String
    private let sourceDeviceId: String?
    private let client: WebCDLSyncClienting
    private let backendIdentifier: String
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
        maxPushChangesPerRequest: Int = 250,
        honorRetryBackoff: Bool = false
    ) {
        self.isEnabled = isEnabled
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.client = client
        self.backendIdentifier = backendIdentifier
        self.stateStore = stateStore ?? WebCDLSyncStateStore(
            backendIdentifier: backendIdentifier,
            accountIdentifier: clientId
        )
        self.now = now
        self.maxPushChangesPerRequest = max(1, maxPushChangesPerRequest)
        self.honorRetryBackoff = honorRetryBackoff
    }

    func sync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        let pullWorkflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: clientId,
            client: client,
            backendIdentifier: backendIdentifier,
            stateStore: stateStore,
            now: now
        )
        let pullSummary = try await pullWorkflow.applyPulledChanges(in: context)
        guard pullSummary.pulledChangesPendingApply == 0 else {
            return pullSummary
        }

        let localCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: clientId,
            sourceDeviceId: sourceDeviceId,
            client: client,
            backendIdentifier: backendIdentifier,
            stateStore: stateStore,
            now: now,
            maxPushChangesPerRequest: maxPushChangesPerRequest,
            honorRetryBackoff: honorRetryBackoff
        )
        let pushSummary = try await coordinator.syncNow(
            localCases: localCases,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullSummary.pulledCases + pushSummary.pulledCases,
            pulledTombstones: pullSummary.pulledTombstones + pushSummary.pulledTombstones,
            pulledChangesPendingApply: pushSummary.pulledChangesPendingApply,
            localCasesScanned: pushSummary.localCasesScanned,
            preparedLocalChanges: pushSummary.preparedLocalChanges,
            unchangedLocalCasesNotSent: pushSummary.unchangedLocalCasesNotSent,
            accepted: pullSummary.accepted + pushSummary.accepted,
            conflicts: pullSummary.conflicts + pushSummary.conflicts,
            rejected: pullSummary.rejected + pushSummary.rejected,
            pendingSummary: pullSummary.pendingSummary.adding(pushSummary.pendingSummary),
            lastCursor: pushSummary.lastCursor,
            completedAt: pushSummary.completedAt
        )
        var nextState = stateStore.load()
        nextState.lastSyncSummary = summary
        try stateStore.save(nextState)
        return summary
    }
}
