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
    @Environment(\.modelContext) private var environmentContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var allCases: [CDLCaseLog]
    private let initialRow: CDLCaseLog
    @State private var savedCase: (row: CDLCaseLog, context: ModelContext)?
    // Photo saves update the row reference independently of the editable form.
    @State private var baseFields: CDLCaseDetailFields
    @State private var draft: CDLCaseDetailFields

    @State private var selectedItem: PhotosPickerItem?
    @State private var showPhotoPicker = false
    @State private var pendingPhoto: UIImage?
    @State private var showEditorSignInPrompt = false
    @State private var showCamera: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var showDeleteConfirm: Bool = false
    @State private var deleteAlertMessage: String?
    @State private var showDeletePhotoConfirm: Bool = false
    @State private var pendingDeletePhotoFilename: String?
    @State private var showPhotoViewer: Bool = false
    @State private var photoViewerStartIndex: Int = 0
    @State private var saveToast: String?
    @State private var saveToastWorkItem: DispatchWorkItem?
    @State private var auditEvents: [CDLCaseAuditEvent] = []
    @State private var persistErrorMessage: String?
    @State private var saveConflict: SaveConflict?
    @State private var photoErrorMessage: String?
    @State private var syncStatusRefreshToken: Int = 0
    @State private var syncStateMemo = CDLCaseDetailSyncStateMemo()

    private struct SaveConflict {
        let row: CDLCaseLog
        let context: ModelContext
        let stored: CDLCaseDetailFields
        let merge: CDLCaseDetailFields.Merge
    }

    init(row: CDLCaseLog) {
        initialRow = row
        let fields = CDLCaseDetailFields(row: row)
        _baseFields = State(initialValue: fields)
        _draft = State(initialValue: fields)
    }

    private var row: CDLCaseLog { savedCase?.row ?? initialRow }
    private var modelContext: ModelContext { savedCase?.context ?? environmentContext }

    private var caseTitle: String {
        let doc = (draft.docCaseId ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return doc.isEmpty ? "Case" : doc
    }

    private var hasDraftEdits: Bool { draft != baseFields }

    private func adoptSavedCase(row: CDLCaseLog, context: ModelContext) {
        let fields = CDLCaseDetailFields(row: row)
        draft = fields
        baseFields = fields
        savedCase = (row, context)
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
        .scrollDismissesKeyboard(.immediately)
        .clinicScreenSurface()
        .navigationTitle(caseTitle)
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                if syncSettings.canDeleteCDLCase {
                    Button(role: .destructive) {
                        if let message = syncSettings.caseAndLabEditingDeniedMessage ?? syncSettings.caseDeletionDeniedMessage {
                            deleteAlertMessage = message
                        } else {
                            showDeleteConfirm = true
                        }
                    } label: {
                        Image(systemName: "trash")
                    }
                }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    guard let auditActor = syncSettings.caseAndLabEditor else {
                        persistErrorMessage = SignedInIdentityStore.editingDeniedMessage
                        return
                    }
                    guard let (row, before) = saveCaseEdits() else { return }
                    CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: row.status)
                    WebCDLSyncChangeTracker.recordUpsert(row: row)
                    let summary = CDLCaseAuditService.changeSummary(from: before, to: row)
                    if summary.isEmpty {
                        CDLCaseAuditService.log(action: "saved", row: row, details: "Saved case with no field changes", actor: auditActor)
                        showSaveToast("Saved")
                    } else {
                        CDLCaseAuditService.log(action: "updated", row: row, details: summary, actor: auditActor)
                        showSaveToast("Saved changes")
                    }
                    refreshAuditEvents()
                    SheetsService.shared.autoPostIfEnabled(row: row)
                }
            }
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") {
                    UIApplication.shared.sendAction(
                        #selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil
                    )
                }
                .accessibilityIdentifier("case.detail.keyboardDone")
            }
        }
        .confirmationDialog("Delete this case?", isPresented: $showDeleteConfirm) {
            Button("Delete Case", role: .destructive) {
                guard let auditActor = syncSettings.caseAndLabEditor else {
                    deleteAlertMessage = SignedInIdentityStore.editingDeniedMessage
                    return
                }
                if let message = syncSettings.caseDeletionDeniedMessage {
                    deleteAlertMessage = message
                    return
                }
                let stableId = row.id
                let photoFiles = CasePhotoFileCleanupService.photoFilenames(of: row)
                modelContext.delete(row)
                if persistContext("Failed to delete case") {
                    CDLCaseAuditService.log(
                        caseID: stableId, action: "deleted", details: "Deleted case from detail screen", actor: auditActor
                    )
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
        .photosPicker(isPresented: $showPhotoPicker, selection: $selectedItem, matching: .images)
        .caseLabSignInPrompt(isPresented: $showEditorSignInPrompt)
        .alert("Camera unavailable", isPresented: Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
        .alert(deleteAlertMessage == nil ? "Save failed" : "Case deletion unavailable", isPresented: Binding(
            get: { deleteAlertMessage != nil || persistErrorMessage != nil },
            set: {
                if !$0 {
                    deleteAlertMessage = nil
                    persistErrorMessage = nil
                }
            }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(deleteAlertMessage ?? persistErrorMessage ?? "")
        }
        .alert("Case changed", isPresented: Binding(
            get: { saveConflict != nil },
            set: { if !$0 { saveConflict = nil } }
        ), presenting: saveConflict) { conflict in
            Button("Reload latest") {
                baseFields = conflict.stored
                draft = conflict.merge.fields
                savedCase = (conflict.row, conflict.context)
            }
            Button("Keep editing", role: .cancel) {}
        } message: { conflict in
            let names = conflict.merge.conflicts.joined(separator: ", ")
            Text("""
                This case changed on another device or screen: \(names). Your edits are kept. \
                Reload latest to use the stored values for these fields and keep your other edits.
                """)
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
        Section("Identity") {
            TextField("Patient ID", text: $draft.patientId)
            TextField("Provider", text: $draft.provider)
            LabeledContent("Case number (CN)") {
                TextField("CN number", text: Binding($draft.docCaseId, default: ""))
                    .textInputAutocapitalization(.characters)
            }
            LabeledContent("Doctor number (DOC)") {
                TextField("Optional", text: Binding(
                    get: { draft.doctorNumber ?? "" },
                    set: { draft.doctorNumber = CDLDocumentIdentifierService.storedDoctorNumber($0) }
                ))
                .textInputAutocapitalization(.characters)
            }
            Picker("Direction", selection: Binding(
                get: { draft.workflow.direction },
                set: { direction in
                    draft.workflow.direction = direction
                    if let status = CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                        currentStatus: draft.workflow.status,
                        newDirection: direction
                    ) {
                        draft.workflow.status = status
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
        Section("Case") {
            TextField("Case Type", text: $draft.caseType)
            ClinicLabField(labName: Binding($draft.labName, default: CDLCaseLog.defaultLabName))
            TextField("Product", text: Binding($draft.product, default: ""))
            TextField("Tooth", text: Binding($draft.tooth, default: ""))
            TextField("Shade", text: Binding($draft.shade, default: ""))
            Toggle("Digital Case", isOn: Binding(get: { draft.digitalCase ?? false }, set: { draft.digitalCase = $0 }))
            TextField("Delivery Mode", text: Binding($draft.deliveryMode, default: ""))
            Picker("Priority", selection: $draft.priority) {
                Text("routine").tag("routine")
                Text("rush").tag("rush")
            }
            Picker("Status", selection: $draft.workflow.status) {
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
        Section("Dates") {
            DatePicker("Sent to Lab", selection: Binding($draft.sentToCdlAt, default: Date()), displayedComponents: .date)
            if draft.workflow.receivedFromCdlAt != nil {
                DatePicker("Received from Lab", selection: Binding($draft.workflow.receivedFromCdlAt, default: Date()), displayedComponents: .date)
                    .accessibilityIdentifier("case.detail.receivedDate")
            } else {
                Text("Received from Lab: not received yet")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if draft.workflow.completedAt != nil {
                DatePicker("Completed at", selection: Binding($draft.workflow.completedAt, default: Date()), displayedComponents: .date)
                    .accessibilityIdentifier("case.detail.completedDate")
            } else {
                Text("Completed at: not completed")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            DatePicker(
                "Requested return",
                selection: Binding(
                    get: { draft.requestedReturnDate ?? Date() },
                    set: { draft.requestedReturnDate = $0 }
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
                let displayedPatientID = draft.patientId
                let displayedCaseNumber = draft.docCaseId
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
                    .accessibilityIdentifier("case.detail.receiptClose")
                    if CDLCaseWorkflowService.isAwaitingCDLReturn(row) {
                        Button("Mark received + keep open") {
                            markReceived(
                                rowID: rowID, displayedPatientID: displayedPatientID,
                                displayedCaseNumber: displayedCaseNumber, disposition: .returned
                            )
                        }
                        .accessibilityIdentifier("case.detail.receiptKeepOpen")
                    }
                }
                .disabled(hasDraftEdits)
                if hasDraftEdits {
                    Text("Save or discard your changes first")
                        .accessibilityIdentifier("case.detail.receiptDraftHint")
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
        guard let auditActor = syncSettings.caseAndLabEditor else {
            persistErrorMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        guard !hasDraftEdits else { return }
        do {
            let receipt = try CDLCaseReceiveService.receiveFromDetail(
                rowID: rowID, displayedPatientID: displayedPatientID, displayedCaseNumber: displayedCaseNumber,
                disposition: disposition, in: modelContext
            )
            adoptSavedCase(row: receipt.row, context: receipt.context)
            let received = receipt.row
            let before = receipt.before
            CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: received.status)
            WebCDLSyncChangeTracker.recordUpsert(row: received)
            let summary = CDLCaseAuditService.changeSummary(from: before, to: received)
            CDLCaseAuditService.log(
                action: "received", row: received,
                details: summary.isEmpty ? disposition.auditSummary : summary,
                actor: auditActor
            )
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
        Section("CDL follow-up") {
            if let sentAt = row.cdlLastStatusRequestSentAt {
                LabeledContent(
                    "Last request sent",
                    value: sentAt.formatted(date: .abbreviated, time: .shortened)
                )
            }
            TextEditor(text: Binding($draft.cdlFollowUpResponseSummary, default: ""))
                .frame(minHeight: 90)
            Toggle("CDL gave return ETA", isOn: Binding(
                get: { draft.cdlPromisedReturnDate != nil },
                set: { isEnabled in
                    if isEnabled {
                        draft.cdlPromisedReturnDate = draft.cdlPromisedReturnDate ?? draft.requestedReturnDate ?? Date()
                    } else {
                        draft.cdlPromisedReturnDate = nil
                    }
                    if isEnabled {
                        draft.cdlFollowUpRecordedAt = Date()
                    }
                }
            ))
            if draft.cdlPromisedReturnDate != nil {
                DatePicker(
                    "Promised return",
                    selection: Binding(
                        get: { draft.cdlPromisedReturnDate ?? Date() },
                        set: {
                            draft.cdlPromisedReturnDate = $0
                            draft.cdlFollowUpRecordedAt = Date()
                        }
                    ),
                    displayedComponents: .date
                )
            }
            Toggle("Recheck on a later date", isOn: Binding(
                get: { draft.cdlFollowUpAfterDate != nil },
                set: { isEnabled in
                    if isEnabled {
                        draft.cdlFollowUpAfterDate = draft.cdlFollowUpAfterDate ?? draft.cdlPromisedReturnDate ?? Date()
                    } else {
                        draft.cdlFollowUpAfterDate = nil
                    }
                    if isEnabled {
                        draft.cdlFollowUpRecordedAt = Date()
                    }
                }
            ))
            if draft.cdlFollowUpAfterDate != nil {
                DatePicker(
                    "Recheck on/after",
                    selection: Binding(
                        get: { draft.cdlFollowUpAfterDate ?? Date() },
                        set: {
                            draft.cdlFollowUpAfterDate = $0
                            draft.cdlFollowUpRecordedAt = Date()
                        }
                    ),
                    displayedComponents: .date
                )
            }
            if let status = CDLLateCaseFollowUpService.followUpStatusLabel(
                promisedReturnDate: draft.cdlPromisedReturnDate, followUpAfterDate: draft.cdlFollowUpAfterDate, asOf: Date()
            ) {
                Text(status)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if let recordedAt = draft.cdlFollowUpRecordedAt {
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
            Button {
                guard syncSettings.caseAndLabEditor != nil else {
                    showEditorSignInPrompt = true
                    return
                }
                showPhotoPicker = true
            } label: {
                Label("Choose photo", systemImage: "photo.on.rectangle")
            }
            if let pendingPhoto {
                Button("Save captured photo") { addImageAttachment(pendingPhoto) }
            }
            if AppUITestConfiguration.isEnabled,
               ProcessInfo.processInfo.arguments.contains("--cdl-detail-photo-ui-tests") {
                if ProcessInfo.processInfo.arguments.contains("--cdl-detail-conflict-ui-tests") {
                    Button("Simulate a concurrent lab return") {
                        do {
                            _ = try CDLCaseReceiveService.saveReturn(
                                .full(.completed), to: row, receivedAt: .now,
                                note: "Fictional lab return note.", in: modelContext
                            )
                        } catch {
                            persistErrorMessage = error.localizedDescription
                        }
                    }
                }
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
        Section("Notes") {
            TextEditor(text: Binding($draft.notes, default: ""))
                .accessibilityIdentifier("case.detail.notes")
                .frame(minHeight: 120)
        }
    }

    @ViewBuilder
    private var qualityChecksSection: some View {
        Section("Quality checks") {
            let issues = CDLCaseQualityService.issues(
                direction: draft.workflow.direction,
                label: row.label,
                patientId: draft.patientId,
                provider: draft.provider,
                docCaseId: draft.docCaseId,
                product: draft.product,
                caseType: draft.caseType,
                requestedReturnDate: draft.requestedReturnDate,
                nextWalkoverDate: row.nextWalkoverDate,
                sentToCdlAt: draft.sentToCdlAt,
                receivedFromCdlAt: draft.workflow.receivedFromCdlAt,
                deliveryMode: draft.deliveryMode,
                handoffBatchCode: row.handoffBatchCode,
                handoffDeliveredAt: row.handoffDeliveredAt,
                handoffDeliveredTo: row.handoffDeliveredTo,
                handoffProofAttachments: row.handoffProofAttachments
            )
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
        guard syncSettings.caseAndLabEditor != nil else {
            showEditorSignInPrompt = true
            return
        }
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private func addPickedPhoto() async {
        guard let selectedItem else { return }
        self.selectedItem = nil
        if let data = try? await selectedItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            addImageAttachment(image)
        }
    }

    private func addImageAttachment(_ image: UIImage) {
        guard let auditActor = syncSettings.caseAndLabEditor else {
            pendingPhoto = image
            showEditorSignInPrompt = true
            return
        }
        guard let filename = ImageStorageService.shared.save(image: image, for: row.id) else {
            photoErrorMessage = "Image could not be stored. Please try another photo."
            return
        }
        do {
            let saved = try savePhotoChange(.add(filename))
            pendingPhoto = nil
            savedCase = saved
            CDLCaseAuditService.log(action: "attachment", row: saved.row, details: "Added case photo \(filename)", actor: auditActor)
            refreshAuditEvents()
        } catch {
            ImageStorageService.shared.delete(filename: filename)
            photoErrorMessage = "Failed to save photo attachment: \(error.localizedDescription)"
        }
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
        guard let auditActor = syncSettings.caseAndLabEditor else {
            photoErrorMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        do {
            let saved = try savePhotoChange(.remove(filename))
            savedCase = saved
            CasePhotoFileCleanupService.deleteFilesNoLongerReferenced([filename], in: saved.context)
            CDLCaseAuditService.log(action: "attachment-deleted", row: saved.row, details: "Deleted case photo \(filename)", actor: auditActor)
            refreshAuditEvents()
        } catch {
            photoErrorMessage = "Failed to delete photo attachment: \(error.localizedDescription)"
        }
    }

    private func savePhotoChange(
        _ change: CDLCaseDetailPhotoService.Change
    ) throws -> (row: CDLCaseLog, context: ModelContext) {
        try CDLCaseDetailPhotoService.save(
            change, rowID: row.id, displayedPatientID: baseFields.patientId,
            displayedCaseNumber: baseFields.docCaseId, in: modelContext
        )
    }

    private func normalizeCaseDatesForStatus(on row: CDLCaseLog) {
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if status == "at-cdl" {
            row.receivedFromCdlAt = nil
        }
        if status != "completed" {
            row.completedAt = nil
        }
    }

    private func saveCaseEdits() -> (row: CDLCaseLog, before: CDLCaseSnapshot)? {
        do {
            let latest = try CDLCaseReceiveService.loadPersistedCase(
                rowID: row.id, displayedPatientID: baseFields.patientId,
                displayedCaseNumber: baseFields.docCaseId, in: modelContext
            )
            let row = latest.row
            let stored = CDLCaseDetailFields(row: row)
            let merge = stored.merging(draft: draft, since: baseFields)
            guard merge.conflicts.isEmpty else {
                saveConflict = SaveConflict(row: row, context: latest.context, stored: stored, merge: merge)
                return nil
            }
            let fields = merge.fields
            let edits = try CDLCaseReceiveService.DetailEdits(
                patientID: fields.patientId, provider: fields.provider, caseType: fields.caseType
            )
            let before = CDLCaseSnapshot(row: row)
            edits.apply(to: row)
            fields.apply(to: row)
            normalizeEditableFields(on: row)
            if fields.workflow != stored.workflow || fields.sentToCdlAt != stored.sentToCdlAt {
                CDLCaseWorkflowService.normalizeOperationalState(on: row)
                if fields.workflow.status != before.status, row.status != before.status {
                    normalizeCaseDatesForStatus(on: row)
                }
            }
            CDLLateCaseFollowUpService.normalizeFollowUpFields(on: row)
            row.updatedAt = .now
            CDLCaseQualityService.applyReviewFlag(to: row)

            try PatientCaseLinker.savePatientLink(for: row, in: latest.context, savePendingChanges: true) { context in
                if AppUITestConfiguration.isEnabled,
                   ProcessInfo.processInfo.arguments.contains("--cdl-detail-save-failure-ui-tests") {
                    throw CocoaError(.fileWriteUnknown)
                }
                try context.save()
            }
            adoptSavedCase(row: row, context: latest.context)
            return (row, before)
        } catch let error as CDLCaseReceiveService.ReceiveError {
            persistErrorMessage = error.localizedDescription
        } catch {
            AppHaptics.error()
            persistErrorMessage = "Failed to save case: \(error.localizedDescription)"
        }
        return nil
    }

    private func normalizeEditableFields(on row: CDLCaseLog) {
        row.docCaseId = row.docCaseId?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.product = row.product?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.tooth = row.tooth?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.shade = row.shade?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.deliveryMode = row.deliveryMode?.trimmingCharacters(in: .whitespacesAndNewlines)
        row.labName = CDLCaseLog.normalizedLabName(row.labName)
    }

    private func clearCDLFollowUpResponse() {
        draft.cdlFollowUpResponseSummary = nil
        draft.cdlPromisedReturnDate = nil
        draft.cdlFollowUpAfterDate = nil
        draft.cdlFollowUpRecordedAt = nil
    }

    private var requestedReturnWarning: CDLRequestedTurnaroundWarning? {
        let sent = draft.sentToCdlAt ?? row.date
        return turnaroundPolicy.requestedReturnWarning(
            caseType: draft.caseType,
            product: draft.product,
            sentToCdlAt: sent,
            requestedReturnDate: draft.requestedReturnDate,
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
