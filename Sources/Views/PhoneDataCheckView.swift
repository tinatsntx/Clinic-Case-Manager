import SwiftData
import SwiftUI

@MainActor
struct PhoneDataCheckView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.appIsUnlocked) private var isUnlocked
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared

    @State private var isScanning = true
    @State private var scanRequest = 0
    @State private var currentStoreFailure: EarlierStoreFinder.Failure?
    @State private var search: EarlierStoreFinder.SearchResult?
    @State private var currentCounts: EarlierStoreFinder.Counts?
    @State private var duplicates: EarlierStoreFinder.DuplicateCounts?
    @State private var pendingRecovery: EarlierStoreFinder.Inspection?
    @State private var recoveryMessage: String?

    private var liveStoreURL: URL {
        modelContext.container.configurations.first?.url ?? StoreRecoveryService.defaultStoreURL
    }

    private var activeScanRequest: Int? {
        scenePhase == .active && isUnlocked ? scanRequest : nil
    }

    private var confirmRecovery: Binding<Bool> {
        Binding(get: { pendingRecovery != nil }, set: { if !$0 { pendingRecovery = nil } })
    }

    var body: some View {
        Group {
            if syncSettings.staffVisibility.showsEngineering {
                Form {
                    if isScanning {
                        ProgressView("Checking phone data...")
                    }
                    currentStoreSection
                    if !isScanning, let search {
                        Section("Earlier stores") {
                            Text(search.profileStatus.message)
                            ForEach(search.appGroups, id: \.id) { group in
                                LabeledContent(group.id, value: group.isReachable ? "Reachable" : "Unreachable")
                            }
                            if search.searchIncomplete {
                                Text("Some locations could not be fully scanned.")
                                    .foregroundStyle(.secondary)
                            }
                            if search.stores.isEmpty {
                                Text("No earlier stores found in the locations checked.")
                            }
                        }
                        ForEach(search.stores) { store in earlierStoreSection(store) }
                    }
                    if let recoveryMessage {
                        Section("Contact recovery") { Text(recoveryMessage) }
                    }
                }
                .clinicScreenSurface()
                .toolbar {
                    Button("Check again") {
                        isScanning = true
                        scanRequest += 1
                    }
                    .disabled(isScanning)
                }
                .task(id: activeScanRequest) {
                    guard activeScanRequest != nil, isScanning else { return }
                    try? await Task.sleep(for: .milliseconds(50))
                    guard !Task.isCancelled, syncSettings.staffVisibility.showsEngineering else { return }
                    scan()
                }
                .alert("Bring back doctor contacts?", isPresented: confirmRecovery, presenting: pendingRecovery) { store in
                    Button("Bring back doctor contacts") { recoverContacts(from: store) }
                    Button("Cancel", role: .cancel) {}
                } message: { _ in
                    Text("Recover eligible phone contacts and fill blank email, phone, and practice fields. Contacts managed by the clinic or needing a manual check are skipped. An earlier daily-report opt-out is kept; reports are never switched on.")
                }
            }
        }
        .navigationTitle("Check phone data")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: syncSettings.staffVisibility.showsEngineering) { _, allowed in
            guard !allowed else { return }
            search = nil
            isScanning = true
            currentStoreFailure = nil
            currentCounts = nil
            duplicates = nil
            pendingRecovery = nil
            recoveryMessage = nil
        }
    }

    private var currentStoreSection: some View {
        Section("Current phone store") {
            if let duplicates {
                LabeledContent("Duplicate open case numbers on this phone", value: "\(duplicates.open)")
                LabeledContent("Case numbers shared by more than one row", value: "\(duplicates.all)")
            }
            if let currentCounts {
                LabeledContent("Doctor contacts with an email", value: "\(currentCounts.contactsWithEmail) of \(currentCounts.doctorContacts)")
                ForEach(currentCounts.models) { model in
                    LabeledContent(model.id, value: "\(model.count)")
                }
            }
            if let currentStoreFailure {
                Text(currentStoreFailure.message)
            }
        }
    }

    private func earlierStoreSection(_ store: EarlierStoreFinder.Inspection) -> some View {
        Section(store.location.rawValue) {
            if let groupID = store.groupID {
                LabeledContent("App group", value: groupID)
            }
            if let fileSize = store.fileSize {
                LabeledContent("Store file size", value: ByteCountFormatter.string(fromByteCount: Int64(fileSize), countStyle: .file))
            }
            if let modifiedAt = store.modifiedAt {
                LabeledContent("Modified", value: modifiedAt.formatted(date: .abbreviated, time: .shortened))
            }
            switch store.historyAccess {
            case .available:
                NavigationLink("View earlier history") {
                    EarlierPhoneHistoryView(store: store, liveStoreURL: liveStoreURL)
                }
            case .needsUpgrade:
                Text("This earlier data needs an upgrade to view")
            case .unavailable:
                EmptyView()
            }
            if let counts = store.counts {
                LabeledContent("Doctor contacts with an email", value: "\(counts.contactsWithEmail) of \(counts.doctorContacts)")
                if counts.doctorContacts > 0 {
                    Button("Bring back doctor contacts") {
                        pendingRecovery = store
                        recoveryMessage = nil
                    }
                }
                let current = Dictionary(uniqueKeysWithValues: (currentCounts?.models ?? []).map { ($0.id, $0.count) })
                Text("Record counts (earlier / current)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                ForEach(counts.models) { model in
                    let currentCount = current[model.id].map { String($0) } ?? "Unavailable"
                    LabeledContent(model.id, value: "\(model.count) / \(currentCount)")
                }
            } else if let failure = store.failure {
                Text(failure.message)
            }
        }
    }

    private func scan() {
        guard activeScanRequest != nil, syncSettings.staffVisibility.showsEngineering else { return }
        refreshCurrentCounts()
        search = EarlierStoreFinder.find(liveStoreURL: liveStoreURL, historySchema: modelContext.container.schema)
        isScanning = false
    }

    private func refreshCurrentCounts() {
        let context = ModelContext(modelContext.container)
        context.autosaveEnabled = false
        currentStoreFailure = nil
        currentCounts = nil
        duplicates = nil
        do {
            currentCounts = try EarlierStoreFinder.countRecords(in: context)
            duplicates = EarlierStoreFinder.duplicateCounts(in: try context.fetch(FetchDescriptor<CDLCaseLog>()))
        } catch {
            currentStoreFailure = EarlierStoreFinder.Failure(.read, error: error)
        }
    }

    private func recoverContacts(from store: EarlierStoreFinder.Inspection) {
        guard syncSettings.staffVisibility.showsEngineering else { return }
        do {
            let result = try EarlierStoreFinder.recoverContacts(
                from: store, into: modelContext.container, liveStoreURL: liveStoreURL
            ) {
                syncSettings.staffVisibility.showsEngineering
            }
            var lines = [
                "Added \(result.added), filled \(result.filled), unchanged \(result.unchanged).",
                "Skipped for uncertain matches: \(result.skippedAmbiguous).",
                "Skipped for clinic contact protection: \(result.skippedClinicManaged).",
                "Unmatched contacts held because the clinic manages contacts: \(result.notRestoredClinicManagesContacts)."
            ]
            if result.skippedAmbiguous > 0 {
                lines.append("Check the identity of contacts with uncertain matches before editing them.")
            }
            if result.skippedClinicManaged > 0 {
                lines.append("Check protected contacts with the clinic before making changes.")
            }
            if result.notRestoredClinicManagesContacts > 0 {
                lines.append("The clinic manages doctor contacts; add these in the web desk")
            }
            recoveryMessage = lines.joined(separator: "\n")
            refreshCurrentCounts()
        } catch {
            let failure = error as? EarlierStoreFinder.Failure ?? EarlierStoreFinder.Failure(.save, error: error)
            recoveryMessage = "\(failure.message) Check the phone data again and retry."
        }
    }
}
