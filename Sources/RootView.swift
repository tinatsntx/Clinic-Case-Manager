import SwiftUI
import SwiftData
import UIKit
import os

private let rootLogger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "RootView")
private let rootStartupMaintenanceMinimumInterval: TimeInterval = 6 * 60 * 60

enum RootTab: Hashable {
    case home
    case patients
    case tasks
    case cdlCases
    case lab
    case summary
    case agent
    case settings
}

struct RootView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    let launchWarning: String?
    @State private var showsFirstRunSetup: Bool
    @State private var isUnlocked = false
    @State private var showSeedBanner: Bool = true
    @State private var showLaunchWarning: Bool = true
    @StateObject private var agent = RuleBasedAgentService()
    @StateObject private var labSettings = LabSettingsService.shared
    @ObservedObject private var webSyncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var webSyncAutoRunner = WebCDLSyncForegroundAutoRunner()
    @StateObject private var webSyncRetryScheduler = WebCDLSyncRetryScheduler()
    @StateObject private var improvementConfiguration = ImprovementConfigurationModel.shared
    @State private var selectedTab: RootTab = .home
    @State private var autoPauseTask: Task<Void, Never>?
    @State private var autoPauseRefreshTask: Task<Void, Never>?
    @State private var startupMaintenanceTask: Task<Void, Never>?
    @State private var foregroundWebSyncTask: Task<Void, Never>?
    @State private var foregroundWebSyncLoopTask: Task<Void, Never>?

    init(launchWarning: String? = nil, showsFirstRunSetup: Bool = false) {
        self.launchWarning = launchWarning
        _showsFirstRunSetup = State(initialValue: showsFirstRunSetup)
        _selectedTab = State(initialValue: Self.initialTab())
        Self.configureAppAppearance()
    }

    /// Launch-time tab from the effective improvement configuration. The bundled default
    /// (`overview`) opens Home, exactly as before; UI tests always start on Home.
    static func initialTab() -> RootTab {
        guard !AppUITestConfiguration.isEnabled else { return .home }
        switch ImprovementConfigurationModel.shared.effective.launchDestination {
        case .home:
            return .home
        case .cases:
            return .cdlCases
        case .tasks:
            return .tasks
        }
    }

    private var lockIsActive: Bool {
        AppLockConfiguration.isRequired && !AppUITestConfiguration.isEnabled && !isUnlocked
    }

    var body: some View {
        ZStack {
            if let launchWarning {
                DataStoreUnavailableView(message: launchWarning)
            } else if showsFirstRunSetup {
                FirstRunSetupView(settings: webSyncSettings, context: modelContext, onFinish: finishFirstRunSetup)
                    .allowsHitTesting(!lockIsActive)
                    .accessibilityHidden(lockIsActive)
            } else {
                TabView(selection: $selectedTab) {
                    DashboardView(selectedTab: $selectedTab)
                        .tabItem { Label("Home", systemImage: "rectangle.3.group") }
                        .tag(RootTab.home)

                    CDLCasesView()
                        .tabItem { Label("Cases", systemImage: "briefcase") }
                        .tag(RootTab.cdlCases)

                    LabView()
                        .tabItem { Label("Lab", systemImage: "flask") }
                        .tag(RootTab.lab)

                    DailySummaryView()
                        .tabItem { Label("Reports", systemImage: "calendar") }
                        .tag(RootTab.summary)

                    PatientsView()
                        .tabItem { Label("Patients", systemImage: "person.3") }
                        .tag(RootTab.patients)

                    TasksView()
                        .tabItem { Label("Tasks", systemImage: "checklist") }
                        .tag(RootTab.tasks)

                    if webSyncSettings.staffVisibility.showsEngineering {
                        AgentView(agent: agent)
                            .tabItem { Label("Agent", systemImage: "sparkles") }
                            .tag(RootTab.agent)
                    }

                    SettingsView()
                        .tabItem { Label("Settings", systemImage: "gearshape") }
                        .tag(RootTab.settings)
                }
                .tint(ClinicVAColor.primaryBlue)
                .environmentObject(improvementConfiguration)
                .allowsHitTesting(!lockIsActive)
                .accessibilityHidden(lockIsActive)
            }

            if lockIsActive {
                ClinicVAColor.background
                    .ignoresSafeArea()
            }
        }
        .task(id: scenePhase == .active && launchWarning == nil ? webSyncSettings.archiveRoleScope : nil) {
            guard scenePhase == .active, launchWarning == nil,
                  webSyncSettings.archiveRoleScope != nil else { return }
            await webSyncSettings.monitorArchiveRole()
        }
        .onAppear {
            Self.configureAppAppearance()
            if launchWarning == nil {
                scheduleStartupMaintenanceIfNeeded()
                scheduleAutomaticBenchPauseRefresh(delay: 1.5)
                startForegroundWebSyncLoop(reason: "app_launch", initialDelay: 8)
            }
            FileProtection.apply()
        }
        .overlay(alignment: .top) {
            if !lockIsActive, showLaunchWarning, let launchWarning {
                LaunchWarningBanner(message: launchWarning, show: $showLaunchWarning)
            }
        }
        .overlay(alignment: .top) {
            if !lockIsActive, !showsFirstRunSetup, showSeedBanner && Seed.shouldShowSeedBanner(in: modelContext) {
                SeedBanner(show: $showSeedBanner)
            }
        }
        .onChange(of: isUnlocked) { _, newValue in
            if newValue {
                startForegroundWebSyncLoop(reason: "app_unlock", initialDelay: 5)
            }
        }
        .onChange(of: scenePhase) { _, newValue in
            if newValue == .active {
                scheduleStartupMaintenanceIfNeeded(delay: 2)
                scheduleAutomaticBenchPauseRefresh(delay: 1.5)
                startForegroundWebSyncLoop(reason: "scene_active", initialDelay: 8)
            } else if launchWarning == nil {
                cancelDeferredForegroundWork()
                cancelForegroundWebSyncTasks()
                if newValue == .background, !showsFirstRunSetup, !AppUITestConfiguration.usesFirstRunSetup {
                    WebCDLSyncBackgroundRefreshScheduler.shared.scheduleIfEligible()
                }
            }
        }
        .onChange(of: webSyncSettings.signedInIdentity) { _, _ in
            scheduleAutomaticBenchPauseRefresh(delay: 1)
        }
        .onChange(of: webSyncSettings.staffVisibility) { _, visibility in
            if !visibility.showsEngineering, selectedTab == .agent {
                selectedTab = .home
            }
        }
        .onChange(of: selectedTab) { _, tab in
            if tab == .agent, !webSyncSettings.staffVisibility.showsEngineering {
                selectedTab = .home
                return
            }
            AppHaptics.selection()
            startForegroundWebSyncLoop(reason: "tab_change", initialDelay: 8)
        }
        .onReceive(labSettings.$autoPauseEnabled) { _ in
            scheduleAutomaticBenchPauseRefresh(delay: 1)
        }
        .onReceive(labSettings.$autoPauseCutoffMinutesAfterMidnight) { _ in
            scheduleAutomaticBenchPauseRefresh(delay: 1)
        }
        .onReceive(labSettings.$autoResumeMinutesAfterMidnight) { _ in
            scheduleAutomaticBenchPauseRefresh(delay: 1)
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncLocalChangeRecorded)) { _ in
            scheduleForegroundWebSyncAfterLocalChange()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncForegroundAutoSyncEnabled)) { _ in
            startForegroundWebSyncLoop(reason: "foreground_auto_enabled", initialDelay: 5)
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncReadinessChanged)) { _ in
            startForegroundWebSyncLoop(reason: "sync_readiness_changed", initialDelay: 5)
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncForegroundAutoSyncDisabled)) { _ in
            cancelForegroundWebSyncTasks()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncBackgroundPullRefreshEnabled)) { _ in
            WebCDLSyncBackgroundRefreshScheduler.shared.scheduleIfEligible()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncBackgroundPullRefreshDisabled)) { _ in
            WebCDLSyncBackgroundRefreshScheduler.shared.scheduleIfEligible()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncBackgroundUploadRetryEnabled)) { _ in
            WebCDLSyncBackgroundRefreshScheduler.shared.scheduleIfEligible()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncBackgroundUploadRetryDisabled)) { _ in
            WebCDLSyncBackgroundRefreshScheduler.shared.scheduleIfEligible()
        }
        .background {
            if AppLockConfiguration.isRequired && !AppUITestConfiguration.isEnabled {
                AppLockWindow(isUnlocked: $isUnlocked)
            }
        }
    }

    private func finishFirstRunSetup() {
        let defaults = AppUITestConfiguration.usesFirstRunSetup ? AppUITestConfiguration.firstRunDefaults : .standard
        defaults.set(true, forKey: FirstRunSetupGate.completionKey)
        selectedTab = .home
        showsFirstRunSetup = false
        scheduleStartupMaintenanceIfNeeded()
        scheduleAutomaticBenchPauseRefresh(delay: 1.5)
        startForegroundWebSyncLoop(reason: "setup_finished", initialDelay: 5)
    }

    private static func configureAppAppearance() {
        _ = configuredAppAppearance
    }

    // Configure the appearance proxies once, rather than on every root rebuild.
    private static let configuredAppAppearance: Void = {
        configureNavigationAppearance()
        configureTabBarAppearance()
        configureListAppearance()
    }()

    private static func configureNavigationAppearance() {
        let appearance = UINavigationBarAppearance()
        appearance.configureWithDefaultBackground()
        appearance.titleTextAttributes = [.foregroundColor: UIColor.label]
        appearance.largeTitleTextAttributes = [.foregroundColor: UIColor.label]

        UINavigationBar.appearance().standardAppearance = appearance
        UINavigationBar.appearance().scrollEdgeAppearance = appearance
        UINavigationBar.appearance().compactAppearance = appearance
        UINavigationBar.appearance().tintColor = ClinicVAColor.uiPrimaryBlue
    }

    private static func configureTabBarAppearance() {
        let selectedColor = ClinicVAColor.uiPrimaryBlue
        let unselectedColor = ClinicVAColor.uiSecondaryText
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = ClinicVAColor.uiCard
        appearance.shadowColor = ClinicVAColor.uiDivider
        configureTabBarItemAppearance(
            appearance.stackedLayoutAppearance,
            selectedColor: selectedColor,
            unselectedColor: unselectedColor
        )
        configureTabBarItemAppearance(
            appearance.inlineLayoutAppearance,
            selectedColor: selectedColor,
            unselectedColor: unselectedColor
        )
        configureTabBarItemAppearance(
            appearance.compactInlineLayoutAppearance,
            selectedColor: selectedColor,
            unselectedColor: unselectedColor
        )

        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
        UITabBar.appearance().tintColor = selectedColor
        UITabBar.appearance().unselectedItemTintColor = unselectedColor
    }

    private static func configureTabBarItemAppearance(
        _ itemAppearance: UITabBarItemAppearance,
        selectedColor: UIColor,
        unselectedColor: UIColor
    ) {
        itemAppearance.selected.iconColor = selectedColor
        itemAppearance.selected.titleTextAttributes = [.foregroundColor: selectedColor]
        itemAppearance.normal.iconColor = unselectedColor
        itemAppearance.normal.titleTextAttributes = [.foregroundColor: unselectedColor]
    }

    private static func configureListAppearance() {
        UITableView.appearance().backgroundColor = ClinicVAColor.uiBackground
        UITableView.appearance().separatorColor = ClinicVAColor.uiDivider
        UITableViewCell.appearance().backgroundColor = ClinicVAColor.uiCard
        UICollectionView.appearance().backgroundColor = ClinicVAColor.uiBackground
    }

    private func refreshAutomaticBenchPause() {
        runAutomaticBenchPauseIfNeeded()
        scheduleAutomaticBenchPause()
    }

    private func scheduleStartupMaintenanceIfNeeded(delay: TimeInterval = 1.5) {
        guard launchWarning == nil, !showsFirstRunSetup, !AppUITestConfiguration.isEnabled else { return }
        startupMaintenanceTask?.cancel()
        startupMaintenanceTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            guard !Task.isCancelled else { return }
            Self.runStartupMaintenanceIfDue(in: modelContext)
        }
    }

    @MainActor
    static func runStartupMaintenanceIfDue(
        in modelContext: ModelContext,
        defaults: UserDefaults = .standard,
        referenceDate: Date = Date()
    ) {
        Seed.scrubLegacyPatientFieldsIfNeeded(in: modelContext, defaults: defaults)
        if let lastRun = defaults.object(forKey: FirstRunSetupGate.startupMaintenanceKey) as? Date,
           referenceDate.timeIntervalSince(lastRun) < rootStartupMaintenanceMinimumInterval {
            return
        }

        Seed.scrubPatientsIfNeeded(in: modelContext, defaults: defaults)
        _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
        _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
        _ = OperationalAssetBootstrapService.ensureStarterRecordsIfNeeded(in: modelContext)
        defaults.set(referenceDate, forKey: FirstRunSetupGate.startupMaintenanceKey)
    }

    private func scheduleAutomaticBenchPauseRefresh(delay: TimeInterval) {
        guard launchWarning == nil, !showsFirstRunSetup else { return }
        autoPauseRefreshTask?.cancel()
        autoPauseRefreshTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            guard !Task.isCancelled else { return }
            refreshAutomaticBenchPause()
        }
    }

    private func runForegroundWebSyncIfNeeded(reason: String, force: Bool = false) {
        guard launchWarning == nil, !showsFirstRunSetup, !lockIsActive, scenePhase == .active,
              !AppUITestConfiguration.usesFirstRunSetup else { return }
        Task { @MainActor in
            await runForegroundWebSyncIfDue(reason: reason, force: force)
        }
    }

    private func startForegroundWebSyncLoop(
        reason: String,
        forceInitialRun: Bool = false,
        initialDelay: TimeInterval = 0
    ) {
        guard launchWarning == nil, !showsFirstRunSetup, !lockIsActive, scenePhase == .active,
              !AppUITestConfiguration.usesFirstRunSetup else { return }
        guard webSyncSettings.foregroundAutoSyncEnabled else {
            foregroundWebSyncLoopTask?.cancel()
            foregroundWebSyncLoopTask = nil
            return
        }

        foregroundWebSyncLoopTask?.cancel()
        foregroundWebSyncLoopTask = Task {
            if initialDelay > 0 {
                try? await Task.sleep(nanoseconds: UInt64(initialDelay * 1_000_000_000))
                guard !Task.isCancelled else { return }
            }
            await runForegroundWebSyncIfDue(reason: reason, force: forceInitialRun)
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 60_000_000_000)
                guard !Task.isCancelled else { return }
                await runForegroundWebSyncIfDue(reason: "foreground_auto_interval")
            }
        }
    }

    @MainActor
    private func runForegroundWebSyncIfDue(reason: String, force: Bool = false) async {
        guard launchWarning == nil, !showsFirstRunSetup, !lockIsActive, scenePhase == .active,
              !AppUITestConfiguration.usesFirstRunSetup else { return }
        let retryResult = await webSyncRetryScheduler.runIfDue(
            in: modelContext,
            settings: webSyncSettings
        )
        switch retryResult {
        case .retried, .failed, .skipped(.syncAlreadyRunning):
            return
        case .skipped:
            break
        }
        _ = await webSyncAutoRunner.runIfDue(
            in: modelContext,
            settings: webSyncSettings,
            reason: reason,
            force: force
        )
    }

    private func scheduleForegroundWebSyncAfterLocalChange() {
        guard launchWarning == nil, !showsFirstRunSetup, !lockIsActive, !AppUITestConfiguration.usesFirstRunSetup else { return }
        guard webSyncSettings.foregroundAutoSyncEnabled else { return }

        foregroundWebSyncTask?.cancel()
        foregroundWebSyncTask = Task {
            try? await Task.sleep(nanoseconds: 10_000_000_000)
            guard !Task.isCancelled else { return }
            await MainActor.run {
                runForegroundWebSyncIfNeeded(reason: "local_change", force: true)
            }
        }
    }

    private func cancelForegroundWebSyncTasks() {
        foregroundWebSyncTask?.cancel()
        foregroundWebSyncTask = nil
        foregroundWebSyncLoopTask?.cancel()
        foregroundWebSyncLoopTask = nil
    }

    private func cancelDeferredForegroundWork() {
        startupMaintenanceTask?.cancel()
        startupMaintenanceTask = nil
        autoPauseRefreshTask?.cancel()
        autoPauseRefreshTask = nil
    }

    private func scheduleAutomaticBenchPause() {
        autoPauseTask?.cancel()
        autoPauseTask = nil
        guard launchWarning == nil, labSettings.autoPauseEnabled,
              webSyncSettings.caseAndLabEditor != nil else { return }

        let nextEventDate = nextAutomaticBenchTimerEventDate()
        let delaySeconds = max(1, nextEventDate.timeIntervalSinceNow)
        autoPauseTask = Task {
            try? await Task.sleep(nanoseconds: UInt64(delaySeconds * 1_000_000_000))
            guard !Task.isCancelled else { return }
            await MainActor.run {
                runAutomaticBenchPauseIfNeeded(referenceDate: Date())
                scheduleAutomaticBenchPause()
            }
        }
    }

    private func nextAutomaticBenchTimerEventDate(referenceDate: Date = Date()) -> Date {
        let nextCutoff = LabTimerAutoPauseService.nextCutoffDate(
            after: referenceDate,
            cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight
        )
        do {
            let rows = try modelContext.fetch(FetchDescriptor<LabWorkLog>())
            let nextResume = rows.compactMap { row -> Date? in
                guard row.isTimerPaused,
                      let autoResumeAt = row.autoResumeAt,
                      autoResumeAt > referenceDate else {
                    return nil
                }
                return autoResumeAt
            }.min()
            guard let nextResume else { return nextCutoff }
            return min(nextCutoff, nextResume)
        } catch {
            rootLogger.error("Automatic lab timer schedule failed: \(error.localizedDescription, privacy: .public)")
            return nextCutoff
        }
    }

    private func runAutomaticBenchPauseIfNeeded(referenceDate: Date = Date()) {
        guard launchWarning == nil, labSettings.autoPauseEnabled,
              let auditActor = webSyncSettings.caseAndLabEditor else { return }
        do {
            let rows = try modelContext.fetch(FetchDescriptor<LabWorkLog>())
            let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
            let repairResult = LabTimerAutoPauseService.repairCompletedRowsMissingAutomaticPauses(
                rows,
                cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight,
                resumeMinutesAfterMidnight: labSettings.autoResumeMinutesAfterMidnight
            )
            let result = LabTimerAutoPauseService.applyEligibleTransitions(
                rows,
                referenceDate: referenceDate,
                cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight,
                resumeMinutesAfterMidnight: labSettings.autoResumeMinutesAfterMidnight,
                actorName: actorName
            )
            if result.reachedCycleLimit {
                rootLogger.error("Automatic lab timer catch-up reached its cycle limit")
            }
            guard result.changedCount > 0 || repairResult.repairedCount > 0 else { return }
            try modelContext.save()

            for entry in repairResult.repairedEntries {
                let previousMinutes = entry.previousPausedDurationSeconds / 60
                let repairedMinutes = entry.repairedPausedDurationSeconds / 60
                let previousLabel = String(format: "%.1f", previousMinutes)
                let repairedLabel = String(format: "%.1f", repairedMinutes)
                LabWorkAuditService.log(
                    action: "timer-repaired",
                    row: entry.row,
                    details: "Adjusted completed lab timer off-hours pause from \(previousLabel) min to \(repairedLabel) min",
                    actor: auditActor
                )
            }
            for entry in result.resumedEntries {
                let resumeLabel = entry.resumeDate.formatted(date: .abbreviated, time: .shortened)
                LabWorkAuditService.log(
                    action: "auto-resumed",
                    row: entry.row,
                    details: "Auto-resumed lab timer at \(resumeLabel)",
                    actor: auditActor
                )
            }
            for entry in result.pausedEntries {
                let cutoffLabel = entry.cutoffDate.formatted(date: .abbreviated, time: .shortened)
                LabWorkAuditService.log(
                    action: "auto-paused",
                    row: entry.row,
                    details: "Auto-paused lab timer at \(cutoffLabel)",
                    actor: auditActor
                )
            }
        } catch {
            rootLogger.error("Automatic lab timer pause failed: \(error.localizedDescription, privacy: .public)")
        }
    }
}

struct LaunchWarningBanner: View {
    let message: String
    @Binding var show: Bool

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
            Text(message)
                .font(.footnote)
            Spacer()
            Button("Dismiss") { withAnimation { show = false } }
        }
        .padding(10)
        .background(.ultraThickMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding()
    }
}

struct DataStoreUnavailableView: View {
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "externaldrive.badge.exclamationmark")
                .font(.system(size: 40))
                .foregroundStyle(.orange)

            Text("Saved data is unavailable in this session.")
                .font(.title3.weight(.semibold))

            Text(message)
                .font(.body)

            Text("For safety, sample data and editing are disabled until the persistent store loads normally again.")
                .font(.footnote)
                .foregroundStyle(.secondary)

            Spacer()
        }
        .padding(24)
    }
}

struct SeedBanner: View {
    @Binding var show: Bool
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "shippingbox.fill")
            Text("Loaded sample patients, tasks, and notes. You can delete them anytime.")
                .font(.footnote)
            Spacer()
            Button("Dismiss") {
                Seed.dismissSeedBanner()
                withAnimation { show = false }
            }
        }
        .padding(10)
        .background(.ultraThickMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding()
    }
}
