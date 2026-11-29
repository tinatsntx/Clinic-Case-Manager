import SwiftData
import SwiftUI

struct OperationalAssetsView: View {
    @State private var removalSelection: [(OperationalAsset, DeviceRecordRemovalRevision)] = []
    @State private var showRemovalConfirmation = false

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
        .confirmationDialog("Remove selected records?", isPresented: $showRemovalConfirmation) {
            Button("Remove", role: .destructive) { removeSelectedRecords() }
            Button("Cancel", role: .cancel) { removalSelection = [] }
        } message: {
            Text("Removes it from this phone only. The clinic copy stays.")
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
            removalSelection = try offsets.map { index in
                let record = assets[index]
                return (record, try record.removalRevision())
            }
            let state = try WebCDLSyncStateStore.currentClinicStore().deviceRecordStore.load()
            if removalSelection.contains(where: { state.mayHaveClinicCopy(.operationalAsset, id: $0.0.id) }) {
                showRemovalConfirmation = true
            } else {
                removeSelectedRecords()
            }
        } catch {
            statusMessageIsError = true
            statusMessage = error.localizedDescription
        }
    }

    private func removeSelectedRecords() {
        defer { removalSelection = [] }
        do {
            for (record, revision) in removalSelection {
                guard !record.isDeleted, try record.removalRevision() == revision else {
                    statusMessageIsError = true
                    statusMessage = "The record changed. Review it before removing it."
                    return
                }
            }
            if modelContext.hasChanges { try modelContext.save() }
            let scope = WebCDLSyncStateStore.currentClinicStore().deviceRecordBackendScope
            for (asset, _) in removalSelection {
                asset.deleteFromPhone(in: modelContext, backendScope: scope)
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

    @State private var original: OperationalAssetEditorDraft
    @State private var draft: OperationalAssetEditorDraft
    @State private var errorMessage: String?

    init(asset: OperationalAsset?, onSaved: @escaping () -> Void) {
        self.asset = asset
        self.onSaved = onSaved
        let opening = OperationalAssetEditorDraft(asset)
        _original = State(initialValue: opening)
        _draft = State(initialValue: opening)
    }

    var body: some View {
        Form {
            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusLate)
                }
            }
            Section("Identity") {
                TextField("Name", text: $draft.name)
                Picker("Category", selection: $draft.category) {
                    ForEach(OperationalAssetCategory.allCases) { category in
                        Label(category.displayName, systemImage: category.systemImage)
                            .tag(category)
                    }
                }
                Picker("Status", selection: $draft.status) {
                    ForEach(OperationalAssetStatus.allCases) { status in
                        Text(status.displayName).tag(status)
                    }
                }
                TextField("Location", text: $draft.location)
                TextField("System URL (https://)", text: $draft.systemURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
            }

            Section("Asset Metadata") {
                TextField("Manufacturer", text: $draft.manufacturer)
                TextField("Model", text: $draft.modelName)
                TextField("Serial number", text: $draft.serialNumber)
                    .textInputAutocapitalization(.never)
                TextField("Asset tag", text: $draft.assetTag)
                    .textInputAutocapitalization(.never)
                TextField("Vendor", text: $draft.vendorName)
                TextField("Service contact", text: $draft.serviceContact)
                TextField("Internal owner", text: $draft.internalOwner)
                TextField("Billing owner", text: $draft.billingOwner)
                TextField("Backup/export owner", text: $draft.backupOwner)
            }

            Section("Dates") {
                OperationalOptionalDateField(title: "Install date", date: $draft.installedAt)
                OperationalOptionalDateField(title: "Calibration due", date: $draft.calibrationDueAt)
                OperationalOptionalDateField(title: "Preventive maintenance due", date: $draft.preventiveMaintenanceDueAt)
                OperationalOptionalDateField(title: "Service follow-up due", date: $draft.serviceFollowUpAt)
                OperationalOptionalDateField(title: "Warranty expires", date: $draft.warrantyExpiresAt)
                OperationalOptionalDateField(title: "License renews", date: $draft.licenseRenewsAt)
                OperationalOptionalDateField(title: "Record review due", date: $draft.recordReviewDueAt)
            }

            Section("Issues & Notes") {
                TextField("Service ticket reference", text: $draft.serviceTicketReference)
                    .textInputAutocapitalization(.never)
                Stepper(value: $draft.repeatedIssueCount, in: 0...99) {
                    Text("Repeated issue mentions: \(draft.repeatedIssueCount)")
                }
                TextField("Repeated issue summary", text: $draft.repeatedIssueSummary, axis: .vertical)
                    .lineLimit(2...4)
                TextField("Notes", text: $draft.notes, axis: .vertical)
                    .lineLimit(3...6)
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

    @MainActor
    private func save() {
        if let message = draft.validationMessage {
            errorMessage = message
            AppHaptics.error()
            return
        }

        do {
            if let asset {
                guard !asset.isDeleted, asset.modelContext != nil, asset.id == original.revision?.id else {
                    errorMessage = "This item was removed while you were editing."
                    return
                }
                if modelContext.hasChanges { try modelContext.save() }
                let conflicts = draft.apply(to: asset, opened: original)
                do {
                    try DeviceRecordEditorMerge.recordReview(conflicts, for: asset, type: .operationalAsset)
                    try modelContext.save()
                } catch {
                    modelContext.rollback()
                    throw error
                }
            } else {
                let newAsset = draft.makeAsset()
                modelContext.insert(newAsset)
                do {
                    try modelContext.save()
                } catch {
                    modelContext.delete(newAsset)
                    throw error
                }
            }
            onSaved()
            dismiss()
        } catch {
            errorMessage = "Could not save item: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }
}

struct OperationalAssetEditorDraft: Equatable {
    let revision: DeviceRecordEditorRevision?
    var name: String
    var category: OperationalAssetCategory
    var status: OperationalAssetStatus
    var manufacturer: String
    var modelName: String
    var serialNumber: String
    var assetTag: String
    var location: String
    var systemURL: String
    var vendorName: String
    var serviceContact: String
    var internalOwner: String
    var billingOwner: String
    var backupOwner: String
    var installedAt: Date?
    var calibrationDueAt: Date?
    var preventiveMaintenanceDueAt: Date?
    var serviceFollowUpAt: Date?
    var warrantyExpiresAt: Date?
    var licenseRenewsAt: Date?
    var recordReviewDueAt: Date?
    var serviceTicketReference: String
    var repeatedIssueSummary: String
    var repeatedIssueCount: Int
    var notes: String

    init(_ asset: OperationalAsset?) {
        revision = asset.map {
            DeviceRecordEditorRevision($0, projection: WebCDLDeviceRecordPushService.projection(
                of: $0, formatter: WebCDLDeviceRecordPushService.isoFormatter()
            ))
        }
        name = asset?.name ?? ""
        category = asset?.category ?? .scanner
        status = asset?.status ?? .active
        manufacturer = asset?.manufacturer ?? ""
        modelName = asset?.modelName ?? ""
        serialNumber = asset?.serialNumber ?? ""
        assetTag = asset?.assetTag ?? ""
        location = asset?.location ?? ""
        systemURL = asset?.systemURL ?? ""
        vendorName = asset?.vendorName ?? ""
        serviceContact = asset?.serviceContact ?? ""
        internalOwner = asset?.internalOwner ?? ""
        billingOwner = asset?.billingOwner ?? ""
        backupOwner = asset?.backupOwner ?? ""
        installedAt = asset?.installedAt
        calibrationDueAt = asset?.calibrationDueAt
        preventiveMaintenanceDueAt = asset?.preventiveMaintenanceDueAt
        serviceFollowUpAt = asset?.serviceFollowUpAt
        warrantyExpiresAt = asset?.warrantyExpiresAt
        licenseRenewsAt = asset?.licenseRenewsAt
        recordReviewDueAt = asset?.recordReviewDueAt
        serviceTicketReference = asset?.serviceTicketReference ?? ""
        repeatedIssueSummary = asset?.repeatedIssueSummary ?? ""
        repeatedIssueCount = asset?.repeatedIssueCount ?? 0
        notes = asset?.notes ?? ""
    }

    var validationMessage: String? {
        guard let name = OperationalAsset.trimmedValue(name),
              !WebCDLDeviceRecordPushValidation.trimmed(name).isEmpty else { return "Name is required." }
        let record = WebCDLDeviceRecordPushService.projection(
            of: makeAsset(), formatter: WebCDLDeviceRecordPushService.isoFormatter()
        )
        if let issue = record.editablePushValidationIssues(requireExplicitHTTPS: true).first { return issue.message }
        guard let field = record.invalidPushDateFields.first,
              let label = WebCDLDeviceRecordPushValidation.fieldLabel(field) else { return nil }
        return "Enter an accepted value for \(label)."
    }

    func makeAsset() -> OperationalAsset {
        OperationalAsset(
            name: name,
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
    }

    func apply(to asset: OperationalAsset, opened: Self, at date: Date = .now) -> [String] {
        var merge = DeviceRecordEditorMerge(hasConcurrentChanges: Self(asset) != opened)
        var changed = false
        func apply<Value: Equatable>(
            _ path: ReferenceWritableKeyPath<OperationalAsset, Value>, _ original: Value, _ draft: Value, _ field: String
        ) {
            let current = asset[keyPath: path]
            let merged = merge.value(opened: original, current: current, draft: draft, field: field)
            if merged != current {
                asset[keyPath: path] = merged
                changed = true
            }
        }
        apply(\.name, opened.name, OperationalAsset.trimmedValue(name) ?? opened.name, "name")
        apply(\.category, opened.category, category, "categoryKey")
        apply(\.status, opened.status, status, "statusKey")
        apply(\.manufacturer, OperationalAsset.trimmedValue(opened.manufacturer), OperationalAsset.trimmedValue(manufacturer), "manufacturer")
        apply(\.modelName, OperationalAsset.trimmedValue(opened.modelName), OperationalAsset.trimmedValue(modelName), "modelName")
        apply(\.serialNumber, OperationalAsset.trimmedValue(opened.serialNumber), OperationalAsset.trimmedValue(serialNumber), "serialNumber")
        apply(\.assetTag, OperationalAsset.trimmedValue(opened.assetTag), OperationalAsset.trimmedValue(assetTag), "assetTag")
        apply(\.location, OperationalAsset.trimmedValue(opened.location), OperationalAsset.trimmedValue(location), "location")
        apply(\.systemURL, OperationalAsset.trimmedValue(opened.systemURL), OperationalAsset.trimmedValue(systemURL), "systemURL")
        apply(\.vendorName, OperationalAsset.trimmedValue(opened.vendorName), OperationalAsset.trimmedValue(vendorName), "vendorName")
        apply(\.serviceContact, OperationalAsset.trimmedValue(opened.serviceContact), OperationalAsset.trimmedValue(serviceContact), "serviceContact")
        apply(\.internalOwner, OperationalAsset.trimmedValue(opened.internalOwner), OperationalAsset.trimmedValue(internalOwner), "internalOwner")
        apply(\.billingOwner, OperationalAsset.trimmedValue(opened.billingOwner), OperationalAsset.trimmedValue(billingOwner), "billingOwner")
        apply(\.backupOwner, OperationalAsset.trimmedValue(opened.backupOwner), OperationalAsset.trimmedValue(backupOwner), "backupOwner")
        apply(\.installedAt, opened.installedAt, installedAt, "installedAt")
        apply(\.calibrationDueAt, opened.calibrationDueAt, calibrationDueAt, "calibrationDueAt")
        apply(\.preventiveMaintenanceDueAt, opened.preventiveMaintenanceDueAt, preventiveMaintenanceDueAt, "preventiveMaintenanceDueAt")
        apply(\.serviceFollowUpAt, opened.serviceFollowUpAt, serviceFollowUpAt, "serviceFollowUpAt")
        apply(\.warrantyExpiresAt, opened.warrantyExpiresAt, warrantyExpiresAt, "warrantyExpiresAt")
        apply(\.licenseRenewsAt, opened.licenseRenewsAt, licenseRenewsAt, "licenseRenewsAt")
        apply(\.recordReviewDueAt, opened.recordReviewDueAt, recordReviewDueAt, "recordReviewDueAt")
        apply(\.serviceTicketReference, OperationalAsset.trimmedValue(opened.serviceTicketReference), OperationalAsset.trimmedValue(serviceTicketReference), "serviceTicketReference")
        apply(\.repeatedIssueSummary, OperationalAsset.trimmedValue(opened.repeatedIssueSummary), OperationalAsset.trimmedValue(repeatedIssueSummary), "repeatedIssueSummary")
        apply(\.repeatedIssueCount, opened.repeatedIssueCount, max(0, repeatedIssueCount), "repeatedIssueCount")
        apply(\.notes, OperationalAsset.trimmedValue(opened.notes), OperationalAsset.trimmedValue(notes), "notes")
        if changed { asset.updatedAt = date }
        return merge.conflictFields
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
