import SwiftUI
import UIKit

struct ImprovementSettingsView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var updateError: String?
    @State private var pendingOptOutCount: Int?
    @State private var pendingLegacyConfirmation: LegacyConfirmation?
    @ObservedObject private var runner = ImprovementUploadRunner.shared

    /// What the user is asked to confirm: the exact count of unstamped events and the account they will be
    /// stamped with. The account display comes from the same access token as the identity (never the editable
    /// local label); both are re-derived when the user confirms.
    private struct LegacyConfirmation: Equatable {
        let count: Int
        let account: ImprovementCaptureAccount
    }

    var body: some View {
        Form {
            if let status = runner.statusSnapshot {
                collectionSection(status)
                queueSection(status)
                configurationSection(status)
            } else {
                Section("Local queue") {
                    ProgressView("Loading local queue")
                }
            }
        }
        .navigationTitle("Improvement")
        .navigationBarTitleDisplayMode(.inline)
        // Status is computed off the main actor; during a run the queued count comes from published progress (F2).
        .onAppear { runner.refreshStatus() }
        // P3: an unavailable snapshot recovers while the screen stays open (status() retries the load lazily).
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { runner.refreshStatus() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.protectedDataDidBecomeAvailableNotification)) { _ in
            runner.refreshStatus()
        }
        .confirmationDialog(
            "Turn off collection?",
            isPresented: optOutDialogBinding,
            titleVisibility: .visible,
            presenting: pendingOptOutCount
        ) { count in
            Button(ImprovementQueueCopy.optOutButton(count: count), role: .destructive) {
                confirmOptOut(count)
            }
            Button("Keep collecting", role: .cancel) {
                pendingOptOutCount = nil
            }
        } message: { count in
            Text(ImprovementQueueCopy.optOutMessage(count: count))
        }
        .confirmationDialog(
            pendingLegacyConfirmation.map {
                ImprovementQueueCopy.legacyConfirmTitle(count: $0.count, accountLabel: $0.account.accountDisplay)
            } ?? "",
            isPresented: legacyDialogBinding,
            titleVisibility: .visible,
            presenting: pendingLegacyConfirmation
        ) { confirmation in
            Button(ImprovementQueueCopy.legacyConfirmTitle(count: confirmation.count, accountLabel: confirmation.account.accountDisplay)) {
                confirmLegacyEvents(confirmation)
            }
            Button("Not now", role: .cancel) {
                pendingLegacyConfirmation = nil
            }
        } message: { confirmation in
            Text(ImprovementQueueCopy.legacyConfirmMessage(count: confirmation.count))
        }
    }

    @ViewBuilder
    private func collectionSection(_ status: ImprovementOutboxStatus) -> some View {
        Section("Collection") {
            Toggle("Help improve import workflow", isOn: collectionBinding(status))
                .disabled(runner.isUploading || status.storageUnavailable)
            Text("Only fixed operational categories are queued on this device. Names, patient identifiers, images, OCR, notes, raw values, and AI responses are excluded.")
                .font(.footnote)
                .foregroundStyle(.secondary)
            if let updateError {
                Text(updateError)
                    .font(.footnote)
                    .foregroundStyle(ClinicVAColor.statusLate)
            }
        }
    }

    @ViewBuilder
    private func queueSection(_ status: ImprovementOutboxStatus) -> some View {
        Section("Local queue") {
            if status.storageUnavailable {
                // F4/P1: the file could not be read or decoded. Not "Collection off": nothing was turned off or deleted.
                LabeledContent("Collection", value: "Unavailable")
                Text(ImprovementQueueCopy.unavailableMessage(status.storageUnavailableReason))
                    .font(.footnote)
                    .foregroundStyle(ClinicVAColor.statusLate)
                Button("Retry") {
                    updateError = nil
                    runner.refreshStatus()
                }
            } else {
                LabeledContent(
                    "Collection",
                    value: status.collectionEnabled ? (status.collectionPausedForStorage ? "Paused (storage full)" : "On") : "Off"
                )
                if status.collectionEnabled, status.collectionPausedForStorage {
                    // The storage cap never deletes queued events; it only stops new ones until uploads are acknowledged.
                    Text(
                        status.eligibleEventCount > 0
                            ? "Collection paused: this iPhone's improvement queue is full (\(ImprovementQueueCopy.eventCount(status.queuedEventCount))). Nothing has been deleted. Upload to resume."
                            : "Collection paused: this iPhone's improvement queue is full (\(ImprovementQueueCopy.eventCount(status.queuedEventCount))). Nothing has been deleted. No queued event can be uploaded right now, so uploading may not free space."
                    )
                        .font(.footnote)
                        .foregroundStyle(ClinicVAColor.statusLate)
                }
            }
            LabeledContent("Queued events", value: "\(queuedEventCountForDisplay(status))")
            if !status.storageUnavailable, status.heldOutsideServerWindowCount > 0 {
                Text("\(ImprovementQueueCopy.eventCount(status.heldOutsideServerWindowCount)) \(status.heldOutsideServerWindowCount == 1 ? "is" : "are") older than the server's 90-day window. They are kept on this iPhone and won't be uploaded.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if status.heldOtherIdentityEventCount > 0 {
                Text(ImprovementQueueCopy.heldLabel(status.heldOtherIdentityEventCount))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if status.awaitingConfirmationEventCount > 0 {
                Text(ImprovementQueueCopy.awaitingLabel(status.awaitingConfirmationEventCount))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                Button("Confirm account for earlier events") {
                    beginLegacyConfirmation(count: status.awaitingConfirmationEventCount)
                }
                .disabled(runner.isUploading || status.storageUnavailable || !status.currentIdentityAvailable)
            }
            if !status.storageUnavailable, !status.currentIdentityAvailable, status.queuedEventCount > 0 {
                Text(ImprovementQueueCopy.signInToVerifyAccount)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            LabeledContent("Queue storage", value: ByteCountFormatter.string(fromByteCount: Int64(status.queuedByteCount), countStyle: .file))
            LabeledContent("Reserved batch", value: "\(status.activeBatchEventCount)")
            LabeledContent("Upload", value: runner.lastRun?.statusLabel ?? status.uploadStatus)
            Button {
                runner.start()
            } label: {
                Label(runner.isUploading ? "Uploading" : "Upload now", systemImage: "arrow.up.circle")
            }
            .disabled(
                runner.isUploading || status.storageUnavailable || !status.collectionEnabled ||
                    status.queuedEventCount == 0 || status.eligibleEventCount == 0
            )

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
    }

    @ViewBuilder
    private func configurationSection(_ status: ImprovementOutboxStatus) -> some View {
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

    /// During a run the snapshot is not refreshed per batch; the published progress carries the remaining count.
    private func queuedEventCountForDisplay(_ status: ImprovementOutboxStatus) -> Int {
        guard runner.isUploading, let progress = runner.progress else { return status.queuedEventCount }
        return progress.remainingEventCount
    }

    private func collectionBinding(_ status: ImprovementOutboxStatus) -> Binding<Bool> {
        Binding(
            get: { status.collectionEnabled },
            set: { enabled in
                if enabled {
                    applyCollectionChange { try ImprovementEventOutbox.shared.setCollectionEnabled(true) }
                    return
                }
                let counts = ImprovementEventOutbox.shared.uploadCounts(eligibility: .unrestricted)
                guard !counts.storageUnavailable else {
                    updateError = unavailableMessage
                    runner.refreshStatus()
                    return
                }
                if counts.queued == 0 {
                    applyCollectionChange { try ImprovementEventOutbox.shared.setCollectionEnabled(false) }
                } else {
                    // Toggle stays on (getter reads status) until the user confirms deletion.
                    pendingOptOutCount = counts.queued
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

    private var legacyDialogBinding: Binding<Bool> {
        Binding(
            get: { pendingLegacyConfirmation != nil },
            set: { isPresented in
                if !isPresented { pendingLegacyConfirmation = nil }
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

    /// Reason-aware copy from the latest snapshot (no I/O on the main actor).
    private var unavailableMessage: String {
        ImprovementQueueCopy.unavailableMessage(runner.statusSnapshot?.storageUnavailableReason)
    }

    private func beginLegacyConfirmation(count: Int) {
        // Identity and display come from one read of the saved session's access token (P2).
        guard let account = ImprovementCaptureIdentity.savedConnectionAccount() else {
            updateError = ImprovementQueueCopy.signInToVerifyAccount
            runner.refreshStatus()
            return
        }
        updateError = nil
        pendingLegacyConfirmation = LegacyConfirmation(count: count, account: account)
    }

    /// Stamps the earlier (unstamped) events with the account shown in the dialog, only if the re-derived current
    /// capture identity still equals the one shown and the count is unchanged. Never deletes anything.
    private func confirmLegacyEvents(_ confirmation: LegacyConfirmation) {
        pendingLegacyConfirmation = nil
        let current = ImprovementCaptureIdentity.savedConnectionAccount()
        guard ImprovementCaptureIdentity.confirmationStillValid(shown: confirmation.account, current: current) else {
            updateError = "The signed-in account changed. Nothing was confirmed."
            runner.refreshStatus()
            return
        }
        do {
            try ImprovementEventOutbox.shared.confirmUnstampedEvents(
                expectedCount: confirmation.count,
                as: confirmation.account.identity
            )
            updateError = nil
        } catch let ImprovementOutboxError.unstampedConfirmationStale(currentCount) {
            // The count changed since the dialog was shown; nothing was stamped. Ask again with the current count
            // and the freshly derived account.
            updateError = nil
            let account = current ?? confirmation.account
            DispatchQueue.main.async {
                pendingLegacyConfirmation = currentCount > 0
                    ? LegacyConfirmation(count: currentCount, account: account)
                    : nil
            }
        } catch ImprovementOutboxError.storageUnavailable {
            updateError = unavailableMessage
        } catch {
            updateError = "Could not confirm the earlier events. Nothing was changed."
        }
        runner.refreshStatus()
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
        } catch ImprovementOutboxError.storageUnavailable {
            updateError = unavailableMessage
        } catch {
            updateError = "Could not update local collection settings. Collection is unchanged."
        }
        runner.refreshStatus()
    }
}
