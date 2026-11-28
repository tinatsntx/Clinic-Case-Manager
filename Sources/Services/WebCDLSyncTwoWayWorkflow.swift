import Foundation
import SwiftData

private extension WebCDLSyncAutomaticConflictResolutionResult {
    func adding(_ other: WebCDLSyncAutomaticConflictResolutionResult) -> WebCDLSyncAutomaticConflictResolutionResult {
        WebCDLSyncAutomaticConflictResolutionResult(
            attempted: attempted + other.attempted,
            resolvedUsingIPhone: resolvedUsingIPhone + other.resolvedUsingIPhone,
            resolvedUsingWeb: resolvedUsingWeb + other.resolvedUsingWeb,
            skipped: skipped + other.skipped,
            pendingItemsRemaining: other.pendingItemsRemaining
        )
    }
}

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
    private let maxPushBatchesPerSync: Int
    private let honorRetryBackoff: Bool
    private let improvementRecorder: any ImprovementEventRecording
    private let canApplyConflictResolution: @MainActor () -> Bool

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        clientId: String,
        sourceDeviceId: String? = nil,
        client: WebCDLSyncClienting,
        backendIdentifier: String = WebCDLSyncClient.defaultBackendURLString,
        stateStore: WebCDLSyncStateStore? = nil,
        now: @escaping () -> Date = Date.init,
        maxPushChangesPerRequest: Int = 100,
        maxPushBatchesPerSync: Int = 20,
        honorRetryBackoff: Bool = false,
        improvementRecorder: any ImprovementEventRecording = ImprovementEventOutbox.shared,
        canApplyConflictResolution: @escaping @MainActor () -> Bool = { false }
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
        self.maxPushBatchesPerSync = max(1, maxPushBatchesPerSync)
        self.honorRetryBackoff = honorRetryBackoff
        self.improvementRecorder = improvementRecorder
        self.canApplyConflictResolution = canApplyConflictResolution
    }

    func sync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        let workflowRunId = UUID()
        let startedAt = now()
        do {
            let summary = try await performSync(
                in: context,
                localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
            )
            let completedAt = now()
            if summary.status == .synced {
                ImprovementInstrumentationService.recordSyncSuccess(
                    conflictCount: summary.conflicts,
                    duration: max(0, completedAt.timeIntervalSince(startedAt)),
                    workflowRunId: workflowRunId,
                    occurredAt: completedAt,
                    recorder: improvementRecorder
                )
            }
            return summary
        } catch {
            let failedAt = now()
            ImprovementInstrumentationService.recordSyncFailure(
                error,
                duration: max(0, failedAt.timeIntervalSince(startedAt)),
                workflowRunId: workflowRunId,
                occurredAt: failedAt,
                recorder: improvementRecorder
            )
            throw error
        }
    }

    private func performSync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool
    ) async throws -> WebCDLSyncSummary {

        let pullWorkflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: clientId,
            client: client,
            backendIdentifier: backendIdentifier,
            stateStore: stateStore,
            now: now
        )
        do {
            if stateStore.load().rebaselinePending {
                return try await pullWorkflow.applyPages(in: context)
            }
            return try await performSync(
                in: context,
                localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot,
                pullWorkflow: pullWorkflow
            )
        } catch {
            return try await pullWorkflow.recover(from: error, in: context)
        }
    }

    private func performSync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool,
        pullWorkflow: WebCDLSyncPullApplyWorkflow
    ) async throws -> WebCDLSyncSummary {
        WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            in: context,
            stateStore: stateStore
        )

        let resolver = WebCDLSyncConflictResolutionService(
            clientId: clientId,
            sourceDeviceId: sourceDeviceId,
            client: client,
            stateStore: stateStore,
            now: now,
            canApplyConflictResolution: canApplyConflictResolution
        )
        var automaticResolution = WebCDLSyncAutomaticConflictResolutionResult(
            attempted: 0,
            resolvedUsingIPhone: 0,
            resolvedUsingWeb: 0,
            skipped: 0,
            pendingItemsRemaining: 0
        )
        if stateStore.load().pendingItems.contains(where: { $0.stableId != nil }) {
            automaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
            if stateStore.load().pendingItems.contains(where: { $0.stableId != nil }) {
                return try preexistingPendingReviewSummary(automaticResolution: automaticResolution)
            }
        }

        var pullSummary = try await pullWorkflow.applyPages(in: context)
        if stateStore.load().rebaselinePending { return pullSummary }
        if pullSummary.pulledChangesPendingApply > 0 {
            let pulledAutomaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
            automaticResolution = automaticResolution.adding(pulledAutomaticResolution)
            if pulledAutomaticResolution.pendingItemsRemaining > 0 {
                return summaryWithAutomaticResolution(
                    pullSummary,
                    automaticResolution: automaticResolution
                )
            }
            pullSummary = try await pullWorkflow.applyPages(in: context)
            if pullSummary.pulledChangesPendingApply > 0 {
                return summaryWithAutomaticResolution(
                    pullSummary,
                    automaticResolution: automaticResolution
                )
            }
        }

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
        let pushSummary = try await pushLocalChangesUntilDrained(
            in: context,
            coordinator: coordinator,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let restored = pushSummary.rejected > 0 ? try await resolver.restoreDeniedArchives(in: context) : 0
        var postPushAutomaticResolution = WebCDLSyncAutomaticConflictResolutionResult(
            attempted: 0,
            resolvedUsingIPhone: 0,
            resolvedUsingWeb: 0,
            skipped: 0,
            pendingItemsRemaining: stateStore.load().pendingItems.count
        )
        if pushSummary.pendingSummary.pushConflicts > 0 {
            postPushAutomaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
        }
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullSummary.pulledCases + pushSummary.pulledCases + restored,
            pulledTombstones: pullSummary.pulledTombstones + pushSummary.pulledTombstones,
            pulledChangesPendingApply: postPushAutomaticResolution.pendingItemsRemaining,
            localCasesScanned: pushSummary.localCasesScanned,
            preparedLocalChanges: pushSummary.preparedLocalChanges,
            unsyncableLocalCasesNotSent: pushSummary.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: pushSummary.unchangedLocalCasesNotSent,
            accepted: pullSummary.accepted + pushSummary.accepted + restored + automaticResolution.resolved + postPushAutomaticResolution.resolved,
            conflicts: pullSummary.conflicts + pushSummary.conflicts,
            rejected: pullSummary.rejected + pushSummary.rejected,
            pendingSummary: pullSummary.pendingSummary.adding(pushSummary.pendingSummary),
            conflictsResolved: pullSummary.conflictsResolved + pushSummary.conflictsResolved + automaticResolution.resolved + postPushAutomaticResolution.resolved,
            resolvedUsingIPhone: pullSummary.resolvedUsingIPhone + pushSummary.resolvedUsingIPhone + automaticResolution.resolvedUsingIPhone + postPushAutomaticResolution.resolvedUsingIPhone,
            resolvedUsingWeb: pullSummary.resolvedUsingWeb + pushSummary.resolvedUsingWeb + automaticResolution.resolvedUsingWeb + postPushAutomaticResolution.resolvedUsingWeb,
            lastCursor: stateStore.load().lastPullCursor,
            completedAt: pushSummary.completedAt
        )
        var nextState = stateStore.load()
        nextState.lastSyncSummary = summary
        try stateStore.save(nextState)
        return summary
    }

    private func preexistingPendingReviewSummary(
        automaticResolution: WebCDLSyncAutomaticConflictResolutionResult
    ) throws -> WebCDLSyncSummary {
        let state = stateStore.load()
        let pendingCount = state.pendingItems.count
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: 0,
            pulledTombstones: 0,
            pulledChangesPendingApply: pendingCount,
            localCasesScanned: 0,
            preparedLocalChanges: 0,
            accepted: automaticResolution.resolved,
            conflicts: 0,
            rejected: 0,
            pendingSummary: WebCDLSyncPendingSummary(
                pulledChangesNeedingApply: pendingCount,
                conflictingPulledChanges: 0,
                skippedExistingInserts: 0,
                skippedMissingUpdates: 0,
                skippedLocallyChangedUpdates: 0,
                skippedArchives: 0,
                additionalPullPages: 0,
                postPushServerChanges: 0,
                pushConflicts: 0,
                pushRejected: 0
            ),
            conflictsResolved: automaticResolution.resolved,
            resolvedUsingIPhone: automaticResolution.resolvedUsingIPhone,
            resolvedUsingWeb: automaticResolution.resolvedUsingWeb,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )
        var nextState = state
        nextState.lastSyncSummary = summary
        try stateStore.save(nextState)
        return summary
    }

    private func pushLocalChangesUntilDrained(
        in context: ModelContext,
        coordinator: WebCDLSyncCoordinator,
        localCasesAreCompleteSnapshot: Bool
    ) async throws -> WebCDLSyncSummary {
        var summary: WebCDLSyncSummary?

        for _ in 0..<maxPushBatchesPerSync {
            let localCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let nextSummary = try await coordinator.syncNow(
                localCases: localCases,
                localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
            )
            summary = summary.map { aggregatePushSummary($0, nextSummary) } ?? nextSummary

            guard shouldContinuePushDrain(after: nextSummary) else {
                break
            }
        }

        return summary ?? .disabled()
    }

    private func shouldContinuePushDrain(after summary: WebCDLSyncSummary) -> Bool {
        summary.status == .synced
            && summary.pulledChangesPendingApply == 0
            && summary.conflicts == 0
            && summary.rejected == 0
            && summary.accepted > 0
            && summary.preparedLocalChanges >= maxPushChangesPerRequest
            && summary.retriablePending == 0
            && summary.nonRetriablePending == 0
    }

    private func aggregatePushSummary(
        _ current: WebCDLSyncSummary,
        _ next: WebCDLSyncSummary
    ) -> WebCDLSyncSummary {
        WebCDLSyncSummary(
            status: next.status,
            pulledCases: current.pulledCases + next.pulledCases,
            pulledTombstones: current.pulledTombstones + next.pulledTombstones,
            pulledChangesPendingApply: next.pulledChangesPendingApply,
            localCasesScanned: next.localCasesScanned,
            preparedLocalChanges: current.preparedLocalChanges + next.preparedLocalChanges,
            unsyncableLocalCasesNotSent: next.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: next.unchangedLocalCasesNotSent,
            accepted: current.accepted + next.accepted,
            conflicts: current.conflicts + next.conflicts,
            rejected: current.rejected + next.rejected,
            pendingSummary: current.pendingSummary.adding(next.pendingSummary),
            conflictsResolved: current.conflictsResolved + next.conflictsResolved,
            resolvedUsingIPhone: current.resolvedUsingIPhone + next.resolvedUsingIPhone,
            resolvedUsingWeb: current.resolvedUsingWeb + next.resolvedUsingWeb,
            retriablePending: next.retriablePending,
            nonRetriablePending: next.nonRetriablePending,
            nextRetryAt: next.nextRetryAt,
            lastRetryReason: next.lastRetryReason,
            lastCursor: next.lastCursor,
            completedAt: next.completedAt
        )
    }

    private func summaryWithAutomaticResolution(
        _ summary: WebCDLSyncSummary,
        automaticResolution: WebCDLSyncAutomaticConflictResolutionResult
    ) -> WebCDLSyncSummary {
        WebCDLSyncSummary(
            status: summary.status,
            pulledCases: summary.pulledCases,
            pulledTombstones: summary.pulledTombstones,
            pulledChangesPendingApply: automaticResolution.pendingItemsRemaining,
            localCasesScanned: summary.localCasesScanned,
            preparedLocalChanges: summary.preparedLocalChanges,
            unsyncableLocalCasesNotSent: summary.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: summary.unchangedLocalCasesNotSent,
            accepted: summary.accepted + automaticResolution.resolved,
            conflicts: summary.conflicts,
            rejected: summary.rejected,
            pendingSummary: summary.pendingSummary,
            conflictsResolved: summary.conflictsResolved + automaticResolution.resolved,
            resolvedUsingIPhone: summary.resolvedUsingIPhone + automaticResolution.resolvedUsingIPhone,
            resolvedUsingWeb: summary.resolvedUsingWeb + automaticResolution.resolvedUsingWeb,
            retriablePending: summary.retriablePending,
            nonRetriablePending: summary.nonRetriablePending,
            nextRetryAt: summary.nextRetryAt,
            lastRetryReason: summary.lastRetryReason,
            lastCursor: stateStore.load().lastPullCursor,
            completedAt: summary.completedAt
        )
    }
}
