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
    private enum Inventory {
        case loading
        case available(StoreRecoveryService.RetainedSets)
        case unavailable

        var summary: String {
            switch self {
            case .loading: return "Checking…"
            case .unavailable: return "Unavailable"
            case .available(let sets):
                return "\(sets.count) · \(ByteCountFormatter.string(fromByteCount: sets.bytes, countStyle: .file))"
            }
        }
    }

    @Environment(\.clinicStoreRecovery) private var recovery
    @State private var inventory = Inventory.loading
    @State private var confirmation: StoreRecoveryService.RetainedSets?
    @State private var showingConfirmation = false
    @State private var message: String?
    let canManage: @MainActor () -> Bool

    var body: some View {
        Section("Set-aside stores") {
            LabeledContent("Saved sets", value: inventory.summary)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Saved sets")
                .accessibilityValue(Text(verbatim: inventory.summary))
                .accessibilityIdentifier("settings.retainedStoreCount")
            if case .unavailable = inventory {
                Text("The set-aside stores could not be checked.")
            }
            if case let .available(inventory) = inventory {
                if inventory.keptCount > 0 {
                    Text("Active sets and sets that contain live records, link outside the set, or may be needed for photos are kept.")
                }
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
                    message = (error as? StoreRecoveryError)?.errorDescription ??
                        "Deletion could not finish. Review the current counts before trying again."
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { reviewed in
            Text("Permanently delete \(reviewed.restoredCount) restored and \(reviewed.abandonedCount) abandoned sets? \(reviewed.keptCount) sets will be kept. Sets that protect photos or have an unverified photo folder are kept.")
        }
    }

    private func refresh() {
        message = nil
        guard let recovery else {
            inventory = .unavailable
            return
        }
        do {
            inventory = .available(try recovery.retainedSets())
        } catch {
            inventory = .unavailable
        }
    }
}
