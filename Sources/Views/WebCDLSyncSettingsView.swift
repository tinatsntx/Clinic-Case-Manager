import SwiftUI

struct WebCDLSyncSettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var settings: WebCDLSyncConnectionSettings
    @State private var statusMessage: String?
    @State private var statusIsError = false

    init(settings: WebCDLSyncConnectionSettings = .shared) {
        _settings = StateObject(wrappedValue: settings)
    }

    private var canRunManualSync: Bool {
        settings.syncFeatureEnabled && !settings.isPaused && settings.hasStoredToken
    }

    private var pauseBinding: Binding<Bool> {
        Binding(
            get: { settings.isPaused },
            set: { newValue in
                if newValue {
                    settings.pause()
                } else {
                    settings.resume()
                }
            }
        )
    }

    var body: some View {
        Form {
            Section("Web sync status") {
                HStack(alignment: .firstTextBaseline) {
                    Text(settings.statusTitle)
                        .font(.headline)
                    Spacer()
                    Text(settings.syncFeatureEnabled ? "Pilot gate on" : "Gate off")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(statusTint.opacity(0.16), in: Capsule())
                        .foregroundStyle(statusTint)
                }

                Text(settings.statusDetail)
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                if let tokenStorageMessage = settings.tokenStorageMessage {
                    Text(tokenStorageMessage)
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
            }

            Section("Connection") {
                TextField("Backend API URL", text: $settings.backendURL)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                TextField("Local account label", text: $settings.accountIdentifier)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                SecureField("Session token", text: $settings.bearerToken)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                Toggle("Pause sync on this iPhone", isOn: pauseBinding)

                Text("The token is stored in the iOS Keychain. These settings do not start automatic sync while the local feature gate is off.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Section("Actions") {
                Button("Save Connection Settings") {
                    saveSettings()
                }

                Button(settings.isPaused ? "Resume Manual Sync" : "Pause Manual Sync") {
                    togglePause()
                }
                .disabled(!settings.syncFeatureEnabled)

                Button("Preview Sync") {
                    showDisabledSyncMessage()
                }
                .disabled(!canRunManualSync)

                Button("Sync Now") {
                    showDisabledSyncMessage()
                }
                .disabled(!canRunManualSync)

                Button("Disconnect and Clear Local Sync State", role: .destructive) {
                    disconnect()
                }
            }

            if let statusMessage {
                Section("Result") {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(statusIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }

            Section("Safety") {
                Text("This is not live iPhone sync yet. It does not apply web changes into SwiftData, does not run in the background, and does not keep the web app automatically up to date.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)

                Text("Only use this with an owner-approved non-PHI sync pilot after backend gates, backup/restore, conflict handling, and log review are ready.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Web Sync")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Done") {
                    dismiss()
                }
            }
        }
    }

    private var statusTint: Color {
        if !settings.syncFeatureEnabled || settings.isPaused {
            return ClinicVAColor.statusDueSoon
        }
        return settings.hasStoredToken ? ClinicVAColor.statusCompleted : ClinicVAColor.primaryBlue
    }

    private func saveSettings() {
        do {
            try settings.saveSettings()
            statusIsError = false
            statusMessage = settings.syncFeatureEnabled
                ? "Web sync connection settings saved."
                : "Connection settings saved. Sync remains disabled in this build."
            AppHaptics.success()
        } catch let error as WebCDLSyncConnectionError {
            statusIsError = true
            statusMessage = error.userMessage
            AppHaptics.error()
        } catch {
            statusIsError = true
            statusMessage = "Could not save web sync settings: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func togglePause() {
        if settings.isPaused {
            settings.resume()
            statusMessage = "Manual sync resumed for this iPhone."
        } else {
            settings.pause()
            statusMessage = "Manual sync paused for this iPhone."
        }
        statusIsError = false
        AppHaptics.selection()
    }

    private func showDisabledSyncMessage() {
        statusIsError = true
        statusMessage = "Manual sync is not enabled in this build."
        AppHaptics.error()
    }

    private func disconnect() {
        do {
            try settings.disconnectAndClearLocalState()
            statusIsError = false
            statusMessage = "Disconnected. Local sync token and cursor state were cleared."
            AppHaptics.success()
        } catch {
            statusIsError = true
            statusMessage = "Could not disconnect web sync: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }
}

#Preview {
    NavigationStack {
        WebCDLSyncSettingsView()
    }
}
