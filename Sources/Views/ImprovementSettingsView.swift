import SwiftUI

struct ImprovementSettingsView: View {
    @State private var status = ImprovementEventOutbox.shared.status()
    @State private var updateError: String?
    @State private var pendingOptOutCount: Int?
    @ObservedObject private var runner = ImprovementUploadRunner.shared

    var body: some View {
        Form {
            Section("Collection") {
                Toggle("Help improve import workflow", isOn: collectionBinding)
                    .disabled(runner.isUploading)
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
                LabeledContent("Upload", value: runner.lastRun?.statusLabel ?? status.uploadStatus)
                Button {
                    runner.start()
                } label: {
                    Label(runner.isUploading ? "Uploading" : "Upload now", systemImage: "arrow.up.circle")
                }
                .disabled(runner.isUploading || !status.collectionEnabled || status.queuedEventCount == 0)

                if runner.isUploading {
                    Text(progressMessage)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    Button("Stop upload", role: .cancel) {
                        runner.cancel()
                    }
                } else if let outcome = runner.lastOutcome {
                    Text(outcome.message)
                        .font(.footnote)
                        .foregroundStyle(outcome.isFailure ? ClinicVAColor.statusLate : .secondary)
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
        .onChange(of: runner.progress) { refresh() }
        .onChange(of: runner.isUploading) { refresh() }
        .confirmationDialog(
            "Turn off collection?",
            isPresented: optOutDialogBinding,
            titleVisibility: .visible,
            presenting: pendingOptOutCount
        ) { count in
            Button("Turn off and delete \(Self.eventCountText(count))", role: .destructive) {
                confirmOptOut(count)
            }
            Button("Keep collecting", role: .cancel) {
                pendingOptOutCount = nil
            }
        } message: { count in
            Text("\(Self.eventCountText(count)) on this device will be permanently deleted and will not be uploaded. Choose Keep collecting to leave collection on and keep the queue.")
        }
    }

    private var collectionBinding: Binding<Bool> {
        Binding(
            get: { status.collectionEnabled },
            set: { enabled in
                if enabled {
                    applyCollectionChange { try ImprovementEventOutbox.shared.setCollectionEnabled(true) }
                    return
                }
                let queuedEventCount = ImprovementEventOutbox.shared.status().queuedEventCount
                if queuedEventCount == 0 {
                    applyCollectionChange { try ImprovementEventOutbox.shared.setCollectionEnabled(false) }
                } else {
                    // Toggle stays on (getter reads status) until the user confirms deletion.
                    pendingOptOutCount = queuedEventCount
                }
            }
        )
    }

    private var optOutDialogBinding: Binding<Bool> {
        Binding(
            get: { pendingOptOutCount != nil },
            set: { isPresented in
                if !isPresented { pendingOptOutCount = nil }
            }
        )
    }

    private var progressMessage: String {
        guard let progress = runner.progress else {
            return "Verifying account scope before upload."
        }
        let batches = progress.batchesCompleted == 1 ? "1 batch" : "\(progress.batchesCompleted) batches"
        return "Server confirmed \(progress.eventsUploaded) events in \(batches); \(progress.remainingEventCount) remaining on this device."
    }

    private func confirmOptOut(_ count: Int) {
        pendingOptOutCount = nil
        applyCollectionChange {
            try ImprovementEventOutbox.shared.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: count)
        }
    }

    private func applyCollectionChange(_ change: () throws -> Void) {
        do {
            try change()
            updateError = nil
        } catch let ImprovementOutboxError.queuedEventDeletionNotConfirmed(queuedEventCount) {
            // The queue changed since the dialog was shown; nothing was deleted. Ask again with the current count.
            updateError = nil
            DispatchQueue.main.async {
                pendingOptOutCount = queuedEventCount > 0 ? queuedEventCount : nil
            }
        } catch {
            updateError = "Could not update local collection settings. Collection is unchanged."
        }
        refresh()
    }

    private func refresh() {
        status = ImprovementEventOutbox.shared.status()
    }

    private static func eventCountText(_ count: Int) -> String {
        count == 1 ? "1 queued event" : "\(count) queued events"
    }
}
