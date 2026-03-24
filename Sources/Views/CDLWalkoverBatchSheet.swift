import PhotosUI
import SwiftData
import SwiftUI
import UIKit

struct CDLWalkoverBatchSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    let candidateRows: [CDLCaseLog]
    var onSaved: (_ batchCode: String, _ caseCount: Int) -> Void = { _, _ in }

    @State private var search: String = ""
    @State private var selectedCaseIDs: Set<UUID> = []
    @State private var batchCode: String = CDLWalkoverBatchService.makeBatchCode(for: .now)
    @State private var handedTo: String = ""
    @State private var handoffAt: Date = .now
    @State private var boxCount: Int = 1
    @State private var note: String = ""
    @State private var pickedProofPhoto: PhotosPickerItem?
    @State private var proofImage: UIImage?
    @State private var showCamera: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var saveAlertMessage: String?

    private var filteredRows: [CDLCaseLog] {
        let trimmedSearch = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return candidateRows
            .filter { row in
                guard !trimmedSearch.isEmpty else { return true }
                let haystack = [
                    row.docCaseId ?? "",
                    row.patientId,
                    row.provider,
                    row.caseType,
                    row.product ?? "",
                    row.handoffBatchCode ?? "",
                    row.handoffDeliveredTo ?? ""
                ]
                .joined(separator: " ")
                .lowercased()
                return haystack.contains(trimmedSearch)
            }
            .sorted { lhs, rhs in
                let left = lhs.docCaseId ?? lhs.patientId
                let right = rhs.docCaseId ?? rhs.patientId
                let compare = left.localizedCaseInsensitiveCompare(right)
                if compare != .orderedSame {
                    return compare == .orderedAscending
                }
                return lhs.date > rhs.date
            }
    }

    private var selectedRows: [CDLCaseLog] {
        candidateRows.filter { selectedCaseIDs.contains($0.id) }
    }

    private var canSave: Bool {
        !selectedRows.isEmpty
            && !handedTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && proofImage != nil
    }

    var body: some View {
        NavigationStack {
            Form {
                if candidateRows.isEmpty {
                    Section {
                        ContentUnavailableView(
                            "No open outgoing cases",
                            systemImage: "shippingbox",
                            description: Text("Create or import outgoing cases before recording a walkover batch.")
                        )
                    }
                } else {
                    batchSection
                    proofSection
                    casesSection
                }
            }
            .navigationTitle("Walkover Batch")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        saveBatch()
                    }
                    .disabled(!canSave)
                }
            }
        }
        .sheet(isPresented: $showCamera) {
            CameraImagePicker { image in
                showCamera = false
                proofImage = image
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
        .alert("Walkover batch", isPresented: Binding(
            get: { saveAlertMessage != nil },
            set: { if !$0 { saveAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(saveAlertMessage ?? "")
        }
        .onChange(of: pickedProofPhoto) { _, _ in
            Task { await loadProofPhoto() }
        }
        .onAppear {
            batchCode = CDLWalkoverBatchService.makeBatchCode(for: handoffAt)
        }
        .onChange(of: handoffAt) { _, newValue in
            batchCode = CDLWalkoverBatchService.makeBatchCode(for: newValue)
        }
    }

    @ViewBuilder
    private var batchSection: some View {
        Section("Batch") {
            LabeledContent("Batch ID", value: batchCode)
            DatePicker("Delivered at", selection: $handoffAt, displayedComponents: [.date, .hourAndMinute])
            TextField("Accepted by / initials", text: $handedTo)
            Stepper(value: $boxCount, in: 1...20) {
                Text("Boxes: \(boxCount)")
            }
            TextField("Optional note", text: $note, axis: .vertical)
            Text(CDLWalkoverBatchService.boxLabelPreview(batchCode: batchCode, boxCount: boxCount))
                .font(.caption.monospaced())
                .foregroundStyle(.secondary)
            Text("Selected cases: \(selectedRows.count)")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var proofSection: some View {
        Section("Proof photo") {
            Button {
                presentCamera()
            } label: {
                Label(proofImage == nil ? "Take proof photo" : "Retake proof photo", systemImage: "camera")
            }
            PhotosPicker(selection: $pickedProofPhoto, matching: .images) {
                Label(proofImage == nil ? "Choose proof photo" : "Replace proof photo", systemImage: "photo.on.rectangle")
            }
            if let proofImage {
                Image(uiImage: proofImage)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 180)
            } else {
                Text("Take one photo showing the labeled batch and the CDL handoff point or acknowledgment.")
                    .font(.caption2)
                    .foregroundStyle(.orange)
            }
        }
    }

    @ViewBuilder
    private var casesSection: some View {
        Section("Cases") {
            TextField("Search outgoing cases", text: $search)
            HStack {
                Button("Select all shown") {
                    selectedCaseIDs.formUnion(filteredRows.map(\.id))
                }
                .disabled(filteredRows.isEmpty)

                Spacer()

                Button("Clear") {
                    selectedCaseIDs.removeAll()
                }
                .disabled(selectedCaseIDs.isEmpty)
            }
            .font(.caption.weight(.semibold))

            if filteredRows.isEmpty {
                Text("No matching outgoing cases.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(filteredRows) { row in
                    Button {
                        toggleSelection(for: row)
                    } label: {
                        HStack(alignment: .top, spacing: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(row.docCaseId ?? row.patientId)
                                    .font(.headline)
                                    .foregroundStyle(.primary)
                                Text(row.patientId)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Text("\(row.provider) | \(row.product?.isEmpty == false ? (row.product ?? "") : row.caseType)")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                if let existingBatch = row.handoffBatchCode, !existingBatch.isEmpty {
                                    Text("Last walkover batch: \(existingBatch)")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Image(systemName: selectedCaseIDs.contains(row.id) ? "checkmark.circle.fill" : "circle")
                                .font(.title3)
                                .foregroundStyle(selectedCaseIDs.contains(row.id) ? .green : .secondary)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func toggleSelection(for row: CDLCaseLog) {
        if selectedCaseIDs.contains(row.id) {
            selectedCaseIDs.remove(row.id)
        } else {
            selectedCaseIDs.insert(row.id)
        }
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private func loadProofPhoto() async {
        guard let pickedProofPhoto else { return }
        if let data = try? await pickedProofPhoto.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            proofImage = image
        }
    }

    private func saveBatch() {
        do {
            try CDLWalkoverBatchService.applyBatch(
                batchCode: batchCode,
                to: selectedRows,
                handedTo: handedTo,
                handoffAt: handoffAt,
                boxCount: boxCount,
                note: note,
                proofImage: proofImage,
                in: modelContext
            )
            onSaved(batchCode, selectedRows.count)
            dismiss()
        } catch {
            saveAlertMessage = error.localizedDescription
        }
    }
}
