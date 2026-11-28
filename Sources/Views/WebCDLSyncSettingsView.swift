import Combine
import SwiftUI
import UIKit

struct WebCDLSyncSettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Environment(\.openURL) private var openURL
    @StateObject private var settings: WebCDLSyncConnectionSettings
    @State private var statusMessage: String?
    @State private var initialSyncNeedsAttention = false
    @State private var signInResult: (message: String, isError: Bool)?
    // Keep unsaved connection edits from changing the phone's verified scope.
    @State private var backendURLEdit: String?
    @State private var accountEdit: String?
    @State private var tokenEdit: String?
    @State private var supportReference: WebCDLSyncSupportReference?
    @State private var statusIsError = false
    @State private var isRunningManualSync = false
    @State private var isRunningSyntheticSmoke = false
    @State private var isResolvingSyncConflict = false
    @State private var isStartingOIDCSignIn = false
    @State private var isCompletingOIDCSignIn = false
    @State private var deviceCodeChallenge: WebCDLSyncOIDCDeviceCodeChallenge?
    @State private var storedPendingItems: [WebCDLSyncPendingItem] = []
    @State private var storedConflictReviewItems: [WebCDLSyncConflictReviewItem] = []
    @State private var storedPendingLocalChangeCount = 0
    @State private var storedRetrySnapshot = WebCDLSyncRetrySnapshot.empty
    @State private var foregroundAutoRunStatus = WebCDLSyncForegroundAutoRunner.statusSnapshot()
    @State private var foregroundRefreshStatus = WebCDLSyncForegroundRefreshScheduler.statusSnapshot()
    @State private var backgroundRefreshStatus = WebCDLSyncBackgroundRefreshScheduler.statusSnapshot()
    @State private var backgroundUploadStatus = WebCDLSyncBackgroundRefreshScheduler.backgroundUploadStatusSnapshot()
    @State private var pendingConflictResolution: PendingConflictResolution?
    @State private var resolvingConflictResolution: PendingConflictResolution?
    @State private var conflictResolutionResult: (
        message: String, isError: Bool, scope: WebCDLSyncConnectionSettings.ArchiveRoleScope?
    )?
    private let syncRunGate = WebCDLSyncRunGate.shared

    init(settings: WebCDLSyncConnectionSettings = .shared) {
        _settings = StateObject(wrappedValue: settings)
    }

    private var showsEngineering: Bool { settings.staffVisibility.showsEngineering }
    private var canResolveSyncConflicts: Bool { settings.canResolveSyncConflicts }

    private var hasConnectionEdits: Bool {
        showsEngineering && (backendURLEdit != nil || accountEdit != nil || tokenEdit != nil)
    }

    private var canRunManualSync: Bool {
        canPreviewManualSync && settings.completeSnapshotSyncApproved
    }

    private var canRunSyntheticSmoke: Bool {
        settings.syncFeatureEnabled && settings.hasStoredToken
    }

    private var canPreviewManualSync: Bool {
        settings.syncFeatureEnabled && !settings.isPaused && settings.hasStoredToken && !hasConnectionEdits
    }

    private var isRunningAnySync: Bool {
        isRunningManualSync || isRunningSyntheticSmoke || isResolvingSyncConflict
    }

    private var canRetryPendingChanges: Bool {
        canRunManualSync && (storedRetrySnapshot.retriablePending > 0 || !storedPendingItems.isEmpty) && !isRunningAnySync
    }

    private var liveReadinessHint: String {
        if !settings.syncFeatureEnabled {
            return "Web sync is disabled in this build."
        }
        if !settings.hasStoredToken {
            return "Next: sign in with Microsoft Entra or save a valid session token."
        }
        if settings.isPaused {
            return "Next: resume sync on this iPhone."
        }
        if !settings.completeSnapshotSyncApproved {
            return "Next: approve this saved backend/account target before Sync Now or Retry can upload local CDL changes."
        }
        if !storedPendingItems.isEmpty {
            return "Local gates are ready. Automatic sync retries safe validation reviews; only true tied or unsafe review items stay manual."
        }
        return "Local gates are ready. The backend iPhone sync API gate is checked when a sync starts."
    }

    private var syncTargetApprovalHint: String {
        if settings.completeSnapshotSyncApproved {
            return "This saved backend/account target is approved. Sync Now is available when this iPhone is resumed; Retry appears when retriable or pending-review changes exist."
        }
        if settings.canChangeCompleteSnapshotSyncApproval {
            return "Sign-in/settings are saved for this backend/account. Turn on approval only for a synthetic rehearsal phone or a separately signed-off PHI production backend."
        }
        return "Save settings or complete Microsoft sign-in first so approval is tied to the saved backend/account scope."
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

    private var foregroundAutoSyncBinding: Binding<Bool> {
        Binding(
            get: { settings.foregroundAutoSyncEnabled },
            set: {
                settings.setForegroundAutoSyncEnabled($0)
                refreshStoredPendingItems()
                refreshSyncStatus()
            }
        )
    }

    private var backgroundPullRefreshBinding: Binding<Bool> {
        Binding(
            get: { settings.backgroundPullRefreshEnabled },
            set: {
                settings.setBackgroundPullRefreshEnabled($0)
                refreshStoredPendingItems()
                refreshSyncStatus()
            }
        )
    }

    private var backgroundUploadRetryBinding: Binding<Bool> {
        Binding(
            get: { settings.backgroundUploadRetryEnabled },
            set: {
                settings.setBackgroundUploadRetryEnabled($0)
                refreshStoredPendingItems()
                refreshSyncStatus()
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
                    Text(settings.syncFeatureEnabled ? "Available" : "Unavailable")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(statusTint.opacity(0.16), in: Capsule())
                        .foregroundStyle(statusTint)
                }

                if showsEngineering {
                    Text(settings.statusDetail)
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text("This is the live two-way sync path for CDL case updates. The backup upload screen is a separate one-time import tool, not ongoing sync.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text(liveReadinessHint)
                        .font(.caption2)
                        .foregroundStyle(settings.completeSnapshotSyncApproved && !settings.isPaused ? ClinicVAColor.statusCompleted : ClinicVAColor.statusDueSoon)
                } else if !settings.hasStoredToken {
                    Text("Sign in with Microsoft Entra to connect this iPhone.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                if initialSyncNeedsAttention {
                    Text("Clinic sync needs attention. Keep the app open to try again.")
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }

                if settings.completeSnapshotSyncApproved, settings.foregroundAutoSyncEnabled {
                    Text("Automatic sync is on while the app is open.")
                        .font(.caption)
                }

                if let supportReference {
                    Button {
                        UIPasteboard.general.string = supportReference.copyText
                    } label: {
                        Label(supportReference.label, systemImage: "doc.on.doc")
                    }
                    .accessibilityHint("Copies the full support reference and any failure code.")
                }

                if let tokenStorageMessage = settings.tokenStorageMessage {
                    Text(tokenStorageMessage)
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
            }

            if showsEngineering {
                Section("Connection") {
                    TextField("Backend API URL", text: Binding(
                        get: { backendURLEdit ?? settings.backendURL }, set: { backendURLEdit = $0 }
                    ))
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    if settings.hasRefreshableOIDCSession {
                        LabeledContent("Microsoft sync session") {
                            Text("Signed in")
                                .foregroundStyle(ClinicVAColor.statusCompleted)
                        }

                        Text("The backend-verified account scope and refreshable Microsoft Entra session are saved privately in iOS. Use Disconnect and Clear Local Sync State to remove them.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    } else {
                        TextField("Local account label", text: Binding(
                            get: { accountEdit ?? settings.accountIdentifier }, set: { accountEdit = $0 }
                        ))
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()

                        SecureField("Session token", text: Binding(
                            get: { tokenEdit ?? settings.bearerToken }, set: { tokenEdit = $0 }
                        ))
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()

                        Text("Manual token entry is an advanced pilot fallback. Microsoft Entra sign-in is preferred for live sync.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    Toggle("Pause sync on this iPhone", isOn: pauseBinding)

                    if settings.archiveRoleScope != nil, settings.staffVisibility.showsEngineering {
                        Toggle("Push patients, tasks and assets", isOn: Binding(
                            get: { settings.deviceRecordPushEnabled },
                            set: { settings.setDeviceRecordPushEnabled($0) }
                        ))
                        .disabled(!WebCDLSyncConnectionSettings.deviceRecordPushAvailable)
                        if !WebCDLSyncConnectionSettings.deviceRecordPushAvailable {
                            Text("Device-record push is paused while the clinic’s rollback endpoint can accept unchecked writes.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }

                    Text("Microsoft Entra access and refresh tokens are stored in the iOS Keychain.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Section("Sync target approval") {
                    Toggle("Approve this iPhone for this backend", isOn: Binding(
                        get: { settings.completeSnapshotSyncApproved },
                        set: {
                            settings.setCompleteSnapshotSyncApproved($0)
                            refreshSyncStatus()
                        }
                    ))
                        .disabled(!settings.syncFeatureEnabled || isRunningAnySync || !settings.canChangeCompleteSnapshotSyncApproval)

                    Text("Sync Now and Foreground Auto-Sync can scan this iPhone's CDL cases, upload only pending sync changes, and use the complete local set only to detect archives. Background Web Refresh is pull-only; Background Upload Pending Changes can only send already tracked, due retry ledger changes after a successful manual or foreground sync baseline. Approve only for a synthetic rehearsal phone or a separately signed-off PHI production backend.")
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)

                    Text("Preview Sync can run without this approval because it counts prepared local changes without pushing local case payloads.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text(syncTargetApprovalHint)
                        .font(.caption2)
                        .foregroundStyle(settings.completeSnapshotSyncApproved ? ClinicVAColor.statusCompleted : ClinicVAColor.statusDueSoon)
                }

                Section("Foreground Auto-Sync") {
                    Toggle("Foreground Auto-Sync", isOn: foregroundAutoSyncBinding)
                        .disabled(!settings.syncFeatureEnabled || isRunningAnySync)

                    Text("When enabled, the app keeps syncing while it is open: it uploads changed CDL cases in batches and checks for web changes every minute after the first approved sync.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if settings.foregroundAutoSyncEnabled {
                        Text("Pending local changes: \(storedPendingLocalChangeCount).")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        Text("Waiting to retry: \(storedRetrySnapshot.retriablePending).")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        if storedRetrySnapshot.nonRetriablePending > 0 {
                            Text("Needs review before retry: \(storedRetrySnapshot.nonRetriablePending).")
                                .font(.caption2)
                                .foregroundStyle(ClinicVAColor.statusDueSoon)
                        }

                        if let nextRetryAt = storedRetrySnapshot.nextRetryAt {
                            Text("Next retry: \(formattedForegroundDate(nextRetryAt)).")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }

                        if let lastRetryReason = storedRetrySnapshot.lastRetryReason {
                            Text("Last retry reason: \(friendlyRetryReason(lastRetryReason)).")
                                .font(.caption2)
                                .foregroundStyle(ClinicVAColor.statusDueSoon)
                        }

                        Text("Auto-sync still requires Microsoft sign-in or a saved session token, this iPhone resumed, target approval, and the backend sync API enabled. It retries safe validation reviews automatically; only true tied or unsafe review items remain manual.")
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusDueSoon)
                    } else {
                        Text("Off. Manual Sync Now remains available when the existing safety gates are satisfied.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Background Web Refresh") {
                    Toggle("Background Web Refresh", isOn: backgroundPullRefreshBinding)
                        .disabled(!settings.syncFeatureEnabled || isRunningAnySync || !settings.completeSnapshotSyncApproved)

                    Text("When iOS allows it, the app checks for web changes in the background. This does not upload iPhone changes in the background.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text("Local iPhone changes sync while the app is open or when you tap Sync Now.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if settings.backgroundPullRefreshEnabled {
                        Text("Background refresh: On.")
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusCompleted)

                        Text("Background refresh still requires Microsoft sign-in or a saved session token, this iPhone resumed, target approval, and the backend sync API enabled. It retries safe validation reviews before deciding whether manual review is still needed.")
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusDueSoon)
                    } else {
                        Text("Background refresh: Off. No background task is scheduled and no background network call happens.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Background Upload Pending Changes") {
                    Toggle("Background Upload Pending Changes", isOn: backgroundUploadRetryBinding)
                        .disabled(!settings.syncFeatureEnabled || isRunningAnySync || !settings.completeSnapshotSyncApproved)

                    Text("When iOS allows it, the app may retry already pending CDL upload changes that were recorded in the local sync ledger. It never performs first sync, never scans all CDL cases, and never infers archives from the complete local case list.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text("Use Sync Now or Foreground Auto-Sync for the first approved sync and normal iPhone uploads. This setting only drains previously tracked pending changes after that baseline exists.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if settings.backgroundUploadRetryEnabled {
                        Text("Background pending upload: On.")
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusCompleted)

                        Text("Background pending upload still requires Microsoft sign-in or a saved session token, this iPhone resumed, target approval, a successful manual or foreground sync baseline, a due retriable ledger entry, and the backend sync API enabled. Safe validation reviews are retried before true manual conflicts block the upload.")
                            .font(.caption2)
                            .foregroundStyle(ClinicVAColor.statusDueSoon)
                    } else {
                        Text("Background pending upload: Off. No local iPhone changes are uploaded in the background.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            }

            Section("Microsoft Entra sign-in") {
                Button(isStartingOIDCSignIn ? "Starting Sign-In..." : "Start Microsoft Sign-In") {
                    startOIDCSignIn()
                }
                .disabled(!settings.syncFeatureEnabled || isRunningAnySync || isStartingOIDCSignIn || isCompletingOIDCSignIn)

                if let deviceCodeChallenge {
                    Text("Code: \(deviceCodeChallenge.userCode)")
                        .font(.headline.monospaced())

                    Text(deviceCodeChallenge.message ?? "Open Microsoft sign-in, enter the code, then return here to complete setup.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Button("Open Microsoft Sign-In") {
                        openURL(deviceCodeChallenge.verificationURL)
                    }
                    .disabled(isCompletingOIDCSignIn)

                    Button(isCompletingOIDCSignIn ? "Completing Sign-In..." : "Complete Sign-In") {
                        completeOIDCSignIn()
                    }
                    .disabled(isCompletingOIDCSignIn)
                }

                if settings.hasRefreshableOIDCSession {
                    Text("A refreshable Microsoft Entra sync session is saved. Sync can renew access without pasting tokens while the refresh session remains valid.")
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusCompleted)
                } else {
                    Text("Sign in without a client secret by using Microsoft device-code flow. Sync stays paused until this iPhone is resumed and the backend sync API is enabled.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if showsEngineering {
                Section("Synthetic Sync Smoke") {
                    Text("Sync admins can create and archive a temporary synthetic case.\nDoes not upload your real iPhone cases.\nUse this before syncing real clinic data.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Button(isRunningSyntheticSmoke ? "Running Synthetic Sync Smoke..." : "Run Synthetic Sync Smoke") {
                        runSyntheticSmoke()
                    }
                    .disabled(!canRunSyntheticSmoke || isRunningAnySync || hasConnectionEdits)
                }

                Section("Actions") {
                    Button("Save Connection Settings") {
                        saveSettings()
                    }
                    .disabled(isRunningAnySync)

                    Button(settings.isPaused ? "Resume Manual Sync" : "Pause Manual Sync") {
                        togglePause()
                    }
                    .disabled(!settings.syncFeatureEnabled || isRunningAnySync)

                    Button(isRunningManualSync ? "Running..." : "Preview Sync") {
                        runManualAction(previewOnly: true)
                    }
                    .disabled(!canPreviewManualSync || isRunningAnySync)

                    Button(isRunningManualSync ? "Running..." : "Sync Now") {
                        runManualAction(previewOnly: false)
                    }
                    .disabled(!canRunManualSync || isRunningAnySync)

                    Button(isRunningManualSync ? "Retrying..." : "Retry Pending Changes") {
                        runRetryPendingChanges()
                    }
                    .disabled(!canRetryPendingChanges)

                    Button("Disconnect and Clear Local Sync State", role: .destructive) {
                        disconnect()
                    }
                    .disabled(isRunningAnySync)
                }

                if let statusMessage {
                    Section("Result") {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(statusIsError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                    }
                }

                Section("Sync activity") {
                    Text(foregroundAutoRunStatus.title)
                        .font(.headline)

                    if let detail = foregroundAutoRunStatus.detail, !detail.isEmpty {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(foregroundStatusTint)
                    }

                    ForEach(foregroundStatusMetadata(), id: \.self) { message in
                        Text(message)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    ForEach(retryStatusMetadata(), id: \.self) { message in
                        Text(message)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    Divider()

                    Text(foregroundRefreshStatus.title)
                        .font(.headline)

                    if let detail = foregroundRefreshStatus.detail, !detail.isEmpty {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(foregroundRefreshTint)
                    }

                    ForEach(foregroundRefreshMetadata(), id: \.self) { message in
                        Text(message)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    Divider()

                    Text(backgroundRefreshStatus.title)
                        .font(.headline)

                    if let detail = backgroundRefreshStatus.detail, !detail.isEmpty {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(backgroundRefreshTint)
                    }

                    ForEach(backgroundRefreshMetadata(), id: \.self) { message in
                        Text(message)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    Divider()

                    Text(backgroundUploadStatus.title)
                        .font(.headline)

                    if let detail = backgroundUploadStatus.detail, !detail.isEmpty {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(backgroundUploadTint)
                    }

                    ForEach(backgroundUploadMetadata(), id: \.self) { message in
                        Text(message)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    Text("These are last-run status snapshots. If you just signed in, changed approval, or resumed sync, the next Preview Sync, Sync Now, or automatic check records a fresh skip/pass reason.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Text("This status stores sync timing, safe skip reasons, retry count, and summary counts only. It does not store patient identifiers, notes, OCR, attachments, tokens, or case payload values. Background Upload Pending Changes only sends already tracked due retry changes after a prior baseline; first sync and full local scans stay foreground/manual.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Section("Safety") {
                    Text("Live two-way sync is available but paused by default. Manual and foreground auto-sync run only after Microsoft sign-in or a saved session token, backend identity verification, Resume Sync on this iPhone, and sync target approval.")
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)

                    Text("The backend must also have the iPhone sync API enabled. Keep using local iPhone data as the fallback if the network or backend is unavailable.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if !storedPendingItems.isEmpty {
                Section("Pending Sync Review") {
                    Text("\(storedPendingItems.count) sync item\(storedPendingItems.count == 1 ? "" : "s") need\(storedPendingItems.count == 1 ? "s" : "") review.")
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)

                    if storedConflictReviewItems.isEmpty {
                        ForEach(storedPendingReviewMessages(), id: \.self) { message in
                            Text(message)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    } else {
                        WebCDLSyncConflictReviewView(
                            items: storedConflictReviewItems,
                            canResolve: canResolveSyncConflicts,
                            isResolving: isResolvingSyncConflict,
                            resolvingStableId: resolvingConflictResolution?.item.stableId,
                            resolvingChoice: resolvingConflictResolution?.choice,
                            resolve: requestConflictResolution
                        )
                    }

                    Text(canResolveSyncConflicts
                         ? "Use iPhone Version updates the web case with this iPhone's copy. Use Web Version updates the iPhone case with the web copy. Leave Unresolved keeps the item pending."
                         : "Ask an operator or admin to resolve these sync conflicts.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if let conflictResolutionResult,
               conflictResolutionResult.scope == nil || conflictResolutionResult.scope == settings.archiveRoleScope {
                Section("Conflict Resolution Result") {
                    Text(conflictResolutionResult.message)
                        .font(.caption)
                        .foregroundStyle(conflictResolutionResult.isError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }

            if let signInResult {
                Section("Sign-in result") {
                    Text(signInResult.message)
                        .font(.caption)
                        .foregroundStyle(signInResult.isError ? ClinicVAColor.statusLate : ClinicVAColor.statusCompleted)
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Web Sync")
        .onReceive(NotificationCenter.default.publisher(for: UserDefaults.didChangeNotification).receive(on: RunLoop.main)) { _ in
            refreshSupportReference()
            refreshInitialSyncStatus()
        }
        .onAppear {
            refreshInitialSyncStatus()
            refreshStoredPendingItems()
            refreshSyncStatus()
            Task { @MainActor in
                await recoverOIDCScopeFromStoredSessionIfPossible()
            }
        }
        .onChange(of: settings.engineeringDraftRevision) { _, _ in
            clearConnectionEdits()
        }
        .onChange(of: canResolveSyncConflicts) { _, allowed in
            if !allowed {
                pendingConflictResolution = nil
            }
        }
        .onChange(of: settings.archiveRoleScope) { _, _ in
            pendingConflictResolution = nil
            if conflictResolutionResult?.scope != nil {
                conflictResolutionResult = nil
            }
            refreshStoredPendingItems()
            refreshSupportReference()
            refreshInitialSyncStatus()
        }
        .confirmationDialog(
            "Resolve Sync Conflict",
            isPresented: Binding(
                get: { canResolveSyncConflicts && pendingConflictResolution != nil },
                set: { isPresented in
                    if !isPresented {
                        pendingConflictResolution = nil
                    }
                }
            ),
            titleVisibility: .visible
        ) {
            if let pendingConflictResolution {
                Button(
                    pendingConflictResolution.choice.actionTitle,
                    role: pendingConflictResolution.confirmsMissingCaseArchive ? .destructive : nil
                ) {
                    runConflictResolution(pendingConflictResolution)
                    self.pendingConflictResolution = nil
                }
                Button("Cancel", role: .cancel) {
                    self.pendingConflictResolution = nil
                }
            }
        } message: {
            Text(pendingConflictResolution?.confirmationMessage ?? "")
        }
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

    private func clearConnectionEdits() {
        backendURLEdit = nil
        accountEdit = nil
        tokenEdit = nil
    }

    private func saveSettings() {
        guard showsEngineering else { return }
        do {
            try settings.saveSettings(
                backendURL: backendURLEdit ?? settings.backendURL,
                accountIdentifier: accountEdit ?? settings.accountIdentifier,
                bearerToken: tokenEdit ?? settings.bearerToken
            )
            clearConnectionEdits()
            Task { await settings.refreshArchiveRole(force: true) }
            statusIsError = false
            statusMessage = settings.syncFeatureEnabled
                ? "Web sync connection settings saved."
                : "Connection settings saved. Sync remains unavailable in this build."
            refreshStoredPendingItems()
            refreshSyncStatus()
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
        refreshStoredPendingItems()
        refreshSyncStatus()
        AppHaptics.selection()
    }

    private func runManualAction(previewOnly: Bool) {
        guard !isRunningManualSync else { return }
        isRunningManualSync = true
        statusIsError = false
        statusMessage = previewOnly ? "Preparing preview sync..." : "Preparing manual sync..."
        Task { @MainActor in
            do {
                try await recoverAndSaveSettingsForSyncAction()
                if !previewOnly && !settings.completeSnapshotSyncApproved {
                    throw WebCDLSyncManualActionError.missingCompleteSnapshotApproval
                }
                statusMessage = previewOnly ? "Preview sync is running..." : "Manual sync is running..."
                let runner = WebCDLSyncManualActionRunner(
                    isEnabled: settings.syncFeatureEnabled,
                    backendURLString: settings.backendURL,
                    accountIdentifier: settings.accountIdentifier,
                    bearerToken: settings.bearerToken,
                    authTokenProvider: {
                        try await settings.validAccessTokenForSync()
                    },
                    isPaused: settings.isPaused,
                    completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
                    deviceRecordPushEnabled: settings.deviceRecordPushAuthorization(),
                    canApplyConflictResolution: settings.conflictResolutionAuthorization()
                )
                let summary = try await syncRunGate.run {
                    try await (previewOnly
                        ? runner.preview(in: modelContext)
                        : runner.syncNow(in: modelContext))
                }
                statusIsError = false
                statusMessage = manualSummaryMessage(summary, previewOnly: previewOnly)
                refreshStoredPendingItems()
                refreshSyncStatus()
                AppHaptics.success()
            } catch let error as WebCDLSyncRunGateError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch let error as WebCDLSyncConnectionError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch let error as WebCDLSyncManualActionError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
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

    private func runRetryPendingChanges() {
        guard !isRunningManualSync else { return }
        isRunningManualSync = true
        statusIsError = false
        statusMessage = "Preparing pending sync retry..."
        Task { @MainActor in
            do {
                let hadPendingReviewsBeforeRecovery = !storedPendingItems.isEmpty
                try await recoverAndSaveSettingsForSyncAction(recoverLegacyValidationRejectedEntries: false)
                if !settings.completeSnapshotSyncApproved {
                    throw WebCDLSyncManualActionError.missingCompleteSnapshotApproval
                }
                refreshStoredPendingItems(recoverLegacyValidationRejectedEntries: false)
                let hasPendingReviews = !storedPendingItems.isEmpty
                guard storedRetrySnapshot.retriablePending > 0 || hasPendingReviews else {
                    statusIsError = false
                    statusMessage = hadPendingReviewsBeforeRecovery
                        ? "Safe pending review items were cleared. Sync Now and automatic sync can continue."
                        : "No retriable pending changes."
                    refreshStoredPendingItems()
                    refreshSyncStatus()
                    AppHaptics.selection()
                    isRunningManualSync = false
                    return
                }
                statusMessage = hasPendingReviews
                    ? "Retrying pending sync changes and resolving safe review items..."
                    : "Retrying pending sync changes..."
                let runner = WebCDLSyncManualActionRunner(
                    isEnabled: settings.syncFeatureEnabled,
                    backendURLString: settings.backendURL,
                    accountIdentifier: settings.accountIdentifier,
                    bearerToken: settings.bearerToken,
                    authTokenProvider: {
                        try await settings.validAccessTokenForSync()
                    },
                    isPaused: settings.isPaused,
                    completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
                    deviceRecordPushEnabled: settings.deviceRecordPushAuthorization(),
                    canApplyConflictResolution: settings.conflictResolutionAuthorization()
                )
                let summary = try await syncRunGate.run {
                    try await runner.retryTrackedPendingChangesOnly(in: modelContext)
                }
                statusIsError = false
                let remainingReviewCount = max(summary.nonRetriablePending, summary.pulledChangesPendingApply)
                statusMessage = "Retry complete: accepted \(summary.accepted), conflicts \(summary.conflicts), rejected \(summary.rejected), still waiting \(summary.retriablePending), needs review \(remainingReviewCount)."
                refreshStoredPendingItems()
                refreshSyncStatus()
                AppHaptics.success()
            } catch let error as WebCDLSyncRunGateError {
                statusIsError = true
                statusMessage = error.userMessage
                refreshStoredPendingItems()
                AppHaptics.error()
            } catch let error as WebCDLSyncConnectionError {
                statusIsError = true
                statusMessage = error.userMessage
                refreshStoredPendingItems()
                AppHaptics.error()
            } catch let error as WebCDLSyncManualActionError {
                statusIsError = true
                statusMessage = error.userMessage
                refreshStoredPendingItems()
                AppHaptics.error()
            } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
                statusIsError = true
                statusMessage = error.userMessage
                refreshStoredPendingItems()
                AppHaptics.error()
            } catch let error as WebCDLSyncError {
                statusIsError = true
                statusMessage = error.userMessage
                refreshStoredPendingItems()
                AppHaptics.error()
            } catch {
                statusIsError = true
                statusMessage = "Could not retry pending sync changes: \(error.localizedDescription)"
                refreshStoredPendingItems()
                AppHaptics.error()
            }
            isRunningManualSync = false
        }
    }

    private func runSyntheticSmoke() {
        guard !isRunningSyntheticSmoke else { return }
        isRunningSyntheticSmoke = true
        statusIsError = false
        statusMessage = "Preparing synthetic sync smoke..."
        Task { @MainActor in
            do {
                try await recoverAndSaveSettingsForSyncAction()
                statusMessage = "Synthetic sync smoke is running..."
                let runner = WebCDLSyncSyntheticSmokeRunner(
                    isEnabled: settings.syncFeatureEnabled,
                    backendURLString: settings.backendURL,
                    accountIdentifier: settings.accountIdentifier,
                    bearerToken: settings.bearerToken,
                    authTokenProvider: {
                        try await settings.validAccessTokenForSync()
                    }
                )
                let summary = try await syncRunGate.run {
                    await runner.run()
                }
                statusIsError = !summary.passed
                statusMessage = syntheticSmokeSummaryMessage(summary)
                refreshStoredPendingItems()
                refreshSyncStatus()
                if summary.passed {
                    AppHaptics.success()
                } else {
                    AppHaptics.error()
                }
            } catch let error as WebCDLSyncRunGateError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch let error as WebCDLSyncConnectionError {
                statusIsError = true
                statusMessage = error.userMessage
                AppHaptics.error()
            } catch {
                statusIsError = true
                statusMessage = "Synthetic sync smoke failed."
                AppHaptics.error()
            }
            isRunningSyntheticSmoke = false
        }
    }

    private func requestConflictResolution(
        _ item: WebCDLSyncConflictReviewItem,
        _ choice: WebCDLSyncConflictResolutionChoice
    ) {
        guard canResolveSyncConflicts, !isResolvingSyncConflict else { return }
        let pending = PendingConflictResolution(item: item, choice: choice, scope: settings.archiveRoleScope)
        if choice == .leaveUnresolved {
            runConflictResolution(pending)
            return
        }
        pendingConflictResolution = pending
    }

    private func runConflictResolution(_ pending: PendingConflictResolution) {
        guard canResolveSyncConflicts, !isResolvingSyncConflict, pending.scope == settings.archiveRoleScope else { return }
        isResolvingSyncConflict = true
        resolvingConflictResolution = pending
        conflictResolutionResult = ("Preparing \(pending.choice.actionTitle.lowercased())...", false, pending.scope)
        Task { @MainActor in
            defer {
                isResolvingSyncConflict = false
                resolvingConflictResolution = nil
            }
            do {
                let authorizeResolution = settings.conflictResolutionAuthorization()
                guard pending.scope == settings.archiveRoleScope, authorizeResolution() else {
                    throw WebCDLSyncConflictAuthorizationError()
                }
                try await recoverAndSaveSettingsForSyncAction()
                guard authorizeResolution() else { throw WebCDLSyncConflictAuthorizationError() }
                let auditActor = settings.caseAndLabEditor
                if pending.choice != .leaveUnresolved && auditActor == nil {
                    conflictResolutionResult = (SignedInIdentityStore.editingDeniedMessage, true, pending.scope)
                    return
                }
                conflictResolutionResult = ("\(pending.choice.actionTitle) is being applied...", false, pending.scope)
                let runner = WebCDLSyncManualActionRunner(
                    isEnabled: settings.syncFeatureEnabled,
                    backendURLString: settings.backendURL,
                    accountIdentifier: settings.accountIdentifier,
                    bearerToken: settings.bearerToken,
                    authTokenProvider: {
                        let token = try await settings.validAccessTokenForSync()
                        guard await authorizeResolution() else { throw WebCDLSyncConflictAuthorizationError() }
                        return token
                    },
                    isPaused: settings.isPaused,
                    completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
                    deviceRecordPushEnabled: settings.deviceRecordPushAuthorization(),
                    canApplyConflictResolution: authorizeResolution
                )
                let result = try await syncRunGate.run {
                    try await runner.resolveConflict(
                        pending.choice, stableId: pending.item.stableId, in: modelContext,
                        confirmedMissingCaseArchive: pending.confirmsMissingCaseArchive
                    )
                }
                if let auditActor, auditActor.id != nil,
                   result.outcome == .resolvedUsingIPhone || result.outcome == .resolvedUsingWeb {
                    CDLCaseAuditService.log(
                        caseID: pending.item.stableId, action: "sync-conflict-resolved",
                        details: pending.choice.actionTitle, actor: auditActor
                    )
                }
                guard pending.scope == settings.archiveRoleScope else { return }
                let isError = isConflictResolutionError(result)
                conflictResolutionResult = (result.message, isError, pending.scope)
                refreshStoredPendingItems()
                refreshSyncStatus()
                if isError {
                    AppHaptics.error()
                } else {
                    AppHaptics.success()
                }
            } catch {
                if pending.scope != settings.archiveRoleScope || error is WebCDLSyncConflictAuthorizationError {
                    conflictResolutionResult = (WebCDLSyncConflictAuthorizationError().localizedDescription, true, nil)
                    AppHaptics.error()
                    return
                }
                let message: String
                switch error {
                case let error as WebCDLSyncRunGateError: message = error.userMessage
                case let error as WebCDLSyncConnectionError: message = error.userMessage
                case let error as WebCDLSyncManualActionError: message = error.userMessage
                case let error as WebCDLSyncOIDCDeviceCodeAuthError: message = error.userMessage
                case let error as WebCDLSyncError: message = error.userMessage
                default: message = "Could not resolve the sync conflict. Try again."
                }
                conflictResolutionResult = (message, true, pending.scope)
                AppHaptics.error()
            }
        }
    }

    private func startOIDCSignIn() {
        guard !isStartingOIDCSignIn else { return }
        do {
            try settings.prepareOIDCSignIn(backendURL: showsEngineering ? backendURLEdit : nil)
            backendURLEdit = nil
            statusMessage = nil
        } catch let error as WebCDLSyncConnectionError {
            signInResult = (error.userMessage, true)
            AppHaptics.error()
            return
        } catch {
            signInResult = ("Could not save web sync settings before sign-in: \(error.localizedDescription)", true)
            AppHaptics.error()
            return
        }

        isStartingOIDCSignIn = true
        signInResult = ("Starting Microsoft Entra sign-in...", false)
        Task { @MainActor in
            do {
                let challenge = try await settings.requestOIDCDeviceCode()
                deviceCodeChallenge = challenge
                signInResult = ("Enter the Microsoft code, then return here to complete sign-in.", false)
                AppHaptics.success()
            } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
                signInResult = (error.userMessage, true)
                AppHaptics.error()
            } catch {
                signInResult = ("Microsoft sign-in could not start.", true)
                AppHaptics.error()
            }
            isStartingOIDCSignIn = false
        }
    }

    private func completeOIDCSignIn() {
        guard !isCompletingOIDCSignIn,
              let deviceCodeChallenge else {
            return
        }

        isCompletingOIDCSignIn = true
        signInResult = ("Waiting for Microsoft sign-in to finish...", false)
        Task { @MainActor in
            do {
                _ = try await settings.completeOIDCDeviceCodeSignIn(challenge: deviceCodeChallenge)
                _ = try await settings.verifyOIDCSessionWithBackend()
                let snapshotUploaded = await uploadDashboardSnapshotAfterOIDCVerification()
                self.deviceCodeChallenge = nil
                signInResult = (
                    snapshotUploaded
                        ? "Signed in to Web Sync."
                        : "Signed in to Web Sync. The web dashboard update is pending.",
                    false
                )
                refreshStoredPendingItems()
                refreshSyncStatus()
                AppHaptics.success()
            } catch let error as WebCDLSyncConnectionError {
                signInResult = (error.userMessage, true)
                AppHaptics.error()
            } catch let error as WebCDLSyncError {
                signInResult = (error.userMessage, true)
                AppHaptics.error()
            } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
                signInResult = (error.userMessage, true)
                AppHaptics.error()
            } catch {
                signInResult = ("Microsoft sign-in could not be completed.", true)
                AppHaptics.error()
            }
            isCompletingOIDCSignIn = false
        }
    }

    @MainActor
    private func uploadDashboardSnapshotAfterOIDCVerification() async -> Bool {
        let runner = WebCDLSyncManualActionRunner(
            isEnabled: settings.syncFeatureEnabled,
            backendURLString: settings.backendURL,
            accountIdentifier: settings.accountIdentifier,
            bearerToken: settings.bearerToken,
            authTokenProvider: {
                try await settings.validAccessTokenForSync()
            },
            isPaused: settings.isPaused,
            completeSnapshotSyncApproved: settings.completeSnapshotSyncApproved,
            deviceRecordPushEnabled: settings.deviceRecordPushAuthorization()
        )
        do {
            try await runner.uploadDashboardSnapshot(in: modelContext)
            return true
        } catch {
            return false
        }
    }

    private func disconnect() {
        do {
            try settings.disconnectAndClearLocalState()
            statusIsError = false
            statusMessage = "Disconnected. Local sync token and cursor state were cleared."
            refreshStoredPendingItems()
            refreshSyncStatus()
            AppHaptics.success()
        } catch {
            statusIsError = true
            statusMessage = "Could not disconnect web sync: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func manualSummaryMessage(_ summary: WebCDLSyncSummary, previewOnly: Bool) -> String {
        let action = previewOnly ? "Preview complete" : "Sync complete"
        var message = "\(action): scanned \(summary.localCasesScanned) local case\(summary.localCasesScanned == 1 ? "" : "s"), prepared \(summary.preparedLocalChanges), not eligible \(summary.unsyncableLocalCasesNotSent), unchanged not sent \(summary.unchangedLocalCasesNotSent), pulled \(summary.pulledCases) case\(summary.pulledCases == 1 ? "" : "s"), \(summary.pulledTombstones) archive\(summary.pulledTombstones == 1 ? "" : "s"), pending \(summary.pulledChangesPendingApply), accepted \(summary.accepted), conflicts \(summary.conflicts), rejected \(summary.rejected)."
        if summary.conflictsResolved > 0 {
            message += " Resolved \(summary.conflictsResolved) conflict\(summary.conflictsResolved == 1 ? "" : "s") (\(summary.resolvedUsingIPhone) using iPhone, \(summary.resolvedUsingWeb) using web)."
        }
        if summary.retriablePending > 0 || summary.nonRetriablePending > 0 {
            message += " Retry queue: \(summary.retriablePending) waiting to retry, \(summary.nonRetriablePending) needing review."
        }
        let pendingLines = manualPendingReasonMessages(summary.pendingSummary)
        if !pendingLines.isEmpty {
            message += "\nNeeds review: " + pendingLines.joined(separator: " ")
        }
        return message
    }

    private func isConflictResolutionError(_ result: WebCDLSyncConflictResolutionResult) -> Bool {
        switch result.outcome {
        case .resolvedUsingIPhone, .resolvedUsingWeb, .leftUnresolved:
            return false
        case .needsFreshPull, .missingConflict, .missingLocalCase, .missingServerVersion, .archivedOnWeb, .rejected, .newConflict:
            return true
        }
    }

    private func syntheticSmokeSummaryMessage(_ summary: WebCDLSyncSyntheticSmokeSummary) -> String {
        if summary.passed {
            return """
            Synthetic Sync Smoke Passed
            Pushed: \(summary.pushed)
            Pulled: \(summary.pulled)
            Archived: \(summary.archived)
            Conflicts: \(summary.conflicts)
            Rejected: \(summary.rejected)
            Cleanup: \(summary.cleanupComplete ? "complete" : "needs cleanup")
            """
        }

        return """
        Synthetic Sync Smoke Failed
        Step: \(summary.failureStep ?? "unknown")
        Reason: \(summary.failureReason ?? "The synthetic smoke could not be completed.")
        Action: \(summary.recoveryAction ?? "Retry after checking the web sync backend.")
        Pushed: \(summary.pushed)
        Pulled: \(summary.pulled)
        Archived: \(summary.archived)
        Conflicts: \(summary.conflicts)
        Rejected: \(summary.rejected)
        Cleanup: \(summary.cleanupComplete ? "complete" : "needs cleanup")
        """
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

    private func refreshStoredPendingItems(recoverLegacyValidationRejectedEntries: Bool = false) {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else {
            storedPendingItems = []
            storedConflictReviewItems = []
            storedPendingLocalChangeCount = 0
            storedRetrySnapshot = .empty
            return
        }
        let stateStore = WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        )
        if recoverLegacyValidationRejectedEntries {
            WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
                in: modelContext,
                stateStore: stateStore
            )
        }
        let state = stateStore.load()
        storedPendingItems = state.pendingItems
        storedRetrySnapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: Date())
        storedPendingLocalChangeCount = storedRetrySnapshot.pendingLocalChanges
        storedConflictReviewItems = (try? WebCDLSyncConflictResolutionService.reviewItems(
            in: modelContext,
            state: state
        )) ?? []
    }

    private func refreshInitialSyncStatus() {
        initialSyncNeedsAttention = settings.completeSnapshotSyncApproved &&
            settings.firstRunStateStore().initialSyncNeedsAttention
    }

    private func recoverOIDCScopeFromStoredSessionIfPossible() async {
        let recovered = await settings.recoverOIDCSyncScopeIfPossible()
        guard recovered else { return }
        refreshStoredPendingItems()
        refreshSyncStatus()
    }

    private func recoverAndSaveSettingsForSyncAction(recoverLegacyValidationRejectedEntries: Bool = false) async throws {
        _ = await settings.recoverOIDCSyncScopeIfPossible()
        try settings.saveSettings()
        refreshStoredPendingItems(recoverLegacyValidationRejectedEntries: recoverLegacyValidationRejectedEntries)
        refreshSyncStatus()
    }

    private var foregroundStatusTint: Color {
        switch foregroundAutoRunStatus.outcome {
        case .none:
            return .secondary
        case .skipped:
            return ClinicVAColor.statusDueSoon
        case .synced:
            return ClinicVAColor.statusCompleted
        case .failed:
            return ClinicVAColor.statusLate
        }
    }

    private func refreshSupportReference() {
        let account = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        supportReference = account.isEmpty ? nil : WebCDLSyncStateStore(
            backendIdentifier: settings.backendURL,
            accountIdentifier: account
        ).supportReference()
    }

    private func refreshSyncStatus() {
        refreshSupportReference()
        foregroundAutoRunStatus = WebCDLSyncForegroundAutoRunner.statusSnapshot()
        foregroundRefreshStatus = WebCDLSyncForegroundRefreshScheduler.statusSnapshot()
        backgroundRefreshStatus = WebCDLSyncBackgroundRefreshScheduler.statusSnapshot()
        backgroundUploadStatus = WebCDLSyncBackgroundRefreshScheduler.backgroundUploadStatusSnapshot()
    }

    private func foregroundStatusMetadata() -> [String] {
        var messages: [String] = []
        if let evaluatedAt = foregroundAutoRunStatus.evaluatedAt {
            messages.append("Last checked: \(formattedForegroundDate(evaluatedAt)).")
        }
        if let attemptedAt = foregroundAutoRunStatus.attemptedAt {
            messages.append("Last network attempt: \(formattedForegroundDate(attemptedAt)).")
        }
        if let succeededAt = foregroundAutoRunStatus.succeededAt {
            messages.append("Last success: \(formattedForegroundDate(succeededAt)).")
        }
        if let trigger = foregroundAutoRunStatus.trigger, !trigger.isEmpty {
            messages.append("Last trigger: \(trigger.replacingOccurrences(of: "_", with: " ")).")
        }
        if foregroundAutoRunStatus.failureCount > 0 {
            messages.append("Retry count: \(foregroundAutoRunStatus.failureCount).")
        }
        return messages
    }

    private func retryStatusMetadata() -> [String] {
        var messages: [String] = []
        if storedRetrySnapshot.pendingLocalChanges > 0 {
            messages.append("Pending local changes: \(storedRetrySnapshot.pendingLocalChanges).")
        }
        if storedRetrySnapshot.retriablePending > 0 {
            messages.append("Retriable pending changes: \(storedRetrySnapshot.retriablePending).")
        }
        if storedRetrySnapshot.nonRetriablePending > 0 {
            messages.append("Pending changes needing review: \(storedRetrySnapshot.nonRetriablePending).")
        }
        if let nextRetryAt = storedRetrySnapshot.nextRetryAt {
            messages.append("Next pending-change retry: \(formattedForegroundDate(nextRetryAt)).")
        }
        if let lastRetryReason = storedRetrySnapshot.lastRetryReason {
            messages.append("Last pending-change retry reason: \(friendlyRetryReason(lastRetryReason)).")
        }
        return messages
    }

    private var foregroundRefreshTint: Color {
        switch foregroundRefreshStatus.outcome {
        case .none:
            return .secondary
        case .skipped:
            return ClinicVAColor.statusDueSoon
        case .refreshed:
            return ClinicVAColor.statusCompleted
        case .failed:
            return ClinicVAColor.statusLate
        }
    }

    private func foregroundRefreshMetadata() -> [String] {
        var messages: [String] = []
        if let evaluatedAt = foregroundRefreshStatus.evaluatedAt {
            messages.append("Last web refresh check: \(formattedForegroundDate(evaluatedAt)).")
        }
        if let attemptedAt = foregroundRefreshStatus.attemptedAt {
            messages.append("Last web refresh network attempt: \(formattedForegroundDate(attemptedAt)).")
        }
        if let succeededAt = foregroundRefreshStatus.succeededAt {
            messages.append("Last web refresh success: \(formattedForegroundDate(succeededAt)).")
        }
        if let trigger = foregroundRefreshStatus.trigger, !trigger.isEmpty {
            messages.append("Last web refresh trigger: \(trigger.replacingOccurrences(of: "_", with: " ")).")
        }
        if foregroundRefreshStatus.failureCount > 0 {
            messages.append("Web refresh retry count: \(foregroundRefreshStatus.failureCount).")
        }
        return messages
    }

    private var backgroundRefreshTint: Color {
        switch backgroundRefreshStatus.outcome {
        case .none:
            return .secondary
        case .skipped:
            return ClinicVAColor.statusDueSoon
        case .refreshed:
            return ClinicVAColor.statusCompleted
        case .failed:
            return ClinicVAColor.statusLate
        }
    }

    private var backgroundUploadTint: Color {
        switch backgroundUploadStatus.outcome {
        case .none:
            return .secondary
        case .skipped:
            return ClinicVAColor.statusDueSoon
        case .refreshed:
            return ClinicVAColor.statusCompleted
        case .failed:
            return ClinicVAColor.statusLate
        }
    }

    private func backgroundRefreshMetadata() -> [String] {
        var messages: [String] = []
        if settings.backgroundPullRefreshEnabled {
            messages.append("Background refresh: On. iOS controls exact timing.")
        } else {
            messages.append("Background refresh: Off. No background task is scheduled.")
        }
        if settings.backgroundUploadRetryEnabled {
            messages.append("Background pending upload: On for due ledger retries after a baseline only.")
        } else {
            messages.append("Background pending upload: Off.")
        }
        if let evaluatedAt = backgroundRefreshStatus.evaluatedAt {
            messages.append("Last background check: \(formattedForegroundDate(evaluatedAt)).")
        } else {
            messages.append("Last background check: Never.")
        }
        if let attemptedAt = backgroundRefreshStatus.attemptedAt {
            messages.append("Last background network attempt: \(formattedForegroundDate(attemptedAt)).")
        }
        if let succeededAt = backgroundRefreshStatus.succeededAt {
            messages.append("Last background success: \(formattedForegroundDate(succeededAt)).")
        }
        if let trigger = backgroundRefreshStatus.trigger, !trigger.isEmpty {
            messages.append("Last background trigger: \(trigger.replacingOccurrences(of: "_", with: " ")).")
        }
        if backgroundRefreshStatus.failureCount > 0 {
            messages.append("Background refresh retry count: \(backgroundRefreshStatus.failureCount).")
        }
        return messages
    }

    private func backgroundUploadMetadata() -> [String] {
        var messages: [String] = []
        if let evaluatedAt = backgroundUploadStatus.evaluatedAt {
            messages.append("Last pending upload check: \(formattedForegroundDate(evaluatedAt)).")
        } else {
            messages.append("Last pending upload check: Never.")
        }
        if let succeededAt = backgroundUploadStatus.succeededAt {
            messages.append("Last pending upload success: \(formattedForegroundDate(succeededAt)).")
        }
        if let trigger = backgroundUploadStatus.trigger, !trigger.isEmpty {
            messages.append("Last pending upload trigger: \(trigger.replacingOccurrences(of: "_", with: " ")).")
        }
        if !backgroundUploadStatus.isEmpty {
            messages.append("Prepared: \(backgroundUploadStatus.prepared).")
            messages.append("Accepted: \(backgroundUploadStatus.accepted).")
            messages.append("Conflicts: \(backgroundUploadStatus.conflicts).")
            messages.append("Rejected: \(backgroundUploadStatus.rejected).")
        }
        return messages
    }

    private func formattedForegroundDate(_ date: Date) -> String {
        date.formatted(date: .abbreviated, time: .shortened)
    }

    private func friendlyRetryReason(_ reason: String) -> String {
        if let category = WebCDLSyncRetryCategory(rawValue: reason) {
            return category.userMessage
        }
        return reason.replacingOccurrences(of: "_", with: " ")
    }

    private func storedPendingReviewMessages() -> [String] {
        let grouped = Dictionary(grouping: storedPendingItems, by: { friendlyPendingReason($0.reason) })
        return grouped
            .map { reason, items in
                var message = "\(items.count) \(items.count == 1 ? "item" : "items"): \(reason)."
                let fields = Array(Set(items.flatMap(\.fieldNamesChanged))).sorted()
                if !fields.isEmpty {
                    let visibleFields = fields.prefix(6).joined(separator: ", ")
                    let extraCount = max(0, fields.count - 6)
                    message += " Fields: \(visibleFields)"
                    if extraCount > 0 {
                        message += " and \(extraCount) more"
                    }
                    message += "."
                }
                return message
            }
            .sorted()
    }

    private func friendlyPendingReason(_ reason: String) -> String {
        switch reason {
        case "additional_pull_page_pending":
            return "more server pull pages remain"
        case "server_restored":
            return "a restored web version needs review"
        case "local_changes_pending", "local_changes_pending_before_apply":
            return "local iPhone edits need review"
        case "local_record_already_exists_before_apply":
            return "a server insert matched an existing local case"
        case "local_record_missing_before_apply", "local_record_missing_after_previous_sync":
            return "a server update could not find its local case"
        case "server_archive_after_push":
            return "a server archive appeared after pushing local changes"
        case "server_archive_waiting_for_local_review":
            return "a server archive is waiting because this iPhone has local-only data or edits"
        case "server_archive_waiting_to_apply":
            return "a server archive is waiting to apply"
        case "server_archived_untracked_local_record":
            return "a server archive found an untracked local record"
        case "server_change_after_push":
            return "a server change appeared after pushing local changes"
        case "server_insert_waiting_to_apply":
            return "a server insert is waiting to apply"
        case "server_update_waiting_to_apply":
            return "a server update is waiting to apply"
        default:
            return reason.replacingOccurrences(of: "_", with: " ")
        }
    }
}

private struct PendingConflictResolution: Identifiable {
    var item: WebCDLSyncConflictReviewItem
    var choice: WebCDLSyncConflictResolutionChoice
    var scope: WebCDLSyncConnectionSettings.ArchiveRoleScope?

    var confirmsMissingCaseArchive: Bool {
        choice == .useWebVersion && item.rawReason == "server_missing_after_rebaseline"
    }

    var confirmationMessage: String? {
        if confirmsMissingCaseArchive {
            return "The web feed did not return this case. Remove the case and its local attachments from this iPhone? The audit history is kept."
        }
        if choice == .useWebVersion && item.isRestoredArchive {
            return "The restored web copy is archived. Remove this case and its local attachments from this iPhone?"
        }
        if choice == .useIPhoneVersion && item.rawReason == "server_missing_after_rebaseline" {
            return "Send the iPhone copy back to the web?"
        }
        return choice.confirmationMessage
    }

    var id: String {
        "\(item.id)-\(choice.rawValue)"
    }
}

extension View {
    func caseLabSignInPrompt(isPresented: Binding<Bool>) -> some View {
        modifier(CaseLabSignInPrompt(isPresented: isPresented))
    }
}

private struct CaseLabSignInPrompt: ViewModifier {
    @Binding var isPresented: Bool
    @State private var showWebSync = false

    func body(content: Content) -> some View {
        content
            .alert("Sign in required", isPresented: $isPresented) {
                Button("Sign in") { showWebSync = true }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Sign in to Web Sync to save case and lab changes. Your draft stays open.")
            }
            .sheet(isPresented: $showWebSync) {
                NavigationStack {
                    WebCDLSyncSettingsView()
                }
            }
    }
}

#Preview {
    NavigationStack {
        WebCDLSyncSettingsView()
    }
}
