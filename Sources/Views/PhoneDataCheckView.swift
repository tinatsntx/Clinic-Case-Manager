import SwiftData
import SwiftUI

@MainActor
struct PhoneDataCheckView: View {
    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared

    @State private var search: EarlierStoreFinder.SearchResult?
    @State private var currentCounts: EarlierStoreFinder.Counts?
    @State private var duplicates: EarlierStoreFinder.DuplicateCounts?
    @State private var pendingRecovery: EarlierStoreFinder.Inspection?
    @State private var recoveryMessage: String?

    private var liveStoreURL: URL {
        modelContext.container.configurations.first?.url ?? StoreRecoveryService.defaultStoreURL
    }

    private var confirmRecovery: Binding<Bool> {
        Binding(get: { pendingRecovery != nil }, set: { if !$0 { pendingRecovery = nil } })
    }

    var body: some View {
        Group {
            if syncSettings.staffVisibility.showsEngineering {
                Form {
                    currentStoreSection
                    if let search {
                        Section("Earlier stores") {
                            Text("App groups accessible: \(search.accessibleGroups) of \(search.declaredGroups) listed in the signing profile.")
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
                    Button("Check again", action: scan)
                }
                .task {
                    if search == nil { scan() }
                }
                .alert("Bring back doctor contacts?", isPresented: confirmRecovery, presenting: pendingRecovery) { store in
                    Button("Bring back doctor contacts") { recoverContacts(from: store) }
                    Button("Cancel", role: .cancel) {}
                } message: { _ in
                    Text("Add missing contacts from this store and fill blank email, phone, and practice fields on matching contacts. Existing values are kept.")
                }
            }
        }
        .navigationTitle("Check phone data")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: syncSettings.staffVisibility.showsEngineering) { _, allowed in
            guard !allowed else { return }
            search = nil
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
            } else if search != nil {
                Text("Current store counts could not be read.")
            }
        }
    }

    private func earlierStoreSection(_ store: EarlierStoreFinder.Inspection) -> some View {
        Section(store.location.rawValue) {
            if let fileSize = store.fileSize {
                LabeledContent("Store file size", value: ByteCountFormatter.string(fromByteCount: Int64(fileSize), countStyle: .file))
            }
            if let modifiedAt = store.modifiedAt {
                LabeledContent("Modified", value: modifiedAt.formatted(date: .abbreviated, time: .shortened))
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
            } else {
                Text("This store could not be read.")
            }
        }
    }

    private func scan() {
        guard syncSettings.staffVisibility.showsEngineering else { return }
        refreshCurrentCounts()
        search = EarlierStoreFinder.find(liveStoreURL: liveStoreURL)
    }

    private func refreshCurrentCounts() {
        let context = ModelContext(modelContext.container)
        context.autosaveEnabled = false
        currentCounts = try? EarlierStoreFinder.countRecords(in: context)
        duplicates = (try? context.fetch(FetchDescriptor<CDLCaseLog>())).map {
            EarlierStoreFinder.duplicateCounts(in: $0)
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
            recoveryMessage = "Added \(result.added), filled \(result.filled), unchanged \(result.unchanged)."
            refreshCurrentCounts()
        } catch {
            recoveryMessage = "Could not bring back doctor contacts. Check the phone data again and retry."
        }
    }
}
