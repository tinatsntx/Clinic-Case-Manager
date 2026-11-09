import Foundation
import SwiftUI
import SwiftData
import PhotosUI
import UIKit

/// Holds the decoded web-sync state between renders without causing one.
private final class CDLCaseDetailSyncStateMemo {
    var isLoaded = false
    var data: Data?
    var state: WebCDLSyncState = .empty
}

struct CDLCaseDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var allCases: [CDLCaseLog]
    @Bindable var row: CDLCaseLog
    
    @State private var selectedItem: PhotosPickerItem?
    @State private var showCamera: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var showDeleteConfirm: Bool = false
    @State private var showDeletePhotoConfirm: Bool = false
    @State private var pendingDeletePhotoFilename: String?
    @State private var showPhotoViewer: Bool = false
    @State private var photoViewerStartIndex: Int = 0
    @State private var saveToast: String?
    @State private var saveToastWorkItem: DispatchWorkItem?
    @State private var initialSnapshot: CDLCaseSnapshot?
    @State private var auditEvents: [CDLCaseAuditEvent] = []
    @State private var persistErrorMessage: String?
    @State private var photoErrorMessage: String?
    @State private var syncStatusRefreshToken: Int = 0
    @State private var syncStateMemo = CDLCaseDetailSyncStateMemo()

    private var caseTitle: String {
        let doc = (row.docCaseId ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return doc.isEmpty ? "Case" : doc
    }

    private var canSave: Bool {
        !row.provider.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !row.caseType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !row.patientId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var walkoverProofFilenames: [String] {
        row.handoffProofAttachments ?? []
    }

    private var showsDeliveryProofSection: Bool {
        row.isWalkoverDelivery
            || CDLCaseLog.trimmedValue(row.handoffBatchCode) != nil
            || !walkoverProofFilenames.isEmpty
    }
    
    var body: some View {
        Form {
            identitySection
            caseSection
            comboSection
            datesSection
            cdlFollowUpSection
            privacySection
            webSyncStatusSection
            casePhotosSection
            deliveryProofSection
            notesSection
            qualityChecksSection
            auditSection
            overdueSection
        }
        .clinicScreenSurface()
        .navigationTitle(caseTitle)
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                Button(role: .destructive) {
                    showDeleteConfirm = true
                } label: {
                    Image(systemName: "trash")
                }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    let before = initialSnapshot ?? CDLCaseSnapshot(row: row)
                    normalizeEditableFields()
                    guard let canonicalID = canonicalPatientId(row.patientId) else {
                        persistErrorMessage = "Patient ID must be in LAST, X1234 format."
                        return
                    }
                    row.patientId = canonicalID
                    row.label = labelFromPatientId(row.patientId)
                    _ = normalizeCaseDatesForStatus()
                    CDLLateCaseFollowUpService.normalizeFollowUpFields(on: row)
                    row.updatedAt = .now
                    _ = CDLPrivacyService.sanitizeCaseStorage(row)
                    CDLCaseQualityService.applyReviewFlag(to: row)
                    _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
                    guard persistContext("Failed to save case") else { return }
                    CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: row.status)
                    WebCDLSyncChangeTracker.recordUpsert(row: row)
                    let summary = CDLCaseAuditService.changeSummary(from: before, to: row)
                    if summary.isEmpty {
                        CDLCaseAuditService.log(action: "saved", row: row, details: "Saved case with no field changes")
                        showSaveToast("Saved")
                    } else {
                        CDLCaseAuditService.log(action: "updated", row: row, details: summary)
                        showSaveToast("Saved changes")
                    }
                    initialSnapshot = CDLCaseSnapshot(row: row)
                    refreshAuditEvents()
                    SheetsService.shared.autoPostIfEnabled(row: row)
                }
                .disabled(!canSave)
            }
        }
        .confirmationDialog("Delete this case?", isPresented: $showDeleteConfirm) {
            Button("Delete Case", role: .destructive) {
                let stableId = row.id
                let photoFiles = CasePhotoFileCleanupService.photoFilenames(of: row)
                CDLCaseAuditService.log(action: "deleted", row: row, details: "Deleted case from detail screen")
                modelContext.delete(row)
                if persistContext("Failed to delete case") {
                    WebCDLSyncChangeTracker.recordArchive(stableId: stableId)
                    CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(photoFiles, in: modelContext)
                    dismiss()
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog("Delete this photo?", isPresented: $showDeletePhotoConfirm) {
            Button("Delete Photo", role: .destructive) {
                deletePhotoAttachment()
            }
            Button("Cancel", role: .cancel) {
                pendingDeletePhotoFilename = nil
            }
        }
        .onAppear {
            if normalizeCaseDatesForStatus() {
                row.updatedAt = .now
                _ = persistContext("Failed to normalize case dates")
            }
            if CDLPrivacyService.sanitizeCaseStorage(row) {
                row.updatedAt = .now
                if persistContext("Failed to apply privacy cleanup") {
                    CDLCaseAuditService.log(action: "privacy-purge", row: row, details: "Removed OCR-like notes")
                }
            }
            CDLCaseQualityService.applyReviewFlag(to: row)
            initialSnapshot = CDLCaseSnapshot(row: row)
            refreshAuditEvents()
        }
        .onChange(of: selectedItem) { _ in
            Task { await addPickedPhoto() }
        }
        .onChange(of: row.status) { _, _ in
            _ = normalizeCaseDatesForStatus()
        }
        .onChange(of: row.direction) { _, newDirection in
            if let suggestedStatus = CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                currentStatus: row.status,
                newDirection: newDirection
            ) {
                row.status = suggestedStatus
            }
            _ = normalizeCaseDatesForStatus()
        }
        .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncLocalChangeRecorded)) { _ in
            syncStatusRefreshToken += 1
        }
        .sheet(isPresented: $showCamera) {
            CameraImagePicker { image in
                showCamera = false
                addImageAttachment(image)
            } onCancel: {
                showCamera = false
            }
            .ignoresSafeArea()
        }
        .alert("Camera unavailable", isPresented: Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
        .alert("Save failed", isPresented: Binding(
            get: { persistErrorMessage != nil },
            set: { if !$0 { persistErrorMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(persistErrorMessage ?? "")
        }
        .alert("Photo save failed", isPresented: Binding(
            get: { photoErrorMessage != nil },
            set: { if !$0 { photoErrorMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(photoErrorMessage ?? "")
        }
        .fullScreenCover(isPresented: $showPhotoViewer) {
            CasePhotoViewer(
                filenames: row.attachments ?? [],
                startIndex: photoViewerStartIndex,
                onDeleteCurrent: { filename in
                    deletePhotoAttachment(filename: filename)
                    if (row.attachments ?? []).isEmpty {
                        showPhotoViewer = false
                    }
                },
                onClose: {
                    showPhotoViewer = false
                }
            )
        }
        .overlay(alignment: .bottom) {
            if let saveToast {
                Text(saveToast)
                    .font(.footnote.weight(.semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(.ultraThickMaterial, in: Capsule())
                    .padding(.bottom, 16)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.2), value: saveToast != nil)
    }

    private func refreshAuditEvents() {
        auditEvents = CDLCaseAuditService.events(for: row.id)
    }

    private var currentSyncStatus: WebCDLSyncCaseStatus {
        _ = syncStatusRefreshToken
        // Typing reruns this body per keystroke; decoding the stored sync
        // state each time stalled the keyboard. Decode only when its stored
        // bytes change.
        let data = WebCDLSyncStatusService.storedStateData(settings: syncSettings)
        if !syncStateMemo.isLoaded || syncStateMemo.data != data {
            syncStateMemo.state = WebCDLSyncStatusService.loadState(settings: syncSettings)
            syncStateMemo.data = data
            syncStateMemo.isLoaded = true
        }
        return WebCDLSyncStatusService.status(for: row, state: syncStateMemo.state)
    }

    @ViewBuilder
    private var identitySection: some View {
        Section("Identity") {
            TextField("Patient ID", text: $row.patientId)
            TextField("Provider", text: $row.provider)
            LabeledContent("Case number (CN)") {
                TextField("CN number", text: Binding($row.docCaseId, default: ""))
                    .textInputAutocapitalization(.characters)
            }
            LabeledContent("Doctor number (DOC)") {
                TextField("Optional", text: Binding(
                    get: { CDLDocumentIdentifierService.savedDoctorNumber(in: row.notes) ?? "" },
                    set: { row.notes = CDLDocumentIdentifierService.notes(row.notes, settingDoctorNumber: $0) }
                ))
                .textInputAutocapitalization(.characters)
            }
            Picker("Direction", selection: $row.direction) {
                Text("Outgoing").tag("Outgoing")
                Text("Incoming").tag("Incoming")
            }
        }
    }

    @ViewBuilder
    private var comboSection: some View {
        let comboIndex = CDLComboIndex(rows: allCases + [row])
        let partners = comboIndex.partners(of: row)
        let holdState = CDLComboCaseService.holdState(for: row, index: comboIndex)
        let candidates = CDLComboCaseService.manualLinkCandidates(for: row, in: allCases)
        if holdState != nil || !candidates.isEmpty {
            Section("Combo case") {
                if let holdState {
                    Text(holdState.detailText)
                        .font(.subheadline)
                    ForEach(partners) { partner in
                        LabeledContent(CDLComboCaseService.caseLabel(partner)) {
                            Text(partner.receivedFromCdlAt == nil ? "At lab" : "Received")
                                .foregroundStyle(.secondary)
                        }
                    }
                    Button("Unlink from combo", role: .destructive) {
                        unlinkCombo()
                    }
                } else {
                    Text("Not linked. Link it when this case shipped together with another case for the same patient.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if !candidates.isEmpty {
                    Menu("Link another case") {
                        ForEach(candidates) { candidate in
                            Button(comboCandidateLabel(candidate)) {
                                linkCombo(with: candidate)
                            }
                        }
                    }
                }
            }
        }
    }

    private func comboCandidateLabel(_ candidate: CDLCaseLog) -> String {
        let number = CDLComboCaseService.caseLabel(candidate)
        let work = CDLCaseLog.trimmedValue(candidate.product) ?? candidate.caseType
        let state = candidate.receivedFromCdlAt == nil ? "at lab" : "received"
        return "\(number) - \(work) (\(state))"
    }

    private func linkCombo(with candidate: CDLCaseLog) {
        let changed = CDLComboCaseService.link([row, candidate], allRows: allCases)
        guard !changed.isEmpty, persistContext("Failed to link combo case") else { return }
        let members = CDLComboIndex(rows: allCases + [row]).members(of: row)
        let caseNumbers = members.map(CDLComboCaseService.caseLabel).joined(separator: ", ")
        for changedRow in changed {
            CDLCaseAuditService.log(action: "combo-linked", row: changedRow, details: "Linked as a combo case with \(caseNumbers)")
        }
        refreshAuditEvents()
        showSaveToast("Linked as combo")
    }

    private func unlinkCombo() {
        let changed = CDLComboCaseService.unlink(row, allRows: allCases)
        guard !changed.isEmpty, persistContext("Failed to unlink combo case") else { return }
        for changedRow in changed {
            CDLCaseAuditService.log(action: "combo-unlinked", row: changedRow, details: "Removed from combo case")
        }
        refreshAuditEvents()
        showSaveToast("Unlinked from combo")
    }

    @ViewBuilder
    private var caseSection: some View {
        Section("Case") {
            TextField("Case Type", text: $row.caseType)
            TextField("Lab", text: Binding($row.labName, default: CDLCaseLog.defaultLabName))
            TextField("Product", text: Binding($row.product, default: ""))
            TextField("Tooth", text: Binding($row.tooth, default: ""))
            TextField("Shade", text: Binding($row.shade, default: ""))
            Toggle("Digital Case", isOn: Binding(get: { row.digitalCase ?? false }, set: { row.digitalCase = $0 }))
            TextField("Delivery Mode", text: Binding($row.deliveryMode, default: ""))
            Picker("Priority", selection: $row.priority) {
                Text("routine").tag("routine")
                Text("rush").tag("rush")
            }
            Picker("Status", selection: $row.status) {
                Text("at Lab").tag("at-CDL")
                Text("completed").tag("completed")
                Text("rework").tag("rework")
                Text("intake").tag("intake")
            }
        }
    }

    @ViewBuilder
    private var datesSection: some View {
        Section("Dates") {
            DatePicker("Sent to Lab", selection: Binding($row.sentToCdlAt, default: Date()), displayedComponents: .date)
            if row.receivedFromCdlAt != nil {
                DatePicker("Received from Lab", selection: Binding($row.receivedFromCdlAt, default: Date()), displayedComponents: .date)
            } else {
                Text("Received from Lab: not received yet")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if row.completedAt != nil {
                DatePicker("Completed at", selection: Binding($row.completedAt, default: Date()), displayedComponents: .date)
            } else {
                Text("Completed at: not completed")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            DatePicker(
                "Requested return",
                selection: Binding(
                    get: { row.requestedReturnDate ?? Date() },
                    set: { row.requestedReturnDate = $0 }
                ),
                displayedComponents: .date
            )
            if let warningMessage = requestedReturnWarning?.message {
                Text(warningMessage)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            if row.receivedFromCdlAt == nil || row.completedAt == nil {
                Button("Mark received + close now") {
                    CDLCaseWorkflowService.applyReceive(
                        to: row,
                        disposition: .completed,
                        receivedAt: row.receivedFromCdlAt ?? Date(),
                        note: nil
                    )
                }
                .buttonStyle(.borderedProminent)
                if row.receivedFromCdlAt == nil {
                    Button("Mark received + keep open") {
                        CDLCaseWorkflowService.applyReceive(
                            to: row,
                            disposition: .returned,
                            receivedAt: Date(),
                            note: nil
                        )
                    }
                }
            }
            if let t = row.turnaroundDays {
                Text(String(format: "Turnaround: %.1f workdays", t))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private var cdlFollowUpSection: some View {
        Section("CDL follow-up") {
            if let sentAt = row.cdlLastStatusRequestSentAt {
                LabeledContent(
                    "Last request sent",
                    value: sentAt.formatted(date: .abbreviated, time: .shortened)
                )
            }
            TextEditor(text: Binding($row.cdlFollowUpResponseSummary, default: ""))
                .frame(minHeight: 90)
            Toggle("CDL gave return ETA", isOn: Binding(
                get: { row.cdlPromisedReturnDate != nil },
                set: { isEnabled in
                    if isEnabled {
                        row.cdlPromisedReturnDate = row.cdlPromisedReturnDate ?? row.requestedReturnDate ?? Date()
                    } else {
                        row.cdlPromisedReturnDate = nil
                    }
                    if isEnabled {
                        row.cdlFollowUpRecordedAt = Date()
                    }
                }
            ))
            if row.cdlPromisedReturnDate != nil {
                DatePicker(
                    "Promised return",
                    selection: Binding(
                        get: { row.cdlPromisedReturnDate ?? Date() },
                        set: {
                            row.cdlPromisedReturnDate = $0
                            row.cdlFollowUpRecordedAt = Date()
                        }
                    ),
                    displayedComponents: .date
                )
            }
            Toggle("Recheck on a later date", isOn: Binding(
                get: { row.cdlFollowUpAfterDate != nil },
                set: { isEnabled in
                    if isEnabled {
                        row.cdlFollowUpAfterDate = row.cdlFollowUpAfterDate ?? row.cdlPromisedReturnDate ?? Date()
                    } else {
                        row.cdlFollowUpAfterDate = nil
                    }
                    if isEnabled {
                        row.cdlFollowUpRecordedAt = Date()
                    }
                }
            ))
            if row.cdlFollowUpAfterDate != nil {
                DatePicker(
                    "Recheck on/after",
                    selection: Binding(
                        get: { row.cdlFollowUpAfterDate ?? Date() },
                        set: {
                            row.cdlFollowUpAfterDate = $0
                            row.cdlFollowUpRecordedAt = Date()
                        }
                    ),
                    displayedComponents: .date
                )
            }
            if let status = CDLLateCaseFollowUpService.followUpStatusLabel(for: row, asOf: Date()) {
                Text(status)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if let recordedAt = row.cdlFollowUpRecordedAt {
                LabeledContent(
                    "Response recorded",
                    value: recordedAt.formatted(date: .abbreviated, time: .shortened)
                )
            }
            Button("Clear CDL follow-up response", role: .destructive) {
                clearCDLFollowUpResponse()
            }
        }
    }

    @ViewBuilder
    private var privacySection: some View {
        Section("Privacy") {
            Text("Stored OCR excerpts are retained for case-type repair. Operational case photos are retained.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var webSyncStatusSection: some View {
        Section("Web Sync Status") {
            WebCDLSyncCaseStatusView(status: currentSyncStatus)
            NavigationLink("Open sync settings") {
                WebCDLSyncSettingsView()
            }
            .font(.caption)
        }
    }

    @ViewBuilder
    private var casePhotosSection: some View {
        Section("Case photos (send/receive)") {
            if let attachments = row.attachments, !attachments.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 90))]) {
                    ForEach(Array(attachments.enumerated()), id: \.element) { index, filename in
                        casePhotoThumbnail(index: index, filename: filename)
                    }
                }
            } else {
                Text("No case photos yet.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Button {
                presentCamera()
            } label: {
                Label("Take photo", systemImage: "camera")
            }
            PhotosPicker(selection: $selectedItem, matching: .images) {
                Label("Choose photo", systemImage: "photo.on.rectangle")
            }
        }
    }

    @ViewBuilder
    private var deliveryProofSection: some View {
        if showsDeliveryProofSection {
            Section("Delivery proof") {
                if row.isQueuedForWalkover, let nextWalkoverDate = row.nextWalkoverDate {
                    LabeledContent(
                        "Queued for",
                        value: nextWalkoverDate.formatted(date: .abbreviated, time: .shortened)
                    )
                }
                if let batchCode = CDLCaseLog.trimmedValue(row.handoffBatchCode) {
                    LabeledContent("Batch ID", value: batchCode)
                }
                if let deliveredTo = CDLCaseLog.trimmedValue(row.handoffDeliveredTo) {
                    LabeledContent("Accepted by", value: deliveredTo)
                }
                if let deliveredAt = row.handoffDeliveredAt {
                    LabeledContent(
                        "Delivered",
                        value: deliveredAt.formatted(date: .abbreviated, time: .shortened)
                    )
                }
                if let handoffNote = CDLCaseLog.trimmedValue(row.handoffNote) {
                    Text(handoffNote)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if !walkoverProofFilenames.isEmpty {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 90))]) {
                        ForEach(walkoverProofFilenames, id: \.self) { filename in
                            proofThumbnail(filename: filename)
                        }
                    }
                    Text("Walkover proof photos stay with the case record.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                if row.isWalkoverDelivery && !row.hasWalkoverProof {
                    Text(
                        row.isQueuedForWalkover
                            ? "This case is queued for walkover. Capture proof when you hand it to CDL."
                            : "Walkover delivery is missing proof details or proof photo."
                    )
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
                if let proofSummary = CDLWalkoverBatchService.proofSummary(for: row) {
                    Button("Copy proof summary") {
                        UIPasteboard.general.string = proofSummary
                        showSaveToast("Copied proof")
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var notesSection: some View {
        Section("Notes") {
            TextEditor(text: Binding($row.notes, default: ""))
                .frame(minHeight: 120)
        }
    }

    @ViewBuilder
    private var qualityChecksSection: some View {
        Section("Quality checks") {
            let issues = CDLCaseQualityService.issues(for: row)
            if issues.isEmpty {
                Text("Case is clean and ready to post.")
                    .foregroundStyle(ClinicVAColor.statusCompleted)
            } else {
                ForEach(issues, id: \.self) { issue in
                    Text(issue).foregroundStyle(ClinicVAColor.statusDueSoon)
                }
            }
        }
    }

    @ViewBuilder
    private var auditSection: some View {
        Section("Audit trail") {
            if auditEvents.isEmpty {
                Text("No audit entries yet.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(auditEvents) { event in
                    auditEventRow(event)
                    Divider()
                }
            }
        }
    }

    @ViewBuilder
    private var overdueSection: some View {
        if turnaroundPolicy.isOverdueAtCDL(row, comparisonRows: allCases) {
            Section {
                Text("Overdue at lab (> \(turnaroundPolicy.effectiveWorkdays(for: row, comparisonRows: allCases)) workdays since sent)")
                    .foregroundStyle(ClinicVAColor.statusLate)
            }
        }
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private func addPickedPhoto() async {
        guard let selectedItem else { return }
        if let data = try? await selectedItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            addImageAttachment(image)
        }
    }

    private func addImageAttachment(_ image: UIImage) {
        guard let filename = ImageStorageService.shared.save(image: image, for: row.id) else {
            photoErrorMessage = "Image could not be stored. Please try another photo."
            return
        }
        let previousAttachments = row.attachments
        let previousUpdatedAt = row.updatedAt
        var attachments = row.attachments ?? []
        attachments.append(filename)
        row.attachments = attachments
        row.updatedAt = .now
        guard persistContext("Failed to save photo attachment") else {
            row.attachments = previousAttachments
            row.updatedAt = previousUpdatedAt
            ImageStorageService.shared.delete(filename: filename)
            return
        }
        CDLCaseAuditService.log(action: "attachment", row: row, details: "Added case photo \(filename)")
        refreshAuditEvents()
    }

    @ViewBuilder
    private func proofThumbnail(filename: String) -> some View {
        if let image = ImageStorageService.shared.load(filename: filename) {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(width: 90, height: 90)
                .clipShape(RoundedRectangle(cornerRadius: 8))
        } else {
            RoundedRectangle(cornerRadius: 8)
                    .fill(ClinicVAColor.divider.opacity(0.85))
                .frame(width: 90, height: 90)
                .overlay {
                    Image(systemName: "photo")
                }
        }
    }

    private func deletePhotoAttachment() {
        guard let filename = pendingDeletePhotoFilename else { return }
        pendingDeletePhotoFilename = nil
        deletePhotoAttachment(filename: filename)
    }

    private func deletePhotoAttachment(filename: String) {
        let previousAttachments = row.attachments
        let previousPhotoRecords = row.photoRecords
        let previousUpdatedAt = row.updatedAt
        var attachments = row.attachments ?? []
        attachments.removeAll { $0 == filename }
        row.attachments = attachments.isEmpty ? nil : attachments
        CDLCasePhotoRecordService.pruneRecord(filename: filename, from: row)
        row.updatedAt = .now
        // Remove the file only once the case no longer points at it.
        guard persistContext("Failed to delete photo attachment") else {
            row.attachments = previousAttachments
            row.photoRecords = previousPhotoRecords
            row.updatedAt = previousUpdatedAt
            return
        }
        CasePhotoFileCleanupService.deleteFilesNoLongerReferenced([filename], in: modelContext)
        CDLCaseAuditService.log(action: "attachment-deleted", row: row, details: "Deleted case photo \(filename)")
        refreshAuditEvents()
    }

    @discardableResult
    private func normalizeCaseDatesForStatus() -> Bool {
        var changed = false
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        // A case still "at-CDL" cannot be received/completed yet.
        if status == "at-cdl" {
            if row.receivedFromCdlAt != nil {
                row.receivedFromCdlAt = nil
                changed = true
            }
            if row.completedAt != nil {
                row.completedAt = nil
                changed = true
            }
        }

        // Only keep completed timestamp when status is explicitly completed.
        if status != "completed", row.completedAt != nil {
            row.completedAt = nil
            changed = true
        }

        if CDLCaseWorkflowService.normalizeOperationalState(on: row) {
            changed = true
        }

        return changed
    }

    private func normalizeEditableFields() {
        row.provider = row.provider.trimmingCharacters(in: .whitespacesAndNewlines)
        row.caseType = row.caseType.trimmingCharacters(in: .whitespacesAndNewlines)
        row.patientId = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        row.docCaseId = row.docCaseId?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.product = row.product?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.tooth = row.tooth?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.shade = row.shade?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.deliveryMode = row.deliveryMode?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.labName = CDLCaseLog.normalizedLabName(row.labName)
    }

    private func clearCDLFollowUpResponse() {
        row.cdlFollowUpResponseSummary = nil
        row.cdlPromisedReturnDate = nil
        row.cdlFollowUpAfterDate = nil
        row.cdlFollowUpRecordedAt = nil
    }

    private var requestedReturnWarning: CDLRequestedTurnaroundWarning? {
        let sent = row.sentToCdlAt ?? row.date
        return turnaroundPolicy.requestedReturnWarning(
            caseType: row.caseType,
            product: row.product,
            sentToCdlAt: sent,
            requestedReturnDate: row.requestedReturnDate,
            comparisonRows: allCases
        )
    }

    private func canonicalPatientId(_ value: String?) -> String? {
        PatientIdentityFormatter.canonicalPatientID(from: value)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(value)
    }

    private func labelFromPatientId(_ value: String?) -> String? {
        PatientIdentityFormatter.label(from: value)
    }

    private func showSaveToast(_ message: String) {
        saveToastWorkItem?.cancel()
        withAnimation {
            saveToast = message
        }
        AppHaptics.success()
        let work = DispatchWorkItem {
            withAnimation {
                saveToast = nil
            }
        }
        saveToastWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: work)
    }

    @ViewBuilder
    private func casePhotoThumbnail(index: Int, filename: String) -> some View {
        ZStack(alignment: .topTrailing) {
            Button {
                photoViewerStartIndex = index
                showPhotoViewer = true
            } label: {
                if let image = ImageStorageService.shared.load(filename: filename) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 90, height: 90)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                } else {
                    RoundedRectangle(cornerRadius: 8)
                        .fill(ClinicVAColor.divider.opacity(0.85))
                        .frame(width: 90, height: 90)
                        .overlay {
                            Image(systemName: "photo")
                        }
                }
            }
            .buttonStyle(.plain)

            Button(role: .destructive) {
                pendingDeletePhotoFilename = filename
                showDeletePhotoConfirm = true
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .font(.title3)
                    .foregroundStyle(.white, .red)
                    .padding(4)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private func auditEventRow(_ event: CDLCaseAuditEvent) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("\(event.action.capitalized) - \(event.actor)")
                .font(.caption)
                .bold()
            Text(event.timestamp.formatted(date: .abbreviated, time: .shortened))
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text(event.details)
                .font(.caption)
        }
    }

    @discardableResult
    private func persistContext(_ message: String) -> Bool {
        do {
            try modelContext.save()
            return true
        } catch {
            AppHaptics.error()
            persistErrorMessage = "\(message): \(error.localizedDescription)"
            return false
        }
    }
}

private struct CasePhotoViewer: View {
    let filenames: [String]
    let startIndex: Int
    var onDeleteCurrent: (String) -> Void
    var onClose: () -> Void
    @State private var selectedIndex: Int = 0
    @State private var showDeleteConfirm: Bool = false

    var body: some View {
        NavigationStack {
            ZStack {
                Color.black.ignoresSafeArea()

                if filenames.isEmpty {
                    Text("No photos available.")
                        .foregroundStyle(.white)
                } else {
                    TabView(selection: $selectedIndex) {
                        ForEach(Array(filenames.enumerated()), id: \.offset) { index, filename in
                            ZStack {
                                if let image = ImageStorageService.shared.load(filename: filename) {
                                    Image(uiImage: image)
                                        .resizable()
                                        .scaledToFit()
                                        .padding()
                                } else {
                                    Text("Photo unavailable")
                                        .foregroundStyle(.white)
                                }
                            }
                            .tag(index)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .always))
                }
            }
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Close") { onClose() }
                }
                ToolbarItem(placement: .principal) {
                    if !filenames.isEmpty {
                        Text("\(selectedIndex + 1) / \(filenames.count)")
                            .foregroundStyle(.white)
                    }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    if !filenames.isEmpty {
                        Button(role: .destructive) {
                            showDeleteConfirm = true
                        } label: {
                            Image(systemName: "trash")
                                .foregroundStyle(.white)
                        }
                    }
                }
            }
            .confirmationDialog("Delete this photo?", isPresented: $showDeleteConfirm) {
                Button("Delete Photo", role: .destructive) {
                    guard filenames.indices.contains(selectedIndex) else { return }
                    onDeleteCurrent(filenames[selectedIndex])
                }
                Button("Cancel", role: .cancel) {}
            }
            .onAppear {
                if filenames.isEmpty {
                    selectedIndex = 0
                } else {
                    selectedIndex = min(max(0, startIndex), filenames.count - 1)
                }
            }
            .onChange(of: filenames.count) { _ in
                if filenames.isEmpty {
                    onClose()
                } else {
                    selectedIndex = min(selectedIndex, filenames.count - 1)
                }
            }
        }
    }
}

extension Binding where Value == String {
    init(_ base: Binding<String?>, default def: String) {
        self.init(get: { base.wrappedValue ?? def },
                  set: { base.wrappedValue = $0.isEmpty ? nil : $0 })
    }
}

extension Binding where Value == Date {
    init(_ base: Binding<Date?>, default def: Date) {
        self.init(get: { base.wrappedValue ?? def },
                  set: { base.wrappedValue = $0 })
    }
}
