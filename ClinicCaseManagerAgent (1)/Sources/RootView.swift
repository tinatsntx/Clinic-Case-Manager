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
                .tabItem { Label("CDL", systemImage: "shippingbox") }

            DailySummaryView()
                .tabItem { Label("Summary", systemImage: "chart.bar") }

            AgentView(agent: agent)
                .tabItem { Label("Agent", systemImage: "sparkles") }

            NavigationStack { SettingsView() }
                .tabItem { Label("Settings", systemImage: "gear") }
        }
        .onAppear {
            Seed.ensureSampleDataIfNeeded(in: modelContext)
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
            Text("Loaded sample patients, tasks, and notes. CDL features are ready.")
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
