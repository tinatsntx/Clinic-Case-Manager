import BackgroundTasks
import Foundation
import SwiftData

final class WebCDLSyncBackgroundRefreshScheduler {
    enum SkipReason: Equatable {
        case featureDisabled
        case backgroundPullRefreshDisabled
        case backgroundSyncDisabled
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

    enum ScheduleResult: Equatable {
        case skipped(SkipReason)
        case scheduled(Date)
        case cancelled
        case failed(String)
    }

    enum RefreshResult: Equatable {
        case skipped(SkipReason)
        case refreshed(WebCDLSyncSummary)
        case failed(String)
    }

    typealias SubmitAction = @MainActor (String, Date) throws -> Void
    typealias CancelAction = @MainActor (String) -> Void
    typealias PendingItemsProvider = @MainActor (WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem]
    typealias StateProvider = @MainActor (WebCDLSyncConnectionSettings) -> WebCDLSyncState
    typealias RefreshAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias UploadRetryAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias PendingReviewRecoveryAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings, Date) async -> Void

    static let shared = WebCDLSyncBackgroundRefreshScheduler()
    static let taskIdentifier = "com.tinatsntx.cliniccasemanageragent.web-cdl-sync-refresh"
    static let earliestRefreshInterval: TimeInterval = 15 * 60

    static let lastAttemptDefaultsKey = "WebCDLSyncBackgroundRefreshLastAttemptAt"
    static let lastSuccessDefaultsKey = "WebCDLSyncBackgroundRefreshLastSuccessAt"
    static let failureCountDefaultsKey = "WebCDLSyncBackgroundRefreshFailureCount"
    static let lastEvaluationDefaultsKey = "WebCDLSyncBackgroundRefreshLastEvaluationAt"
    static let lastOutcomeDefaultsKey = "WebCDLSyncBackgroundRefreshLastOutcome"
    static let lastDetailDefaultsKey = "WebCDLSyncBackgroundRefreshLastDetail"
    static let lastTriggerDefaultsKey = "WebCDLSyncBackgroundRefreshLastTrigger"
    static let uploadLastEvaluationDefaultsKey = "WebCDLSyncBackgroundUploadLastEvaluationAt"
    static let uploadLastSuccessDefaultsKey = "WebCDLSyncBackgroundUploadLastSuccessAt"
    static let uploadLastOutcomeDefaultsKey = "WebCDLSyncBackgroundUploadLastOutcome"
    static let uploadLastDetailDefaultsKey = "WebCDLSyncBackgroundUploadLastDetail"
    static let uploadLastTriggerDefaultsKey = "WebCDLSyncBackgroundUploadLastTrigger"
    static let uploadPreparedDefaultsKey = "WebCDLSyncBackgroundUploadPrepared"
    static let uploadAcceptedDefaultsKey = "WebCDLSyncBackgroundUploadAccepted"
    static let uploadConflictsDefaultsKey = "WebCDLSyncBackgroundUploadConflicts"
    static let uploadRejectedDefaultsKey = "WebCDLSyncBackgroundUploadRejected"

    private let isEnabled: Bool
    private let defaults: UserDefaults
    private let now: () -> Date
    private let submit: SubmitAction
    private let cancel: CancelAction
    private let runGate: WebCDLSyncRunGate
    private let pendingItemsProvider: PendingItemsProvider
    private let stateProvider: StateProvider
    private let refreshAction: RefreshAction
    private let uploadRetryAction: UploadRetryAction
    private let pendingReviewRecoveryAction: PendingReviewRecoveryAction

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        defaults: UserDefaults = .standard,
        now: @escaping () -> Date = Date.init,
        submit: @escaping SubmitAction = WebCDLSyncBackgroundRefreshScheduler.submitRequest,
        cancel: @escaping CancelAction = WebCDLSyncBackgroundRefreshScheduler.cancelRequest,
        runGate: WebCDLSyncRunGate = .shared,
        pendingItemsProvider: @escaping PendingItemsProvider = { settings in
            WebCDLSyncBackgroundRefreshScheduler.loadPendingItems(settings: settings)
        },
        stateProvider: @escaping StateProvider = { settings in
            WebCDLSyncBackgroundRefreshScheduler.loadState(settings: settings)
        },
        refreshAction: @escaping RefreshAction = { context, settings in
            try await WebCDLSyncBackgroundRefreshScheduler.runPullOnlyRefresh(
                context: context,
                settings: settings
            )
        },
        uploadRetryAction: @escaping UploadRetryAction = { context, settings in
            try await WebCDLSyncBackgroundRefreshScheduler.runTrackedPendingUploadRetry(
                context: context,
                settings: settings
            )
        },
        pendingReviewRecoveryAction: @escaping PendingReviewRecoveryAction = { context, settings, date in
            await WebCDLSyncPendingReviewRecovery.recoverAndResolveIfPossible(
                in: context,
                settings: settings,
                at: date
            )
        }
    ) {
        self.isEnabled = isEnabled
        self.defaults = defaults
        self.now = now
        self.submit = submit
        self.cancel = cancel
        self.runGate = runGate
        self.pendingItemsProvider = pendingItemsProvider
        self.stateProvider = stateProvider
        self.refreshAction = refreshAction
        self.uploadRetryAction = uploadRetryAction
        self.pendingReviewRecoveryAction = pendingReviewRecoveryAction
    }

    @MainActor
    @discardableResult
    func scheduleIfEligible(settings: WebCDLSyncConnectionSettings = WebCDLSyncConnectionSettings()) -> ScheduleResult {
        let currentDate = now()

        switch safetySkipReason(settings: settings) {
        case .some(let reason):
            cancel(Self.taskIdentifier)
            recordStatus(outcome: .skipped, detail: Self.safeDetail(for: reason), at: currentDate, reason: "schedule")
            recordBackgroundUploadStatusIfNeeded(reason, at: currentDate, trigger: "schedule")
            return .skipped(reason)
        case .none:
            break
        }

        let earliestBeginDate = currentDate.addingTimeInterval(Self.earliestRefreshInterval)
        do {
            try submit(Self.taskIdentifier, earliestBeginDate)
            return .scheduled(earliestBeginDate)
        } catch {
            return .failed("Could not schedule background web refresh.")
        }
    }

    @MainActor
    @discardableResult
    func cancelPendingRequest() -> ScheduleResult {
        cancel(Self.taskIdentifier)
        return .cancelled
    }

    @MainActor
    @discardableResult
    func runRefresh(container: ModelContainer) async -> RefreshResult {
        defer {
            _ = scheduleIfEligible()
        }
        let context = ModelContext(container)
        let settings = WebCDLSyncConnectionSettings()
        return await runRefresh(in: context, settings: settings, reason: "background_refresh")
    }

    @MainActor
    func runRefresh(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings = .shared,
        reason: String
    ) async -> RefreshResult {
        let currentDate = now()

        await settings.recoverOIDCSyncScopeIfPossible()
        await pendingReviewRecoveryAction(context, settings, currentDate)
        if let skipReason = safetySkipReason(settings: settings) {
            return skip(skipReason, at: currentDate, trigger: reason)
        }
        if !settings.backgroundPullRefreshEnabled,
           settings.backgroundUploadRetryEnabled,
           let uploadSkipReason = backgroundUploadSkipReason(settings: settings, requireDue: true) {
            return skip(uploadSkipReason, at: currentDate, trigger: reason)
        }

        do {
            let summary = try await runGate.run {
                defaults.set(currentDate, forKey: Self.lastAttemptDefaultsKey)
                var summaries: [WebCDLSyncSummary] = []
                if settings.backgroundPullRefreshEnabled {
                    let refresh = try await refreshAction(context, settings)
                    if refresh.replayedFeed { return refresh }
                    summaries.append(refresh)
                }
                if settings.backgroundUploadRetryEnabled {
                    if let uploadSkipReason = backgroundUploadSkipReason(settings: settings, requireDue: true) {
                        recordBackgroundUploadStatus(
                            outcome: .skipped,
                            detail: Self.safeDetail(for: uploadSkipReason),
                            at: now(),
                            reason: reason
                        )
                    } else {
                        do {
                            let uploadSummary = try await uploadRetryAction(context, settings)
                            summaries.append(uploadSummary)
                            recordBackgroundUploadStatus(
                                outcome: .refreshed,
                                detail: Self.safeBackgroundUploadDetail(for: uploadSummary),
                                at: now(),
                                reason: reason,
                                summary: uploadSummary
                            )
                        } catch {
                            let message = Self.safeMessage(for: error)
                            recordBackgroundUploadStatus(
                                outcome: .failed,
                                detail: message,
                                at: now(),
                                reason: reason
                            )
                            throw error
                        }
                    }
                }
                return Self.combinedSummary(summaries, completedAt: now())
            }
            let successDate = now()
            defaults.set(successDate, forKey: Self.lastSuccessDefaultsKey)
            defaults.set(0, forKey: Self.failureCountDefaultsKey)
            recordStatus(
                outcome: .refreshed,
                detail: Self.safeDetail(for: summary),
                at: successDate,
                reason: reason
            )
            return .refreshed(summary)
        } catch WebCDLSyncRunGateError.syncAlreadyRunning {
            return skip(.syncAlreadyRunning, at: now(), trigger: reason)
        } catch {
            let nextFailureCount = defaults.integer(forKey: Self.failureCountDefaultsKey) + 1
            defaults.set(nextFailureCount, forKey: Self.failureCountDefaultsKey)
            let message = Self.safeMessage(for: error)
            recordStatus(outcome: .failed, detail: message, at: now(), reason: reason)
            return .failed(message)
        }
    }

    static func statusSnapshot(defaults: UserDefaults = .standard) -> WebCDLSyncBackgroundRefreshStatus {
        WebCDLSyncBackgroundRefreshStatus(
            evaluatedAt: defaults.object(forKey: lastEvaluationDefaultsKey) as? Date,
            attemptedAt: defaults.object(forKey: lastAttemptDefaultsKey) as? Date,
            succeededAt: defaults.object(forKey: lastSuccessDefaultsKey) as? Date,
            outcome: WebCDLSyncBackgroundRefreshStatus.Outcome(
                rawValue: defaults.string(forKey: lastOutcomeDefaultsKey) ?? ""
            ) ?? .none,
            detail: defaults.string(forKey: lastDetailDefaultsKey),
            trigger: defaults.string(forKey: lastTriggerDefaultsKey),
            failureCount: defaults.integer(forKey: failureCountDefaultsKey)
        )
    }

    static func backgroundUploadStatusSnapshot(defaults: UserDefaults = .standard) -> WebCDLSyncBackgroundUploadStatus {
        WebCDLSyncBackgroundUploadStatus(
            evaluatedAt: defaults.object(forKey: uploadLastEvaluationDefaultsKey) as? Date,
            succeededAt: defaults.object(forKey: uploadLastSuccessDefaultsKey) as? Date,
            outcome: WebCDLSyncBackgroundUploadStatus.Outcome(
                rawValue: defaults.string(forKey: uploadLastOutcomeDefaultsKey) ?? ""
            ) ?? .none,
            detail: defaults.string(forKey: uploadLastDetailDefaultsKey),
            trigger: defaults.string(forKey: uploadLastTriggerDefaultsKey),
            prepared: defaults.integer(forKey: uploadPreparedDefaultsKey),
            accepted: defaults.integer(forKey: uploadAcceptedDefaultsKey),
            conflicts: defaults.integer(forKey: uploadConflictsDefaultsKey),
            rejected: defaults.integer(forKey: uploadRejectedDefaultsKey)
        )
    }

    static func clearStatus(defaults: UserDefaults = .standard) {
        for key in [
            lastAttemptDefaultsKey,
            lastSuccessDefaultsKey,
            failureCountDefaultsKey,
            lastEvaluationDefaultsKey,
            lastOutcomeDefaultsKey,
            lastDetailDefaultsKey,
            lastTriggerDefaultsKey,
            uploadLastEvaluationDefaultsKey,
            uploadLastSuccessDefaultsKey,
            uploadLastOutcomeDefaultsKey,
            uploadLastDetailDefaultsKey,
            uploadLastTriggerDefaultsKey,
            uploadPreparedDefaultsKey,
            uploadAcceptedDefaultsKey,
            uploadConflictsDefaultsKey,
            uploadRejectedDefaultsKey
        ] {
            defaults.removeObject(forKey: key)
        }
    }

    @MainActor
    private func safetySkipReason(settings: WebCDLSyncConnectionSettings) -> SkipReason? {
        guard isEnabled else {
            return .featureDisabled
        }
        guard settings.backgroundPullRefreshEnabled || settings.backgroundUploadRetryEnabled else {
            return .backgroundSyncDisabled
        }
        guard !settings.isPaused else {
            return .paused
        }
        guard !settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return .missingAccountIdentifier
        }
        guard settings.hasStoredToken else {
            return .missingAuthToken
        }
        guard settings.completeSnapshotSyncApproved else {
            return .syncTargetNotApproved
        }

        let pendingItems = pendingItemsProvider(settings)
        guard pendingItems.isEmpty else {
            return .pendingReviewItems(pendingItems.count)
        }
        if !settings.backgroundPullRefreshEnabled,
           settings.backgroundUploadRetryEnabled,
           let uploadSkipReason = backgroundUploadSkipReason(settings: settings, requireDue: false) {
            return uploadSkipReason
        }
        return nil
    }

    @MainActor
    private func backgroundUploadSkipReason(
        settings: WebCDLSyncConnectionSettings,
        requireDue: Bool
    ) -> SkipReason? {
        let state = stateProvider(settings)
        let snapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: now())
        guard snapshot.retriablePending > 0 else {
            return .noRetriablePendingChanges
        }
        guard state.lastSuccessfulSyncAt != nil else {
            return .requiresManualSyncBaseline
        }
        if requireDue, snapshot.dueNow == 0 {
            return .retryNotDue(snapshot.nextRetryAt ?? now())
        }
        return nil
    }

    private func skip(_ reason: SkipReason, at date: Date, trigger triggerReason: String) -> RefreshResult {
        recordStatus(
            outcome: .skipped,
            detail: Self.safeDetail(for: reason),
            at: date,
            reason: triggerReason
        )
        recordBackgroundUploadStatusIfNeeded(reason, at: date, trigger: triggerReason)
        return .skipped(reason)
    }

    private func recordStatus(
        outcome: WebCDLSyncBackgroundRefreshStatus.Outcome,
        detail: String,
        at date: Date,
        reason: String
    ) {
        defaults.set(date, forKey: Self.lastEvaluationDefaultsKey)
        defaults.set(outcome.rawValue, forKey: Self.lastOutcomeDefaultsKey)
        defaults.set(detail, forKey: Self.lastDetailDefaultsKey)
        defaults.set(Self.safeTriggerReason(reason), forKey: Self.lastTriggerDefaultsKey)
    }

    private func recordBackgroundUploadStatus(
        outcome: WebCDLSyncBackgroundUploadStatus.Outcome,
        detail: String,
        at date: Date,
        reason: String,
        summary: WebCDLSyncSummary? = nil
    ) {
        defaults.set(date, forKey: Self.uploadLastEvaluationDefaultsKey)
        defaults.set(outcome.rawValue, forKey: Self.uploadLastOutcomeDefaultsKey)
        defaults.set(detail, forKey: Self.uploadLastDetailDefaultsKey)
        defaults.set(Self.safeTriggerReason(reason), forKey: Self.uploadLastTriggerDefaultsKey)
        if outcome == .refreshed {
            defaults.set(date, forKey: Self.uploadLastSuccessDefaultsKey)
        }
        defaults.set(summary?.preparedLocalChanges ?? 0, forKey: Self.uploadPreparedDefaultsKey)
        defaults.set(summary?.accepted ?? 0, forKey: Self.uploadAcceptedDefaultsKey)
        defaults.set(summary?.conflicts ?? 0, forKey: Self.uploadConflictsDefaultsKey)
        defaults.set(summary?.rejected ?? 0, forKey: Self.uploadRejectedDefaultsKey)
    }

    private func recordBackgroundUploadStatusIfNeeded(
        _ reason: SkipReason,
        at date: Date,
        trigger: String
    ) {
        switch reason {
        case .noRetriablePendingChanges, .requiresManualSyncBaseline, .retryNotDue(_):
            recordBackgroundUploadStatus(
                outcome: .skipped,
                detail: Self.safeDetail(for: reason),
                at: date,
                reason: trigger
            )
        case .featureDisabled,
             .backgroundPullRefreshDisabled,
             .backgroundSyncDisabled,
             .paused,
             .missingAccountIdentifier,
             .missingAuthToken,
             .syncTargetNotApproved,
             .pendingReviewItems(_),
             .syncAlreadyRunning:
            break
        }
    }

    @MainActor
    private static func submitRequest(identifier: String, earliestBeginDate: Date) throws {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = earliestBeginDate
        try BGTaskScheduler.shared.submit(request)
    }

    @MainActor
    private static func cancelRequest(identifier: String) {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
    }

    @MainActor
    private static func loadPendingItems(settings: WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem] {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return [] }
        return WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        ).load().pendingItems
    }

    @MainActor
    private static func loadState(settings: WebCDLSyncConnectionSettings) -> WebCDLSyncState {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else { return .empty }
        return WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        ).load()
    }

    @MainActor
    private static func runPullOnlyRefresh(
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
        return try await runner.refreshFromServerOnly(in: context)
    }

    @MainActor
    private static func runTrackedPendingUploadRetry(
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

    private static func safeMessage(for error: Error) -> String {
        if let error = error as? WebCDLSyncManualActionError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncConnectionError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncError {
            return error.userMessage
        }
        return "Background web refresh failed. Open Settings and run Sync Now if you need an immediate update."
    }

    private static func safeDetail(for skipReason: SkipReason) -> String {
        switch skipReason {
        case .featureDisabled:
            return "Background web refresh is unavailable by configuration."
        case .backgroundPullRefreshDisabled:
            return "Background Web Refresh is off. No background task is scheduled."
        case .backgroundSyncDisabled:
            return "Background Web Refresh and Background Upload Pending Changes are off. No background task is scheduled."
        case .paused:
            return "Background web refresh is paused on this iPhone."
        case .missingAccountIdentifier:
            return "Background web refresh needs Microsoft sign-in or a saved backend account scope."
        case .missingAuthToken:
            return "Background web refresh needs a saved session token."
        case .syncTargetNotApproved:
            return "Background web refresh needs owner approval for this iPhone and backend target."
        case .pendingReviewItems(let count):
            let noun = count == 1 ? "item" : "items"
            return "\(count) pending review \(noun) still need manual choice after safe automatic cleanup."
        case .noRetriablePendingChanges:
            return "Background Upload Pending Changes has no retriable local ledger changes to send."
        case .requiresManualSyncBaseline:
            return "Background Upload Pending Changes needs one approved manual or foreground sync baseline first."
        case .retryNotDue(let date):
            return "Background Upload Pending Changes is waiting until \(date.formatted(date: .abbreviated, time: .shortened))."
        case .syncAlreadyRunning:
            return "Another web sync is already running."
        }
    }

    private static func safeBackgroundUploadDetail(for summary: WebCDLSyncSummary) -> String {
        "Background pending upload: prepared \(summary.preparedLocalChanges), accepted \(summary.accepted), conflicts \(summary.conflicts), rejected \(summary.rejected)."
    }

    private static func safeDetail(for summary: WebCDLSyncSummary) -> String {
        "Background task: pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), prepared \(summary.preparedLocalChanges) tracked upload\(summary.preparedLocalChanges == 1 ? "" : "s"), not eligible \(summary.unsyncableLocalCasesNotSent), accepted \(summary.accepted), pending \(summary.pulledChangesPendingApply), conflicts \(summary.conflicts), rejected \(summary.rejected)."
    }

    private static func safeTriggerReason(_ reason: String) -> String {
        switch reason {
        case "background_refresh", "background_refresh_enabled", "background_upload_retry_enabled", "schedule", "test":
            return reason
        default:
            return "custom"
        }
    }

    private static func combinedSummary(
        _ summaries: [WebCDLSyncSummary],
        completedAt: Date
    ) -> WebCDLSyncSummary {
        guard let first = summaries.first else {
            return WebCDLSyncSummary(
                status: .synced,
                pulledCases: 0,
                pulledTombstones: 0,
                pulledChangesPendingApply: 0,
                preparedLocalChanges: 0,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                lastCursor: nil,
                completedAt: completedAt
            )
        }
        return summaries.dropFirst().reduce(first) { partial, next in
            WebCDLSyncSummary(
                status: .synced,
                pulledCases: partial.pulledCases + next.pulledCases,
                pulledTombstones: partial.pulledTombstones + next.pulledTombstones,
                pulledChangesPendingApply: partial.pulledChangesPendingApply + next.pulledChangesPendingApply,
                localCasesScanned: partial.localCasesScanned + next.localCasesScanned,
                preparedLocalChanges: partial.preparedLocalChanges + next.preparedLocalChanges,
                unsyncableLocalCasesNotSent: partial.unsyncableLocalCasesNotSent + next.unsyncableLocalCasesNotSent,
                unchangedLocalCasesNotSent: partial.unchangedLocalCasesNotSent + next.unchangedLocalCasesNotSent,
                accepted: partial.accepted + next.accepted,
                conflicts: partial.conflicts + next.conflicts,
                rejected: partial.rejected + next.rejected,
                pendingSummary: partial.pendingSummary.adding(next.pendingSummary),
                retriablePending: next.retriablePending,
                nonRetriablePending: next.nonRetriablePending,
                nextRetryAt: next.nextRetryAt ?? partial.nextRetryAt,
                lastRetryReason: next.lastRetryReason ?? partial.lastRetryReason,
                lastCursor: next.lastCursor ?? partial.lastCursor,
                completedAt: next.completedAt ?? partial.completedAt ?? completedAt
            )
        }
    }

}

struct WebCDLSyncBackgroundRefreshStatus: Equatable {
    enum Outcome: String {
        case none
        case skipped
        case refreshed
        case failed
    }

    var evaluatedAt: Date?
    var attemptedAt: Date?
    var succeededAt: Date?
    var outcome: Outcome
    var detail: String?
    var trigger: String?
    var failureCount: Int

    var title: String {
        switch outcome {
        case .none:
            return "No background web refresh yet"
        case .skipped:
            return "Last background web refresh skipped"
        case .refreshed:
            return "Last background web refresh completed"
        case .failed:
            return "Last background web refresh failed"
        }
    }

    var isEmpty: Bool {
        evaluatedAt == nil && attemptedAt == nil && succeededAt == nil && outcome == .none
    }
}

struct WebCDLSyncBackgroundUploadStatus: Equatable {
    enum Outcome: String {
        case none
        case skipped
        case refreshed
        case failed
    }

    var evaluatedAt: Date?
    var succeededAt: Date?
    var outcome: Outcome
    var detail: String?
    var trigger: String?
    var prepared: Int
    var accepted: Int
    var conflicts: Int
    var rejected: Int

    var title: String {
        switch outcome {
        case .none:
            return "No background pending upload yet"
        case .skipped:
            return "Last background pending upload skipped"
        case .refreshed:
            return "Last background pending upload completed"
        case .failed:
            return "Last background pending upload failed"
        }
    }

    var isEmpty: Bool {
        evaluatedAt == nil && succeededAt == nil && outcome == .none
    }
}
