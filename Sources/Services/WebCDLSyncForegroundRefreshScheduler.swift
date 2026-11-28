import Combine
import Foundation
import SwiftData

final class WebCDLSyncForegroundRefreshScheduler: ObservableObject {
    enum SkipReason: Equatable {
        case featureDisabled
        case foregroundAutoSyncDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
        case syncTargetNotApproved
        case pendingReviewItems(Int)
        case refreshNotDue
        case syncAlreadyRunning
    }

    enum Result: Equatable {
        case skipped(SkipReason)
        case refreshed(WebCDLSyncSummary)
        case failed(String)
    }

    struct Configuration {
        var refreshInterval: TimeInterval

        static let `default` = Configuration(refreshInterval: 60)
    }

    typealias RefreshAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias PendingItemsProvider = @MainActor (WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem]
    typealias PendingReviewRecoveryAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings, Date) async -> Void

    static let lastAttemptDefaultsKey = "WebCDLSyncForegroundRefreshLastAttemptAt"
    static let lastSuccessDefaultsKey = "WebCDLSyncForegroundRefreshLastSuccessAt"
    static let failureCountDefaultsKey = "WebCDLSyncForegroundRefreshFailureCount"
    static let lastEvaluationDefaultsKey = "WebCDLSyncForegroundRefreshLastEvaluationAt"
    static let lastOutcomeDefaultsKey = "WebCDLSyncForegroundRefreshLastOutcome"
    static let lastDetailDefaultsKey = "WebCDLSyncForegroundRefreshLastDetail"
    static let lastTriggerDefaultsKey = "WebCDLSyncForegroundRefreshLastTrigger"

    private let isEnabled: Bool
    private let configuration: Configuration
    private let defaults: UserDefaults
    private let now: () -> Date
    private let runGate: WebCDLSyncRunGate
    private let pendingItemsProvider: PendingItemsProvider
    private let pendingReviewRecoveryAction: PendingReviewRecoveryAction
    private let refreshAction: RefreshAction

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        configuration: Configuration = .default,
        defaults: UserDefaults = .standard,
        now: @escaping () -> Date = Date.init,
        runGate: WebCDLSyncRunGate = .shared,
        pendingItemsProvider: @escaping PendingItemsProvider = { settings in
            WebCDLSyncForegroundRefreshScheduler.loadPendingItems(settings: settings)
        },
        pendingReviewRecoveryAction: @escaping PendingReviewRecoveryAction = { context, settings, date in
            await WebCDLSyncPendingReviewRecovery.recoverAndResolveIfPossible(
                in: context,
                settings: settings,
                at: date
            )
        },
        refreshAction: @escaping RefreshAction = { context, settings in
            try await WebCDLSyncForegroundRefreshScheduler.runPullOnlyRefresh(
                context: context,
                settings: settings
            )
        }
    ) {
        self.isEnabled = isEnabled
        self.configuration = configuration
        self.defaults = defaults
        self.now = now
        self.runGate = runGate
        self.pendingItemsProvider = pendingItemsProvider
        self.pendingReviewRecoveryAction = pendingReviewRecoveryAction
        self.refreshAction = refreshAction
    }

    @MainActor
    func runIfDue(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings = .shared,
        reason: String
    ) async -> Result {
        let currentDate = now()

        guard isEnabled else {
            return skip(.featureDisabled, at: currentDate, trigger: reason)
        }
        guard settings.foregroundAutoSyncEnabled else {
            return skip(.foregroundAutoSyncDisabled, at: currentDate, trigger: reason)
        }
        guard !settings.isPaused else {
            return skip(.paused, at: currentDate, trigger: reason)
        }
        await settings.recoverOIDCSyncScopeIfPossible()
        guard !settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return skip(.missingAccountIdentifier, at: currentDate, trigger: reason)
        }
        guard settings.hasStoredToken else {
            return skip(.missingAuthToken, at: currentDate, trigger: reason)
        }
        guard settings.completeSnapshotSyncApproved else {
            return skip(.syncTargetNotApproved, at: currentDate, trigger: reason)
        }

        await pendingReviewRecoveryAction(context, settings, currentDate)
        let pendingItems = pendingItemsProvider(settings)
        guard pendingItems.isEmpty else {
            return skip(.pendingReviewItems(pendingItems.count), at: currentDate, trigger: reason)
        }
        guard isDue(at: currentDate) else {
            return skip(.refreshNotDue, at: currentDate, trigger: reason)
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

    static func statusSnapshot(defaults: UserDefaults = .standard) -> WebCDLSyncForegroundRefreshStatus {
        WebCDLSyncForegroundRefreshStatus(
            evaluatedAt: defaults.object(forKey: lastEvaluationDefaultsKey) as? Date,
            attemptedAt: defaults.object(forKey: lastAttemptDefaultsKey) as? Date,
            succeededAt: defaults.object(forKey: lastSuccessDefaultsKey) as? Date,
            outcome: WebCDLSyncForegroundRefreshStatus.Outcome(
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

    private func skip(_ reason: SkipReason, at date: Date, trigger triggerReason: String) -> Result {
        recordStatus(
            outcome: .skipped,
            detail: Self.safeDetail(for: reason),
            at: date,
            reason: triggerReason
        )
        return .skipped(reason)
    }

    private func isDue(at date: Date) -> Bool {
        if let lastAttempt = defaults.object(forKey: Self.lastAttemptDefaultsKey) as? Date,
           date.timeIntervalSince(lastAttempt) < configuration.refreshInterval {
            return false
        }
        if let lastSuccess = defaults.object(forKey: Self.lastSuccessDefaultsKey) as? Date,
           date.timeIntervalSince(lastSuccess) < configuration.refreshInterval {
            return false
        }
        return true
    }

    private func recordStatus(
        outcome: WebCDLSyncForegroundRefreshStatus.Outcome,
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
            completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
            deviceRecordPushEnabled: settings.deviceRecordPushAuthorization(),
            canApplyConflictResolution: settings.conflictResolutionAuthorization()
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
        return "Foreground web refresh failed. Try again later or run Sync Now from Settings."
    }

    private static func safeDetail(for skipReason: SkipReason) -> String {
        switch skipReason {
        case .featureDisabled:
            return "Foreground web refresh is unavailable by configuration."
        case .foregroundAutoSyncDisabled:
            return "Foreground auto-sync is off."
        case .paused:
            return "Foreground web refresh is paused on this iPhone."
        case .missingAccountIdentifier:
            return "Foreground web refresh needs Microsoft sign-in or a saved backend account scope."
        case .missingAuthToken:
            return "Foreground web refresh needs a saved session token."
        case .syncTargetNotApproved:
            return "Foreground web refresh needs owner approval for this iPhone and backend target."
        case .pendingReviewItems(let count):
            let noun = count == 1 ? "item" : "items"
            return "\(count) pending review \(noun) still need manual choice after safe automatic cleanup."
        case .refreshNotDue:
            return "Foreground web refresh is waiting for the next interval."
        case .syncAlreadyRunning:
            return "Another web sync is already running."
        }
    }

    private static func safeDetail(for summary: WebCDLSyncSummary) -> String {
        "Web refresh: pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), applied \(summary.accepted), pending \(summary.pulledChangesPendingApply), conflicts \(summary.conflicts), rejected \(summary.rejected)."
    }

    private static func safeTriggerReason(_ reason: String) -> String {
        switch reason {
        case "app_launch", "app_unlock", "scene_active", "foreground_auto_enabled", "foreground_refresh", "test":
            return reason
        default:
            return "custom"
        }
    }
}

struct WebCDLSyncForegroundRefreshStatus: Equatable {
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
            return "No foreground web refresh yet"
        case .skipped:
            return "Last foreground web refresh skipped"
        case .refreshed:
            return "Last foreground web refresh completed"
        case .failed:
            return "Last foreground web refresh failed"
        }
    }

    var isEmpty: Bool {
        evaluatedAt == nil && attemptedAt == nil && succeededAt == nil && outcome == .none
    }
}
