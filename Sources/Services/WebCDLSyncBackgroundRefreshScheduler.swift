import BackgroundTasks
import Foundation
import SwiftData

final class WebCDLSyncBackgroundRefreshScheduler {
    enum SkipReason: Equatable {
        case featureDisabled
        case backgroundPullRefreshDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
        case syncTargetNotApproved
        case pendingReviewItems(Int)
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
    typealias RefreshAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary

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

    private let isEnabled: Bool
    private let defaults: UserDefaults
    private let now: () -> Date
    private let submit: SubmitAction
    private let cancel: CancelAction
    private let runGate: WebCDLSyncRunGate
    private let pendingItemsProvider: PendingItemsProvider
    private let refreshAction: RefreshAction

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
        refreshAction: @escaping RefreshAction = { context, settings in
            try await WebCDLSyncBackgroundRefreshScheduler.runPullOnlyRefresh(
                context: context,
                settings: settings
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
        self.refreshAction = refreshAction
    }

    @MainActor
    @discardableResult
    func scheduleIfEligible(settings: WebCDLSyncConnectionSettings = WebCDLSyncConnectionSettings()) -> ScheduleResult {
        let currentDate = now()

        switch safetySkipReason(settings: settings) {
        case .some(let reason):
            cancel(Self.taskIdentifier)
            recordStatus(outcome: .skipped, detail: Self.safeDetail(for: reason), at: currentDate, reason: "schedule")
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

        if let skipReason = safetySkipReason(settings: settings) {
            return skip(skipReason, at: currentDate, trigger: reason)
        }

        do {
            let summary = try await runGate.run {
                defaults.set(currentDate, forKey: Self.lastAttemptDefaultsKey)
                return try await refreshAction(context, settings)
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

    static func clearStatus(defaults: UserDefaults = .standard) {
        for key in [
            lastAttemptDefaultsKey,
            lastSuccessDefaultsKey,
            failureCountDefaultsKey,
            lastEvaluationDefaultsKey,
            lastOutcomeDefaultsKey,
            lastDetailDefaultsKey,
            lastTriggerDefaultsKey
        ] {
            defaults.removeObject(forKey: key)
        }
    }

    @MainActor
    private func safetySkipReason(settings: WebCDLSyncConnectionSettings) -> SkipReason? {
        guard isEnabled else {
            return .featureDisabled
        }
        guard settings.backgroundPullRefreshEnabled else {
            return .backgroundPullRefreshDisabled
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
        return nil
    }

    private func skip(_ reason: SkipReason, at date: Date, trigger triggerReason: String) -> RefreshResult {
        recordStatus(
            outcome: .skipped,
            detail: Self.safeDetail(for: reason),
            at: date,
            reason: triggerReason
        )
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
            completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved
        )
        return try await runner.refreshFromServerOnly(in: context)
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
        case .paused:
            return "Background web refresh is paused on this iPhone."
        case .missingAccountIdentifier:
            return "Background web refresh needs a saved local account label."
        case .missingAuthToken:
            return "Background web refresh needs a saved session token."
        case .syncTargetNotApproved:
            return "Background web refresh needs owner approval for this iPhone and backend target."
        case .pendingReviewItems(let count):
            let noun = count == 1 ? "item" : "items"
            return "\(count) pending review \(noun) must be reviewed before background web refresh can continue."
        case .syncAlreadyRunning:
            return "Another web sync is already running."
        }
    }

    private static func safeDetail(for summary: WebCDLSyncSummary) -> String {
        "Background refresh: pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), applied \(summary.accepted), pending \(summary.pulledChangesPendingApply), conflicts \(summary.conflicts), rejected \(summary.rejected)."
    }

    private static func safeTriggerReason(_ reason: String) -> String {
        switch reason {
        case "background_refresh", "background_refresh_enabled", "schedule", "test":
            return reason
        default:
            return "custom"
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
