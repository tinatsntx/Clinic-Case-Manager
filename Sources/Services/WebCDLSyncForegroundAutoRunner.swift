import Combine
import Foundation
import SwiftData

final class WebCDLSyncForegroundAutoRunner: ObservableObject {
    enum SkipReason: Equatable {
        case featureDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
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
            minimumSuccessInterval: 5 * 60,
            initialFailureBackoff: 60,
            maximumFailureBackoff: 30 * 60
        )
    }

    typealias SyncAction = @MainActor (ModelContext, WebCDLSyncConnectionSettings) async throws -> WebCDLSyncSummary
    typealias PendingItemsProvider = @MainActor (WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem]

    static let lastAttemptDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastAttemptAt"
    static let lastSuccessDefaultsKey = "WebCDLSyncForegroundAutoRunnerLastSuccessAt"
    static let failureCountDefaultsKey = "WebCDLSyncForegroundAutoRunnerFailureCount"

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
        reason: String
    ) async -> Result {
        guard isEnabled else {
            return .skipped(.featureDisabled)
        }
        guard !settings.isPaused else {
            return .skipped(.paused)
        }
        guard !settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return .skipped(.missingAccountIdentifier)
        }
        guard settings.hasStoredToken else {
            return .skipped(.missingAuthToken)
        }

        let pendingItems = pendingItemsProvider(settings)
        guard pendingItems.isEmpty else {
            return .skipped(.pendingReviewItems(pendingItems.count))
        }

        let currentDate = now()
        guard isDue(at: currentDate) else {
            return .skipped(.backoffActive)
        }

        do {
            let summary = try await runGate.run {
                defaults.set(currentDate, forKey: Self.lastAttemptDefaultsKey)
                return try await syncAction(context, settings)
            }
            let successDate = now()
            defaults.set(successDate, forKey: Self.lastSuccessDefaultsKey)
            defaults.set(0, forKey: Self.failureCountDefaultsKey)
            return .synced(summary)
        } catch WebCDLSyncRunGateError.syncAlreadyRunning {
            return .skipped(.syncAlreadyRunning)
        } catch {
            let nextFailureCount = defaults.integer(forKey: Self.failureCountDefaultsKey) + 1
            defaults.set(nextFailureCount, forKey: Self.failureCountDefaultsKey)
            return .failed(Self.safeMessage(for: error))
        }
    }

    private func isDue(at date: Date) -> Bool {
        let failureCount = defaults.integer(forKey: Self.failureCountDefaultsKey)
        if failureCount > 0,
           let lastAttempt = defaults.object(forKey: Self.lastAttemptDefaultsKey) as? Date {
            return date.timeIntervalSince(lastAttempt) >= failureBackoffInterval(for: failureCount)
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
            isPaused: settings.isPaused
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
}
