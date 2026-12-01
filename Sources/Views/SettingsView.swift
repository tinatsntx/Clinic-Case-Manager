import Foundation
import SwiftUI
import SwiftData
import UniformTypeIdentifiers

private enum SettingsDocumentSheet: String, Identifiable {
    case restoreBackup

    var id: String { rawValue }
}

private enum SettingsExportSheet: String, Identifiable {
    case backupExport
    case photoStorageFolder

    var id: String { rawValue }
}

private enum SettingsRoute: String, CaseIterable, Hashable {
    case syncImport
    case labReports
    case cdlRules
    case doctors
    case equipment
    case storageBackup
    case improvement
    case about

    var title: String {
        switch self {
        case .syncImport:
            return "Sync & Import"
        case .labReports:
            return "Lab & Reports"
        case .cdlRules:
            return "CDL Rules"
        case .doctors:
            return "Doctors"
        case .equipment:
            return "Equipment"
        case .storageBackup:
            return "Storage & Backup"
        case .improvement:
            return "Improvement"
        case .about:
            return "About"
        }
    }

    var subtitle: String {
        switch self {
        case .syncImport:
            return "Sheets, AI assist, and web sync"
        case .labReports:
            return "In-house lab workflow and report email"
        case .cdlRules:
            return "Late-case timing and delivery"
        case .doctors:
            return "Report recipients and duplicate cleanup"
        case .equipment:
            return "Equipment register and reminders"
        case .storageBackup:
            return "Case photos, exports, and restore"
        case .improvement:
            return "Local workflow learning controls"
        case .about:
            return "Version and data notes"
        }
    }

    var systemImage: String {
        switch self {
        case .syncImport:
            return "arrow.triangle.2.circlepath"
        case .labReports:
            return "flask"
        case .cdlRules:
            return "calendar.badge.exclamationmark"
        case .doctors:
            return "person.2"
        case .equipment:
            return "wrench.and.screwdriver"
        case .storageBackup:
            return "externaldrive"
        case .improvement:
            return "chart.bar.xaxis"
        case .about:
            return "info.circle"
        }
    }
}

struct SettingsView: View {
    private let opensDoctorContacts: Bool

    init(opensDoctorContacts: Bool = false) {
        self.opensDoctorContacts = opensDoctorContacts
    }

    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cdlRows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\OperationalAsset.updatedAt, order: .reverse)]) private var operationalAssets: [OperationalAsset]
    @StateObject private var sheets = SheetsService.shared
    @StateObject private var aiProxy = AIProxyClient.shared
    @ObservedObject private var doctorActivity = DoctorActivityStore.shared
    @StateObject private var labSettings = LabSettingsService.shared
    @StateObject private var dailyLabDelivery = DailyLabReportDeliveryService.shared
    @StateObject private var executiveReportDelivery = ExecutiveReportDeliverySettingsService.shared
    @StateObject private var cdlLateCaseDelivery = CDLLateCaseRequestDeliveryService.shared
    @StateObject private var doctorReportDelivery = DoctorReportDeliverySettingsService.shared
    @StateObject private var cdlTurnaroundPolicy = CDLTurnaroundPolicyService.shared
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @State private var actorName: String = CDLCaseAuditService.actorName
    @State private var casePhotoStorageLocation: CasePhotoStorageLocation = ImageStorageService.shared.storageLocation
    @State private var casePhotoStorageUsageLine: String = ""
    @State private var isRefreshingCasePhotoStorageUsage: Bool = false
    @State private var casePhotoStorageMessage: String?
    @State private var casePhotoStorageMessageIsError: Bool = false
    @State private var isCreatingBackup: Bool = false
    @State private var activeDocumentSheet: SettingsDocumentSheet?
    @State private var activeExportSheet: SettingsExportSheet?
    @State private var preparedBackupURL: URL?
    @State private var preparedPhotoStorageTemplateRootURL: URL?
    @State private var preparedPhotoStorageTemplateURL: URL?
    @State private var lastExportedBackupName: String?
    @State private var selectedRestoreURL: URL?
    @State private var showRestoreConfirm: Bool = false
    @State private var showExportPassphrase = false
    @State private var showRestorePassphrase = false
    @State private var backupPassphrase = ""
    @State private var confirmBackupPassphrase = ""
    @State private var showWebUpload: Bool = false
    @State private var backupMessage: String?
    @State private var backupHistoryWarning: String?
    @State private var backupMessageIsError: Bool = false
    @State private var aiConnectionMessage: String?
    @State private var aiConnectionIsError: Bool = false
    @State private var aiConnectionTesting: Bool = false
    @State private var selectedDoctorForEdit: DoctorContact?
    @State private var showDoctorEditor: Bool = false
    @State private var doctorContactMessage: String?
    @State private var doctorContactMessageIsError: Bool = false
    @State private var doctorContactSearch: String = ""
    @State private var showInactiveDoctors = false
    @State private var inactivityRequest: DoctorInactivityRequest?

    private struct DoctorInactivityRequest {
        let doctor: DoctorContact
        let names: [String]
        let historyCount: Int
        let variants: [(doctor: DoctorContact, caseCount: Int)]

        var message: String {
            let group = names.joined(separator: ", ")
            let explanation = historyCount > 0
                ? "Deleting would recreate contacts from \(historyCount) case\(historyCount == 1 ? "" : "s"). "
                : ""
            return "\(explanation)Mark \(group) inactive?"
        }
    }
    @State private var newCDLTurnaroundCaseType: String = ""
    @State private var cdlTurnaroundMessage: String?
    @State private var operationalAssetMessage: String?
    @State private var operationalAssetMessageIsError: Bool = false

    private var appVersionLine: String {
        let shortVersion = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "unknown"
        let buildNumber = (Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String) ?? "unknown"
        return "App version: \(shortVersion) (\(buildNumber))"
    }

    private var autoPauseCutoffBinding: Binding<Date> {
        Binding(
            get: { labSettings.autoPauseCutoffDate },
            set: { labSettings.setAutoPauseCutoff(from: $0) }
        )
    }

    private var autoResumeTimeBinding: Binding<Date> {
        Binding(
            get: { labSettings.autoResumeDate },
            set: { labSettings.setAutoResumeTime(from: $0) }
        )
    }

    private var webhookValidationMessage: String? {
        let trimmed = sheets.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              scheme == "https",
              let host = url.host,
              !host.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return "Enter a valid webhook URL using https."
        }
        return nil
    }

    private var aiValidationMessage: String? {
        if let endpointMessage = aiProxy.endpointValidationMessage() {
            return endpointMessage
        }
        let hasEndpoint = !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let hasToken = !aiProxy.bearerToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if aiProxy.fallbackEnabled, hasEndpoint, !hasToken {
            return "A bearer token is required for the configured AI proxy."
        }
        return nil
    }

    private var dailyLabRecipientValidationMessage: String? {
        let trimmed = dailyLabDelivery.recipientEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let pattern = #"^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$"#
        let range = NSRange(location: 0, length: trimmed.utf16.count)
        let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
        let isValid = regex?.firstMatch(in: trimmed, options: [], range: range) != nil
        return isValid ? nil : "Enter a valid email address for daily report delivery."
    }

    private var executiveReportExtraRecipientsValidationMessage: String? {
        let invalid = ExecutiveReportDeliverySettingsService.invalidEmailTokens(executiveReportDelivery.extraRecipientsText)
        guard !invalid.isEmpty else { return nil }
        return "Enter valid report emails separated by commas: \(invalid.joined(separator: ", "))"
    }

    private var doctorReportDeliveryValidationMessage: String? {
        let trimmed = doctorReportDelivery.fromAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "Enter your own email address for doctor report delivery." }
        guard trimmed.isLikelyEmail else { return "Enter a valid email address for doctor report delivery." }
        guard trimmed != DoctorReportDeliverySettingsService.defaultFromAddress else {
            return "Replace the placeholder with your own email before sending the combined report."
        }
        return nil
    }

    private var lateCaseReviewCopyValidationMessage: String? {
        let trimmed = cdlLateCaseDelivery.reviewCopyEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return trimmed.isLikelyEmail
            ? nil
            : "Enter a valid government email for your review copy."
    }

    private var filteredDoctorContacts: [DoctorContact] {
        let q = doctorContactSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return doctorContacts }
        return doctorContacts.filter { doctor in
            doctor.name.lowercased().contains(q)
                || doctor.emailTo.lowercased().contains(q)
                || (doctor.emailCC ?? "").lowercased().contains(q)
        }
    }

    private var activityResolver: DoctorActivityResolver {
        doctorActivity.resolver(contacts: doctorContacts)
    }

    private var duplicateDoctorSuggestions: [DoctorDuplicateSuggestion] {
        DoctorContactDedupeService.suggestions(from: doctorContacts, activity: activityResolver).filter {
            !clinicSettings.manages($0.primary) && !$0.primary.isPendingClinicRemoval &&
                !clinicSettings.manages($0.duplicate) && !$0.duplicate.isPendingClinicRemoval
        }
    }

    private var operationalDueNowCount: Int {
        operationalAssets.flatMap { $0.dueReminders() }.filter { $0.state == .dueNow }.count
    }

    private var operationalDueSoonCount: Int {
        operationalAssets.flatMap { $0.dueReminders() }.filter { $0.state == .dueSoon }.count
    }

    private var operationalMissingDataCount: Int {
        operationalAssets
            .filter(\.isReminderEligible)
            .filter { !$0.missingMetadataFields.isEmpty }
            .count
    }

    var body: some View {
        Group {
            if opensDoctorContacts {
                settingsDestination(for: .doctors)
            } else {
                NavigationStack {
                    Form {
                        settingsDirectorySections
                    }
                    .clinicScreenSurface()
                    .navigationTitle("Settings")
                    .navigationDestination(for: SettingsRoute.self) { route in
                        settingsDestination(for: route)
                    }
                }
            }
        }
        .onAppear {
            actorName = CDLCaseAuditService.actorName
            casePhotoStorageLocation = ImageStorageService.shared.storageLocation
            refreshCasePhotoStorageUsage()
            let created = DoctorContactSyncService.backfillFromCases(in: modelContext)
            if let contacts = try? modelContext.fetch(FetchDescriptor<DoctorContact>()) {
                doctorActivity.reconcile(contacts: contacts)
            }
            if created > 0 {
                doctorContactMessageIsError = false
                doctorContactMessage = "Added \(created) doctor contact\(created == 1 ? "" : "s") from existing cases. Add emails to enable delivery."
            }
        }
        .confirmationDialog(
            "Mark doctor inactive?",
            isPresented: Binding(get: { inactivityRequest != nil }, set: { if !$0 { inactivityRequest = nil } }),
            titleVisibility: .visible,
            presenting: inactivityRequest
        ) { request in
            if request.historyCount == 0, !request.variants.isEmpty {
                let variants = request.variants.map { "\($0.doctor.name) (\($0.caseCount))" }.joined(separator: ", ")
                Button("Mark Inactive, including \(variants)") { markDoctorInactive(request, includingVariants: true) }
            }
            Button("Mark Inactive") { markDoctorInactive(request, includingVariants: false) }
            Button("Cancel", role: .cancel) {}
        } message: { request in
            Text(request.message)
        }
        .sheet(isPresented: $showDoctorEditor, onDismiss: {
            selectedDoctorForEdit = nil
        }) {
            DoctorContactEditorSheet(doctor: selectedDoctorForEdit) {
                doctorContactMessageIsError = false
                doctorContactMessage = "Doctor contact saved."
                AppHaptics.success()
            }
        }
        .sheet(isPresented: $showWebUpload) {
            if syncSettings.staffVisibility.showsEngineering {
                NavigationStack {
                    WebImportSessionUploadView()
                }
            }
        }
        .onChange(of: syncSettings.staffVisibility.showsEngineering) { _, visible in
            if !visible { showWebUpload = false }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background && (showExportPassphrase || showRestorePassphrase) {
                clearBackupPassphrases()
                showExportPassphrase = false
                showRestorePassphrase = false
                selectedRestoreURL = nil
            }
        }
        .sheet(item: $activeDocumentSheet, onDismiss: promptForSelectedBackup) { sheet in
            switch sheet {
            case .restoreBackup:
                DocumentOpenPicker(contentTypes: [
                    UTType(exportedAs: BackupEncryption.typeIdentifier, conformingTo: .package), .folder, .json
                ]) { urls in
                    selectedRestoreURL = urls.first
                    activeDocumentSheet = nil
                } onCancel: {
                    activeDocumentSheet = nil
                }
            }
        }
        .sheet(item: $activeExportSheet, onDismiss: {
            cleanupPreparedBackupIfNeeded()
            cleanupPreparedPhotoStorageTemplateIfNeeded()
        }) { sheet in
            switch sheet {
            case .backupExport:
                Group {
                    if let preparedBackupURL {
                        DocumentExportPicker(urls: [preparedBackupURL], asCopy: true) { urls in
                            handleCompletedBackupExport(urls.first)
                            activeExportSheet = nil
                        } onCancel: {
                            handleCompletedBackupExport(nil)
                            activeExportSheet = nil
                        }
                    } else {
                        EmptyView()
                    }
                }
            case .photoStorageFolder:
                Group {
                    if let preparedPhotoStorageTemplateURL {
                        DocumentExportPicker(urls: [preparedPhotoStorageTemplateURL], asCopy: false) { urls in
                            handleExportedPhotoStorageFolder(urls.first)
                            activeExportSheet = nil
                        } onCancel: {
                            casePhotoStorageMessageIsError = false
                            casePhotoStorageMessage = "Photo storage folder selection was cancelled."
                            activeExportSheet = nil
                        }
                    } else {
                        EmptyView()
                    }
                }
            }
        }
        .confirmationDialog("Restore backup and replace local data?", isPresented: $showRestoreConfirm) {
            Button("Restore Now", role: .destructive) {
                restoreBackup()
            }
            Button("Cancel", role: .cancel) {
                selectedRestoreURL = nil
            }
        } message: {
            Text("This will replace all local data and case photos on this device.")
        }
        .alert("Encrypt backup", isPresented: $showExportPassphrase) {
            SecureField("Clinic backup passphrase", text: $backupPassphrase)
            SecureField("Confirm passphrase", text: $confirmBackupPassphrase)
            Button("Continue") { submitBackupExport() }
            Button("Cancel", role: .cancel) { clearBackupPassphrases() }
        } message: {
            Text("Use at least 12 characters. Keep the passphrase in the clinic password manager. You will need it to restore this backup.")
        }
        .alert("Unlock backup", isPresented: $showRestorePassphrase) {
            SecureField("Clinic backup passphrase", text: $backupPassphrase)
            Button("Restore", role: .destructive) {
                let passphrase = backupPassphrase
                clearBackupPassphrases()
                restoreBackup(passphrase: passphrase)
            }
            Button("Cancel", role: .cancel) {
                clearBackupPassphrases()
                selectedRestoreURL = nil
            }
        } message: {
            Text("Enter the passphrase used to create this backup. Restoring will replace all local data and case photos on this device.")
        }
    }

    @ViewBuilder
    private var settingsDirectorySections: some View {
        Section("Clinic Connections") {
            NavigationLink(value: SettingsRoute.syncImport) {
                SettingsDirectoryRow(
                    route: .syncImport,
                    detail: WebCDLSyncFeature.isEnabled ? "Web sync ready" : "Web sync off"
                )
            }
            NavigationLink(value: SettingsRoute.labReports) {
                SettingsDirectoryRow(route: .labReports, detail: labSettings.queueAgingReminderEnabled ? "Queue reminders on" : "Queue reminders off")
            }
            NavigationLink(value: SettingsRoute.cdlRules) {
                SettingsDirectoryRow(route: .cdlRules, detail: "\(cdlTurnaroundPolicy.effectiveDefaultWorkdays) workday late rule")
            }
        }

        Section("People & Operations") {
            NavigationLink(value: SettingsRoute.doctors) {
                SettingsDirectoryRow(route: .doctors, detail: "\(doctorContacts.count) contact\(doctorContacts.count == 1 ? "" : "s")")
            }
            .accessibilityIdentifier("settings.doctors")
            NavigationLink(value: SettingsRoute.equipment) {
                SettingsDirectoryRow(route: .equipment, detail: "\(operationalDueNowCount) due now")
            }
        }

        Section("Device") {
            NavigationLink {
                AppLockSettingsView()
            } label: {
                Label("App Lock", systemImage: "lock.shield")
            }
            .accessibilityIdentifier("settings.appLock")

            NavigationLink(value: SettingsRoute.storageBackup) {
                SettingsDirectoryRow(route: .storageBackup, detail: casePhotoStorageLocation.title)
            }
            .accessibilityIdentifier("settings.storageBackup")
            if syncSettings.staffVisibility.showsEngineering {
                NavigationLink {
                    PhoneDataCheckView()
                } label: {
                    Label("Check phone data", systemImage: "internaldrive")
                }

                NavigationLink(value: SettingsRoute.improvement) {
                    SettingsDirectoryRow(route: .improvement, detail: { () -> String in
                        // Cheap flag read (no queue encoding); an unreadable queue is not reported as "Collection off".
                        switch ImprovementEventOutbox.shared.collectionState() {
                        case .on: return "Local collection on"
                        case .off: return "Collection off"
                        case .storageUnavailable: return "Queue temporarily unavailable"
                        case .unreadableByThisVersion: return "Queue kept; update app to read it"
                        case .pausedForStorage: return "Paused: queue full; upload to resume"
                        }
                    }())
                }
            }
            NavigationLink(value: SettingsRoute.about) {
                SettingsDirectoryRow(route: .about, detail: appVersionLine)
            }
        }
    }

    @ViewBuilder
    private func settingsDestination(for route: SettingsRoute) -> some View {
        if route == .improvement {
            if syncSettings.staffVisibility.showsEngineering {
                ImprovementSettingsView()
                    .clinicScreenSurface()
            }
        } else {
            Form {
                settingsSections(for: route)
            }
            .clinicScreenSurface()
            .navigationTitle(route.title)
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    @ViewBuilder
    private func settingsSections(for route: SettingsRoute) -> some View {
        switch route {
        case .syncImport:
            if syncSettings.staffVisibility.showsEngineering {
                googleSheetsWebhookSection
                aiOCRAssistSection
            }
            webSyncSection
        case .labReports:
            auditSection
            inHouseLabWorkflowSection
            dailyLabReportSection
            executiveReportDeliverySection
        case .cdlRules:
            cdlTurnaroundRulesSection
            if let settings = clinicSettings.state.settings {
                Section("Labs") {
                    Text("Set by clinic admin").foregroundStyle(.secondary)
                    ForEach(settings.offeredLabs, id: \.self) { Text($0) }
                }
            }
            cdlLateCaseRequestDeliverySection
        case .doctors:
            doctorDailyReportDeliverySection
            doctorContactsSection
            doctorDuplicateReviewSection
        case .equipment:
            equipmentRegisterSection
        case .storageBackup:
            casePhotoStorageSection
            dataBackupSection
            if syncSettings.staffVisibility.showsEngineering {
                RetainedStoreSettingsSection(canManage: { syncSettings.staffVisibility.showsEngineering })
            }
        case .improvement:
            EmptyView()
        case .about:
            aboutSection
        }
    }

    private var googleSheetsWebhookSection: some View {
        Section("Google Sheets Webhook") {
            TextField("Apps Script Web App URL", text: $sheets.endpointURL)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
            Toggle("Auto-post to Sheets on save", isOn: $sheets.autoPost)
            Button("Save") { saveSheetsWebhookSettings() }
            if let webhookValidationMessage {
                Text(webhookValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else if sheets.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text("Leave blank to disable webhook posting.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var aiOCRAssistSection: some View {
        Section("AI OCR Assist") {
            TextField("AI Proxy URL or Endpoint", text: $aiProxy.endpointURL)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
            SecureField("Bearer token (required)", text: $aiProxy.bearerToken)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Toggle("Enable AI fallback for paperwork import and case-card scans", isOn: $aiProxy.fallbackEnabled)
            Button("Save") { saveAIImportFallbackSettings() }
            Button(aiConnectionTesting ? "Testing..." : "Test AI Connection") {
                Task { await testAIConnection() }
            }
            .disabled(aiConnectionTesting)

            if let aiValidationMessage {
                Text(aiValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else if aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text("Leave blank to run parser-only import.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                Text("Tip: you can paste only the Render base URL and the app will use /v1/cdl/extract-fields automatically.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Text("Privacy mode: app sends OCR text + photo only to your configured proxy and requests no retention.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Text("The token is stored securely on-device and sent only to the configured proxy as an Authorization bearer token.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            if let tokenStorageMessage = aiProxy.tokenStorageMessage {
                Text(tokenStorageMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }

            if let aiConnectionMessage {
                Text(aiConnectionMessage)
                    .font(.caption2)
                    .foregroundStyle(aiConnectionIsError ? ClinicVAColor.statusDueSoon : ClinicVAColor.statusCompleted)
            }
        }
    }

    private var equipmentRegisterSection: some View {
        Section("Equipment & Systems Register") {
            NavigationLink {
                OperationalAssetsView()
            } label: {
                HStack {
                    Label("Open register", systemImage: "wrench.and.screwdriver.fill")
                    Spacer()
                    Text("\(operationalAssets.count)")
                        .foregroundStyle(.secondary)
                }
            }

            HStack(spacing: 8) {
                SettingsStatusPill(text: "\(operationalDueNowCount) due now", tint: ClinicVAColor.statusLate)
                SettingsStatusPill(text: "\(operationalDueSoonCount) due soon", tint: ClinicVAColor.statusDueSoon)
                SettingsStatusPill(text: "\(operationalMissingDataCount) missing", tint: ClinicVAColor.primaryBlue)
            }

            Button("Install starter records") {
                installOperationalAssetStarterRecords()
            }

            if let operationalAssetMessage {
                Text(operationalAssetMessage)
                    .font(.caption2)
                    .foregroundStyle(operationalAssetMessageIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
            }
        }
    }

    private var auditSection: some View {
        Section("Audit") {
            if let identity = syncSettings.signedInIdentity {
                LabeledContent("Signed in as", value: identity.name)
            } else if syncSettings.requiresSignInForCaseAndLabEditing {
                Text(SignedInIdentityStore.editingDeniedMessage)
            } else {
                TextField("Your name/initials", text: $actorName)
                    .onChange(of: actorName) { _, newValue in
                        guard !syncSettings.requiresSignInForCaseAndLabEditing else { return }
                        CDLCaseAuditService.setActorName(newValue)
                    }
            }
            Text("Used for case and lab change history entries.")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
    }

    private var inHouseLabWorkflowSection: some View {
        Section("In-House Lab Workflow") {
            TextField("Doctor presets (comma or newline separated)", text: $labSettings.doctorPresetsText, axis: .vertical)
            TextField("Default technician name", text: $labSettings.defaultTechnicianName)
            Toggle("Include combined operational report sections", isOn: $labSettings.combinedSectionsEnabled)
            Toggle("Include lab quick logs in webhook export", isOn: $labSettings.labExportEnabled)
            Toggle("Notify when open lab cases run longer than expected", isOn: $labSettings.queueAgingReminderEnabled)
            Toggle("Auto-pause running timers daily", isOn: $labSettings.autoPauseEnabled)
            if labSettings.autoPauseEnabled {
                DatePicker(
                    "Auto-pause at",
                    selection: autoPauseCutoffBinding,
                    displayedComponents: .hourAndMinute
                )
                DatePicker(
                    "Auto-resume next business day at",
                    selection: autoResumeTimeBinding,
                    displayedComponents: .hourAndMinute
                )
                Text("Default is pause at 3:15 PM and resume at 8:00 AM on the next weekday that is not a federal holiday. Set resume to 7:30 AM if you want timers to restart at business opening.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Lab task types")
                    .font(.caption2.weight(.semibold))

                ForEach($labSettings.taskCatalog) { $task in
                    let isBuiltIn = task.isBuiltIn
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(isBuiltIn ? "Built-in" : "Custom")
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background((isBuiltIn ? ClinicVAColor.primaryBlue : ClinicVAColor.healthAccent).opacity(0.14), in: Capsule())
                                .foregroundStyle(isBuiltIn ? ClinicVAColor.primaryBlue : ClinicVAColor.healthAccent)
                            Spacer()
                        }

                        TextField("Task name", text: $task.displayName)
                        LabeledContent("Count by") {
                            TextField("unit, arch, tray...", text: $task.defaultWorkUnitLabel)
                                .textInputAutocapitalization(.never)
                        }
                        HStack {
                            ForEach(["unit", "arch", "tooth", "tray"], id: \.self) { unit in
                                Button(unit == "arch" ? "Arches" : unit.capitalized) {
                                    task.defaultWorkUnitLabel = unit
                                }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            }
                        }
                        Stepper(value: $task.defaultWorkUnitCount, in: 1...24) {
                            Text("Default quantity: \(task.defaultWorkUnitCount) \(LabWorkLog.pluralizedWorkUnitLabel(task.defaultWorkUnitLabel, count: task.defaultWorkUnitCount))")
                        }

                        Stepper(value: $task.defaultTurnaroundDays, in: 1...10) {
                            Text("Default turnaround: \(task.defaultTurnaroundDays) business day\(task.defaultTurnaroundDays == 1 ? "" : "s")")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }

                        Text("Applied when you select this workload for a new case. For two arches, choose Arches and set the quantity to 2.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    .padding(10)
                    .background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(ClinicVAColor.divider, lineWidth: 1)
                    )
                }

                Button("Add custom lab task type") {
                    addCustomLabTaskType()
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
            }

            Button("Save") { saveLabWorkflowSettings() }

            Text("Patient display key guidance: prefer chart number or masked internal ID, not full patient name.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Text("Task changes update the Lab quick-log picker, workload labels, and lab turnaround reference after you save.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private var dailyLabReportSection: some View {
        Section("Daily lab report email") {
            TextField("Recipient email", text: $dailyLabDelivery.recipientEmail)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            Button("Save") { saveDailyLabRecipientSettings() }

            if let dailyLabRecipientValidationMessage {
                Text(dailyLabRecipientValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else {
                Text("Used by Reports -> Daily lab printout to auto-attach the report to email.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var executiveReportDeliverySection: some View {
        Section("Report delivery") {
            TextField("Extra report emails (comma-separated)", text: $executiveReportDelivery.extraRecipientsText)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            Button("Save") { saveExecutiveReportDeliverySettings() }
                .disabled(executiveReportExtraRecipientsValidationMessage != nil)

            if let executiveReportExtraRecipientsValidationMessage {
                Text(executiveReportExtraRecipientsValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else {
                Text("Monthly report email includes every active doctor contact with Email To, plus these extra recipients.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var doctorDailyReportDeliverySection: some View {
        Section("Doctor daily report delivery") {
            TextField("Your From / To-self address", text: $doctorReportDelivery.fromAddress)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            Button("Save") { saveDoctorReportDeliverySettings() }
                .disabled(doctorReportDeliveryValidationMessage != nil)

            if let doctorReportDeliveryValidationMessage {
                Text(doctorReportDeliveryValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else {
                Text("Used as the preferred sender and the To-self address for combined doctor report drafts. Doctor contacts' CC emails are included as CC recipients.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Toggle(
                "Attach case photos to the combined report",
                isOn: Binding(
                    get: { doctorReportDelivery.includeCasePhotos },
                    set: { doctorReportDelivery.setIncludeCasePhotos($0) }
                )
            )
            .accessibilityIdentifier("settings.doctorReports.casePhotos")
            Text(DoctorReportDeliverySettingsService.casePhotosPrivacyNote)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private var cdlTurnaroundRulesSection: some View {
        Section("CDL turnaround rules") {
            if cdlTurnaroundPolicy.clinicRules != nil {
                Text("Global overdue rule: \(cdlTurnaroundPolicy.effectiveDefaultWorkdays) workdays")
                Text("Set by clinic admin").foregroundStyle(.secondary)
            } else {
                Stepper(value: $cdlTurnaroundPolicy.globalOverdueWorkdays, in: CDLTurnaroundPolicyService.minWorkdays...CDLTurnaroundPolicyService.maxWorkdays) {
                    Text("Global overdue rule: \(cdlTurnaroundPolicy.effectiveDefaultWorkdays) workdays")
                }
            }
            Text("Cases become late after they have been at CDL longer than the global rule or the case-type override below. Requested return dates are advisory; they no longer make a case late by themselves.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            let summaries = cdlTurnaroundPolicy.policySummaries(from: cdlRows)
            if summaries.isEmpty {
                Text(cdlTurnaroundPolicy.clinicRules == nil ? "No case types yet. Add an override manually or import/save CDL cases first." : "No case-type overrides.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(summaries) { summary in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(summary.displayName)
                                .font(.caption.weight(.semibold))
                            Spacer()
                            if summary.overrideWorkdays != nil {
                                Text("Override")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(ClinicVAColor.healthAccent)
                            }
                        }
                        Stepper(
                            value: Binding(
                                get: { summary.overrideWorkdays ?? summary.configuredWorkdays },
                                set: { cdlTurnaroundPolicy.setCaseTypeOverride(caseType: summary.displayName, workdays: $0) }
                            ),
                            in: CDLTurnaroundPolicyService.minWorkdays...CDLTurnaroundPolicyService.maxWorkdays
                        ) {
                            Text("\(summary.overrideWorkdays ?? summary.configuredWorkdays) workdays")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        .disabled(cdlTurnaroundPolicy.clinicRules != nil)
                        if let average = summary.averageCompletedWorkdays {
                            Text(String(format: "Completed average: %.1f workdays across %d case(s). Effective warning rule: %d workdays.", average, summary.completedSampleCount, summary.effectiveWorkdays))
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        } else {
                            Text("No completed turnaround samples yet. Effective warning rule: \(summary.effectiveWorkdays) workdays.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        if cdlTurnaroundPolicy.clinicRules == nil, summary.overrideWorkdays != nil {
                            Button("Use global rule") {
                                cdlTurnaroundPolicy.clearCaseTypeOverride(caseType: summary.displayName)
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }

            if cdlTurnaroundPolicy.clinicRules == nil {
                TextField("Add case type override", text: $newCDLTurnaroundCaseType)
                    .textInputAutocapitalization(.words)
                Button("Add override") {
                    addCDLTurnaroundOverride()
                }
                .disabled(newCDLTurnaroundCaseType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                Button("Save") { saveCDLTurnaroundPolicySettings() }
            }

            if let cdlTurnaroundMessage {
                Text(cdlTurnaroundMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusCompleted)
            }
        }
    }

    private var cdlLateCaseRequestDeliverySection: some View {
        Section("CDL late-case request delivery") {
            TextField("CDL To emails (comma-separated)", text: $cdlLateCaseDelivery.cdlToEmails)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            TextField("CDL CC emails (optional)", text: $cdlLateCaseDelivery.cdlCCEmails)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            TextField("Your government email (copy)", text: $cdlLateCaseDelivery.reviewCopyEmail)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            Button("Save") { saveLateCaseDeliverySettings() }

            if let lateCaseReviewCopyValidationMessage {
                Text(lateCaseReviewCopyValidationMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else {
                Text("Reports -> CDL late-case request sends to CDL and always copies your government email.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var doctorContactsSection: some View {
        let activity = activityResolver
        let contacts = filteredDoctorContacts
        let inactive = contacts.filter { activity.isInactive($0) }
        let active = contacts.filter { !activity.isInactive($0) }
        let newCaseKeys = showInactiveDoctors && !inactive.isEmpty ? activity.contactKeysWithNewCases(in: cdlRows) : []

        return Section("Doctor contacts") {
            TextField("Search doctor contacts", text: $doctorContactSearch)
                .textInputAutocapitalization(.never)
                .accessibilityIdentifier("settings.doctor.search")

            if doctorActivity.hasLoadFailure {
                Text(DoctorActivityStore.loadWarning)
                    .font(.caption)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            if active.isEmpty && inactive.isEmpty {
                Text(doctorContacts.isEmpty ? "No doctor contacts yet. Add each doctor and their report emails." : "No doctor contacts match your search.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            ForEach(active) { doctor in
                doctorContactRow(doctor, inactive: false, hasNewCase: false)
            }
            if !inactive.isEmpty {
                DisclosureGroup(isExpanded: $showInactiveDoctors) {
                    ForEach(inactive) { doctor in
                        doctorContactRow(
                            doctor,
                            inactive: true,
                            hasNewCase: newCaseKeys.contains(DoctorActivityResolver.identityKey(doctor.name))
                        )
                    }
                } label: {
                    Text("Inactive doctors (\(inactive.count))")
                        .accessibilityIdentifier("settings.doctor.inactiveGroup")
                }
            }

            let duplicateColors = duplicateCasePanColorNames
            if !duplicateColors.isEmpty {
                Text("These pan colors are assigned to more than one doctor: \(duplicateColors.joined(separator: ", ")). Quick Log will ask you to choose the doctor manually for those colors.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }

            Button("Add doctor contact") {
                selectedDoctorForEdit = nil
                showDoctorEditor = true
            }

            if let doctorContactMessage {
                Text(doctorContactMessage)
                    .font(.caption2)
                    .foregroundStyle(doctorContactMessageIsError ? ClinicVAColor.statusDueSoon : ClinicVAColor.statusCompleted)
            }
        }
    }

    private func doctorContactRow(_ doctor: DoctorContact, inactive: Bool, hasNewCase: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(doctor.name).bold()
                Spacer()
                if inactive || !doctor.dailyReportEnabled {
                    Text(inactive ? "Inactive" : "Paused")
                        .font(.caption2.weight(.semibold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(ClinicVAColor.divider.opacity(0.85), in: Capsule())
                }
            }
            if hasNewCase {
                Text("New case since marked inactive")
                    .font(.caption2.weight(.semibold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(ClinicVAColor.statusDueSoon.opacity(0.18), in: Capsule())
            }
            Text("To: \(doctor.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Not set" : doctor.emailTo)")
                .font(.caption2)
                .foregroundStyle(.secondary)
            if let emailCC = doctor.emailCC, !emailCC.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text("CC: \(emailCC)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            Text("Pan color: \(labSettings.panColor(for: doctor, clinic: clinicSettings) ?? "Not set")")
                .font(.caption2)
                .foregroundStyle(.secondary)
            if let practice = doctor.practice {
                Text(practice).font(.caption2).foregroundStyle(.secondary)
            }
            if doctor.isPendingClinicRemoval {
                Text(DoctorContact.removedByClinicReason).font(.caption2).foregroundStyle(ClinicVAColor.statusDueSoon)
            } else if clinicSettings.state.hasContactAuthority, let reviewReason = doctor.clinicReviewReason {
                Text(reviewReason).font(.caption2).foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            if clinicSettings.manages(doctor) || clinicSettings.managesPanColor(doctor) {
                Text("Set by clinic admin").font(.caption2).foregroundStyle(.secondary)
            }
            Toggle("Active", isOn: Binding(
                get: { !activityResolver.isInactive(doctor) },
                set: { active in
                    if active {
                        doctorActivity.setInactive(false, contact: doctor, contacts: doctorContacts)
                    } else {
                        requestInactivity(for: doctor)
                    }
                }
            ))
            .disabled(doctorActivity.hasLoadFailure)
            .accessibilityIdentifier("settings.doctor.active.\(doctor.name)")
            doctorContactActions(for: doctor)
                .buttonStyle(.bordered)
                .controlSize(.small)
        }
        .padding(.vertical, 4)
    }

    private var doctorDuplicateReviewSection: some View {
        Section("Doctor duplicate review (AI-assisted)") {
            if duplicateDoctorSuggestions.isEmpty {
                Text("No likely duplicate doctor contacts found.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(duplicateDoctorSuggestions) { suggestion in
                    VStack(alignment: .leading, spacing: 6) {
                        Text("\(suggestion.primary.name)  <>  \(suggestion.duplicate.name)")
                            .font(.caption.weight(.semibold))
                        Text("Confidence: \(Int((min(max(suggestion.confidence, 0), 1)) * 100))%")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Button("Merge into \(suggestion.primary.name)") {
                            mergeDoctorContacts(primary: suggestion.primary, duplicate: suggestion.duplicate)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.small)
                    }
                    .padding(.vertical, 4)
                }
            }
        }
    }

    private var casePhotoStorageSection: some View {
        Section("Case photo storage") {
            Picker("Storage location", selection: $casePhotoStorageLocation) {
                ForEach(CasePhotoStorageLocation.allCases) { location in
                    Text(location.title).tag(location)
                }
            }
            Text(casePhotoStorageLocation.helperText)
                .font(.caption2)
                .foregroundStyle(.secondary)

            if casePhotoStorageLocation == .externalFolder {
                if let displayPath = ImageStorageService.shared.externalStorageFolderDisplayPath {
                    Text("Selected folder: \(displayPath)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                } else {
                    Text("No Files folder selected yet.")
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }

                Button("Create cloud photo storage folder") {
                    preparePhotoStorageFolderExport()
                }

                Text("Choose where Files should save the app's managed photo folder. iCloud Drive and SMB destinations both work.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                if ImageStorageService.shared.hasExternalStorageFolder {
                    Button("Clear selected photo storage folder", role: .destructive) {
                        clearExternalPhotoStorageFolder()
                    }
                }
            }

            Button("Save photo storage setting") {
                saveCasePhotoStorageLocation()
            }

            Button("Move existing case photos to selected location") {
                migrateCasePhotosToSelectedLocation()
            }

            Button("Clean up unreferenced photo files") {
                cleanupUnreferencedCasePhotos()
            }
            .foregroundStyle(ClinicVAColor.statusDueSoon)

            if isRefreshingCasePhotoStorageUsage {
                Text("Calculating local case photo usage...")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else if !casePhotoStorageUsageLine.isEmpty {
                Text(casePhotoStorageUsageLine)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if let casePhotoStorageMessage {
                Text(casePhotoStorageMessage)
                    .font(.caption)
                    .foregroundStyle(casePhotoStorageMessageIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
            }
        }
    }

    private var webSyncSection: some View {
        Section("Web sync") {
            NavigationLink {
                WebCDLSyncSettingsView()
            } label: {
                HStack {
                    Label("Open live two-way sync", systemImage: "arrow.triangle.2.circlepath")
                    Spacer()
                    Text(WebCDLSyncFeature.isEnabled ? "Ready" : "Off")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(WebCDLSyncFeature.isEnabled ? ClinicVAColor.statusCompleted : ClinicVAColor.statusDueSoon)
                }
            }

            Text("Use this for the live two-way CDL case sync path that keeps the iPhone and web app up to date. It stays paused until you sign in, the backend verifies your role, and you resume sync on this iPhone.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private var dataBackupSection: some View {
        Section("Data backup") {
            Button(isCreatingBackup ? "Creating backup..." : "Create backup and choose destination") {
                clearBackupPassphrases()
                backupHistoryWarning = nil
                showExportPassphrase = true
            }
            .disabled(isCreatingBackup)

            Button("Restore from backup bundle or JSON file") {
                selectedRestoreURL = nil
                clearBackupPassphrases()
                activeDocumentSheet = .restoreBackup
            }
            .disabled(isCreatingBackup)
            .foregroundStyle(ClinicVAColor.statusDueSoon)

            if syncSettings.staffVisibility.showsEngineering {
                Button("One-time backup upload (not live sync)") {
                    showWebUpload = true
                }
            }

            Text("Encrypted backups use a Files picker so you can save directly to iCloud Drive, SMB servers, or another cloud provider.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Text("Restore replaces all local CDL cases, lab logs, equipment records, and managed case photos on this device.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            if syncSettings.staffVisibility.showsEngineering {
                Text("For always-up-to-date iPhone/web case activity, use Web Sync above. Backup upload is a separate one-time import tool.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            if let lastExportedBackupName {
                Text("Last exported backup: \(lastExportedBackupName)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            if let backupMessage {
                Text(backupMessage)
                    .font(.caption)
                    .foregroundStyle(backupMessageIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
            }
            if let backupHistoryWarning {
                Text(backupHistoryWarning)
                    .font(.caption)
                    .foregroundStyle(ClinicVAColor.statusLate)
            }
        }
    }

    private var aboutSection: some View {
        Section("About") {
            Text(appVersionLine).font(.footnote)
            Text("Pan label format: LASTNAME FIRST_INITIAL LAST4").font(.footnote)
            Text("Overdue rule: at-CDL > \(cdlTurnaroundPolicy.effectiveDefaultWorkdays) workdays by default since 'Sent to CDL', with case-type overrides above. Weekends and U.S. federal holidays are excluded.").font(.footnote)
            Text("Stored OCR excerpts are retained for case-type repair; operational case photos are retained.")
                .font(.footnote)
        }
    }

    private func clearBackupPassphrases() {
        backupPassphrase = ""
        confirmBackupPassphrase = ""
    }

    private func submitBackupExport() {
        let passphrase = backupPassphrase
        let matches = passphrase.utf8.elementsEqual(confirmBackupPassphrase.utf8)
        clearBackupPassphrases()
        guard passphrase.count >= 12 else {
            backupMessageIsError = true
            backupMessage = AppBackupError.passphraseTooShort.localizedDescription
            return
        }
        guard matches else {
            backupMessageIsError = true
            backupMessage = "The passphrases do not match. Try again."
            return
        }
        Task { createBackup(passphrase: passphrase) }
    }

    private func createBackup(passphrase: String) {
        isCreatingBackup = true
        defer { isCreatingBackup = false }
        backupHistoryWarning = nil
        do {
            let url = try AppBackupService.exportBackup(in: modelContext, passphrase: passphrase) { warning in
                backupHistoryWarning = warning
            }
            preparedBackupURL = url
            backupMessageIsError = false
            backupMessage = "Backup bundle is ready. Choose where to save it."
            activeExportSheet = .backupExport
            AppHaptics.success()
        } catch {
            backupMessageIsError = true
            backupMessage = "Backup failed: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func promptForSelectedBackup() {
        guard let url = selectedRestoreURL else { return }
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        if AppBackupService.isEncryptedBackup(at: url) {
            showRestorePassphrase = true
        } else {
            showRestoreConfirm = true
        }
    }

    private func restoreBackup(passphrase: String? = nil) {
        guard let selectedRestoreURL else { return }
        guard let auditActor = syncSettings.caseAndLabEditor else {
            self.selectedRestoreURL = nil
            backupMessageIsError = true
            backupMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        backupHistoryWarning = nil
        let accessed = selectedRestoreURL.startAccessingSecurityScopedResource()
        defer {
            if accessed {
                selectedRestoreURL.stopAccessingSecurityScopedResource()
            }
            self.selectedRestoreURL = nil
        }

        do {
            let summary = try AppBackupService.restoreBackup(
                from: selectedRestoreURL, in: modelContext, passphrase: passphrase, auditActor: auditActor
            )
            backupMessageIsError = false
            backupMessage = "Restore complete: \(summary.cdlCases) CDL cases, \(summary.labWorkLogs) lab logs, \(summary.operationalAssets) equipment records, \(summary.patients) patients, \(summary.images) photos."
            AppHaptics.success()
        } catch AppBackupError.unsupportedSchema(let schemaVersion) {
            backupMessageIsError = true
            backupMessage = "Unsupported backup schema v\(schemaVersion)."
            AppHaptics.error()
        } catch AppBackupError.invalidBackupPackage {
            backupMessageIsError = true
            backupMessage = "That backup bundle is missing its metadata file."
            AppHaptics.error()
        } catch {
            backupMessageIsError = true
            backupMessage = "Restore failed: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func handleCompletedBackupExport(_ url: URL?) {
        guard let url else {
            backupHistoryWarning = nil
            backupMessageIsError = false
            backupMessage = "Backup export was cancelled."
            return
        }
        lastExportedBackupName = url.lastPathComponent
        backupMessageIsError = false
        backupMessage = "Backup saved to \(url.lastPathComponent)."
    }

    private func preparePhotoStorageFolderExport() {
        do {
            let rootURL = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString, isDirectory: true)
            let exportFolderURL = rootURL.appendingPathComponent("CCM photos", isDirectory: true)
            try FileManager.default.createDirectory(at: exportFolderURL, withIntermediateDirectories: true)

            let manifestURL = exportFolderURL.appendingPathComponent("clinic-case-manager-photo-storage.json", isDirectory: false)
            let manifest = """
            {
              "app": "Clinic Case Manager",
              "type": "photo-storage-folder",
              "created_at": "\(ISO8601DateFormatter().string(from: .now))"
            }
            """
            try Data(manifest.utf8).write(to: manifestURL, options: .atomic)

            preparedPhotoStorageTemplateRootURL = rootURL
            preparedPhotoStorageTemplateURL = exportFolderURL
            casePhotoStorageMessageIsError = false
            casePhotoStorageMessage = "Choose where to create the managed photo folder."
            activeExportSheet = .photoStorageFolder
            AppHaptics.selection()
        } catch {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Could not prepare photo storage export: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func handleExportedPhotoStorageFolder(_ url: URL?) {
        guard let url else {
            casePhotoStorageMessageIsError = false
            casePhotoStorageMessage = "Photo storage folder selection was cancelled."
            return
        }
        handlePhotoStorageFolderSelection(url)
    }

    private func saveCasePhotoStorageLocation() {
        if casePhotoStorageLocation == .externalFolder, !ImageStorageService.shared.hasExternalStorageFolder {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Create a cloud photo storage folder before switching photo storage to cloud."
            AppHaptics.error()
            preparePhotoStorageFolderExport()
            return
        }
        if casePhotoStorageLocation == .externalFolder, !ImageStorageService.shared.externalStorageFolderIsWritable() {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "The selected cloud photo folder is not writable. Create it again before saving."
            AppHaptics.error()
            return
        }
        ImageStorageService.shared.storageLocation = casePhotoStorageLocation
        casePhotoStorageMessageIsError = false
        casePhotoStorageMessage = "Photo storage now set to \(casePhotoStorageLocation.title)."
        refreshCasePhotoStorageUsage()
        AppHaptics.success()
    }

    private func migrateCasePhotosToSelectedLocation() {
        if casePhotoStorageLocation == .externalFolder, !ImageStorageService.shared.hasExternalStorageFolder {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Create a cloud photo storage folder before moving photos to cloud storage."
            AppHaptics.error()
            preparePhotoStorageFolderExport()
            return
        }
        if casePhotoStorageLocation == .externalFolder, !ImageStorageService.shared.externalStorageFolderIsWritable() {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "The selected cloud photo folder is not writable. Create it again before moving photos."
            AppHaptics.error()
            return
        }
        guard let referenced = referencedCasePhotoFilenames() else {
            AppHaptics.error()
            return
        }
        let result = ImageStorageService.shared.migrateReferencedFiles(referenced, to: casePhotoStorageLocation)
        if result.failed > 0 {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Moved \(result.moved) photos, but \(result.failed) failed."
            AppHaptics.error()
        } else {
            casePhotoStorageMessageIsError = false
            casePhotoStorageMessage = "Moved \(result.moved) case photos to \(casePhotoStorageLocation.title)."
            AppHaptics.success()
        }
        refreshCasePhotoStorageUsage()
    }

    @MainActor
    private func cleanupUnreferencedCasePhotos() {
        guard let referenced = referencedCasePhotoFilenames() else {
            AppHaptics.error()
            return
        }
        do {
            let deleted = try ImageStorageService.shared.cleanupUnreferencedFiles(
                referencedFilenames: referenced,
                storeURL: modelContext.container.configurations.first?.url
            )
            casePhotoStorageMessageIsError = false
            casePhotoStorageMessage = "Deleted \(deleted) unreferenced photo file\(deleted == 1 ? "" : "s")."
            refreshCasePhotoStorageUsage()
            AppHaptics.success()
        } catch {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = (error as? StoreRecoveryError)?.errorDescription ??
                "Could not check the photos protected by store recovery. Try again."
            AppHaptics.error()
        }
    }

    private func referencedCasePhotoFilenames() -> Set<String>? {
        do {
            let cases = try modelContext.fetch(FetchDescriptor<CDLCaseLog>())
            let labRows = try modelContext.fetch(FetchDescriptor<LabWorkLog>())
            return Set(
                cases.flatMap { row in
                    (row.attachments ?? []) + (row.handoffProofAttachments ?? [])
                }
                + labRows.compactMap(\.cardPhotoRelativePath)
            )
        } catch {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Could not read case list for photo cleanup: \(error.localizedDescription)"
            return nil
        }
    }

    private func refreshCasePhotoStorageUsage() {
        isRefreshingCasePhotoStorageUsage = true
        Task {
            let bytes = await ImageStorageService.shared.localStorageUsageBytesAsync()
            let formatter = ByteCountFormatter()
            formatter.allowedUnits = [.useKB, .useMB, .useGB]
            formatter.countStyle = .file
            let human = formatter.string(fromByteCount: bytes)
            await MainActor.run {
                casePhotoStorageUsageLine = "Local case photo usage: \(human)"
                isRefreshingCasePhotoStorageUsage = false
            }
        }
    }

    private func handlePhotoStorageFolderSelection(_ url: URL?) {
        guard let url else { return }
        do {
            try ImageStorageService.shared.setExternalStorageFolder(url: url)
            casePhotoStorageLocation = .externalFolder
            ImageStorageService.shared.storageLocation = .externalFolder
            casePhotoStorageMessageIsError = false
            casePhotoStorageMessage = "Cloud photo folder saved. New case photos will use that Files location."
            AppHaptics.success()
        } catch {
            casePhotoStorageMessageIsError = true
            casePhotoStorageMessage = "Could not use that folder: \(error.localizedDescription)"
            AppHaptics.error()
        }
        refreshCasePhotoStorageUsage()
    }

    private func clearExternalPhotoStorageFolder() {
        ImageStorageService.shared.clearExternalStorageFolder()
        casePhotoStorageLocation = ImageStorageService.shared.storageLocation
        casePhotoStorageMessageIsError = false
        casePhotoStorageMessage = "External photo folder cleared."
        refreshCasePhotoStorageUsage()
        AppHaptics.success()
    }

    private func cleanupPreparedBackupIfNeeded() {
        guard let preparedBackupURL else { return }
        AppBackupService.cleanupPreparedBackup(at: preparedBackupURL)
        self.preparedBackupURL = nil
    }

    private func cleanupPreparedPhotoStorageTemplateIfNeeded() {
        guard let preparedPhotoStorageTemplateRootURL else { return }
        try? FileManager.default.removeItem(at: preparedPhotoStorageTemplateRootURL)
        self.preparedPhotoStorageTemplateRootURL = nil
        self.preparedPhotoStorageTemplateURL = nil
    }

    @ViewBuilder
    private func doctorContactActions(for doctor: DoctorContact) -> some View {
        if doctor.isPendingClinicRemoval {
            Button("Keep as phone-only") {
                resolveDoctorContact(.keepOnPhone, for: doctor)
            }
            Button("Remove from this phone", role: .destructive) {
                resolveDoctorContact(.removeFromPhone, for: doctor)
            }
        } else {
            HStack(spacing: 10) {
                if clinicSettings.canUseClinicValues(doctor) {
                    Button("Use clinic values") {
                        resolveDoctorContact(.useClinicValues, for: doctor)
                    }
                }
                Button("Edit") {
                    selectedDoctorForEdit = doctor
                    showDoctorEditor = true
                }
                .disabled(!clinicSettings.canEditContact(doctor))

                Button("Delete", role: .destructive) {
                    requestDoctorDeletion(doctor)
                }
                .disabled(clinicSettings.manages(doctor) || doctorActivity.hasLoadFailure)
                .accessibilityIdentifier("settings.doctor.delete.\(doctor.name)")
            }
        }
    }

    private func resolveDoctorContact(_ choice: ClinicSettingsSyncService.ContactReviewChoice, for doctor: DoctorContact) {
        do {
            try ClinicSettingsSyncService.resolveContactReview(choice, for: doctor, in: modelContext)
            doctorContactMessageIsError = false
            doctorContactMessage = "Doctor contact review resolved."
            AppHaptics.success()
        } catch {
            doctorContactMessageIsError = true
            doctorContactMessage = "Could not resolve doctor contact: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func requestDoctorDeletion(_ doctor: DoctorContact) {
        guard !clinicSettings.manages(doctor), !doctor.isPendingClinicRemoval, !doctorActivity.hasLoadFailure else { return }
        do {
            let rows = try modelContext.fetch(FetchDescriptor<CDLCaseLog>())
            let contacts = try modelContext.fetch(FetchDescriptor<DoctorContact>())
            let history = DoctorContactSyncService.historyRecreatedByRemoving(
                doctor, providers: rows.map(\.provider), contacts: contacts, excluding: doctorActivity.backfillSuppressedKeys
            )
            let count = history.reduce(0) { $0 + $1.caseCount }
            if count > 0 {
                requestInactivity(for: doctor, historyCount: count)
            } else {
                try deleteDoctorContact(doctor, contacts: contacts, cdlRows: rows)
            }
        } catch {
            doctorContactMessageIsError = true
            doctorContactMessage = "Could not check doctor history: \(error.localizedDescription)"
        }
    }

    private func requestInactivity(for doctor: DoctorContact, historyCount: Int = 0) {
        let key = DoctorActivityResolver.identityKey(doctor.name)
        let names = doctorContacts.filter { DoctorActivityResolver.identityKey($0.name) == key }.map(\.name)
        let variants = DoctorContactDedupeService.strayContacts(in: doctorContacts, activity: activityResolver)
            .filter { DoctorActivityResolver.identityKey($0.doctor.name) == key }
            .map { match in
                (doctor: match.stray, caseCount: cdlRows.filter {
                    DoctorDailyReportService.caseMatchesDoctor(providerName: $0.provider, doctor: match.stray, allDoctors: doctorContacts)
                }.count)
            }
        inactivityRequest = DoctorInactivityRequest(
            doctor: doctor, names: names.isEmpty ? [doctor.name] : names, historyCount: historyCount, variants: variants
        )
    }

    private func markDoctorInactive(_ request: DoctorInactivityRequest, includingVariants: Bool) {
        guard !request.doctor.isDeleted else { return }
        let date = Date()
        doctorActivity.setInactive(true, contact: request.doctor, contacts: doctorContacts, at: date)
        if includingVariants {
            for variant in request.variants where !variant.doctor.isDeleted {
                doctorActivity.setInactive(true, contact: variant.doctor, contacts: doctorContacts, at: date)
            }
        }
        doctorContactMessageIsError = false
        doctorContactMessage = "Marked \(request.doctor.name) inactive."
    }

    private func deleteDoctorContact(
        _ doctor: DoctorContact, contacts: [DoctorContact], cdlRows: [CDLCaseLog]
    ) throws {
        if modelContext.hasChanges { try modelContext.save() }
        let deletedDoctorName = doctor.name
        let id = doctor.id
        let mutation = try doctorActivity.captureContactMutation(contacts: contacts, in: modelContext, cdlRows: cdlRows)
        let remaining = contacts.filter { $0.id != id }
        modelContext.delete(doctor)
        do {
            try modelContext.save()
            doctorActivity.preserveContactMutation(mutation, contacts: remaining, deletedContactID: id)
            labSettings.setPanColor("", forDoctorName: deletedDoctorName)
            labSettings.saveSettings()
            doctorContactMessageIsError = false
            doctorContactMessage = "Doctor contact deleted."
            AppHaptics.success()
        } catch {
            modelContext.rollback()
            doctorContactMessageIsError = true
            doctorContactMessage = "Could not delete doctor contact: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func mergeDoctorContacts(primary: DoctorContact, duplicate: DoctorContact) {
        guard !clinicSettings.manages(primary), !primary.isPendingClinicRemoval,
              !clinicSettings.manages(duplicate), !duplicate.isPendingClinicRemoval else { return }
        let primaryPanColor = labSettings.panColor(forDoctorName: primary.name)
        let duplicatePanColor = labSettings.panColor(forDoctorName: duplicate.name)
        let duplicateDoctorName = duplicate.name
        do {
            try DoctorContactDedupeService.merge(primary: primary, duplicate: duplicate, in: modelContext)
            if (primaryPanColor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
               let duplicatePanColor,
               !duplicatePanColor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                labSettings.setPanColor(duplicatePanColor, forDoctorName: primary.name)
            }
            labSettings.setPanColor("", forDoctorName: duplicateDoctorName)
            labSettings.saveSettings()
            doctorContactMessageIsError = false
            doctorContactMessage = "Merged duplicate doctor contacts."
            AppHaptics.success()
        } catch {
            doctorContactMessageIsError = true
            doctorContactMessage = "Could not merge doctor contacts: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    @MainActor
    private func testAIConnection() async {
        aiConnectionTesting = true
        defer { aiConnectionTesting = false }
        aiConnectionMessage = nil

        if let validation = aiProxy.endpointValidationMessage() {
            aiConnectionIsError = true
            aiConnectionMessage = validation
            AppHaptics.error()
            return
        }

        do {
            let status = try await aiProxy.testConnectivity()
            if status == 401 || status == 403 {
                aiConnectionIsError = true
                aiConnectionMessage = "AI proxy rejected credentials (HTTP \(status)). Update the bearer token and save again."
                AppHaptics.error()
            } else if status < 500 {
                aiConnectionIsError = false
                aiConnectionMessage = "AI proxy reachable (HTTP \(status))."
                AppHaptics.success()
            } else {
                aiConnectionIsError = true
                aiConnectionMessage = "AI proxy responded with HTTP \(status). Check proxy health/logs."
                AppHaptics.error()
            }
        } catch {
            aiConnectionIsError = true
            if let proxyError = error as? AIProxyClientError {
                switch proxyError {
                case .missingBearerToken:
                    aiConnectionMessage = "The saved token is unavailable. Unlock the phone and test again; if it is still missing, enter it once and tap Save."
                case .authenticationFailed:
                    aiConnectionMessage = "AI proxy rejected credentials. Update the bearer token and save again."
                default:
                    aiConnectionMessage = "Connection test failed: \(error.localizedDescription)"
                }
            } else {
                aiConnectionMessage = "Connection test failed: \(error.localizedDescription)"
            }
            AppHaptics.error()
        }
    }

    private func saveSheetsWebhookSettings() {
        sheets.saveSettings()
        AppHaptics.success()
    }

    private func saveAIImportFallbackSettings() {
        do {
            try aiProxy.saveSettings()
            let hasEndpoint = !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            if aiProxy.fallbackEnabled, hasEndpoint {
                aiConnectionMessage = "Saved. Checking the AI connection..."
                Task { await testAIConnection() }
            } else {
                aiConnectionIsError = false
                aiConnectionMessage = "Saved parser-only settings."
                AppHaptics.success()
            }
        } catch {
            aiConnectionIsError = true
            aiConnectionMessage = "Could not save AI proxy settings: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func addCustomLabTaskType() {
        labSettings.addCustomTask()
        AppHaptics.selection()
    }

    private var duplicateCasePanColorNames: [String] {
        var doctorKeysByColorKey: [String: Set<String>] = [:]
        var displayNameByColorKey: [String: String] = [:]

        for mapping in labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings) {
            let colorKey = mapping.panColorKey
            guard !colorKey.isEmpty else { continue }
            doctorKeysByColorKey[colorKey, default: []].insert(mapping.doctorKey)
            displayNameByColorKey[colorKey] = mapping.panColorName
        }

        return doctorKeysByColorKey
            .filter { $0.value.count > 1 }
            .compactMap { displayNameByColorKey[$0.key] }
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    private func saveLabWorkflowSettings() {
        labSettings.saveSettings()
        AppHaptics.success()
    }

    private func saveDailyLabRecipientSettings() {
        dailyLabDelivery.saveSettings()
        AppHaptics.success()
    }

    private func saveExecutiveReportDeliverySettings() {
        executiveReportDelivery.saveSettings()
        AppHaptics.success()
    }

    private func saveDoctorReportDeliverySettings() {
        doctorReportDelivery.saveSettings()
        AppHaptics.success()
    }

    private func addCDLTurnaroundOverride() {
        let caseType = newCDLTurnaroundCaseType.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !caseType.isEmpty else { return }
        cdlTurnaroundPolicy.setCaseTypeOverride(
            caseType: caseType,
            workdays: cdlTurnaroundPolicy.configuredWorkdays(forCaseType: caseType)
        )
        newCDLTurnaroundCaseType = ""
        cdlTurnaroundMessage = "Added \(caseType) override. Save to keep this rule."
        AppHaptics.selection()
    }

    private func saveCDLTurnaroundPolicySettings() {
        cdlTurnaroundPolicy.saveSettings()
        cdlTurnaroundMessage = "Saved CDL turnaround rules."
        AppHaptics.success()
    }

    private func saveLateCaseDeliverySettings() {
        cdlLateCaseDelivery.saveSettings()
        AppHaptics.success()
    }

    private func installOperationalAssetStarterRecords() {
        let count = OperationalAssetBootstrapService.installMissingStarterRecords(in: modelContext)
        operationalAssetMessageIsError = false
        operationalAssetMessage = count == 0
            ? "Starter records are already installed."
            : "Installed \(count) starter record\(count == 1 ? "" : "s")."
        AppHaptics.success()
    }
}

private struct SettingsStatusPill: View {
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

private struct SettingsDirectoryRow: View {
    let route: SettingsRoute
    let detail: String

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 3) {
                Text(route.title)
                Text(detail.isEmpty ? route.subtitle : detail)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        } icon: {
            Image(systemName: route.systemImage)
                .foregroundStyle(ClinicVAColor.primaryBlue)
        }
    }
}
