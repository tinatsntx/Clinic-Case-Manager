import PhotosUI
import SwiftData
import SwiftUI
import UIKit

struct CDLCasesView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]

    @State private var search: String = ""
    @State private var showOnlyOpen: Bool = false
    @State private var filterOverdue: Bool = false
    @State private var showAddSheet: Bool = false
    @State private var showImportSheet: Bool = false
    @State private var showReceiveSheet: Bool = false

    private var filtered: [CDLCaseLog] {
        rows.filter { row in
            let textOk: Bool = {
                guard !search.isEmpty else { return true }
                let haystack = [
                    row.patientId,
                    row.label ?? "",
                    row.provider,
                    row.caseType,
                    row.product ?? "",
                    row.notes ?? "",
                    row.docCaseId ?? ""
                ].joined(separator: " ").lowercased()
                return haystack.contains(search.lowercased())
            }()
            let openOk = showOnlyOpen ? (row.status.lowercased() != "completed") : true
            let overdueOk = filterOverdue ? row.isOverdueAtCDL : true
            return textOk && openOk && overdueOk
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Toggle("Open only", isOn: $showOnlyOpen)
                    Toggle("at-CDL older than 7 days", isOn: $filterOverdue)
                    TextField("Search cases...", text: $search)
                }

                ForEach(filtered) { row in
                    NavigationLink {
                        CDLCaseDetailView(row: row)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(row.label ?? row.patientId).bold()
                                if row.needsReview {
                                    Text("Needs review")
                                        .font(.caption2)
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(Color.orange.opacity(0.2))
                                        .clipShape(Capsule())
                                }
                                Spacer()
                                Text(row.status).font(.caption).foregroundStyle(.secondary)
                            }

                            HStack(spacing: 12) {
                                if let product = row.product, !product.isEmpty {
                                    Text(product).font(.caption)
                                } else {
                                    Text(row.caseType).font(.caption)
                                }
                                if let tooth = row.tooth, !tooth.isEmpty {
                                    Text("Tooth: \(tooth)").font(.caption).foregroundStyle(.secondary)
                                }
                                if let due = row.requestedReturnDate {
                                    Text("Return: \(due, style: .date)").font(.caption).foregroundStyle(.secondary)
                                }
                            }

                            if row.isOverdueAtCDL {
                                Text("Overdue at CDL").font(.caption2).foregroundStyle(.red)
                            }
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button(role: .destructive) {
                            delete(row)
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
                .onDelete(perform: delete)
            }
            .navigationTitle("CDL Cases")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    EditButton()
                }
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Button { showImportSheet = true } label: { Image(systemName: "doc.text.viewfinder") }
                    Button { showReceiveSheet = true } label: { Image(systemName: "tray.and.arrow.down") }
                    Button { showAddSheet = true } label: { Image(systemName: "plus") }
                }
            }
            .onAppear {
                _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
            }
            .sheet(isPresented: $showAddSheet) {
                AddCDLCaseSheet().presentationDetents([.medium, .large])
            }
            .sheet(isPresented: $showImportSheet) {
                ImportPaperworkSheet()
            }
            .sheet(isPresented: $showReceiveSheet) {
                ReceiveCDLCaseSheet()
            }
        }
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(filtered[index])
        }
        try? modelContext.save()
    }

    private func delete(_ row: CDLCaseLog) {
        modelContext.delete(row)
        try? modelContext.save()
    }
}

struct AddCDLCaseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @State private var direction: String = "Incoming"
    @State private var status: String = "at-CDL"
    @State private var provider: String = "Dr BV"
    @State private var lastName: String = ""
    @State private var firstName: String = ""
    @State private var last4: String = ""
    @State private var caseType: String = "C/C"
    @State private var product: String = ""
    @State private var priority: String = "routine"
    @State private var digital: Bool = true
    @State private var deliveryMode: String = "digital"
    @State private var requestedReturn: Date = Calendar.current.date(byAdding: .day, value: 7, to: .now)!
    @State private var sentToCDL: Date = .now

    private var patientId: String { "\(lastName.uppercased()), \(firstName.prefix(1).uppercased())\(last4)" }
    private var label: String { LabelBuilder.panLabel(lastName: lastName, firstName: firstName, last4: last4) }

    var body: some View {
        NavigationStack {
            Form {
                Section("Basics") {
                    Picker("Direction", selection: $direction) {
                        Text("Incoming").tag("Incoming")
                        Text("Outgoing").tag("Outgoing")
                    }
                    TextField("Status", text: $status)
                    TextField("Provider", text: $provider)
                    HStack {
                        TextField("Last name", text: $lastName).textInputAutocapitalization(.words)
                        TextField("First name", text: $firstName).textInputAutocapitalization(.words)
                        TextField("DoD last-4", text: $last4).keyboardType(.numberPad)
                    }
                    Text("Pan label: \(label)").font(.caption).foregroundStyle(.secondary)
                }

                Section("Case") {
                    TextField("Case type", text: $caseType)
                    TextField("Product (optional)", text: $product)
                    Picker("Priority", selection: $priority) {
                        Text("routine").tag("routine")
                        Text("rush").tag("rush")
                    }
                    Toggle("Digital case", isOn: $digital)
                    TextField("Delivery mode", text: $deliveryMode)
                    DatePicker("Requested return", selection: $requestedReturn, displayedComponents: .date)
                    DatePicker("Sent to CDL", selection: $sentToCDL, displayedComponents: .date)
                }
            }
            .navigationTitle("New CDL Case")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let row = CDLCaseLog(
                            direction: direction,
                            status: status,
                            provider: provider,
                            patientId: patientId,
                            caseType: caseType,
                            priority: priority,
                            sentToCdlAt: sentToCDL,
                            notes: nil,
                            label: label,
                            digitalCase: digital,
                            deliveryMode: deliveryMode,
                            product: product.isEmpty ? nil : product,
                            requestedReturnDate: requestedReturn
                        )
                        modelContext.insert(row)
                        _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
                        try? modelContext.save()
                        SheetsService.shared.autoPostIfEnabled(row: row)
                        dismiss()
                    }
                    .disabled(lastName.isEmpty || firstName.isEmpty || last4.count != 4)
                }
            }
        }
    }
}

struct ImportPaperworkSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var existingRows: [CDLCaseLog]

    @State private var picked: PhotosPickerItem?
    @State private var uiImage: UIImage?
    @State private var parsing: Bool = false
    @State private var parseResult: CDLParseResult?
    @State private var ocrText: String = ""
    @State private var recordDirection: String = "Outgoing"
    @State private var showCamera: Bool = false
    @State private var cameraAlertMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Photo") {
                    Button {
                        presentCamera()
                    } label: {
                        Label("Take photo", systemImage: "camera")
                    }
                    PhotosPicker(selection: $picked, matching: .images) {
                        Label("Choose photo", systemImage: "photo.on.rectangle")
                    }
                    if let img = uiImage {
                        Image(uiImage: img)
                            .resizable()
                            .scaledToFit()
                            .frame(maxHeight: 220)
                    }
                }

                if let res = parseResult {
                    Section("Parsed") {
                        Text("Label: \(res.label ?? "-")")
                        Text("Patient ID: \(res.patientId ?? "-")")
                        Text("Case #: \(res.docCaseId ?? "-")")
                        Text("Doctor: \(res.doctor ?? "-")")
                        Text("Product: \(res.product ?? "-")")
                        Text("Case type: \(res.caseType ?? "-")")
                        Text("Tooth: \(res.tooth?.joined(separator: ", ") ?? "-")")
                        Text("Shade: \(res.shade ?? "-")")
                        Text("Return: \(res.requestedReturnDate?.formatted(date: .abbreviated, time: .omitted) ?? "-")")
                        Toggle("Digital", isOn: .constant(res.digitalCase ?? false)).disabled(true)
                        Picker("Record as", selection: $recordDirection) {
                            Text("Outgoing (sent to CDL)").tag("Outgoing")
                            Text("Incoming (received from CDL)").tag("Incoming")
                        }
                        if let warning = res.warning {
                            Text(warning).foregroundStyle(.orange).font(.caption)
                        }
                    }

                    Section("OCR text preview") {
                        TextEditor(text: .constant(ocrText.isEmpty ? (res.ocrTextRaw ?? "") : ocrText))
                            .font(.caption.monospaced())
                            .frame(minHeight: 140)
                    }

                    Button("Save case") {
                        saveParsedCase(result: res)
                    }
                }
            }
            .navigationTitle("Import Paperwork")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(parsing ? "Parsing..." : "Parse") {
                        Task { await parse() }
                    }
                    .disabled(uiImage == nil || parsing)
                }
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .onChange(of: picked) { _ in
                Task { await loadImage() }
            }
            .sheet(isPresented: $showCamera) {
                CameraImagePicker { image in
                    showCamera = false
                    uiImage = image
                    parseResult = nil
                    ocrText = ""
                    Task { await parse() }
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
        }
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private func saveParsedCase(result: CDLParseResult) {
        let isOutgoing = recordDirection == "Outgoing"
        let rawText = ocrText.isEmpty ? (result.ocrTextRaw ?? "") : ocrText

        var noteChunks: [String] = []
        func appendNote(_ value: String?) {
            let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            if !noteChunks.contains(trimmed) { noteChunks.append(trimmed) }
        }

        appendNote(result.rxInstructionsRaw)
        appendNote(result.chartingNotesRaw)
        appendNote(rawText)

        let incomingCaseID = normalizedCaseKey(result.docCaseId)
        if !isOutgoing, let incomingCaseID, let existing = existingRows.first(where: {
            normalizedCaseKey($0.docCaseId) == incomingCaseID
        }) {
            existing.direction = "Incoming"
            existing.status = "Received from CDL"
            existing.receivedFromCdlAt = .now
            existing.updatedAt = .now
            existing.provider = result.doctor ?? existing.provider
            existing.patientId = result.patientId ?? existing.patientId
            existing.caseType = result.caseType ?? existing.caseType
            existing.label = result.label ?? existing.label
            existing.digitalCase = result.digitalCase ?? existing.digitalCase
            existing.docCaseId = result.docCaseId ?? existing.docCaseId
            existing.product = result.product ?? existing.product
            existing.tooth = result.tooth?.joined(separator: ",") ?? existing.tooth
            existing.shade = result.shade ?? existing.shade
            existing.requestedReturnDate = result.requestedReturnDate ?? existing.requestedReturnDate
            existing.rxInstructionsRaw = result.rxInstructionsRaw ?? existing.rxInstructionsRaw
            existing.chartingNotesRaw = result.chartingNotesRaw ?? existing.chartingNotesRaw
            existing.needsReview = result.needsReview ?? existing.needsReview

            if !noteChunks.isEmpty {
                let newNotes = noteChunks.joined(separator: "\n\n")
                if let prior = existing.notes, !prior.isEmpty {
                    existing.notes = "\(prior)\n\n\(newNotes)"
                } else {
                    existing.notes = newNotes
                }
            }

            if let img = uiImage, let filename = ImageStorageService.shared.save(image: img, for: existing.id) {
                var attachments = existing.attachments ?? []
                attachments.append(filename)
                existing.attachments = attachments
            }

            _ = PatientCaseLinker.ensurePatientExists(for: existing, in: modelContext)
            try? modelContext.save()
            SheetsService.shared.autoPostIfEnabled(row: existing)
            dismiss()
            return
        }

        let row = CDLCaseLog(
            direction: isOutgoing ? "Outgoing" : "Incoming",
            status: isOutgoing ? "at-CDL" : "Received from CDL",
            provider: result.doctor ?? "Dr",
            patientId: result.patientId ?? (result.label ?? "UNKNOWN"),
            caseType: result.caseType ?? "Case",
            priority: "routine",
            sentToCdlAt: isOutgoing ? .now : nil,
            receivedFromCdlAt: isOutgoing ? nil : .now,
            notes: noteChunks.isEmpty ? nil : noteChunks.joined(separator: "\n\n"),
            label: result.label,
            digitalCase: result.digitalCase,
            docCaseId: result.docCaseId,
            product: result.product,
            tooth: result.tooth?.joined(separator: ","),
            shade: result.shade,
            requestedReturnDate: result.requestedReturnDate,
            rxInstructionsRaw: result.rxInstructionsRaw ?? (rawText.isEmpty ? nil : rawText),
            chartingNotesRaw: result.chartingNotesRaw,
            needsReview: result.needsReview ?? false
        )

        if let img = uiImage, let filename = ImageStorageService.shared.save(image: img, for: row.id) {
            row.attachments = [filename]
        }

        modelContext.insert(row)
        _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
        try? modelContext.save()
        SheetsService.shared.autoPostIfEnabled(row: row)
        dismiss()
    }

    private func loadImage() async {
        guard let picked else { return }
        if let data = try? await picked.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            uiImage = image
            parseResult = nil
            ocrText = ""
            await parse()
        }
    }

    private func parse() async {
        guard let image = uiImage else { return }
        parsing = true
        defer { parsing = false }
        do {
            let text = try await OcrParser.recognizeText(in: image)
            ocrText = text
            parseResult = CDLFreeTextParser.parse(text: text)
        } catch {
            parseResult = CDLParseResult(warning: "OCR failed: \(error.localizedDescription)")
        }
    }
}

struct ReceiveCDLCaseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]

    @State private var caseNumber: String = ""
    @State private var receivedAt: Date = .now
    @State private var note: String = ""

    private var matches: [CDLCaseLog] {
        let key = normalizedCaseKey(caseNumber)
        let candidates = rows.filter { row in
            guard let caseID = normalizedCaseKey(row.docCaseId), !caseID.isEmpty else { return false }
            guard let key, !key.isEmpty else { return false }
            return caseID.contains(key)
        }
        if candidates.isEmpty, let key, !key.isEmpty {
            return rows.filter { row in
                let haystack = [row.patientId, row.label ?? "", row.docCaseId ?? ""].joined(separator: " ").uppercased()
                return haystack.contains(key)
            }
        }
        return candidates
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Lookup") {
                    TextField("Case # (e.g. CN870254-1)", text: $caseNumber)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                    DatePicker("Received at", selection: $receivedAt, displayedComponents: [.date, .hourAndMinute])
                    TextField("Optional note", text: $note, axis: .vertical)
                }

                Section("Matches") {
                    if caseNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("Enter a case number to find and mark received.")
                            .foregroundStyle(.secondary)
                    } else if matches.isEmpty {
                        Text("No matching case found.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(matches) { row in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(row.docCaseId ?? row.label ?? row.patientId).bold()
                                Text(row.patientId).font(.caption).foregroundStyle(.secondary)
                                Text("Current status: \(row.status)").font(.caption).foregroundStyle(.secondary)
                                Button("Mark as received from CDL") {
                                    markReceived(row: row)
                                }
                                .buttonStyle(.borderedProminent)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .navigationTitle("Receive CDL Case")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }

    private func markReceived(row: CDLCaseLog) {
        row.direction = "Incoming"
        row.status = "Received from CDL"
        row.receivedFromCdlAt = receivedAt
        row.updatedAt = .now
        if let requested = row.requestedReturnDate, receivedAt > requested {
            row.needsReview = true
        }
        let trimmedNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedNote.isEmpty {
            if let current = row.notes, !current.isEmpty {
                row.notes = "\(current)\n\n[Received update] \(trimmedNote)"
            } else {
                row.notes = "[Received update] \(trimmedNote)"
            }
        }
        _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
        try? modelContext.save()
        SheetsService.shared.autoPostIfEnabled(row: row)
        dismiss()
    }
}

private func normalizedCaseKey(_ value: String?) -> String? {
    guard let value else { return nil }
    let cleaned = value
        .uppercased()
        .replacingOccurrences(of: " ", with: "")
        .replacingOccurrences(of: "-", with: "")
        .trimmingCharacters(in: .whitespacesAndNewlines)
    return cleaned.isEmpty ? nil : cleaned
}

struct CameraImagePicker: UIViewControllerRepresentable {
    var onImagePicked: (UIImage) -> Void
    var onCancel: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onImagePicked: onImagePicked, onCancel: onCancel)
    }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        picker.delegate = context.coordinator
        picker.allowsEditing = false
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let onImagePicked: (UIImage) -> Void
        private let onCancel: () -> Void

        init(onImagePicked: @escaping (UIImage) -> Void, onCancel: @escaping () -> Void) {
            self.onImagePicked = onImagePicked
            self.onCancel = onCancel
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage {
                onImagePicked(image)
            } else {
                onCancel()
            }
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            onCancel()
        }
    }
}
