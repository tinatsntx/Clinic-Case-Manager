import SwiftUI

struct ImprovementSettingsView: View {
    @State private var status = ImprovementEventOutbox.shared.status()
    @State private var updateError: String?
    @State private var uploadMessage: String?
    @State private var uploadFailed = false
    @State private var isUploading = false

    var body: some View {
        Form {
            Section("Collection") {
                Toggle("Help improve import workflow", isOn: collectionBinding)
                    .disabled(isUploading)
                Text("Only fixed operational categories are queued on this device. Names, patient identifiers, images, OCR, notes, raw values, and AI responses are excluded.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                if let updateError {
                    Text(updateError)
                        .font(.footnote)
                        .foregroundStyle(ClinicVAColor.statusLate)
                }
            }

            Section("Local queue") {
                LabeledContent("Collection", value: status.collectionEnabled ? "On" : "Off")
                LabeledContent("Queued events", value: "\(status.queuedEventCount)")
                LabeledContent("Queue storage", value: ByteCountFormatter.string(fromByteCount: Int64(status.queuedByteCount), countStyle: .file))
                LabeledContent("Reserved batch", value: "\(status.activeBatchEventCount)")
                LabeledContent("Upload", value: status.uploadStatus)
                Button {
                    uploadNow()
                } label: {
                    Label(isUploading ? "Uploading" : "Upload now", systemImage: "arrow.up.circle")
                }
                .disabled(isUploading || !status.collectionEnabled || status.queuedEventCount == 0)

                if let uploadMessage {
                    Text(uploadMessage)
                        .font(.footnote)
                        .foregroundStyle(uploadFailed ? ClinicVAColor.statusLate : .secondary)
                }
            }

            Section("Configuration") {
                LabeledContent("Configuration", value: status.configurationVersion)
                LabeledContent("App version", value: status.appVersion)
                LabeledContent("Build", value: status.buildVersion)
                LabeledContent("Parser", value: status.parserVersion)
                LabeledContent("Model", value: status.modelLabel)
                LabeledContent("Rollback", value: status.rollbackStatus)
                LabeledContent("Dropped after bounds", value: "\(status.droppedEventCount)")
                LabeledContent("Recovered local files", value: "\(status.recoveredCorruptionCount)")
            }
        }
        .navigationTitle("Improvement")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear(perform: refresh)
    }

    private var collectionBinding: Binding<Bool> {
        Binding(
            get: { status.collectionEnabled },
            set: { enabled in
                do {
                    try ImprovementEventOutbox.shared.setCollectionEnabled(enabled)
                    updateError = nil
                    refresh()
                } catch {
                    updateError = "Could not update local collection settings."
                    refresh()
                }
            }
        )
    }

    private func refresh() {
        status = ImprovementEventOutbox.shared.status()
    }

    private func uploadNow() {
        guard !isUploading else { return }
        isUploading = true
        uploadMessage = "Verifying account scope before upload."
        uploadFailed = false
        Task { @MainActor in
            let outcome = await ImprovementEventUploadService.live().uploadNow()
            uploadMessage = outcome.message
            uploadFailed = outcome.isFailure
            isUploading = false
            refresh()
        }
    }
}
