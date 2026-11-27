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

private struct CDLCaseDetailSaveSnapshot {
    let fields: CDLCaseSnapshot
    let completedAt: Date?
    let updatedAt: Date
    let labName: String?

    init(row: CDLCaseLog) {
        fields = CDLCaseSnapshot(row: row)
        completedAt = row.completedAt
        updatedAt = row.updatedAt
        labName = row.labName
    }

    func restore(on row: CDLCaseLog) {
        row.patientId = fields.patientId
        row.label = fields.label
        row.provider = fields.provider
        row.caseType = fields.caseType
        row.direction = fields.direction
        row.status = fields.status
        row.docCaseId = fields.docCaseId
        row.product = fields.product
        row.tooth = fields.tooth
        row.shade = fields.shade
        row.deliveryMode = fields.deliveryMode
        row.labName = labName
        row.nextWalkoverDate = fields.nextWalkoverDate
        row.receivedFromCdlAt = fields.receivedFromCdlAt
        row.completedAt = completedAt
        row.cdlFollowUpResponseSummary = fields.cdlFollowUpResponseSummary
        row.cdlFollowUpRecordedAt = fields.cdlFollowUpRecordedAt
        row.updatedAt = updatedAt
        row.needsReview = fields.needsReview
    }
}

struct CDLCaseDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var environmentContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var allCases: [CDLCaseLog]
    private let initialRow: CDLCaseLog
    @State private var savedReceipt: CDLCaseReceiveService.SavedReturn?

    @State private var draftPatientID: String?
    @State private var draftProvider: String?
    @State private var draftCaseType: String?
    @State private var draftDirection: String?
    @State private var draftStatus: String?
    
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

    init(row: CDLCaseLog) {
        initialRow = row
    }

    private var row: CDLCaseLog { savedReceipt?.row ?? initialRow }
    private var modelContext: ModelContext { savedReceipt?.context ?? environmentContext }

    private var caseTitle: String {
        let doc = (row.docCaseId ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return doc.isEmpty ? "Case" : doc
    }

    private func validatedEdits() -> CDLCaseReceiveService.DetailEdits? {
        do {
            return try CDLCaseReceiveService.DetailEdits(
                patientID: draftPatientID ?? row.patientId,
                provider: draftProvider ?? row.provider,
                caseType: draftCaseType ?? row.caseType
            )
        } catch {
            persistErrorMessage = error.localizedDescription
            return nil
        }
    }

    private func clearDraftEdits() {
        draftPatientID = nil
        draftProvider = nil
        draftCaseType = nil
        draftDirection = nil
        draftStatus = nil
    }

    private var hasDraftEdits: Bool {
        (draftPatientID ?? row.patientId) != row.patientId
            || (draftProvider ?? row.provider) != row.provider
            || (draftCaseType ?? row.caseType) != row.caseType
            || (draftDirection ?? row.direction) != row.direction
            || (draftStatus ?? row.status) != row.status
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
                    guard let edits = validatedEdits() else { return }
                    let before = initialSnapshot ?? CDLCaseSnapshot(row: row)
                    guard saveCaseEdits(edits) else { return }
                    clearDraftEdits()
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
            initialSnapshot = CDLCaseSnapshot(row: row)
            refreshAuditEvents()
        }
        .onChange(of: selectedItem) { _ in
            Task { await addPickedPhoto() }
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
                    .accessibilityIdentifier("case.detail.saveToast")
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
        @Bindable var row = self.row
        Section("Identity") {
            TextField("Patient ID", text: Binding(
                get: { draftPatientID ?? row.patientId },
                set: { draftPatientID = $0 }
            ))
            TextField("Provider", text: Binding(
                get: { draftProvider ?? row.provider },
                set: { draftProvider = $0 }
            ))
            LabeledContent("Case number (CN)") {
                TextField("CN number", text: Binding($row.docCaseId, default: ""))
                    .textInputAutocapitalization(.characters)
            }
            LabeledContent("Doctor number (DOC)") {
                TextField("Optional", text: Binding(
                    get: { row.doctorNumber ?? "" },
                    set: { row.doctorNumber = CDLDocumentIdentifierService.storedDoctorNumber($0) }
                ))
                .textInputAutocapitalization(.characters)
            }
            Picker("Direction", selection: Binding(
                get: { draftDirection ?? row.direction },
                set: { direction in
                    draftDirection = direction
                    if let status = CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                        currentStatus: draftStatus ?? row.status,
                        newDirection: direction
                    ) {
                        draftStatus = status
                    }
                }
            )) {
                Text("Outgoing").tag("Outgoing")
                Text("Incoming").tag("Incoming")
            }
            .accessibilityIdentifier("case.detail.direction")
        }
    }

    @ViewBuilder
    private var caseSection: some View {
        @Bindable var row = self.row
        Section("Case") {
            TextField("Case Type", text: Binding(
                get: { draftCaseType ?? row.caseType },
                set: { draftCaseType = $0 }
            ))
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
            Picker("Status", selection: Binding(
                get: { draftStatus ?? row.status },
                set: { draftStatus = $0 }
            )) {
                Text("at Lab").tag("at-CDL")
                Text("completed").tag("completed")
                Text("rework").tag("rework")
                Text("intake").tag("intake")
            }
            .accessibilityIdentifier("case.detail.status")
        }
    }

    @ViewBuilder
    private var datesSection: some View {
        @Bindable var row = self.row
        Section("Dates") {
            DatePicker("Sent to Lab", selection: Binding($row.sentToCdlAt, default: Date()), displayedComponents: .date)
            if row.receivedFromCdlAt != nil {
                DatePicker("Received from Lab", selection: Binding($row.receivedFromCdlAt, default: Date()), displayedComponents: .date)
                    .accessibilityIdentifier("case.detail.receivedDate")
            } else {
                Text("Received from Lab: not received yet")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if row.completedAt != nil {
                DatePicker("Completed at", selection: Binding($row.completedAt, default: Date()), displayedComponents: .date)
                    .accessibilityIdentifier("case.detail.completedDate")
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
            if !CDLCaseWorkflowService.isClosed(row) {
                let rowID = row.id
                let displayedPatientID = row.patientId
                let displayedCaseNumber = row.docCaseId
                let closeLabel = CDLCaseReceiveService.canCloseReceivedCase(row)
                    ? "Close received case" : "Mark received + close now"
                Group {
                    Button(closeLabel) {
                        markReceived(
                            rowID: rowID, displayedPatientID: displayedPatientID,
                            displayedCaseNumber: displayedCaseNumber, disposition: .completed
                        )
                    }
                    .buttonStyle(.borderedProminent)
                    if CDLCaseWorkflowService.isAwaitingCDLReturn(row) {
                        Button("Mark received + keep open") {
                            markReceived(
                                rowID: rowID, displayedPatientID: displayedPatientID,
                                displayedCaseNumber: displayedCaseNumber, disposition: .returned
                            )
                        }
                    }
                }
                .disabled(hasDraftEdits)
                if hasDraftEdits {
                    Text("Save or discard your changes first")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            if let t = row.turnaroundDays {
                Text(String(format: "Turnaround: %.1f workdays", t))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func markReceived(
        rowID: UUID, displayedPatientID: String, displayedCaseNumber: String?, disposition: CDLReceiveDisposition
    ) {
        guard !hasDraftEdits, let edits = validatedEdits() else { return }
        do {
            let receipt = try CDLCaseReceiveService.receiveFromDetail(
                rowID: rowID, displayedPatientID: displayedPatientID, displayedCaseNumber: displayedCaseNumber,
                disposition: disposition, edits: edits, in: modelContext
            )
            savedReceipt = receipt
            let received = receipt.row
            let before = receipt.before
            clearDraftEdits()
            CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: received.status)
            WebCDLSyncChangeTracker.recordUpsert(row: received)
            let summary = CDLCaseAuditService.changeSummary(from: before, to: received)
            CDLCaseAuditService.log(
                action: "received", row: received,
                details: summary.isEmpty ? disposition.auditSummary : summary
            )
            initialSnapshot = CDLCaseSnapshot(row: received)
            refreshAuditEvents()
            SheetsService.shared.autoPostIfEnabled(row: received)
            showSaveToast(disposition == .completed ? "Case received and closed." : "Case received and kept open for follow-up.")
        } catch CDLCaseReceiveService.ReceiveError.caseUnavailable {
            persistErrorMessage = CDLCaseReceiveService.unavailableMessage
        } catch let error as CDLCaseReceiveService.ReceiveError where error == .caseIdentityChanged {
            persistErrorMessage = error.localizedDescription
        } catch {
            AppHaptics.error()
            persistErrorMessage = "Failed to mark case received: \(error.localizedDescription)"
        }
    }

    @ViewBuilder
    private var cdlFollowUpSection: some View {
        @Bindable var row = self.row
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
            if AppUITestConfiguration.isEnabled,
               ProcessInfo.processInfo.arguments.contains("--cdl-detail-photo-ui-tests") {
                Button("Add synthetic case photo") {
                    let renderer = UIGraphicsImageRenderer(size: CGSize(width: 32, height: 32))
                    let image = renderer.image { context in
                        UIColor.systemTeal.setFill()
                        context.fill(CGRect(x: 0, y: 0, width: 32, height: 32))
                    }
                    addImageAttachment(image)
                }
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
        @Bindable var row = self.row
        Section("Notes") {
            TextEditor(text: Binding($row.notes, default: ""))
                .accessibilityIdentifier("case.detail.notes")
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

    private func normalizeCaseDatesForStatus() {
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if status == "at-cdl" {
            row.receivedFromCdlAt = nil
        }
        if status != "completed" {
            row.completedAt = nil
        }
    }

    private func saveCaseEdits(_ edits: CDLCaseReceiveService.DetailEdits) -> Bool {
        let before = CDLCaseDetailSaveSnapshot(row: row)
        edits.apply(to: row)
        row.direction = draftDirection ?? row.direction
        row.status = draftStatus ?? row.status
        normalizeEditableFields()
        CDLCaseWorkflowService.normalizeOperationalState(on: row)
        if draftStatus != nil, row.status != before.fields.status {
            normalizeCaseDatesForStatus()
        }
        CDLLateCaseFollowUpService.normalizeFollowUpFields(on: row)
        row.updatedAt = .now
        CDLCaseQualityService.applyReviewFlag(to: row)

        do {
            try PatientCaseLinker.savePatientLink(for: row, in: modelContext, savePendingChanges: true) { context in
                if AppUITestConfiguration.isEnabled,
                   ProcessInfo.processInfo.arguments.contains("--cdl-detail-save-failure-ui-tests") {
                    throw CocoaError(.fileWriteUnknown)
                }
                try context.save()
            }
            return true
        } catch {
            before.restore(on: row)
            AppHaptics.error()
            persistErrorMessage = "Failed to save case: \(error.localizedDescription)"
            return false
        }
    }

    private func normalizeEditableFields() {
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
        // UI-test launches keep the toast long enough for XCTest to observe it.
        let visibleSeconds = AppUITestConfiguration.isEnabled ? 8.0 : 1.5
        DispatchQueue.main.asyncAfter(deadline: .now() + visibleSeconds, execute: work)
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
            .accessibilityIdentifier("case.detail.photo.\(index)")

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
