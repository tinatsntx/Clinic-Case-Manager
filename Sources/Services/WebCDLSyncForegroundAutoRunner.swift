import Combine
import Foundation
import SwiftData

final class WebCDLSyncForegroundAutoRunner: ObservableObject {
    enum SkipReason: Equatable {
        case featureDisabled
        case foregroundAutoSyncDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
        case syncTargetNotApproved
        case pendingReviewItems(Int)
        case backoffActive
        case syncAlreadyRunning
    }

    enum Result: Equatable {
        case skipped(SkipReason)
        case synced(WebCDLSyncSummary)
        case failed(String)
    }

    struct Configuration {
        var minimumSuccessInterval: TimeInterval
        var initialFailureBackoff: TimeInterval
        var maximumFailureBackoff: TimeInterval

        static let `default` = Configuration(
            minimumSuccessInterval: 60,
            initialFailureBackoff: 60,
            maximumFailureBackoff: 30 * 60
        )
    }

    typealias SyncAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias PendingItemsProvider = @MainActor (WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem]

    static let lastAttemptDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastAttemptAt"
    static let lastSuccessDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastSuccessAt"
    static let failureCountDefaultsKey = "WebCDLSyncForegroundAutoRunnerFailureCount"
    static let lastEvaluationDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastEvaluationAt"
    static let lastOutcomeDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastOutcome"
    static let lastDetailDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastDetail"
    static let lastTriggerDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastTrigger"

    private let isEnabled: Bool
    private let configuration: Configuration
    private let defaults: UserDefaults
    private let now: () -> Date
    private let syncAction: SyncAction
    private let pendingItemsProvider: PendingItemsProvider
    private let runGate: WebCDLSyncRunGate

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        configuration: Configuration = .default,
        defaults: UserDefaults = .standard,
        now: @escaping () -> Date = Date.init,
        runGate: WebCDLSyncRunGate = .shared,
        pendingItemsProvider: @escaping PendingItemsProvider = { settings in
            WebCDLSyncForegroundAutoRunner.loadPendingItems(settings: settings)
        },
        syncAction: @escaping SyncAction = { context, settings in
            try await WebCDLSyncForegroundAutoRunner.runManualSync(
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
        self.syncAction = syncAction
    }

    @MainActor
    func runIfDue(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings = .shared,
        reason: String,
        force: Bool = false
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

        Self.recoverLegacyValidationRejectedPendingItems(in: context, settings: settings)
        await Self.resolveAutomaticConflictReviewItemsIfPossible(in: context, settings: settings, now: now)
        let pendingItems = pendingItemsProvider(settings)
        guard pendingItems.isEmpty else {
            return skip(.pendingReviewItems(pendingItems.count), at: currentDate, trigger: reason)
        }

        guard isDue(at: currentDate, force: force) else {
            return skip(.backoffActive, at: currentDate, trigger: reason)
        }

        do {
            let summary = try await runGate.run {
                defaults.set(currentDate, forKey: Self.lastAttemptDefaultsKey)
                return try await syncAction(context, settings)
            }
            let successDate = now()
            defaults.set(successDate, forKey: Self.lastSuccessDefaultsKey)
            defaults.set(0, forKey: Self.failureCountDefaultsKey)
            recordStatus(
                outcome: .synced,
                detail: Self.safeDetail(for: summary),
                at: successDate,
                reason: reason
            )
            return .synced(summary)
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

    static func statusSnapshot(defaults: UserDefaults = .standard) -> WebCDLSyncForegroundAutoRunStatus {
        WebCDLSyncForegroundAutoRunStatus(
            evaluatedAt: defaults.object(forKey: lastEvaluationDefaultsKey) as? Date,
            attemptedAt: defaults.object(forKey: lastAttemptDefaultsKey) as? Date,
            succeededAt: defaults.object(forKey: lastSuccessDefaultsKey) as? Date,
            outcome: WebCDLSyncForegroundAutoRunStatus.Outcome(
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
    private static func recoverLegacyValidationRejectedPendingItems(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings
    ) {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return }

        let stateStore = WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: accountIdentifier
        )
        let state = stateStore.load()
        guard state.changeLedger.values.contains(where: { entry in
            entry.conflictState == .rejected && entry.pendingOperation == .upsert
        }) else {
            return
        }

        guard let localCases = try? context.fetch(FetchDescriptor<CDLCaseLog>()) else {
            return
        }
        let nextState = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            localCases: localCases,
            in: state,
            isSyncable: WebCDLSyncCanonicalCaseValues.caseIsSyncable
        )
        guard nextState != state else { return }
        try? stateStore.save(nextState)
    }

    @MainActor
    private static func resolveAutomaticConflictReviewItemsIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        now: @escaping () -> Date
    ) async {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return }

        let stateStore = WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: accountIdentifier
        )
        guard !stateStore.load().pendingItems.isEmpty else { return }

        do {
            let client = try WebCDLSyncClient(
                baseURLString: settings.backendURL,
                authTokenProvider: {
                    try await settings.validAccessTokenForSync()
                }
            )
            let resolver = WebCDLSyncConflictResolutionService(
                clientId: accountIdentifier,
                client: client,
                stateStore: stateStore,
                now: now
            )
            _ = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
        } catch {
            return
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

    private func isDue(at date: Date, force: Bool) -> Bool {
        let failureCount = defaults.integer(forKey: Self.failureCountDefaultsKey)
        if failureCount > 0,
           let lastAttempt = defaults.object(forKey: Self.lastAttemptDefaultsKey) as? Date {
            return date.timeIntervalSince(lastAttempt) >= failureBackoffInterval(for: failureCount)
        }
        if force {
            return true
        }
        if let lastSuccess = defaults.object(forKey: Self.lastSuccessDefaultsKey) as? Date {
            return date.timeIntervalSince(lastSuccess) >= configuration.minimumSuccessInterval
        }
        return true
    }

    private func failureBackoffInterval(for failureCount: Int) -> TimeInterval {
        let exponent = min(max(failureCount - 1, 0), 8)
        let interval = configuration.initialFailureBackoff * pow(2, Double(exponent))
        return min(interval, configuration.maximumFailureBackoff)
    }

    private func recordStatus(
        outcome: WebCDLSyncForegroundAutoRunStatus.Outcome,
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
    private static func runManualSync(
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
            honorRetryBackoff: true
        )
        return try await runner.syncNow(in: context)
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
        return "Foreground web sync failed. Try again later or run Sync Now from Settings."
    }

    private static func safeDetail(for skipReason: SkipReason) -> String {
        switch skipReason {
        case .featureDisabled:
            return "Automatic web sync is unavailable by configuration."
        case .foregroundAutoSyncDisabled:
            return "Foreground auto-sync is off."
        case .paused:
            return "Automatic web sync is paused on this iPhone."
        case .missingAccountIdentifier:
            return "Automatic web sync needs a saved local account label."
        case .missingAuthToken:
            return "Automatic web sync needs a saved session token."
        case .syncTargetNotApproved:
            return "Automatic web sync needs owner approval for this iPhone and backend target."
        case .pendingReviewItems(let count):
            let noun = count == 1 ? "item" : "items"
            return "\(count) pending review \(noun) must be reviewed before automatic web sync can continue."
        case .backoffActive:
            return "Automatic web sync is waiting for the retry interval."
        case .syncAlreadyRunning:
            return "Another web sync is already running."
        }
    }

    private static func safeDetail(for summary: WebCDLSyncSummary) -> String {
        "Synced: scanned \(summary.localCasesScanned) local case\(summary.localCasesScanned == 1 ? "" : "s"), prepared \(summary.preparedLocalChanges), not eligible \(summary.unsyncableLocalCasesNotSent), unchanged not sent \(summary.unchangedLocalCasesNotSent), pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), pending \(summary.pulledChangesPendingApply), accepted \(summary.accepted), conflicts \(summary.conflicts), rejected \(summary.rejected)."
    }

    private static func safeTriggerReason(_ reason: String) -> String {
        switch reason {
        case "app_launch",
            "app_unlock",
            "background_refresh",
            "foreground_auto_enabled",
            "foreground_auto_interval",
            "scene_active",
            "sync_readiness_changed",
            "local_change",
            "test":
            return reason
        default:
            return "custom"
        }
    }
}

struct WebCDLSyncForegroundAutoRunStatus: Equatable {
    enum Outcome: String {
        case none
        case skipped
        case synced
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
            return "No automatic sync check yet"
        case .skipped:
            return "Last automatic sync check skipped"
        case .synced:
            return "Last automatic sync completed"
        case .failed:
            return "Last automatic sync failed"
        }
    }

    var isEmpty: Bool {
        evaluatedAt == nil && attemptedAt == nil && succeededAt == nil && outcome == .none
    }
}
