import SwiftData
import SwiftUI
import UIKit

struct WebImportSessionUploadView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @AppStorage(WebImportSessionUploadService.backendURLDefaultsKey) private var backendURL = WebImportSessionUploadService.defaultBackendURLString

    @State private var sessionID = ""
    @State private var uploadCode = ""
    @State private var previewSummary: WebImportSessionUploadSummary?
    @State private var commitSummary: WebImportSessionUploadSummary?
    @State private var statusMessage: String?
    @State private var statusIsError = false
    @State private var isPreviewing = false
    @State private var isCommitting = false

    private let uploadService: WebImportSessionUploadService

    init(uploadService: WebImportSessionUploadService = WebImportSessionUploadService()) {
        self.uploadService = uploadService
    }

    private var isBusy: Bool {
        isPreviewing || isCommitting
    }

    private var backendURLInput: Binding<String> {
        Binding(
            get: { backendURL },
            set: { newValue in
                backendURL = newValue
                invalidatePreview()
            }
        )
    }

    private var sessionIDInput: Binding<String> {
        Binding(
            get: { sessionID },
            set: { newValue in
                sessionID = newValue
                invalidatePreview()
            }
        )
    }

    private var uploadCodeInput: Binding<String> {
        Binding(
            get: { uploadCode },
            set: { newValue in
                uploadCode = newValue
                invalidatePreview()
            }
        )
    }

    var body: some View {
        Form {
            Section("One-time backup upload") {
                TextField("Backend API URL", text: backendURLInput)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .disabled(isBusy)
                TextField("Session ID", text: sessionIDInput)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .disabled(isBusy)
                SecureField("One-time upload code", text: uploadCodeInput)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .disabled(isBusy)

                Text("This does not delete or change your iPhone data. It uploads a metadata-only CDL case export to the web backend once. Use only during an approved import window.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Section("Actions") {
                Button("Paste Session Details") {
                    pasteSessionDetails()
                }
                .disabled(isBusy)

                Button(isPreviewing ? "Previewing..." : "Preview Upload") {
                    Task { await previewUpload() }
                }
                .disabled(isBusy)

                Button(isCommitting ? "Committing..." : "Commit Upload") {
                    Task { await commitUpload() }
                }
                .disabled(isBusy || previewSummary == nil)

                Button("Clear Session") {
                    clearSession()
                }
                .disabled(isBusy)
            }

            if let statusMessage {
                Section("Status") {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(statusIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }

            if let previewSummary {
                WebImportSummaryCard(
                    title: "Preview Ready",
                    footer: "No changes have been made yet.",
                    summary: previewSummary
                )
            }

            if let commitSummary {
                WebImportSummaryCard(
                    title: "Upload Complete",
                    footer: "You can now open the web app to view imported cases.",
                    summary: commitSummary
                )
            }

            Section("Safety") {
                Text("Do not use this with real clinic data unless the PHI production gate has passed and the import window is approved.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
                Text("This is a manual one-time upload. It does not enable background sync, polling, or live iPhone sync.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                Text("For always-up-to-date two-way CDL case sync, use Settings -> Web Sync instead.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .clinicScreenSurface()
        .navigationTitle("One-Time Upload")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Done") {
                    dismiss()
                }
            }
        }
    }

    private func previewUpload() async {
        isPreviewing = true
        statusIsError = false
        statusMessage = "Creating a fresh backup and previewing upload..."
        commitSummary = nil
        defer { isPreviewing = false }

        do {
            let summary = try await uploadService.previewUpload(
                apiBaseURL: backendURL,
                sessionID: sessionID,
                uploadCode: uploadCode,
                context: modelContext
            )
            previewSummary = summary
            statusIsError = false
            statusMessage = "Preview ready. Review the counts before committing."
            AppHaptics.success()
        } catch {
            previewSummary = nil
            statusIsError = true
            statusMessage = message(for: error)
            AppHaptics.error()
        }
    }

    private func commitUpload() async {
        isCommitting = true
        statusIsError = false
        statusMessage = "Creating a fresh backup and committing upload..."
        defer { isCommitting = false }

        do {
            let summary = try await uploadService.commitUpload(
                apiBaseURL: backendURL,
                sessionID: sessionID,
                uploadCode: uploadCode,
                context: modelContext
            )
            commitSummary = summary
            uploadCode = ""
            statusIsError = false
            statusMessage = "Upload complete. The one-time code has been cleared from this screen."
            AppHaptics.success()
        } catch {
            statusIsError = true
            statusMessage = message(for: error)
            AppHaptics.error()
        }
    }

    private func clearSession() {
        sessionID = ""
        uploadCode = ""
        previewSummary = nil
        commitSummary = nil
        statusIsError = false
        statusMessage = "Session fields cleared."
    }

    private func pasteSessionDetails() {
        guard let pastedText = UIPasteboard.general.string,
              !pastedText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            statusIsError = true
            statusMessage = "The clipboard is empty. Copy iPhone setup details from the web app and try again."
            AppHaptics.error()
            return
        }

        guard let details = WebImportSessionSetupDetails.parse(pastedText) else {
            statusIsError = true
            statusMessage = "Could not find a backend URL, session ID, and one-time upload code in the clipboard."
            AppHaptics.error()
            return
        }

        backendURL = details.backendURL
        sessionID = details.sessionID
        uploadCode = details.uploadCode
        invalidatePreview()
        statusIsError = false
        statusMessage = "Session details filled. Preview the upload before committing."
        AppHaptics.success()
    }

    private func invalidatePreview() {
        guard !isBusy else { return }
        previewSummary = nil
        commitSummary = nil
    }

    private func message(for error: Error) -> String {
        if let uploadError = error as? WebImportSessionUploadError {
            return uploadError.userMessage
        }
        return "Upload failed: \(error.localizedDescription)"
    }
}

private struct WebImportSummaryCard: View {
    let title: String
    let footer: String
    let summary: WebImportSessionUploadSummary

    var body: some View {
        Section(title) {
            WebImportSummaryRow(label: "Records found", value: summary.recordsFound)
            WebImportSummaryRow(label: "New cases", value: summary.newCases)
            WebImportSummaryRow(label: "Updates", value: summary.updates)
            WebImportSummaryRow(label: "Unchanged", value: summary.unchanged)
            WebImportSummaryRow(label: "Conflicts", value: summary.conflicts)
            WebImportSummaryRow(label: "Skipped", value: summary.skipped)

            if !summary.warnings.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Warnings")
                        .font(.caption.weight(.semibold))
                    ForEach(summary.warnings, id: \.self) { warning in
                        Text(warning)
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusDueSoon)
                    }
                }
                .padding(.top, 6)
            }

            Text(footer)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }
}

private struct WebImportSummaryRow: View {
    let label: String
    let value: Int

    var body: some View {
        HStack {
            Text(label)
            Spacer()
            Text("\(value)")
                .font(.body.monospacedDigit())
                .foregroundStyle(.secondary)
        }
    }
}
