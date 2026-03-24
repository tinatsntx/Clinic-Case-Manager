import Foundation
import SwiftUI
import SwiftData
import PhotosUI
import UIKit

struct CDLCaseDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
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
            Section("Identity") {
                TextField("Patient ID", text: $row.patientId)
                TextField("Provider", text: $row.provider)
                TextField("DOC/CN ID", text: Binding($row.docCaseId, default: ""))
                Picker("Direction", selection: $row.direction) {
                    Text("Outgoing").tag("Outgoing")
                    Text("Incoming").tag("Incoming")
                }
            }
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
                DatePicker("Requested return", selection: Binding(get: { row.requestedReturnDate ?? Date() }, set: { row.requestedReturnDate = $0 }), displayedComponents: .date)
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
                    Text(String(format: "Turnaround: %.1f workdays", t)).font(.caption).foregroundStyle(.secondary)
                }
            }
            Section("Privacy") {
                Text("Imported RX photos/raw OCR are not retained. Operational case photos are retained.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if row.rxInstructionsRaw != nil || row.chartingNotesRaw != nil {
                    Text("Legacy raw OCR fields detected. They will be purged on Save.")
                        .font(.caption2)
                        .foregroundStyle(.orange)
                }
            }
            Section("Case photos (send/receive)") {
                if let attachments = row.attachments, !attachments.isEmpty {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 90))]) {
                        ForEach(Array(attachments.enumerated()), id: \.element) { index, filename in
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
                                            .fill(Color.secondary.opacity(0.2))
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
            if showsDeliveryProofSection {
                Section("Delivery proof") {
                    if let nextWalkoverDate = row.nextWalkoverDate, row.handoffDeliveredAt == nil {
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
                            .foregroundStyle(.orange)
                    }
                    if let proofSummary = CDLWalkoverBatchService.proofSummary(for: row) {
                        Button("Copy proof summary") {
                            UIPasteboard.general.string = proofSummary
                            showSaveToast("Copied proof")
                        }
                    }
                }
            }
            Section("Notes") {
                TextEditor(text: Binding($row.notes, default: ""))
                    .frame(minHeight: 120)
            }
            Section("Quality checks") {
                let issues = CDLCaseQualityService.issues(for: row)
                if issues.isEmpty {
                    Text("Case is clean and ready to post.")
                        .foregroundStyle(.green)
                } else {
                    ForEach(issues, id: \.self) { issue in
                        Text(issue).foregroundStyle(.orange)
                    }
                }
            }
            Section("Audit trail") {
                if auditEvents.isEmpty {
                    Text("No audit entries yet.")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(auditEvents) { event in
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
                        Divider()
                    }
                }
            }
            if row.isOverdueAtCDL {
                Section { Text("Overdue at lab (> 7 workdays since sent)").foregroundStyle(.red) }
            }
        }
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
                    row.updatedAt = .now
                    _ = CDLPrivacyService.sanitizeCaseStorage(row)
                    CDLCaseQualityService.applyReviewFlag(to: row)
                    _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
                    guard persistContext("Failed to save case") else { return }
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
                CDLCaseAuditService.log(action: "deleted", row: row, details: "Deleted case from detail screen")
                modelContext.delete(row)
                if persistContext("Failed to delete case") {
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
                    CDLCaseAuditService.log(action: "privacy-purge", row: row, details: "Removed stored raw OCR fields")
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
        var attachments = row.attachments ?? []
        attachments.append(filename)
        row.attachments = attachments
        row.updatedAt = .now
        guard persistContext("Failed to save photo attachment") else { return }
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
                .fill(Color.secondary.opacity(0.2))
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
        ImageStorageService.shared.delete(filename: filename)
        var attachments = row.attachments ?? []
        attachments.removeAll { $0 == filename }
        row.attachments = attachments.isEmpty ? nil : attachments
        row.updatedAt = .now
        guard persistContext("Failed to delete photo attachment") else { return }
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

    private func canonicalPatientId(_ value: String?) -> String? {
        guard let value else { return nil }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        guard let re = try? NSRegularExpression(pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#) else {
            return nil
        }
        let ns = trimmed as NSString
        if let match = re.firstMatch(in: trimmed, options: [], range: NSRange(location: 0, length: ns.length)) {
            let last = ns.substring(with: match.range(at: 1)).uppercased()
            let initial = ns.substring(with: match.range(at: 2)).uppercased()
            let last4 = ns.substring(with: match.range(at: 3))
            return "\(last), \(initial)\(last4)"
        }

        guard let reLong = try? NSRegularExpression(pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z][A-Z'\-]{1,})\s*([0-9]{4})\s*$"#),
              let longMatch = reLong.firstMatch(in: trimmed, options: [], range: NSRange(location: 0, length: ns.length)) else {
            return nil
        }
        let last = ns.substring(with: longMatch.range(at: 1)).uppercased()
        let firstName = ns.substring(with: longMatch.range(at: 2))
        let initial = String(firstName.prefix(1)).uppercased()
        let last4 = ns.substring(with: longMatch.range(at: 3))
        return "\(last), \(initial)\(last4)"
    }

    private func labelFromPatientId(_ value: String?) -> String? {
        guard let canonical = canonicalPatientId(value) else { return nil }
        guard let re = try? NSRegularExpression(pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#) else {
            return nil
        }
        let ns = canonical as NSString
        guard let match = re.firstMatch(in: canonical, options: [], range: NSRange(location: 0, length: ns.length)) else {
            return nil
        }
        let last = ns.substring(with: match.range(at: 1)).uppercased()
        let initial = ns.substring(with: match.range(at: 2)).uppercased()
        let last4 = ns.substring(with: match.range(at: 3))
        return "\(last) \(initial) \(last4)"
    }

    private func showSaveToast(_ message: String) {
        saveToastWorkItem?.cancel()
        withAnimation {
            saveToast = message
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        let work = DispatchWorkItem {
            withAnimation {
                saveToast = nil
            }
        }
        saveToastWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: work)
    }

    @discardableResult
    private func persistContext(_ message: String) -> Bool {
        do {
            try modelContext.save()
            return true
        } catch {
            UINotificationFeedbackGenerator().notificationOccurred(.error)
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
