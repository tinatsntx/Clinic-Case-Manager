import SwiftUI
import UIKit

struct ImprovementSettingsView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var updateError: String?
    /// The live queued count and exact set-aside file names the opt-out dialog shows; passed back for revalidation.
    @State private var pendingOptOut: ImprovementOptOutConfirmation?
    @State private var pendingLegacyConfirmation: LegacyConfirmation?
    /// Move-only set-aside of a queue file this version can't read (never deletes). Carries the count and bytes
    /// digest shown, so only that exact file is moved.
    @State private var pendingUnreadableSetAside: UnreadableSetAside?

    private struct UnreadableSetAside: Equatable {
        let count: Int
        let digest: String
    }
    @ObservedObject private var runner = ImprovementUploadRunner.shared

    /// What the user is asked to confirm: the exact count of unstamped events and the account they will be
    /// stamped with. The account display comes from the same access token as the identity (never the editable
    /// local label); both are re-derived when the user confirms. `noIdentityCount` of them were recorded while no
    /// account was signed in; the rest were queued before this iPhone recorded capture identities.
    private struct LegacyConfirmation: Equatable {
        let count: Int
        let noIdentityCount: Int
        let account: ImprovementCaptureAccount

        var message: String {
            let noIdentity = min(max(0, noIdentityCount), count)
            return ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: count - noIdentity, noIdentityCount: noIdentity)
        }
    }

    var body: some View {
        Form {
            if let status = runner.statusSnapshot {
                collectionSection(status)
                queueSection(status)
                configurationSection(status)
                ImprovementConfigurationSection(outboxStatus: status)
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
            presenting: pendingOptOut
        ) { pending in
            Button(
                ImprovementQueueCopy.optOutButton(count: pending.queuedEventCount, setAsideFileCount: pending.setAsideFileNames.count),
                role: .destructive
            ) {
                confirmOptOut(pending)
            }
            Button("Keep collecting", role: .cancel) {
                pendingOptOut = nil
            }
        } message: { pending in
            Text(ImprovementQueueCopy.optOutMessage(count: pending.queuedEventCount, setAsideFileCount: pending.setAsideFileNames.count))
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
            Text(confirmation.message)
        }
        .confirmationDialog(
            "Turn off collection?",
            isPresented: unreadableOptOutDialogBinding,
            titleVisibility: .visible,
            presenting: pendingUnreadableSetAside
        ) { pending in
            Button(ImprovementQueueCopy.unreadableOptOutButton(count: pending.count), role: .destructive) {
                confirmUnreadableSetAside(pending)
            }
            Button("Keep collecting", role: .cancel) {
                pendingUnreadableSetAside = nil
            }
        } message: { pending in
            Text(ImprovementQueueCopy.unreadableOptOutMessage(count: pending.count))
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
                if status.storageUnavailableReason == .unreadableByThisVersion {
                    // The only way an unreadable file leaves its place: moved aside on this iPhone, never deleted.
                    Button("Turn off collection and set queue aside", role: .destructive) {
                        updateError = nil
                        // The digest is required: without it the exact file shown cannot be confirmed.
                        guard let digest = status.unreadableFileDigest else {
                            runner.refreshStatus()
                            return
                        }
                        pendingUnreadableSetAside = UnreadableSetAside(
                            count: status.unreadableEventCount,
                            digest: digest
                        )
                    }
                    .disabled(runner.isUploading || status.unreadableFileDigest == nil)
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
                            ? "Collection paused: this iPhone's improvement queue is full (\(ImprovementQueueCopy.eventCount(status.queuedEventCount))). \(ImprovementQueueCopy.unsentRetention) Upload to resume."
                            : "Collection paused: this iPhone's improvement queue is full (\(ImprovementQueueCopy.eventCount(status.queuedEventCount))). \(ImprovementQueueCopy.unsentRetention) No queued event can be uploaded right now, so uploading may not free space."
                    )
                        .font(.footnote)
                        .foregroundStyle(ClinicVAColor.statusLate)
                }
            }
            // Derived from the set-aside sibling files on disk, so shown after relaunch and while unavailable too.
            if status.corruptFileSetAsideCount > 0 {
                Text(ImprovementQueueCopy.damagedQueueSetAside)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if status.unreadableFileSetAsideCount > 0 {
                Text(ImprovementQueueCopy.unreadableQueueSetAside)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            LabeledContent("Queued events", value: "\(queuedEventCountForDisplay(status))")
            if !status.storageUnavailable, status.heldOutsideServerWindowCount > 0 {
                Text(ImprovementQueueCopy.outsideServerWindowLabel(status.heldOutsideServerWindowCount))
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
                if status.awaitingLegacyEventCount > 0 {
                    Text(ImprovementQueueCopy.awaitingLegacyLabel(status.awaitingLegacyEventCount))
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if status.awaitingNoIdentityEventCount > 0 {
                    Text(ImprovementQueueCopy.awaitingNoIdentityLabel(status.awaitingNoIdentityEventCount))
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                Button("Confirm account for earlier events") {
                    beginLegacyConfirmation(
                        count: status.awaitingConfirmationEventCount,
                        noIdentityCount: status.awaitingNoIdentityEventCount
                    )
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
                // Live count and exact set-aside names, captured together (never the cached snapshot).
                guard let confirmation = ImprovementEventOutbox.shared.optOutConfirmation() else {
                    updateError = unavailableMessage
                    runner.refreshStatus()
                    return
                }
                if confirmation.queuedEventCount == 0 && confirmation.setAsideFileNames.isEmpty {
                    // No dialog: the outbox re-checks under the lock and refuses (setAsideFilesChanged) if any
                    // event or set-aside file appeared, which re-shows the dialog below.
                    applyCollectionChange { try ImprovementEventOutbox.shared.setCollectionEnabled(false) }
                } else {
                    // Toggle stays on (getter reads status) until the user confirms deletion. Set-aside files are
                    // removed only through this confirmed dialog, which names exactly them.
                    pendingOptOut = confirmation
                }
            }
        )
    }

    private var optOutDialogBinding: Binding<Bool> {
        Binding(
            get: { pendingOptOut != nil },
            set: { isPresented in
                if !isPresented { pendingOptOut = nil }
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

    private var unreadableOptOutDialogBinding: Binding<Bool> {
        Binding(
            get: { pendingUnreadableSetAside != nil },
            set: { isPresented in
                if !isPresented { pendingUnreadableSetAside = nil }
            }
        )
    }

    private func beginLegacyConfirmation(count: Int, noIdentityCount: Int) {
        // Identity and display come from one read of the saved session's access token (P2).
        guard let account = ImprovementCaptureIdentity.savedConnectionAccount() else {
            updateError = ImprovementQueueCopy.signInToVerifyAccount
            runner.refreshStatus()
            return
        }
        updateError = nil
        pendingLegacyConfirmation = LegacyConfirmation(count: count, noIdentityCount: noIdentityCount, account: account)
    }

    /// Moves the unreadable queue file aside (never deletes it) and turns collection off, only for the exact file
    /// shown (count and bytes digest). Uses only the move-only outbox operation, never the deleting opt-out, so a
    /// queue that became readable is never purged here. Any mismatch leaves the file in place and collection unchanged.
    private func confirmUnreadableSetAside(_ pending: UnreadableSetAside) {
        pendingUnreadableSetAside = nil
        do {
            try ImprovementEventOutbox.shared.setAsideUnreadableQueueFile(
                confirmedEventCount: pending.count,
                expectedDigest: pending.digest
            )
            updateError = nil
        } catch ImprovementOutboxError.unreadableQueueFileChanged {
            updateError = ImprovementQueueCopy.unreadableQueueFileChanged
        } catch ImprovementOutboxError.storageUnavailable {
            updateError = unavailableMessage
        } catch {
            updateError = "Could not set the queue file aside. It is kept in place and collection is unchanged."
        }
        runner.refreshStatus()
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
            // Cheap counts (no encoding) so the re-asked message names the right kinds of events.
            let noIdentityCount = ImprovementEventOutbox.shared
                .uploadCounts(eligibility: .captureIdentity(account.identity)).awaitingNoIdentity
            DispatchQueue.main.async {
                pendingLegacyConfirmation = currentCount > 0
                    ? LegacyConfirmation(count: currentCount, noIdentityCount: noIdentityCount, account: account)
                    : nil
            }
        } catch ImprovementOutboxError.storageUnavailable {
            updateError = unavailableMessage
        } catch {
            updateError = "Could not confirm the earlier events. Nothing was changed."
        }
        runner.refreshStatus()
    }

    /// Passes back exactly what the dialog showed; the outbox revalidates the count and the set-aside names.
    private func confirmOptOut(_ pending: ImprovementOptOutConfirmation) {
        pendingOptOut = nil
        applyCollectionChange {
            try ImprovementEventOutbox.shared.setCollectionEnabled(
                false,
                confirmedDeletionOfQueuedEventCount: pending.queuedEventCount,
                expectedSetAsideFileNames: pending.setAsideFileNames
            )
        }
    }

    /// After a refusal (nothing was changed): re-shows the dialog with fresh numbers and names, or, when nothing is
    /// left to confirm, completes the user's opt-out via the unconfirmed path (re-checked under the lock) once.
    private func reaskOptOut(_ fresh: ImprovementOptOutConfirmation?, afterUnconfirmedRetry: Bool) {
        updateError = nil
        switch ImprovementOptOutRetryDecision.after(refusalWith: fresh, afterUnconfirmedRetry: afterUnconfirmedRetry) {
        case let .reask(fresh):
            DispatchQueue.main.async { pendingOptOut = fresh }
        case .performUnconfirmedOptOut:
            pendingOptOut = nil
            applyCollectionChange(isUnconfirmedRetry: true) {
                try ImprovementEventOutbox.shared.setCollectionEnabled(false)
            }
        case .unavailable:
            pendingOptOut = nil
            updateError = unavailableMessage
        case .unchanged:
            pendingOptOut = nil
            updateError = "Could not update local collection settings. Collection is unchanged."
        }
    }

    private func applyCollectionChange(
        isUnconfirmedRetry: Bool = false,
        _ change: () throws -> ImprovementOptOutOutcome
    ) {
        do {
            let outcome = try change()
            // An incomplete set-aside cleanup (removal or folder listing failed) gets a retry message.
            updateError = ImprovementQueueCopy.setAsideCleanupIncomplete(outcome)
        } catch ImprovementOutboxError.queuedEventDeletionNotConfirmed(_) {
            // The queue changed since the dialog was shown; nothing was deleted. Ask again with fresh values.
            reaskOptOut(ImprovementEventOutbox.shared.optOutConfirmation(), afterUnconfirmedRetry: isUnconfirmedRetry)
        } catch let ImprovementOutboxError.setAsideFilesChanged(current) {
            // The set-aside files changed (or appeared on the no-dialog path); nothing was deleted or turned off.
            reaskOptOut(current, afterUnconfirmedRetry: isUnconfirmedRetry)
        } catch ImprovementOutboxError.storageUnavailable {
            updateError = unavailableMessage
        } catch {
            updateError = "Could not update local collection settings. Collection is unchanged."
        }
        runner.refreshStatus()
    }
}
