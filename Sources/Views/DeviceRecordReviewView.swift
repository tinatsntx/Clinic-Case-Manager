import Combine
import SwiftData
import SwiftUI

struct DeviceRecordReviewSnapshot {
    typealias Entry = WebCDLDeviceRecordSyncState.Entry

    struct Item: Identifiable {
        let stableID: UUID
        let type: WebCDLDeviceRecordType
        let entry: Entry
        let phoneRecordLabel: String

        var reference: String { String(stableID.uuidString.suffix(8)) }
        var id: String { "\(type.rawValue).\(stableID.uuidString)" }

        var title: String {
            switch type {
            case .patient: return "Patient"
            case .taskItem: return "Task"
            case .operationalAsset: return "Equipment record"
            case .doctorContact: return "Doctor contact"
            }
        }

        var isMissingAtClinic: Bool {
            entry.needsReview?.code == .backendDeleted || entry.needsReview?.conflictingFields == ["deletedAt"]
        }

        var removalConfirmationMessage: String {
            let message: String
            if entry.needsReview?.code == .backendDeleted {
                message = "The clinic removed this record. Removing it deletes the copy on this phone."
            } else if entry.needsReview?.clientBaseSyncVersion == 0,
                      (entry.serverSyncVersion ?? 0) <= 0, (entry.acceptedBaseline?.syncVersion ?? 0) <= 0 {
                message = "This is the only copy. Removing it deletes it. Choose Keep on phone as new to save it."
            } else if entry.reviewedServerFingerprint != nil, (entry.serverSyncVersion ?? 0) > 0 {
                message = "Removes it from this phone only. The clinic copy stays."
            } else {
                message = "The clinic list no longer shows this record. Choose Keep on phone as new to save the phone copy."
            }
            if type == .patient {
                return message + " Linked work on this phone is also removed."
            }
            return message
        }

        var canChooseCopy: Bool {
            entry.reviewedLocalFingerprint != nil && entry.reviewedServerFingerprint != nil
        }

        var fields: [String] {
            entry.needsReview?.conflictingFields.filter { type.conflictFields.contains($0) } ?? []
        }

        var validationReason: String? {
            let labels = entry.invalidPushFields?.compactMap(WebCDLDeviceRecordPushValidation.fieldLabel) ?? []
            guard !labels.isEmpty else { return nil }
            return "This record has a value the clinic cannot accept: \(labels.joined(separator: ", "))."
        }

        var canIdentifyPhoneRecord: Bool {
            let fields = entry.invalidPushFields ?? []
            return !fields.contains("name") && !fields.contains("displayKey") && !fields.contains("last4")
        }
    }

    var items: [Item] = []
    var contactCount = 0
    var count: Int { items.count + contactCount }

    @MainActor
    static func load(settings: WebCDLSyncConnectionSettings, in context: ModelContext) throws -> Self {
        let store = settings.firstRunStateStore()
        guard settings.archiveRoleScope != nil, settings.completeSnapshotSyncApproved,
              store.isCurrentClinicScope else { return .init() }
        let state = try store.deviceRecordStore.load()

        func heldRecords<Record: WebCDLDeviceRecordLocal>(
            type: WebCDLDeviceRecordType,
            fetch: () throws -> [Record],
            label: (Record) -> String
        ) throws -> [Item] {
            let entries = state.entries(for: type)
            let hasHeld = entries.values.contains { entry in
                (entry.needsReview != nil || entry.invalidPushFields != nil)
                    && entry.localDeletionBaseSyncVersion == nil
            }
            guard hasHeld else { return [] }
            return try fetch().compactMap { record -> Item? in
                guard let entry = entries[record.id.uuidString.lowercased()],
                      entry.needsReview != nil || entry.invalidPushFields != nil,
                      entry.localDeletionBaseSyncVersion == nil else { return nil }
                return Item(stableID: record.id, type: type, entry: entry, phoneRecordLabel: label(record))
            }
            .sorted { $0.id < $1.id }
        }

        let patients = try heldRecords(
            type: .patient,
            fetch: { try context.fetch(FetchDescriptor<Patient>()) },
            label: \.displayLabel
        )
        let tasks = try heldRecords(
            type: .taskItem,
            fetch: { try context.fetch(FetchDescriptor<TaskItem>()) },
            label: \.title
        )
        let assets = try heldRecords(
            type: .operationalAsset,
            fetch: { try context.fetch(FetchDescriptor<OperationalAsset>()) },
            label: \.name
        )
        let contactCount = store.loadClinicState().hasContactAuthority
            ? try countContactsNeedingReview(in: context)
            : 0
        return .init(items: patients + tasks + assets, contactCount: contactCount)
    }

    @MainActor
    static func countContactsNeedingReview(in context: ModelContext) throws -> Int {
        let descriptor = FetchDescriptor<DoctorContact>(
            predicate: #Predicate<DoctorContact> { $0.clinicReviewReason != nil }
        )
        return try context.fetchCount(descriptor)
    }
}

@MainActor
struct DeviceRecordReviewView: View {
    private enum Choice: String {
        case keepMine = "Keep mine"
        case useClinicCopy = "Use clinic copy"
        case removeFromPhone = "Remove from phone"
        case keepAsNew = "Keep on phone as new"

        var isDestructive: Bool { self == .removeFromPhone || self == .useClinicCopy }
    }

    private struct Confirmation {
        let item: DeviceRecordReviewSnapshot.Item
        let choice: Choice
        let revision: DeviceRecordRemovalRevision
        let store: WebCDLSyncStateStore
        let canResolve: @MainActor () -> Bool
    }

    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var settings = WebCDLSyncConnectionSettings.shared
    @State private var snapshot = DeviceRecordReviewSnapshot()
    @State private var confirmation: Confirmation?
    @State private var showingConfirmation = false
    @State private var isWorking = false
    @State private var message: String?

    var body: some View {
        List {
            if let message { Text(message).foregroundStyle(.secondary) }
            if snapshot.count == 0 {
                Text("No records need review.")
            } else if !settings.canResolveSyncConflicts {
                Text("Ask a clinic operator or admin to resolve these records.")
            }
            ForEach(snapshot.items) { item in
                Section {
                    if item.canIdentifyPhoneRecord {
                        NavigationLink("Identify phone record") {
                            Form {
                                Text(item.phoneRecordLabel)
                                LabeledContent("Record reference", value: item.reference)
                            }
                            .navigationTitle(item.title)
                        }
                    }
                    if let reason = item.validationReason {
                        Text(reason)
                        Text("Edit the record on this phone, then sync again.")
                            .foregroundStyle(.secondary)
                    }
                    if item.isMissingAtClinic {
                        Text("The clinic list no longer shows this record.")
                    } else if !item.fields.isEmpty {
                        Text(item.fields.joined(separator: ", "))
                    } else if item.validationReason == nil {
                        Text("A phone edit needs review.")
                    }
                    if settings.canResolveSyncConflicts {
                        if item.isMissingAtClinic {
                            reviewButton(.removeFromPhone, for: item)
                            reviewButton(.keepAsNew, for: item)
                        } else if item.canChooseCopy {
                            if item.validationReason == nil { reviewButton(.keepMine, for: item) }
                            reviewButton(.useClinicCopy, for: item)
                        } else if item.validationReason == nil {
                            Text("Refresh review to check the latest clinic copy.")
                                .foregroundStyle(.secondary)
                        }
                    }
                } header: {
                    Text("\(item.title) · \(item.reference)")
                }
            }
            if snapshot.contactCount > 0 {
                NavigationLink("Review doctor contacts") {
                    SettingsView(opensDoctorContacts: true)
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Needs review")
        .toolbar {
            if settings.canResolveSyncConflicts, !snapshot.items.isEmpty {
                Button("Refresh review") { Task { await refresh() } }
                    .disabled(isWorking)
            }
        }
        .confirmationDialog("Resolve record", isPresented: $showingConfirmation, presenting: confirmation) { request in
            Button(request.choice.rawValue, role: request.choice.isDestructive ? .destructive : nil) {
                Task { await resolve(request) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { request in
            switch request.choice {
            case .keepMine: Text("Keep the phone changes.")
            case .useClinicCopy: Text("Replace the phone’s synced fields with the clinic copy.")
            case .removeFromPhone: Text(request.item.removalConfirmationMessage)
            case .keepAsNew: Text("Keep the phone copy under a new ID so it can sync as a new record.")
            }
        }
        .onAppear(perform: reload)
        .onChange(of: settings.archiveRoleScope) { _, _ in reload() }
        .onChange(of: settings.completeSnapshotSyncApproved) { _, _ in reload() }
        .onReceive(NotificationCenter.default.publisher(for: UserDefaults.didChangeNotification).receive(on: RunLoop.main)) {
            _ in reload()
        }
    }

    private func reviewButton(_ choice: Choice, for item: DeviceRecordReviewSnapshot.Item) -> some View {
        Button(choice.rawValue) { prepare(choice, for: item) }
            .disabled(isWorking)
            .accessibilityIdentifier("deviceRecordReview.\(item.type.rawValue).\(choice)")
    }

    private func reload() {
        do {
            snapshot = try DeviceRecordReviewSnapshot.load(settings: settings, in: modelContext)
        } catch {
            snapshot = .init()
            message = "Couldn’t read the review list."
        }
    }

    private func prepare(_ choice: Choice, for item: DeviceRecordReviewSnapshot.Item) {
        guard settings.canResolveSyncConflicts, !settings.isPaused, !isWorking else { return }
        let store = settings.firstRunStateStore()
        do {
            let revision: DeviceRecordRemovalRevision?
            switch item.type {
            case .patient:
                revision = try modelContext.fetch(FetchDescriptor<Patient>())
                    .first(where: { $0.id == item.stableID })?.removalRevision(in: modelContext)
            case .taskItem:
                revision = try modelContext.fetch(FetchDescriptor<TaskItem>())
                    .first(where: { $0.id == item.stableID })?.removalRevision()
            case .operationalAsset:
                revision = try modelContext.fetch(FetchDescriptor<OperationalAsset>())
                    .first(where: { $0.id == item.stableID })?.removalRevision()
            case .doctorContact:
                return
            }
            guard let revision else { return }
            let authorize = settings.conflictResolutionAuthorization()
            confirmation = .init(item: item, choice: choice, revision: revision, store: store) {
                authorize() && self.settings.completeSnapshotSyncApproved && !self.settings.isPaused
            }
            showingConfirmation = true
        } catch {
            message = "Couldn’t check the phone copy. Refresh the review and try again."
        }
    }

    private func refresh() async {
        guard settings.canResolveSyncConflicts, !settings.isPaused, !isWorking else { return }
        isWorking = true
        message = nil
        defer { isWorking = false; reload() }
        let store = settings.firstRunStateStore()
        do {
            let client = try settings.firstRunSyncClient()
            await WebCDLDeviceRecordPullService.refresh(
                client: client, store: store, in: modelContext, generation: store.clinicGeneration
            )
        } catch {
            message = "Couldn’t refresh review. Check the clinic connection and try again."
        }
    }

    private func resolve(_ request: Confirmation) async {
        guard !isWorking, request.canResolve() else { return }
        isWorking = true
        message = nil
        defer { isWorking = false; reload() }
        do {
            let client = try settings.firstRunSyncClient()
            let resolved: Bool
            switch request.item.type {
            case .patient: resolved = try await resolve(request, fetch: client.fetchPatients)
            case .taskItem: resolved = try await resolve(request, fetch: client.fetchTaskItems)
            case .operationalAsset: resolved = try await resolve(request, fetch: client.fetchOperationalAssets)
            case .doctorContact: return
            }
            if !resolved { message = "The review is no longer current. Refresh review and try again." }
        } catch {
            message = "Couldn’t resolve this record. Check the clinic connection and try again."
        }
    }

    private func resolve<Record: WebCDLPullableRecord>(
        _ request: Confirmation,
        fetch: () async throws -> WebCDLDeviceRecordList<Record>?
    ) async throws -> Bool {
        let item = request.item
        switch request.choice {
        case .keepMine, .useClinicCopy:
            return try await WebCDLDeviceRecordPullService.resolve(
                request.choice == .keepMine ? .keepMine : .useClinicCopy,
                stableId: item.stableID, reviewed: item.entry, fetch: fetch,
                store: request.store, in: modelContext, canResolve: request.canResolve
            )
        case .removeFromPhone, .keepAsNew:
            return try await WebCDLDeviceRecordPullService.resolveDeleted(
                request.choice == .removeFromPhone ? .removeFromPhone : .keepOnPhoneAsNew,
                stableId: item.stableID, reviewed: item.entry, reviewedLocalRevision: request.revision,
                fetch: fetch, store: request.store, in: modelContext, canResolve: request.canResolve
            )
        }
    }
}
