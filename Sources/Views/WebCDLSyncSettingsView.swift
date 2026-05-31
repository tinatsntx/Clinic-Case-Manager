import SwiftUI

struct WebCDLSyncSettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @StateObject private var settings: WebCDLSyncConnectionSettings
    @State private var statusMessage: String?
    @State private var statusIsError = false
    @State private var isRunningManualSync = false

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
                .disabled(isRunningManualSync)

                Button(settings.isPaused ? "Resume Manual Sync" : "Pause Manual Sync") {
                    togglePause()
                }
                .disabled(!settings.syncFeatureEnabled || isRunningManualSync)

                Button(isRunningManualSync ? "Running..." : "Preview Sync") {
                    runManualAction(previewOnly: true)
                }
                .disabled(!canRunManualSync || isRunningManualSync)

                Button(isRunningManualSync ? "Running..." : "Sync Now") {
                    runManualAction(previewOnly: false)
                }
                .disabled(!canRunManualSync || isRunningManualSync)

                Button("Disconnect and Clear Local Sync State", role: .destructive) {
                    disconnect()
                }
                .disabled(isRunningManualSync)
            }

            if let statusMessage {
                Section("Result") {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(statusIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }

            Section("Safety") {
                Text("This is not live background iPhone sync yet. Manual preview/sync can run only when the local feature gate is enabled for an owner-approved pilot.")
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

    private func runManualAction(previewOnly: Bool) {
        guard !isRunningManualSync else { return }
        do {
            try settings.saveSettings()
        } catch let error as WebCDLSyncConnectionError {
            statusIsError = true
            statusMessage = error.userMessage
            AppHaptics.error()
            return
        } catch {
            statusIsError = true
            statusMessage = "Could not save web sync settings: \(error.localizedDescription)"
            AppHaptics.error()
            return
        }

        isRunningManualSync = true
        statusIsError = false
        statusMessage = previewOnly ? "Preview sync is running..." : "Manual sync is running..."
        Task { @MainActor in
            do {
                let runner = WebCDLSyncManualActionRunner(
                    isEnabled: settings.syncFeatureEnabled,
                    backendURLString: settings.backendURL,
                    accountIdentifier: settings.accountIdentifier,
                    bearerToken: settings.bearerToken,
                    isPaused: settings.isPaused
                )
                let summary = try await (previewOnly
                    ? runner.preview(in: modelContext)
                    : runner.syncNow(in: modelContext))
                statusIsError = false
                statusMessage = manualSummaryMessage(summary, previewOnly: previewOnly)
                AppHaptics.success()
            } catch let error as WebCDLSyncManualActionError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch let error as WebCDLSyncError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch {
                statusIsError = true
                statusMessage = "Manual web sync failed: \(error.localizedDescription)"
                AppHaptics.error()
            }
            isRunningManualSync = false
        }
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

    private func manualSummaryMessage(_ summary: WebCDLSyncSummary, previewOnly: Bool) -> String {
        let action = previewOnly ? "Preview complete" : "Sync complete"
        var message = "\(action): pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), pending \(summary.pulledChangesPendingApply), prepared \(summary.preparedLocalChanges), accepted \(summary.accepted), conflicts \(summary.conflicts), rejected \(summary.rejected)."
        let pendingLines = manualPendingReasonMessages(summary.pendingSummary)
        if !pendingLines.isEmpty {
            message += "\nNeeds review: " + pendingLines.joined(separator: " ")
        }
        return message
    }

    private func manualPendingReasonMessages(_ pending: WebCDLSyncPendingSummary) -> [String] {
        var messages: [String] = []
        appendPendingMessage(
            &messages,
            count: pending.pulledChangesNeedingApply,
            singular: "server change is waiting to apply",
            plural: "server changes are waiting to apply"
        )
        appendPendingMessage(
            &messages,
            count: pending.conflictingPulledChanges,
            singular: "server change conflicts with local state",
            plural: "server changes conflict with local state"
        )
        appendPendingMessage(
            &messages,
            count: pending.skippedExistingInserts,
            singular: "server insert matched an existing local case",
            plural: "server inserts matched existing local cases"
        )
        appendPendingMessage(
            &messages,
            count: pending.skippedMissingUpdates,
            singular: "server update could not find its local case",
            plural: "server updates could not find their local cases"
        )
        appendPendingMessage(
            &messages,
            count: pending.skippedLocallyChangedUpdates,
            singular: "server update is waiting because this iPhone has local edits",
            plural: "server updates are waiting because this iPhone has local edits"
        )
        appendPendingMessage(
            &messages,
            count: pending.skippedArchives,
            singular: "server archive is waiting because this iPhone has local-only data or edits",
            plural: "server archives are waiting because this iPhone has local-only data or edits"
        )
        appendPendingMessage(
            &messages,
            count: pending.additionalPullPages,
            singular: "another pull page remains",
            plural: "more pull pages remain"
        )
        appendPendingMessage(
            &messages,
            count: pending.postPushServerChanges,
            singular: "server change appeared after push",
            plural: "server changes appeared after push"
        )
        appendPendingMessage(
            &messages,
            count: pending.pushConflicts,
            singular: "pushed change conflicted on the server",
            plural: "pushed changes conflicted on the server"
        )
        appendPendingMessage(
            &messages,
            count: pending.pushRejected,
            singular: "pushed change was rejected by the server",
            plural: "pushed changes were rejected by the server"
        )
        return messages
    }

    private func appendPendingMessage(
        _ messages: inout [String],
        count: Int,
        singular: String,
        plural: String
    ) {
        guard count > 0 else { return }
        messages.append("\(count) \(count == 1 ? singular : plural).")
    }
}

#Preview {
    NavigationStack {
        WebCDLSyncSettingsView()
    }
}
