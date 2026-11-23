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

    private func progress(_ batches: Int, _ accepted: Int, _ duplicates: Int, _ remaining: Int) -> ImprovementUploadProgress {
        ImprovementUploadProgress(
            batchesCompleted: batches,
            accepted: accepted,
            duplicates: duplicates,
            remainingEventCount: remaining
        )
    }
}
