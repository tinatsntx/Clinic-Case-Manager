import SwiftData
import SwiftUI

struct OperationalAssetsView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\OperationalAsset.updatedAt, order: .reverse)]) private var assets: [OperationalAsset]
    @State private var activeEditor: OperationalAssetEditorContext?
    @State private var statusMessage: String?
    @State private var statusMessageIsError: Bool = false

    private var dueNowReminders: [OperationalReminderPair] {
        reminderPairs.filter { $0.reminder.state == .dueNow }
    }

    private var dueSoonReminders: [OperationalReminderPair] {
        reminderPairs.filter { $0.reminder.state == .dueSoon }
    }

    private var missingMetadataAssets: [OperationalAsset] {
        assets
            .filter(\.isReminderEligible)
            .filter { !$0.missingMetadataFields.isEmpty }
    }

    private var reminderPairs: [OperationalReminderPair] {
        assets.flatMap { asset in
            asset.dueReminders().map { OperationalReminderPair(asset: asset, reminder: $0) }
        }
        .sorted { lhs, rhs in
            if lhs.reminder.dueAt != rhs.reminder.dueAt { return lhs.reminder.dueAt < rhs.reminder.dueAt }
            return lhs.asset.name.localizedCaseInsensitiveCompare(rhs.asset.name) == .orderedAscending
        }
    }

    var body: some View {
        List {
            Section("Reminder Snapshot") {
                HStack(spacing: 10) {
                    OperationalAssetStatCard(
                        title: "Due Now",
                        value: dueNowReminders.count,
                        tint: ClinicVAColor.statusLate,
                        symbol: "exclamationmark.triangle.fill"
                    )
                    OperationalAssetStatCard(
                        title: "Due Soon",
                        value: dueSoonReminders.count,
                        tint: ClinicVAColor.statusDueSoon,
                        symbol: "calendar.badge.clock"
                    )
                    OperationalAssetStatCard(
                        title: "Missing",
                        value: missingMetadataAssets.count,
                        tint: ClinicVAColor.primaryBlue,
                        symbol: "list.bullet.clipboard.fill"
                    )
                }
                .listRowInsets(EdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12))
            }

            if !dueNowReminders.isEmpty {
                Section("Due Now") {
                    ForEach(dueNowReminders) { pair in
                        OperationalReminderRow(asset: pair.asset, reminder: pair.reminder)
                    }
                }
            }

            if !dueSoonReminders.isEmpty {
                Section("Due Soon") {
                    ForEach(dueSoonReminders) { pair in
                        OperationalReminderRow(asset: pair.asset, reminder: pair.reminder)
                    }
                }
            }

            if !missingMetadataAssets.isEmpty {
                Section("Missing Metadata") {
                    ForEach(missingMetadataAssets.prefix(8)) { asset in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(asset.name)
                                .font(.subheadline.weight(.semibold))
                            Text(asset.missingMetadataFields.joined(separator: ", "))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(3)
                        }
                        .contentShape(Rectangle())
                        .onTapGesture {
                            activeEditor = .edit(asset)
                        }
                    }
                }
            }

            Section("Equipment & Systems") {
                if assets.isEmpty {
                    ContentUnavailableView(
                        "No equipment records",
                        systemImage: "wrench.and.screwdriver",
                        description: Text("Install starter records or add an item.")
                    )
                } else {
                    ForEach(assets) { asset in
                        OperationalAssetRow(asset: asset) {
                            activeEditor = .edit(asset)
                        }
                    }
                    .onDelete(perform: deleteAssets)
                }

                Button {
                    installStarterRecords()
                } label: {
                    Label("Install starter records", systemImage: "square.and.arrow.down")
                }
            }

            if let statusMessage {
                Section {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(statusMessageIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Equipment & Systems")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    activeEditor = .add
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("Add equipment or system")
            }
        }
        .onAppear {
            _ = OperationalAssetBootstrapService.ensureStarterRecordsIfNeeded(in: modelContext)
        }
        .sheet(item: $activeEditor) { editor in
            NavigationStack {
                OperationalAssetEditorSheet(asset: editor.asset) {
                    statusMessageIsError = false
                    statusMessage = "Equipment register saved."
                    AppHaptics.success()
                }
            }
        }
    }

    private func installStarterRecords() {
        let count = OperationalAssetBootstrapService.installMissingStarterRecords(in: modelContext)
        statusMessageIsError = false
        statusMessage = count == 0
            ? "Starter records are already installed."
            : "Installed \(count) starter record\(count == 1 ? "" : "s")."
        AppHaptics.success()
    }

    private func deleteAssets(_ offsets: IndexSet) {
        do {
            if modelContext.hasChanges { try modelContext.save() }
            let scope = WebCDLSyncStateStore.currentClinicStore().deviceRecordBackendScope
            for index in offsets {
                assets[index].deleteFromPhone(in: modelContext, backendScope: scope)
            }
            do { try modelContext.save() } catch {
                modelContext.rollback()
                throw error
            }
            statusMessageIsError = false
            statusMessage = "Equipment record deleted."
            AppHaptics.success()
        } catch {
            statusMessageIsError = true
            statusMessage = "Could not delete equipment record: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }
}

private struct OperationalReminderPair: Identifiable {
    let asset: OperationalAsset
    let reminder: OperationalAssetReminder

    var id: String {
        "\(asset.id.uuidString)-\(reminder.id)"
    }
}

private enum OperationalAssetEditorContext: Identifiable {
    case add
    case edit(OperationalAsset)

    var id: String {
        switch self {
        case .add:
            return "add"
        case .edit(let asset):
            return asset.id.uuidString
        }
    }

    var asset: OperationalAsset? {
        switch self {
        case .add:
            return nil
        case .edit(let asset):
            return asset
        }
    }
}

private struct OperationalAssetRow: View {
    let asset: OperationalAsset
    let onEdit: () -> Void

    private var attentionState: OperationalAssetAttentionState {
        asset.attentionState()
    }

    var body: some View {
        Button(action: onEdit) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: asset.category.systemImage)
                    .font(.title3)
                    .foregroundStyle(attentionState.tint)
                    .frame(width: 28)

                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .top) {
                        Text(asset.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                        Spacer()
                        OperationalAssetBadge(text: attentionState.displayName, tint: attentionState.tint)
                    }

                    Text(asset.category.displayName)
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    let detail = rowDetail
                    if !detail.isEmpty {
                        Text(detail)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                    }
                }
            }
            .padding(.vertical, 4)
        }
        .buttonStyle(.plain)
    }

    private var rowDetail: String {
        let parts = [
            asset.manufacturer,
            asset.modelName,
            asset.location,
            asset.vendorName
        ].compactMap(OperationalAsset.trimmedValue)
        return parts.joined(separator: " | ")
    }
}

private struct OperationalReminderRow: View {
    let asset: OperationalAsset
    let reminder: OperationalAssetReminder

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: asset.category.systemImage)
                .foregroundStyle(reminder.state.tint)
                .frame(width: 24)

            VStack(alignment: .leading, spacing: 4) {
                Text(asset.name)
                    .font(.subheadline.weight(.semibold))
                Text("\(reminder.kind.displayName): \(reminder.dueAt.formatted(date: .abbreviated, time: .omitted))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer()
            OperationalAssetBadge(text: reminder.state.displayName, tint: reminder.state.tint)
        }
        .padding(.vertical, 4)
    }
}

private struct OperationalAssetStatCard: View {
    let title: String
    let value: Int
    let tint: Color
    let symbol: String

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Image(systemName: symbol)
                .foregroundStyle(tint)
            Text("\(value)")
                .font(.title3.weight(.bold))
                .foregroundStyle(.primary)
            Text(title)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(ClinicVAColor.divider, lineWidth: 1)
        )
    }
}

private struct OperationalAssetBadge: View {
    let text: String
    let tint: Color

    var body: some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(tint.opacity(0.15), in: Capsule())
            .foregroundStyle(tint)
    }
}

private struct OperationalAssetEditorSheet: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    let asset: OperationalAsset?
    let onSaved: () -> Void

    @State private var name: String
    @State private var category: OperationalAssetCategory
    @State private var status: OperationalAssetStatus
    @State private var manufacturer: String
    @State private var modelName: String
    @State private var serialNumber: String
    @State private var assetTag: String
    @State private var location: String
    @State private var systemURL: String
    @State private var vendorName: String
    @State private var serviceContact: String
    @State private var internalOwner: String
    @State private var billingOwner: String
    @State private var backupOwner: String
    @State private var installedAt: Date?
    @State private var calibrationDueAt: Date?
    @State private var preventiveMaintenanceDueAt: Date?
    @State private var serviceFollowUpAt: Date?
    @State private var warrantyExpiresAt: Date?
    @State private var licenseRenewsAt: Date?
    @State private var recordReviewDueAt: Date?
    @State private var serviceTicketReference: String
    @State private var repeatedIssueSummary: String
    @State private var repeatedIssueCount: Int
    @State private var notes: String
    @State private var errorMessage: String?

    init(asset: OperationalAsset?, onSaved: @escaping () -> Void) {
        self.asset = asset
        self.onSaved = onSaved
        _name = State(initialValue: asset?.name ?? "")
        _category = State(initialValue: asset?.category ?? .scanner)
        _status = State(initialValue: asset?.status ?? .active)
        _manufacturer = State(initialValue: asset?.manufacturer ?? "")
        _modelName = State(initialValue: asset?.modelName ?? "")
        _serialNumber = State(initialValue: asset?.serialNumber ?? "")
        _assetTag = State(initialValue: asset?.assetTag ?? "")
        _location = State(initialValue: asset?.location ?? "")
        _systemURL = State(initialValue: asset?.systemURL ?? "")
        _vendorName = State(initialValue: asset?.vendorName ?? "")
        _serviceContact = State(initialValue: asset?.serviceContact ?? "")
        _internalOwner = State(initialValue: asset?.internalOwner ?? "")
        _billingOwner = State(initialValue: asset?.billingOwner ?? "")
        _backupOwner = State(initialValue: asset?.backupOwner ?? "")
        _installedAt = State(initialValue: asset?.installedAt)
        _calibrationDueAt = State(initialValue: asset?.calibrationDueAt)
        _preventiveMaintenanceDueAt = State(initialValue: asset?.preventiveMaintenanceDueAt)
        _serviceFollowUpAt = State(initialValue: asset?.serviceFollowUpAt)
        _warrantyExpiresAt = State(initialValue: asset?.warrantyExpiresAt)
        _licenseRenewsAt = State(initialValue: asset?.licenseRenewsAt)
        _recordReviewDueAt = State(initialValue: asset?.recordReviewDueAt)
        _serviceTicketReference = State(initialValue: asset?.serviceTicketReference ?? "")
        _repeatedIssueSummary = State(initialValue: asset?.repeatedIssueSummary ?? "")
        _repeatedIssueCount = State(initialValue: asset?.repeatedIssueCount ?? 0)
        _notes = State(initialValue: asset?.notes ?? "")
    }

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Name", text: $name)
                Picker("Category", selection: $category) {
                    ForEach(OperationalAssetCategory.allCases) { category in
                        Label(category.displayName, systemImage: category.systemImage)
                            .tag(category)
                    }
                }
                Picker("Status", selection: $status) {
                    ForEach(OperationalAssetStatus.allCases) { status in
                        Text(status.displayName).tag(status)
                    }
                }
                TextField("Location", text: $location)
                TextField("System URL or domain", text: $systemURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
            }

            Section("Asset Metadata") {
                TextField("Manufacturer", text: $manufacturer)
                TextField("Model", text: $modelName)
                TextField("Serial number", text: $serialNumber)
                    .textInputAutocapitalization(.never)
                TextField("Asset tag", text: $assetTag)
                    .textInputAutocapitalization(.never)
                TextField("Vendor", text: $vendorName)
                TextField("Service contact", text: $serviceContact)
                TextField("Internal owner", text: $internalOwner)
                TextField("Billing owner", text: $billingOwner)
                TextField("Backup/export owner", text: $backupOwner)
            }

            Section("Dates") {
                OperationalOptionalDateField(title: "Install date", date: $installedAt)
                OperationalOptionalDateField(title: "Calibration due", date: $calibrationDueAt)
                OperationalOptionalDateField(title: "Preventive maintenance due", date: $preventiveMaintenanceDueAt)
                OperationalOptionalDateField(title: "Service follow-up due", date: $serviceFollowUpAt)
                OperationalOptionalDateField(title: "Warranty expires", date: $warrantyExpiresAt)
                OperationalOptionalDateField(title: "License renews", date: $licenseRenewsAt)
                OperationalOptionalDateField(title: "Record review due", date: $recordReviewDueAt)
            }

            Section("Issues & Notes") {
                TextField("Service ticket reference", text: $serviceTicketReference)
                    .textInputAutocapitalization(.never)
                Stepper(value: $repeatedIssueCount, in: 0...99) {
                    Text("Repeated issue mentions: \(repeatedIssueCount)")
                }
                TextField("Repeated issue summary", text: $repeatedIssueSummary, axis: .vertical)
                    .lineLimit(2...4)
                TextField("Notes", text: $notes, axis: .vertical)
                    .lineLimit(3...6)
            }

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusLate)
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle(asset == nil ? "Add Item" : "Edit Item")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") { save() }
            }
        }
    }

    private func save() {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            errorMessage = "Name is required."
            AppHaptics.error()
            return
        }

        if let asset {
            asset.update(
                name: trimmedName,
                category: category,
                status: status,
                manufacturer: manufacturer,
                modelName: modelName,
                serialNumber: serialNumber,
                assetTag: assetTag,
                location: location,
                systemURL: systemURL,
                vendorName: vendorName,
                serviceContact: serviceContact,
                internalOwner: internalOwner,
                billingOwner: billingOwner,
                backupOwner: backupOwner,
                installedAt: installedAt,
                calibrationDueAt: calibrationDueAt,
                preventiveMaintenanceDueAt: preventiveMaintenanceDueAt,
                serviceFollowUpAt: serviceFollowUpAt,
                warrantyExpiresAt: warrantyExpiresAt,
                licenseRenewsAt: licenseRenewsAt,
                recordReviewDueAt: recordReviewDueAt,
                serviceTicketReference: serviceTicketReference,
                repeatedIssueSummary: repeatedIssueSummary,
                repeatedIssueCount: repeatedIssueCount,
                notes: notes
            )
        } else {
            modelContext.insert(
                OperationalAsset(
                    name: trimmedName,
                    category: category,
                    status: status,
                    manufacturer: manufacturer,
                    modelName: modelName,
                    serialNumber: serialNumber,
                    assetTag: assetTag,
                    location: location,
                    systemURL: systemURL,
                    vendorName: vendorName,
                    serviceContact: serviceContact,
                    internalOwner: internalOwner,
                    billingOwner: billingOwner,
                    backupOwner: backupOwner,
                    installedAt: installedAt,
                    calibrationDueAt: calibrationDueAt,
                    preventiveMaintenanceDueAt: preventiveMaintenanceDueAt,
                    serviceFollowUpAt: serviceFollowUpAt,
                    warrantyExpiresAt: warrantyExpiresAt,
                    licenseRenewsAt: licenseRenewsAt,
                    recordReviewDueAt: recordReviewDueAt,
                    serviceTicketReference: serviceTicketReference,
                    repeatedIssueSummary: repeatedIssueSummary,
                    repeatedIssueCount: repeatedIssueCount,
                    notes: notes
                )
            )
        }

        do {
            try modelContext.save()
            onSaved()
            dismiss()
        } catch {
            errorMessage = "Could not save item: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }
}

private struct OperationalOptionalDateField: View {
    let title: String
    @Binding var date: Date?
    @State private var workingDate: Date

    init(title: String, date: Binding<Date?>) {
        self.title = title
        _date = date
        _workingDate = State(initialValue: date.wrappedValue ?? Date())
    }

    var body: some View {
        Toggle(title, isOn: Binding(
            get: { date != nil },
            set: { enabled in
                if enabled {
                    date = date ?? workingDate
                } else {
                    date = nil
                }
            }
        ))

        if date != nil {
            DatePicker(
                title,
                selection: Binding(
                    get: { date ?? workingDate },
                    set: { newValue in
                        workingDate = newValue
                        date = newValue
                    }
                ),
                displayedComponents: .date
            )
        }
    }
}

private extension OperationalAssetAttentionState {
    var tint: Color {
        switch self {
        case .dueNow:
            return ClinicVAColor.statusLate
        case .dueSoon:
            return ClinicVAColor.statusDueSoon
        case .missingData:
            return ClinicVAColor.primaryBlue
        case .current:
            return ClinicVAColor.statusCompleted
        }
    }
}
