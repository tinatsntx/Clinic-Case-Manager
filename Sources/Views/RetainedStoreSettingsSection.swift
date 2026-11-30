import SwiftUI

private struct ClinicStoreRecoveryKey: EnvironmentKey {
    static let defaultValue: StoreRecoveryService? = nil
}

extension EnvironmentValues {
    var clinicStoreRecovery: StoreRecoveryService? {
        get { self[ClinicStoreRecoveryKey.self] }
        set { self[ClinicStoreRecoveryKey.self] = newValue }
    }
}

@MainActor
struct RetainedStoreSettingsSection: View {
    @Environment(\.clinicStoreRecovery) private var recovery
    @State private var inventory: StoreRecoveryService.RetainedSets?
    @State private var confirmation: StoreRecoveryService.RetainedSets?
    @State private var showingConfirmation = false
    @State private var message: String?
    let canManage: @MainActor () -> Bool

    var body: some View {
        Section("Set-aside stores") {
            if let inventory {
                LabeledContent("Saved sets", value: "\(inventory.count) · \(ByteCountFormatter.string(fromByteCount: inventory.bytes, countStyle: .file))")
                    .accessibilityIdentifier("settings.retainedStoreCount")
                if inventory.keptCount > 0 { Text("Active sets and sets that protect photos or have an unverified photo folder are kept.") }
                if inventory.restoredCount + inventory.abandonedCount > 0 {
                    Button("Delete completed sets", role: .destructive) {
                        confirmation = inventory
                        showingConfirmation = true
                    }
                }
            }
            if let message { Text(message) }
        }
        .onAppear(perform: refresh)
        .alert("Delete completed sets?", isPresented: $showingConfirmation, presenting: confirmation) { reviewed in
            Button("Delete sets", role: .destructive) {
                guard canManage(), let recovery else { return }
                do {
                    try recovery.deleteRetainedSets(confirmed: reviewed)
                    refresh()
                } catch {
                    refresh()
                    message = "Deletion could not finish. Review the current counts before trying again."
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { reviewed in
            Text("Permanently delete \(reviewed.restoredCount) restored and \(reviewed.abandonedCount) abandoned sets? \(reviewed.keptCount) sets will be kept. Sets that protect photos or have an unverified photo folder are kept.")
        }
    }

    private func refresh() {
        do {
            inventory = try recovery?.retainedSets()
            message = nil
        } catch {
            inventory = nil
            message = "The set-aside stores could not be checked."
        }
    }
}
