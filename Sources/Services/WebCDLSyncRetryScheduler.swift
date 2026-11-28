import Combine
import Foundation
import SwiftData

final class WebCDLSyncRetryScheduler: ObservableObject {
    enum SkipReason: Equatable {
        case featureDisabled
        case foregroundAutoSyncDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
        case syncTargetNotApproved
        case pendingReviewItems(Int)
        case noRetriablePendingChanges
        case requiresManualSyncBaseline
        case retryNotDue(Date)
        case syncAlreadyRunning
    }

    enum Result: Equatable {
        case skipped(SkipReason)
        case retried(WebCDLSyncSummary)
        case failed(String)
    }

    typealias RetryAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias StateStoreFactory = (String, String) -> WebCDLSyncStateStore
    typealias PendingReviewRecoveryAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings, WebCDLSyncStateStore, Date) async -> Void

    private let isEnabled: Bool
    private let now: () -> Date
    private let runGate: WebCDLSyncRunGate
    private let stateStoreFactory: StateStoreFactory
    private let pendingReviewRecoveryAction: PendingReviewRecoveryAction
    private let retryAction: RetryAction

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        now: @escaping () -> Date = Date.init,
        runGate: WebCDLSyncRunGate = .shared,
        stateStoreFactory: @escaping StateStoreFactory = { backendIdentifier, accountIdentifier in
            WebCDLSyncStateStore(
                backendIdentifier: backendIdentifier,
                accountIdentifier: accountIdentifier
            )
        },
        pendingReviewRecoveryAction: @escaping PendingReviewRecoveryAction = { context, settings, stateStore, date in
            await WebCDLSyncPendingReviewRecovery.recoverAndResolveIfPossible(
                in: context,
                settings: settings,
                stateStore: stateStore,
                at: date
            )
        },
        retryAction: @escaping RetryAction = { context, settings in
            try await WebCDLSyncRetryScheduler.runRetrySync(context: context, settings: settings)
        }
    ) {
        self.isEnabled = isEnabled
        self.now = now
        self.runGate = runGate
        self.stateStoreFactory = stateStoreFactory
        self.pendingReviewRecoveryAction = pendingReviewRecoveryAction
        self.retryAction = retryAction
    }

    @MainActor
    func runIfDue(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings = .shared
    ) async -> Result {
        let currentDate = now()
        guard isEnabled else { return .skipped(.featureDisabled) }
        guard settings.foregroundAutoSyncEnabled else { return .skipped(.foregroundAutoSyncDisabled) }
        guard !settings.isPaused else { return .skipped(.paused) }

        await settings.recoverOIDCSyncScopeIfPossible()
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return .skipped(.missingAccountIdentifier) }
        guard settings.hasStoredToken else { return .skipped(.missingAuthToken) }
        guard settings.completeSnapshotSyncApproved else { return .skipped(.syncTargetNotApproved) }

        let stateStore = stateStoreFactory(settings.backendURL, account)
        await pendingReviewRecoveryAction(context, settings, stateStore, currentDate)
        let state = stateStore.load()
        if !state.pendingItems.isEmpty {
            return .skipped(.pendingReviewItems(state.pendingItems.count))
        }

        let snapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: currentDate)
        guard snapshot.retriablePending > 0 else {
            return .skipped(.noRetriablePendingChanges)
        }
        guard state.lastSuccessfulSyncAt != nil else {
            return .skipped(.requiresManualSyncBaseline)
        }
        guard snapshot.dueNow > 0 else {
            return .skipped(.retryNotDue(snapshot.nextRetryAt ?? currentDate))
        }

        do {
            let summary = try await runGate.run {
                try await retryAction(context, settings)
            }
            return .retried(summary)
        } catch WebCDLSyncRunGateError.syncAlreadyRunning {
            return .skipped(.syncAlreadyRunning)
        } catch {
            return .failed(Self.safeMessage(for: error))
        }
    }

    @MainActor
    static func runRetrySync(
        context: ModelContext,
        settings: WebCDLSyncConnectionSettings
    ) async throws -> WebCDLSyncSummary {
        let runner = WebCDLSyncManualActionRunner(
            isEnabled: settings.syncFeatureEnabled,
            backendURLString: settings.backendURL,
            accountIdentifier: settings.accountIdentifier,
            bearerToken: settings.bearerToken,
            authTokenProvider: {
                try await settings.validAccessTokenForSync()
            },
            isPaused: settings.isPaused,
            completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
            deviceRecordPushEnabled: settings.deviceRecordPushAuthorization(),
            canApplyConflictResolution: settings.conflictResolutionAuthorization()
        )
        return try await runner.retryTrackedPendingChangesOnly(in: context)
    }

    static func safeMessage(for error: Error) -> String {
        if let error = error as? WebCDLSyncManualActionError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncConnectionError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncError {
            return error.userMessage
        }
        return "Could not retry pending web sync changes. Try again later."
    }
}
