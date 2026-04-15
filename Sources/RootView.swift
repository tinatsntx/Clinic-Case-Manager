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
    @AppStorage("appLockEnabled") private var appLockEnabled: Bool = false
    let launchWarning: String?
    @State private var isUnlocked: Bool = true
    @State private var showSeedBanner: Bool = true
    @State private var showLaunchWarning: Bool = true
    @StateObject private var agent = RuleBasedAgentService()
    @State private var selectedTab: RootTab = .home

    var body: some View {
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
        .onAppear {
            Seed.ensureSampleDataIfNeeded(in: modelContext)
            Seed.scrubPatientsIfNeeded(in: modelContext)
            _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
            _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
            _ = CDLPrivacyService.purgeStoredPHI(in: modelContext)
            FileProtection.apply()
        }
        .overlay(alignment: .top) {
            if showLaunchWarning, let launchWarning {
                LaunchWarningBanner(message: launchWarning, show: $showLaunchWarning)
            }
        }
        .overlay(alignment: .top) {
            if showSeedBanner && Seed.shouldShowSeedBanner(in: modelContext) {
                SeedBanner(show: $showSeedBanner)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if appLockEnabled { isUnlocked = false }
        }
        .onChange(of: selectedTab) { _, _ in
            AppHaptics.selection()
        }
        .fullScreenCover(isPresented: Binding(get: { appLockEnabled && !isUnlocked }, set: { _ in })) {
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
