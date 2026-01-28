import SwiftUI
import SwiftData
import LocalAuthentication
import UIKit

struct RootView: View {
    @Environment(\.modelContext) private var modelContext
    @AppStorage("appLockEnabled") private var appLockEnabled: Bool = false
    @State private var isUnlocked: Bool = true
    @State private var showSeedBanner: Bool = true
    @StateObject private var agent = RuleBasedAgentService()

    var body: some View {
        TabView {
            DashboardView()
                .tabItem { Label("Home", systemImage: "rectangle.3.group") }

            PatientsView()
                .tabItem { Label("Patients", systemImage: "person.3") }

            TasksView()
                .tabItem { Label("Tasks", systemImage: "checklist") }

            CDLCasesView()
                .tabItem { Label("CDL Cases", systemImage: "briefcase") }

            DailySummaryView()
                .tabItem { Label("Summary", systemImage: "calendar") }

            AgentView(agent: agent)
                .tabItem { Label("Agent", systemImage: "sparkles") }

            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
        }
        .onAppear {
            Seed.ensureSampleDataIfNeeded(in: modelContext)
            Seed.scrubPatientsIfNeeded(in: modelContext)
            FileProtection.apply()
        }
        .overlay(alignment: .top) {
            if showSeedBanner && Seed.shouldShowSeedBanner(in: modelContext) {
                SeedBanner(show: $showSeedBanner)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if appLockEnabled { isUnlocked = false }
        }
        .fullScreenCover(isPresented: Binding(get: { appLockEnabled && !isUnlocked }, set: { _ in })) {
            AppLockView(isUnlocked: $isUnlocked)
        }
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
            Button("Dismiss") { withAnimation { show = false } }
        }
        .padding(10)
        .background(.ultraThickMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding()
    }
}
