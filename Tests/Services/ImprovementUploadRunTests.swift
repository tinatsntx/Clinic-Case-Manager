import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class ImprovementUploadRunTests: XCTestCase {
    private var defaults: UserDefaults!
    private var defaultsSuiteName: String!

    override func setUpWithError() throws {
        defaultsSuiteName = "ImprovementUploadRunTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        defaults = nil
        defaultsSuiteName = nil
    }

    func testEveryOutcomeWithRemainingEventsSaysTheyRemainOnDevice() {
        for reason in ImprovementUploadStopReason.allCases {
            let partial = ImprovementUploadRunOutcome.partial(progress(2, 150, 50, 150), stoppedBy: reason)
            XCTAssertTrue(partial.isFailure)
            XCTAssertTrue(partial.message.hasPrefix("Server confirmed 200 events in 2 batches, then stopped: \(reason.sentence)"), partial.message)
            XCTAssertTrue(partial.message.hasSuffix(" 150 queued events remain on this device."), partial.message)

            let failedOne = ImprovementUploadRunOutcome.failed(reason, remainingEventCount: 1)
            XCTAssertTrue(failedOne.isFailure)
            // A lost response may mean the server stored the batch, so no failure claims "nothing was uploaded".
            XCTAssertTrue(failedOne.message.contains("No batches were acknowledged on this device."), failedOne.message)
            XCTAssertFalse(failedOne.message.contains("No events were uploaded"), failedOne.message)
            XCTAssertTrue(failedOne.message.hasSuffix(" 1 queued event remains on this device."), failedOne.message)

            let failedEmpty = ImprovementUploadRunOutcome.failed(reason, remainingEventCount: 0)
            XCTAssertFalse(failedEmpty.message.contains("remain"), failedEmpty.message)

            // The count clause is the only "remain" statement, so it is never duplicated or contradicted.
            XCTAssertFalse(reason.sentence.contains("remain"), reason.sentence)
        }

        let completed = ImprovementUploadRunOutcome.completed(progress(45, 4_400, 25, 0))
        XCTAssertFalse(completed.isFailure)
        XCTAssertEqual(completed.message, "Upload complete: server confirmed 4425 events in 45 batches (4400 accepted, 25 already received).")
        XCTAssertEqual(ImprovementUploadRunOutcome.noEvents.message, "No queued improvement events to upload.")
        XCTAssertFalse(ImprovementUploadRunOutcome.noEvents.isFailure)
        XCTAssertEqual(
            ImprovementUploadRunOutcome.partial(progress(1, 100, 0, 150), stoppedBy: .networkUnavailable).message,
            "Server confirmed 100 events in 1 batch, then stopped: The backend could not be reached. 150 queued events remain on this device."
        )
        XCTAssertEqual(
            ImprovementUploadRunOutcome.failed(.networkUnavailable, remainingEventCount: 250).message,
            "The backend could not be reached. No batches were acknowledged on this device. 250 queued events remain on this device."
        )
        XCTAssertEqual(
            ImprovementUploadRunOutcome.partial(progress(1, 100, 0, 150), stoppedBy: .connectionChanged).message,
            "Server confirmed 100 events in 1 batch, then stopped: The web sync connection or sign-in changed during the upload, so nothing more was sent. 150 queued events remain on this device."
        )
    }

    func testLastRunLabelAndDefaultsRoundTrip() throws {
        XCTAssertNil(ImprovementUploadLastRun.load(from: defaults))
        XCTAssertEqual(ImprovementUploadLastRun.neverRunStatusLabel, "Manual only; verified account scope required")

        let finishedAt = Date(timeIntervalSince1970: 1_900_000_000)
        let completed = ImprovementUploadLastRun(outcome: .completed(progress(45, 4_425, 0, 0)), finishedAt: finishedAt)
        XCTAssertEqual(completed.statusLabel, "Manual; last run: 4425 confirmed")

        let partial = ImprovementUploadLastRun(
            outcome: .partial(progress(2, 200, 0, 4_225), stoppedBy: .networkUnavailable),
            finishedAt: finishedAt
        )
        XCTAssertEqual(partial.statusLabel, "Manual; last run: 200 confirmed, then backend unreachable; 4225 remain on device")

        let failed = ImprovementUploadLastRun(
            outcome: .failed(.authenticationRequired, remainingEventCount: 4_425),
            finishedAt: finishedAt
        )
        XCTAssertEqual(failed.statusLabel, "Manual; last run: no batch acknowledged (sign-in required); 4425 remain on device")

        let rebound = ImprovementUploadLastRun(
            outcome: .partial(progress(1, 100, 0, 150), stoppedBy: .connectionChanged),
            finishedAt: finishedAt
        )
        XCTAssertEqual(rebound.statusLabel, "Manual; last run: 100 confirmed, then connection changed; 150 remain on device")
        rebound.save(to: defaults)
        XCTAssertEqual(ImprovementUploadLastRun.load(from: defaults), rebound)
        XCTAssertEqual(
            ImprovementUploadLastRun(outcome: .noEvents, finishedAt: finishedAt).statusLabel,
            "Manual; last run: nothing to upload"
        )

        partial.save(to: defaults)
        XCTAssertEqual(ImprovementUploadLastRun.load(from: defaults), partial)

        defaults.set(Data("not-json".utf8), forKey: ImprovementUploadLastRun.defaultsKey)
        XCTAssertNil(ImprovementUploadLastRun.load(from: defaults))
        XCTAssertNotEqual(ImprovementUploadLastRun.defaultsKey, "improvement.collection-enabled.v1")
    }

    func testOptOutCopyStatesSentEventsMayHaveReachedServer() {
        let message = ImprovementQueueCopy.optOutMessage(count: 4_425)
        XCTAssertTrue(message.hasPrefix("Deletes 4425 queued events from this iPhone."), message)
        XCTAssertTrue(message.contains("Events already sent may have reached the server."), message)
        // A reserved batch may already be stored on the server, so the copy never claims nothing was uploaded.
        XCTAssertFalse(message.contains("will not be uploaded"), message)
        XCTAssertFalse(message.contains("No events were uploaded"), message)
        XCTAssertFalse(message.contains("permanently deleted"), message)
        XCTAssertTrue(ImprovementQueueCopy.optOutMessage(count: 1).hasPrefix("Deletes 1 queued event from this iPhone."))
        XCTAssertEqual(ImprovementQueueCopy.optOutButton(count: 2), "Turn off and delete 2 queued events")
    }

    /// P2: a refused confirmed opt-out whose fresh snapshot is empty completes via the unconfirmed opt-out (never
    /// dismisses silently with collection on); a non-empty snapshot re-asks; the unconfirmed retry happens once.
    func testOptOutRetryDecisionAfterRefusal() {
        let empty = ImprovementOptOutConfirmation(queuedEventCount: 0, setAsideFileNames: [])
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: empty, afterUnconfirmedRetry: false), .performUnconfirmedOptOut)
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: empty, afterUnconfirmedRetry: true), .unchanged)

        let queued = ImprovementOptOutConfirmation(queuedEventCount: 2, setAsideFileNames: [])
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: queued, afterUnconfirmedRetry: false), .reask(queued))
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: queued, afterUnconfirmedRetry: true), .reask(queued))

        let siblings = ImprovementOptOutConfirmation(queuedEventCount: 0, setAsideFileNames: ["events.corrupt-x.json"])
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: siblings, afterUnconfirmedRetry: false), .reask(siblings))

        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: nil, afterUnconfirmedRetry: false), .unavailable)
    }

    /// NEW-1: the confirmed opt-out also removes set-aside queue files, so the dialog names M (omitted when 0).
    func testOptOutCopyNamesSetAsideQueueFiles() {
        let message = ImprovementQueueCopy.optOutMessage(count: 4_425, setAsideFileCount: 2)
        XCTAssertTrue(message.hasPrefix("Deletes 4425 queued events from this iPhone and 2 set-aside queue files."), message)
        XCTAssertTrue(message.contains("Events already sent may have reached the server."), message)
        XCTAssertTrue(
            ImprovementQueueCopy.optOutMessage(count: 1, setAsideFileCount: 1)
                .hasPrefix("Deletes 1 queued event from this iPhone and 1 set-aside queue file.")
        )
        XCTAssertEqual(
            ImprovementQueueCopy.optOutMessage(count: 3, setAsideFileCount: 0),
            ImprovementQueueCopy.optOutMessage(count: 3)
        )
        XCTAssertFalse(ImprovementQueueCopy.optOutMessage(count: 3).contains("set-aside"))
        XCTAssertEqual(ImprovementQueueCopy.optOutButton(count: 2, setAsideFileCount: 0), "Turn off and delete 2 queued events")
        XCTAssertEqual(
            ImprovementQueueCopy.optOutButton(count: 2, setAsideFileCount: 3),
            "Turn off and delete 2 queued events and 3 set-aside queue files"
        )
        XCTAssertEqual(ImprovementQueueCopy.optOutButton(count: 0, setAsideFileCount: 1), "Turn off and delete 1 set-aside queue file")
        XCTAssertTrue(ImprovementQueueCopy.setAsideRemovalFailed(1).contains("1 set-aside queue file could not be removed"))
    }

    func testLegacyConfirmTitleStatesCountAndAccountLabel() {
        XCTAssertEqual(
            ImprovementQueueCopy.legacyConfirmTitle(count: 4_425, accountLabel: "synthetic-account-a"),
            "Upload 4425 earlier events as synthetic-account-a?"
        )
        XCTAssertEqual(
            ImprovementQueueCopy.legacyConfirmTitle(count: 1, accountLabel: "synthetic-account-a"),
            "Upload 1 earlier event as synthetic-account-a?"
        )
        // Round 6 Riley P3 (expectation changed): no-expiry retention wording instead of "Nothing is deleted".
        XCTAssertTrue(
            ImprovementQueueCopy.legacyConfirmMessage(count: 2).hasSuffix(
                "If you choose Not now, they stay on this iPhone until uploaded or until you turn off collection and confirm deletion."
            ),
            ImprovementQueueCopy.legacyConfirmMessage(count: 2)
        )
        XCTAssertTrue(ImprovementQueueCopy.legacyConfirmMessage(count: 1).contains("If you choose Not now, it stays on this iPhone"))
        XCTAssertEqual(ImprovementQueueCopy.heldLabel(150), "150 events held from another account")
        XCTAssertEqual(ImprovementQueueCopy.awaitingLabel(4_425), "4425 events awaiting account confirmation")
        XCTAssertEqual(ImprovementQueueCopy.awaitingLabel(1), "1 event awaiting account confirmation")
        XCTAssertEqual(
            ImprovementQueueCopy.queueUnavailable,
            "Queue temporarily unavailable (device locked or storage busy). Events are kept."
        )
        // Round 3 P1: an undecodable queue has its own reason-specific copy; a read failure keeps the F4 copy.
        XCTAssertEqual(ImprovementQueueCopy.unavailableMessage(.storageBusy), ImprovementQueueCopy.queueUnavailable)
        XCTAssertEqual(ImprovementQueueCopy.unavailableMessage(nil), ImprovementQueueCopy.queueUnavailable)
        XCTAssertEqual(
            ImprovementQueueCopy.unavailableMessage(.unreadableByThisVersion),
            "Queue can't be read by this app version. Events are kept on this iPhone."
        )
    }

    func testNewStopReasonsHaveSentencesAndRoundTripLastRun() throws {
        XCTAssertEqual(ImprovementUploadStopReason.identityUnverifiable.sentence, "Sign in again to verify which account these events belong to.")
        XCTAssertEqual(ImprovementUploadStopReason.queueUnavailable.sentence, ImprovementQueueCopy.queueUnavailable)
        XCTAssertTrue(ImprovementUploadStopReason.heldForAccount.sentence.contains("held from another account"))
        XCTAssertEqual(
            ImprovementUploadRunOutcome.failed(.heldForAccount, remainingEventCount: 4_425).message,
            "No queued events can be uploaded as this account; they are held from another account or awaiting your confirmation. No batches were acknowledged on this device. 4425 queued events remain on this device."
        )
        let finishedAt = Date(timeIntervalSince1970: 1_900_000_000)
        for reason in [ImprovementUploadStopReason.identityUnverifiable, .queueUnavailable, .heldForAccount, .heldOutsideServerWindow] {
            XCTAssertFalse(reason.shortLabel.isEmpty)
            let lastRun = ImprovementUploadLastRun(outcome: .failed(reason, remainingEventCount: 3), finishedAt: finishedAt)
            lastRun.save(to: defaults)
            XCTAssertEqual(ImprovementUploadLastRun.load(from: defaults), lastRun)
            XCTAssertEqual(lastRun.statusLabel, "Manual; last run: no batch acknowledged (\(reason.shortLabel)); 3 remain on device")
        }
    }

    /// Round 6 Riley P3 / Astra P3: no expiry wording anywhere in queue copy; the out-of-window count names both
    /// too-old and future-dated events; the dedicated stop reason never blames another account.
    func testRetentionAndServerWindowCopyMatchNoExpiryContract() {
        // P3 (expectation changed): the promise is scoped to the live queue; set-aside files are bounded separately.
        XCTAssertEqual(
            ImprovementQueueCopy.unsentRetention,
            "Unsent events in this iPhone's improvement queue stay there until they are uploaded or until you turn off collection and confirm deletion."
        )
        XCTAssertEqual(
            ImprovementQueueCopy.setAsideRetention,
            "Set-aside files are kept on this iPhone only up to 3 of each kind and 20 MB in total (the oldest are removed first when a new one is set aside), and are removed when you turn off collection and confirm. A newly set-aside file larger than 20 MB on its own is still kept until a newer file is set aside or you turn off collection and confirm."
        )
        // P3: the 20 MB ceiling is not presented as strict; the oversized newest-file exception is disclosed.
        XCTAssertTrue(ImprovementQueueCopy.setAsideRetention.contains("larger than 20 MB on its own is still kept"))
        let setAsideMessage = ImprovementQueueCopy.unreadableOptOutMessage(count: 2)
        XCTAssertEqual(
            setAsideMessage,
            "Turns off collection and sets the unreadable queue file (2 events) aside on this iPhone. It is not deleted now and is not uploaded. \(ImprovementQueueCopy.setAsideRetention)"
        )
        XCTAssertEqual(
            ImprovementQueueCopy.outsideServerWindowLabel(3),
            "3 events are outside the upload time window (older than about 179 days, a 1-day margin inside the server's 180-day limit, or dated in the future). They stay on this iPhone and aren't uploaded while outside it."
        )
        XCTAssertEqual(
            ImprovementQueueCopy.outsideServerWindowLabel(1),
            "1 event is outside the upload time window (older than about 179 days, a 1-day margin inside the server's 180-day limit, or dated in the future). It stays on this iPhone and isn't uploaded while outside it."
        )
        let windowSentence = ImprovementUploadStopReason.heldOutsideServerWindow.sentence
        XCTAssertEqual(
            windowSentence,
            "This account's queued events are outside the upload time window (older than about 179 days, a 1-day margin inside the server's 180-day limit, or dated in the future) and stay on this iPhone."
        )
        XCTAssertFalse(windowSentence.contains("another account"))
        XCTAssertFalse(windowSentence.contains("confirmation"))
        XCTAssertEqual(
            ImprovementUploadRunOutcome.failed(.heldOutsideServerWindow, remainingEventCount: 2).message,
            "\(windowSentence) No batches were acknowledged on this device. 2 queued events remain on this device."
        )
        let copies = [
            ImprovementQueueCopy.legacyConfirmMessage(count: 2),
            ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: 2, noIdentityCount: 1),
            ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: 0, noIdentityCount: 1),
            ImprovementQueueCopy.unsentRetention,
            ImprovementQueueCopy.outsideServerWindowLabel(2),
            ImprovementQueueCopy.queueUnreadableByThisVersion,
            ImprovementQueueCopy.damagedQueueSetAside,
            ImprovementQueueCopy.unreadableQueueSetAside,
            ImprovementQueueCopy.unreadableQueueFileChanged,
            ImprovementQueueCopy.unreadableOptOutMessage(count: 2),
            windowSentence
        ]
        for copy in copies {
            XCTAssertFalse(copy.contains("Nothing is deleted"), copy)
            XCTAssertFalse(copy.contains("never deleted"), copy)
            XCTAssertFalse(copy.contains("90-day"), copy)
            XCTAssertFalse(copy.lowercased().contains("expir"), copy)
        }
    }

    private func progress(_ batches: Int, _ accepted: Int, _ duplicates: Int, _ remaining: Int) -> ImprovementUploadProgress {
        ImprovementUploadProgress(
            batchesCompleted: batches,
            accepted: accepted,
            duplicates: duplicates,
            remainingEventCount: remaining
        )
    }
}
