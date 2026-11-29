import SwiftUI
import UniformTypeIdentifiers
import UIKit

@MainActor
struct StoreRecoveryView: View {
    private struct Backup: Identifiable {
        let url: URL
        let encrypted: Bool
        var id: URL { url }
    }

    private enum AdminRecoveryStep {
        case introduction
        case confirmMove
        case confirmUnavailablePhotoFolder
    }

    let bootstrap: AppContainerBootstrap
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @State private var isUnlocked = false
    @State private var copiedCode = false
    @State private var message: String?
    @State private var showsPicker = false
    @State private var pickedURL: URL?
    @State private var selectedBackup: Backup?
    @State private var passphrase = ""
    @State private var backupError: String?
    @State private var showsAdminConfirmation = false
    @State private var adminRecoveryStep = AdminRecoveryStep.introduction

    private var requiresAppLock: Bool {
        AppLockConfiguration.isRequired && !AppUITestConfiguration.isEnabled
    }

    private var isLocked: Bool { requiresAppLock && !isUnlocked }
    private var showsEngineering: Bool { syncSettings.staffVisibility.showsEngineering }

    var body: some View {
        ZStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Recover records")
                        .font(.title2.bold())
                        .accessibilityAddTraits(.isHeader)
                    Text("Clinic Case Manager could not open the records on this phone. Nothing has been deleted.")

                    if let code = bootstrap.supportCode {
                        Text("Support code").font(.headline)
                        Text(code)
                            .font(.body.monospaced())
                            .accessibilityIdentifier("storeRecovery.supportCode")
                        Button(copiedCode ? "Support code copied" : "Copy support code") {
                            UIPasteboard.general.string = code
                            copiedCode = true
                        }
                    }

                    if bootstrap.canRestore {
                        Text("The records on this phone have been set aside. Choose a backup to restore your records.")
                        Button("Restore from backup", action: chooseBackup)
                            .buttonStyle(.borderedProminent)
                    } else {
                        Button("Try again") {
                            perform { try bootstrap.retryOpen() }
                        }
                        .buttonStyle(.borderedProminent)

                        if bootstrap.staffQuarantineRefusal == nil {
                            Text("Starting fresh keeps the original records on this phone. You will need a backup to continue.")
                                .font(.footnote)
                            Button("Set aside and start fresh") {
                                perform { try bootstrap.quarantineAndOpenFresh() }
                            }
                            .buttonStyle(.bordered)
                        }

                        if showsEngineering {
                            Button("Admin: move aside anyway") {
                                adminRecoveryStep = .introduction
                                showsAdminConfirmation = true
                            }
                            .buttonStyle(.bordered)
                        }
                    }

                    if let detail = message ?? bootstrap.staffQuarantineRefusal {
                        Text(detail).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: 540, alignment: .leading)
                .padding(24)
                .frame(maxWidth: .infinity)
            }
            .allowsHitTesting(!isLocked)
            .accessibilityHidden(isLocked)

            if isLocked {
                ClinicVAColor.background.ignoresSafeArea()
            }
        }
        .background {
            if requiresAppLock {
                AppLockWindow(isUnlocked: $isUnlocked)
            }
        }
        .task(id: scenePhase == .active && !isLocked ? syncSettings.archiveRoleScope : nil) {
            guard scenePhase == .active, !isLocked, syncSettings.archiveRoleScope != nil else { return }
            await syncSettings.monitorArchiveRole()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                clearBackup()
                pickedURL = nil
                showsPicker = false
                showsAdminConfirmation = false
            }
        }
        .onChange(of: showsEngineering) { _, allowed in
            if !allowed { showsAdminConfirmation = false }
        }
        .onChange(of: bootstrap.supportCode) { _, _ in copiedCode = false }
        .sheet(isPresented: $showsPicker, onDismiss: inspectPickedBackup) {
            DocumentOpenPicker(contentTypes: [
                UTType(exportedAs: BackupEncryption.typeIdentifier, conformingTo: .package), .folder, .json
            ]) { urls in
                pickedURL = urls.first
                showsPicker = false
            } onCancel: {
                showsPicker = false
            }
        }
        .sheet(item: $selectedBackup, onDismiss: clearBackup) { backup in
            backupPrompt(for: backup)
        }
        .sheet(isPresented: $showsAdminConfirmation) {
            adminConfirmation
        }
    }

    private func perform(_ action: () throws -> Void) {
        message = nil
        do {
            try action()
        } catch {
            if bootstrap.canRestore { return }
            message = (error as? StoreRecoveryError)?.errorDescription ??
                bootstrap.staffQuarantineRefusal ?? "The records could not be opened. Try again or share the support code with support."
        }
    }

    private func chooseBackup() {
        message = nil
        #if DEBUG && targetEnvironment(simulator)
        if let fixture = bootstrap.syntheticRecoveryBackup {
            pickedURL = fixture
            inspectPickedBackup()
            return
        }
        #endif
        showsPicker = true
    }

    private func inspectPickedBackup() {
        guard let url = pickedURL else { return }
        pickedURL = nil
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        selectedBackup = Backup(url: url, encrypted: AppBackupService.isEncryptedBackup(at: url))
    }

    private func backupPrompt(for backup: Backup) -> some View {
        NavigationStack {
            Form {
                if backup.encrypted {
                    SecureField("Backup passphrase", text: $passphrase)
                        .textContentType(.password)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } else {
                    Text("Restore the records from the backup you selected?")
                }
                if let backupError {
                    Text(backupError)
                        .foregroundStyle(.secondary)
                        .accessibilityIdentifier("storeRecovery.backupError")
                }
                Button("Restore") {
                    let enteredPassphrase = backup.encrypted ? passphrase : nil
                    passphrase = ""
                    backupError = nil
                    do {
                        try bootstrap.restoreIntoFresh(from: backup.url, passphrase: enteredPassphrase)
                        clearBackup()
                    } catch AppBackupError.encryptedBackupUnreadable {
                        backupError = "The passphrase is incorrect or the backup is damaged. Your records have been kept."
                    } catch {
                        backupError = "This backup could not be restored. Your records have been kept."
                    }
                }
                .disabled(backup.encrypted && passphrase.isEmpty)
            }
            .navigationTitle(backup.encrypted ? "Enter backup passphrase" : "Restore backup")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", action: clearBackup)
                }
            }
        }
    }

    private func clearBackup() {
        selectedBackup = nil
        passphrase = ""
        backupError = nil
    }

    private func moveRecordsAsAdmin(allowUnverifiedExternalPhotoFolder: Bool = false) {
        guard showsEngineering, !isLocked else { return }
        message = nil
        do {
            try bootstrap.quarantineAnywayForSupport(
                allowUnverifiedExternalPhotoFolder: allowUnverifiedExternalPhotoFolder
            )
        } catch StoreRecoveryError.externalPhotoFolderUnavailable {
            adminRecoveryStep = .confirmUnavailablePhotoFolder
            return
        } catch {
            if !bootstrap.canRestore {
                message = (error as? StoreRecoveryError)?.errorDescription ?? bootstrap.staffQuarantineRefusal ??
                    "The records could not be opened. Try again or share the support code with support."
            }
        }
        showsAdminConfirmation = false
    }

    private var adminConfirmation: some View {
        NavigationStack {
            Form {
                switch adminRecoveryStep {
                case .introduction:
                    Text("This action moves the current records aside and keeps them on this phone. You will need to restore from a backup to use the app again.")
                    Button("Continue") { adminRecoveryStep = .confirmMove }
                case .confirmMove:
                    Text("Confirm that you want to move the records aside. The current records will be kept on this phone. You will need a backup to continue.")
                    Button("Move records aside") { moveRecordsAsAdmin() }
                        .disabled(!showsEngineering || isLocked)
                case .confirmUnavailablePhotoFolder:
                    Text("The photo folder in Files is unavailable, so the app cannot list the photos in it. If you continue, photo cleanup will be paused to protect photos that the records may use.")
                    Button("Continue with Files folder unavailable") {
                        moveRecordsAsAdmin(allowUnverifiedExternalPhotoFolder: true)
                    }
                    .disabled(!showsEngineering || isLocked)
                }
            }
            .navigationTitle("Admin recovery")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showsAdminConfirmation = false }
                }
            }
        }
    }
}
