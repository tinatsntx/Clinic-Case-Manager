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
    private let improvementUptime: () -> TimeInterval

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
        improvementUptime: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }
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
        self.improvementUptime = improvementUptime
    }

    func sync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }

        // One run per sync: workflow_started, then the sync_* events, then exactly one
        // workflow_completed / workflow_abandoned, all on the same workflowRunId.
        // Lifecycle durations come from the tracker's monotonic uptime, never from the
        // wall clock, so clock adjustments cannot distort the bucket.
        let run = ImprovementInstrumentationService.makeWorkflowRunTracker(
            workflow: .sync,
            recorder: improvementRecorder,
            uptime: improvementUptime,
            now: now
        )
        let workflowRunId = run.startIfNeeded()
        let startedAt = now()
        do {
            let summary = try await performSync(
                in: context,
                localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
            )
            let completedAt = now()
            let duration = max(0, completedAt.timeIntervalSince(startedAt))
            if summary.status == .synced {
                ImprovementInstrumentationService.recordSyncSuccess(
                    conflictCount: summary.conflicts,
                    duration: duration,
                    workflowRunId: workflowRunId,
                    occurredAt: completedAt,
                    recorder: improvementRecorder
                )
            }
            if let outcome = Self.lifecycleCompletionOutcome(for: summary) {
                // Stage `transport`: the only stage sync events use (server enum allows it),
                // and #165 promotion counts workflow_completed by event_type, not stage.
                run.complete(outcome: outcome, stage: .transport)
            } else {
                // Defensive: performSync currently always builds `.synced` summaries.
                run.abandon(stage: .transport, outcome: .notMeasured)
            }
            return summary
        } catch {
            let failedAt = now()
            let duration = max(0, failedAt.timeIntervalSince(startedAt))
            ImprovementInstrumentationService.recordSyncFailure(
                error,
                duration: duration,
                workflowRunId: workflowRunId,
                occurredAt: failedAt,
                recorder: improvementRecorder
            )
            run.abandon(
                stage: .transport,
                outcome: .retryableFailure,
                errorCode: ImprovementInstrumentationService.syncErrorCode(for: error)
            )
            throw error
        }
    }

    /// Outcome for the sync run's `workflow_completed`, or `nil` when the run should be
    /// abandoned instead (nothing ran: the summary is not `.synced`).
    /// `.success` only for a clean sync: zero conflicts, zero rejected, nothing left
    /// pending review/apply (including the pre-existing pending-review early return,
    /// which skips push entirely) and nothing waiting on retry. Anything else that still
    /// finished is `.partial`, so a blocked or half-applied sync never counts as success.
    nonisolated static func lifecycleCompletionOutcome(
        for summary: WebCDLSyncSummary
    ) -> ImprovementOutcomeCodeV1? {
        guard summary.status == .synced else { return nil }
        let pending = summary.pendingSummary
        let isClean = summary.conflicts == 0
            && summary.rejected == 0
            && summary.pulledChangesPendingApply == 0
            && pending.pulledChangesNeedingApply == 0
            && pending.conflictingPulledChanges == 0
            && pending.pushConflicts == 0
            && pending.pushRejected == 0
            && summary.retriablePending == 0
            && summary.nonRetriablePending == 0
        return isClean ? .success : .partial
    }

    private func performSync(
        in context: ModelContext,
        localCasesAreCompleteSnapshot: Bool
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
            now: now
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

        let pullWorkflow = WebCDLSyncPullApplyWorkflow(
            isEnabled: true,
            clientId: clientId,
            client: client,
            backendIdentifier: backendIdentifier,
            stateStore: stateStore,
            now: now
        )
        var pullSummary = try await pullWorkflow.applyPulledChanges(in: context)
        if pullSummary.pulledChangesPendingApply > 0 {
            let pulledAutomaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
            automaticResolution = automaticResolution.adding(pulledAutomaticResolution)
            if pulledAutomaticResolution.pendingItemsRemaining > 0 {
                return summaryWithAutomaticResolution(
                    pullSummary,
                    automaticResolution: automaticResolution
                )
            }
            pullSummary = try await pullWorkflow.applyPulledChanges(in: context)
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
            pulledCases: pullSummary.pulledCases + pushSummary.pulledCases,
            pulledTombstones: pullSummary.pulledTombstones + pushSummary.pulledTombstones,
            pulledChangesPendingApply: postPushAutomaticResolution.pendingItemsRemaining,
            localCasesScanned: pushSummary.localCasesScanned,
            preparedLocalChanges: pushSummary.preparedLocalChanges,
            unsyncableLocalCasesNotSent: pushSummary.unsyncableLocalCasesNotSent,
            unchangedLocalCasesNotSent: pushSummary.unchangedLocalCasesNotSent,
            accepted: pullSummary.accepted + pushSummary.accepted + automaticResolution.resolved + postPushAutomaticResolution.resolved,
            conflicts: pullSummary.conflicts + pushSummary.conflicts,
            rejected: pullSummary.rejected + pushSummary.rejected,
            pendingSummary: pullSummary.pendingSummary.adding(pushSummary.pendingSummary),
            conflictsResolved: pullSummary.conflictsResolved + pushSummary.conflictsResolved + automaticResolution.resolved + postPushAutomaticResolution.resolved,
            resolvedUsingIPhone: pullSummary.resolvedUsingIPhone + pushSummary.resolvedUsingIPhone + automaticResolution.resolvedUsingIPhone + postPushAutomaticResolution.resolvedUsingIPhone,
            resolvedUsingWeb: pullSummary.resolvedUsingWeb + pushSummary.resolvedUsingWeb + automaticResolution.resolvedUsingWeb + postPushAutomaticResolution.resolvedUsingWeb,
            // Forward the push drain's retry backlog so a sync deferred by retry backoff
            // is not reported (or counted by `lifecycleCompletionOutcome`) as clean.
            retriablePending: pushSummary.retriablePending,
            nonRetriablePending: pushSummary.nonRetriablePending,
            nextRetryAt: pushSummary.nextRetryAt,
            lastRetryReason: pushSummary.lastRetryReason,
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
