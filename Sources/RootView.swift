import SwiftUI
import SwiftData
import LocalAuthentication
import UIKit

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
    @AppStorage(AppLockConfiguration.enabledDefaultsKey) private var appLockEnabled: Bool = false
    let launchWarning: String?
    @State private var isUnlocked: Bool = !UserDefaults.standard.bool(forKey: AppLockConfiguration.enabledDefaultsKey)
    @State private var showSeedBanner: Bool = true
    @State private var showLaunchWarning: Bool = true
    @StateObject private var agent = RuleBasedAgentService()
    @State private var selectedTab: RootTab = .home

    private var lockIsActive: Bool {
        appLockEnabled && !isUnlocked
    }

    var body: some View {
        ZStack {
            if let launchWarning {
                DataStoreUnavailableView(message: launchWarning)
            } else {
                TabView(selection: $selectedTab) {
                    DashboardView(selectedTab: $selectedTab)
                        .tabItem { Label("Home", systemImage: "rectangle.3.group") }
                        .tag(RootTab.home)

                    CDLCasesView()
                        .tabItem { Label("Cases", systemImage: "briefcase") }
                        .tag(RootTab.cdlCases)

                    LabView()
                        .tabItem { Label("Bench", systemImage: "hammer.fill") }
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

                    AgentView(agent: agent)
                        .tabItem { Label("Agent", systemImage: "sparkles") }
                        .tag(RootTab.agent)

                    SettingsView()
                        .tabItem { Label("Settings", systemImage: "gearshape") }
                        .tag(RootTab.settings)
                }
                .allowsHitTesting(!lockIsActive)
            }

            if lockIsActive {
                Color(uiColor: .systemBackground)
                    .ignoresSafeArea()
            }
        }
        .onAppear {
            if launchWarning == nil {
                Seed.ensureSampleDataIfNeeded(in: modelContext)
                Seed.scrubPatientsIfNeeded(in: modelContext)
                _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
                _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
                _ = CDLPrivacyService.purgeStoredPHI(in: modelContext)
            }
            FileProtection.apply()
            if appLockEnabled {
                isUnlocked = false
            }
        }
        .overlay(alignment: .top) {
            if !lockIsActive, showLaunchWarning, let launchWarning {
                LaunchWarningBanner(message: launchWarning, show: $showLaunchWarning)
            }
        }
        .overlay(alignment: .top) {
            if !lockIsActive, showSeedBanner && Seed.shouldShowSeedBanner(in: modelContext) {
                SeedBanner(show: $showSeedBanner)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if appLockEnabled { isUnlocked = false }
        }
        .onChange(of: appLockEnabled) { _, newValue in
            isUnlocked = !newValue
        }
        .onChange(of: selectedTab) { _, _ in
            AppHaptics.selection()
        }
        .fullScreenCover(isPresented: Binding(get: { lockIsActive }, set: { _ in })) {
            AppLockView(isUnlocked: $isUnlocked)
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
