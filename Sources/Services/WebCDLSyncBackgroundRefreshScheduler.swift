import BackgroundTasks
import Foundation
import SwiftData

final class WebCDLSyncBackgroundRefreshScheduler {
    enum SkipReason: Equatable {
        case featureDisabled
        case foregroundAutoSyncDisabled
        case paused
        case missingAccountIdentifier
        case missingAuthToken
        case syncTargetNotApproved
        case pendingReviewItems(Int)
    }

    enum ScheduleResult: Equatable {
        case skipped(SkipReason)
        case scheduled(Date)
        case failed(String)
    }

    typealias SubmitAction = @MainActor (String, Date) throws -> Void
    typealias PendingItemsProvider = @MainActor (WebCDLSyncConnectionSettings) -> [WebCDLSyncPendingItem]

    static let shared = WebCDLSyncBackgroundRefreshScheduler()
    static let taskIdentifier = "com.tinatsntx.cliniccasemanageragent.web-cdl-sync-refresh"
    static let earliestRefreshInterval: TimeInterval = 15 * 60

    private let isEnabled: Bool
    private let now: () -> Date
    private let submit: SubmitAction
    private let pendingItemsProvider: PendingItemsProvider
    private let autoRunner: WebCDLSyncForegroundAutoRunner

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        now: @escaping () -> Date = Date.init,
        submit: @escaping SubmitAction = WebCDLSyncBackgroundRefreshScheduler.submitRequest,
        pendingItemsProvider: @escaping PendingItemsProvider = { settings in
            WebCDLSyncBackgroundRefreshScheduler.loadPendingItems(settings: settings)
        },
        autoRunner: WebCDLSyncForegroundAutoRunner = WebCDLSyncForegroundAutoRunner()
    ) {
        self.isEnabled = isEnabled
        self.now = now
        self.submit = submit
        self.pendingItemsProvider = pendingItemsProvider
        self.autoRunner = autoRunner
    }

    @MainActor
    @discardableResult
    func scheduleIfEligible(settings: WebCDLSyncConnectionSettings = WebCDLSyncConnectionSettings()) -> ScheduleResult {
        guard isEnabled else {
            return .skipped(.featureDisabled)
        }
        guard settings.foregroundAutoSyncEnabled else {
            return .skipped(.foregroundAutoSyncDisabled)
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
        guard settings.completeSnapshotSyncApproved else {
            return .skipped(.syncTargetNotApproved)
        }

        let pendingItems = pendingItemsProvider(settings)
        guard pendingItems.isEmpty else {
            return .skipped(.pendingReviewItems(pendingItems.count))
        }

        let earliestBeginDate = now().addingTimeInterval(Self.earliestRefreshInterval)
        do {
            try submit(Self.taskIdentifier, earliestBeginDate)
            return .scheduled(earliestBeginDate)
        } catch {
            return .failed("Could not schedule background web sync refresh.")
        }
    }

    @MainActor
    @discardableResult
    func runRefresh(container: ModelContainer) async -> WebCDLSyncForegroundAutoRunner.Result {
        defer {
            _ = scheduleIfEligible()
        }
        let context = ModelContext(container)
        let settings = WebCDLSyncConnectionSettings()
        return await autoRunner.runIfDue(
            in: context,
            settings: settings,
            reason: "background_refresh"
        )
    }

    @MainActor
    private static func submitRequest(identifier: String, earliestBeginDate: Date) throws {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = earliestBeginDate
        try BGTaskScheduler.shared.submit(request)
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
}
