import SwiftUI
import SwiftData
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(\.modelContext) private var modelContext
    @StateObject private var sheets = SheetsService.shared
    @StateObject private var aiProxy = AIProxyClient.shared
    @State private var actorName: String = CDLCaseAuditService.actorName
    @State private var latestBackupURL: URL?
    @State private var isCreatingBackup: Bool = false
    @State private var showRestorePicker: Bool = false
    @State private var selectedRestoreURL: URL?
    @State private var showRestoreConfirm: Bool = false
    @State private var backupMessage: String?
    @State private var backupMessageIsError: Bool = false
    @State private var aiConnectionMessage: String?
    @State private var aiConnectionIsError: Bool = false
    @State private var aiConnectionTesting: Bool = false

    private var appVersionLine: String {
        let shortVersion = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "unknown"
        let buildNumber = (Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String) ?? "unknown"
        return "App version: \(shortVersion) (\(buildNumber))"
    }

    private var webhookValidationMessage: String? {
        let trimmed = sheets.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              ["http", "https"].contains(scheme),
              let host = url.host,
              !host.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return "Enter a valid webhook URL using http or https."
        }
        return nil
    }

    private var aiValidationMessage: String? {
        aiProxy.endpointValidationMessage()
    }

    var body: some View {
        Form {
            Section("Google Sheets Webhook") {
                TextField("Apps Script Web App URL", text: $sheets.endpointURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                Toggle("Auto-post to Sheets on save", isOn: $sheets.autoPost)
                Button("Save") { sheets.saveSettings() }
                if let webhookValidationMessage {
                    Text(webhookValidationMessage)
                        .font(.caption2)
                        .foregroundStyle(.orange)
                } else if sheets.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Text("Leave blank to disable webhook posting.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            Section("AI Import Fallback") {
                TextField("AI Proxy URL or Endpoint", text: $aiProxy.endpointURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                Toggle("Enable AI fallback for Import Paperwork", isOn: $aiProxy.fallbackEnabled)
                Button("Save") { aiProxy.saveSettings() }
                Button(aiConnectionTesting ? "Testing..." : "Test AI Connection") {
                    Task { await testAIConnection() }
                }
                .disabled(aiConnectionTesting)

                if let aiValidationMessage {
                    Text(aiValidationMessage)
                        .font(.caption2)
                        .foregroundStyle(.orange)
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

                if let aiConnectionMessage {
                    Text(aiConnectionMessage)
                        .font(.caption2)
                        .foregroundStyle(aiConnectionIsError ? .orange : .green)
                }
            }

            Section("Audit") {
                TextField("Your name/initials", text: $actorName)
                    .onChange(of: actorName) { _, newValue in
                        CDLCaseAuditService.setActorName(newValue)
                    }
                Text("Used for case change history entries.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            Section("Data backup") {
                Button(isCreatingBackup ? "Creating backup..." : "Create backup file") {
                    createBackup()
                }
                .disabled(isCreatingBackup)

                if let latestBackupURL {
                    ShareLink(item: latestBackupURL) {
                        Label("Share latest backup", systemImage: "square.and.arrow.up")
                    }
                    Text(latestBackupURL.lastPathComponent)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Button("Restore from backup file") {
                    showRestorePicker = true
                }
                .foregroundStyle(.orange)

                Text("Restore replaces all local data and case photos on this device.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                if let backupMessage {
                    Text(backupMessage)
                        .font(.caption)
                        .foregroundStyle(backupMessageIsError ? .red : .green)
                }
            }

            Section("About") {
                Text(appVersionLine).font(.footnote)
                Text("Pan label format: LASTNAME FIRST_INITIAL LAST4").font(.footnote)
                Text("Overdue rule: at-CDL > 7 workdays since 'Sent to CDL' (weekends + U.S. federal holidays excluded).").font(.footnote)
                Text("Privacy default: imported RX photos/raw OCR are not retained; operational case photos are retained.")
                    .font(.footnote)
            }
        }
        .navigationTitle("Settings")
        .onAppear {
            actorName = CDLCaseAuditService.actorName
        }
        .fileImporter(
            isPresented: $showRestorePicker,
            allowedContentTypes: [.json],
            allowsMultipleSelection: false
        ) { result in
            switch result {
            case let .success(urls):
                selectedRestoreURL = urls.first
                showRestoreConfirm = selectedRestoreURL != nil
            case let .failure(error):
                backupMessageIsError = true
                backupMessage = "Backup import failed: \(error.localizedDescription)"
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
    }

    private func createBackup() {
        isCreatingBackup = true
        defer { isCreatingBackup = false }
        do {
            let url = try AppBackupService.exportBackup(in: modelContext)
            latestBackupURL = url
            backupMessageIsError = false
            backupMessage = "Backup ready. Share and save this file in iCloud/Files."
        } catch {
            backupMessageIsError = true
            backupMessage = "Backup failed: \(error.localizedDescription)"
        }
    }

    private func restoreBackup() {
        guard let selectedRestoreURL else { return }
        let accessed = selectedRestoreURL.startAccessingSecurityScopedResource()
        defer {
            if accessed {
                selectedRestoreURL.stopAccessingSecurityScopedResource()
            }
            self.selectedRestoreURL = nil
        }

        do {
            let summary = try AppBackupService.restoreBackup(from: selectedRestoreURL, in: modelContext)
            backupMessageIsError = false
            backupMessage = "Restore complete: \(summary.cdlCases) CDL cases, \(summary.patients) patients, \(summary.images) photos."
        } catch AppBackupError.unsupportedSchema(let schemaVersion) {
            backupMessageIsError = true
            backupMessage = "Unsupported backup schema v\(schemaVersion)."
        } catch {
            backupMessageIsError = true
            backupMessage = "Restore failed: \(error.localizedDescription)"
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
            return
        }

        do {
            let status = try await aiProxy.testConnectivity()
            if status < 500 {
                aiConnectionIsError = false
                aiConnectionMessage = "AI proxy reachable (HTTP \(status))."
            } else {
                aiConnectionIsError = true
                aiConnectionMessage = "AI proxy responded with HTTP \(status). Check proxy health/logs."
            }
        } catch {
            aiConnectionIsError = true
            aiConnectionMessage = "Connection test failed: \(error.localizedDescription)"
        }
    }
}
