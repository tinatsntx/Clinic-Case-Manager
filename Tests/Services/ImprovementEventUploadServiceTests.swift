import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class ImprovementEventUploadServiceTests: XCTestCase {
    private var directoryURL: URL!
    private var defaults: UserDefaults!
    private var defaultsSuiteName: String!

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementEventUploadServiceTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        defaultsSuiteName = "ImprovementEventUploadServiceTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        defaults = nil
        defaultsSuiteName = nil
        directoryURL = nil
    }

    func testSuccessfulUploadPreflightsScopePostsExactBatchAndAcknowledges() async throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        let remote = try StubImprovementEventRemoteClient(receipt: receipt(accepted: 1, duplicates: 0))
        let service = makeService(outbox: outbox, remote: remote)

        let outcome = await service.uploadNow()

        XCTAssertEqual(outcome, .uploaded(accepted: 1, duplicates: 0))
        XCTAssertEqual(remote.configCallCount, 1)
        XCTAssertEqual(remote.uploadCallCount, 1)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        let body = try XCTUnwrap(remote.uploadedBodies.first)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(object["schemaVersion"] as? String, ImprovementEventBatchV1.schemaVersion)
        XCTAssertEqual((object["events"] as? [[String: Any]])?.count, 1)
        XCTAssertNil(object["reservationId"])
        XCTAssertNil(object["accountId"])
        XCTAssertNil(object["role"])
        XCTAssertNil(object["actor"])
    }

    func testDuplicateReplayReceiptAcknowledgesSameReservation() async throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        let remote = try StubImprovementEventRemoteClient(receipt: receipt(accepted: 0, duplicates: 1))
        let service = makeService(outbox: outbox, remote: remote)

        let outcome = await service.uploadNow()
        XCTAssertEqual(outcome, .uploaded(accepted: 0, duplicates: 1))
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(
            try outbox.acknowledge(
                reservationId: reservation.reservationId,
                eventIDs: reservation.batch.events.map(\.eventId)
            ),
            .alreadyAcknowledged
        )
    }

    func testUploadFailuresLeaveReservationForRetry() async throws {
        let cases: [(WebCDLSyncError, ImprovementUploadOutcome)] = [
            (.insufficientRole, .exactScopeRequired),
            (.syncDisabled, .unavailable),
            (.serverUnavailable, .unavailable),
            (.networkUnavailable, .networkUnavailable),
            (.unauthorized, .authenticationRequired)
        ]

        for (index, item) in cases.enumerated() {
            let outbox = try makeOutbox(fileName: "events-\(index).json")
            XCTAssertTrue(outbox.record(try makeEvent()))
            let remote = try StubImprovementEventRemoteClient(uploadError: item.0)
            let service = makeService(outbox: outbox, remote: remote)

            let outcome = await service.uploadNow()
            XCTAssertEqual(outcome, item.1)
            XCTAssertEqual(outbox.status().queuedEventCount, 1)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 1)
            XCTAssertEqual(try outbox.dequeueBatch()?.batch.events.count, 1)
        }
    }

    func testMalformedOrAmbiguousReceiptLeavesReservationLocal() async throws {
        let malformedReceipts = [
            receipt(accepted: 0, duplicates: 0),
            ImprovementEventUploadReceiptV1(
                schemaVersion: "wrong-schema",
                accepted: 1,
                duplicates: 0,
                expiredPruned: 0
            )
        ]
        for (index, malformedReceipt) in malformedReceipts.enumerated() {
            let outbox = try makeOutbox(fileName: "malformed-\(index).json")
            XCTAssertTrue(outbox.record(try makeEvent()))
            let remote = try StubImprovementEventRemoteClient(receipt: malformedReceipt)

            let outcome = await makeService(outbox: outbox, remote: remote).uploadNow()
            XCTAssertEqual(outcome, .retainedForRetry)
            XCTAssertEqual(outbox.status().queuedEventCount, 1)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 1)
        }
    }

    func testMissingOIDCConfigurationStopsBeforePreflightOrDequeue() async throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        let remote = try StubImprovementEventRemoteClient()
        let service = makeService(outbox: outbox, remote: remote, hasOIDCConfiguration: false)

        let outcome = await service.uploadNow()
        XCTAssertEqual(outcome, .oidcConfigurationRequired)
        XCTAssertEqual(remote.configCallCount, 0)
        XCTAssertEqual(remote.uploadCallCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        XCTAssertEqual(outbox.status().queuedEventCount, 1)
    }

    func testOptOutStopsUploadAndClearsUnsentEvents() async throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 1)
        let remote = try StubImprovementEventRemoteClient()

        let outcome = await makeService(outbox: outbox, remote: remote).uploadNow()
        XCTAssertEqual(outcome, .collectionDisabled)
        XCTAssertEqual(remote.configCallCount, 0)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
    }

    func testWebClientUsesAuthenticatedExactScopeRoutesAndPreservesEncodedBody() async throws {
        let encodedBatch = Data(#"{"schemaVersion":"ccm.improvementEventBatch.v1","events":[]}"#.utf8)
        let httpClient = QueueImprovementHTTPClient(responses: [
            (200, Self.configJSON),
            (202, #"{"schemaVersion":"ccm.improvementEventBatch.v1","accepted":0,"duplicates":0,"expiredPruned":0}"#)
        ])
        let client = try WebCDLSyncClient(
            httpClient: httpClient,
            authTokenProvider: { "  entra-token  " }
        )

        let config = try await client.fetchImprovementConfig()
        let upload = try await client.postImprovementEventBatch(encodedBatch: encodedBatch)

        XCTAssertEqual(config.configVersion.rawValue, "builtin.v1")
        XCTAssertEqual(upload.schemaVersion, ImprovementEventBatchV1.schemaVersion)
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, [
            "/v1/improvement/config",
            "/v1/improvement/events/batch"
        ])
        XCTAssertEqual(httpClient.requests.map(\.httpMethod), ["GET", "POST"])
        XCTAssertEqual(httpClient.requests[1].httpBody, encodedBatch)
        XCTAssertEqual(httpClient.requests[1].value(forHTTPHeaderField: "Authorization"), "Bearer entra-token")
    }

    func testPreflightFailureDoesNotReserveOrPostEvents() async throws {
        let cases: [(WebCDLSyncError, ImprovementUploadOutcome)] = [
            (.insufficientRole, .exactScopeRequired),
            (.syncDisabled, .unavailable),
            (.serverUnavailable, .unavailable),
            (.networkUnavailable, .networkUnavailable)
        ]
        for (index, item) in cases.enumerated() {
            let outbox = try makeOutbox(fileName: "preflight-\(index).json")
            XCTAssertTrue(outbox.record(try makeEvent()))
            let remote = try StubImprovementEventRemoteClient(configError: item.0)

            let outcome = await makeService(outbox: outbox, remote: remote).uploadNow()

            XCTAssertEqual(outcome, item.1)
            XCTAssertEqual(remote.configCallCount, 1)
            XCTAssertEqual(remote.uploadCallCount, 0)
            XCTAssertEqual(outbox.status().queuedEventCount, 1)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        }
    }

    func testWebClientRejectsNon202OrMalformedUploadResponse() async throws {
        for response in [
            (200, #"{"schemaVersion":"ccm.improvementEventBatch.v1","accepted":1,"duplicates":0,"expiredPruned":0}"#),
            (202, #"{"schemaVersion":"wrong","accepted":"one"}"#)
        ] {
            let client = try WebCDLSyncClient(
                httpClient: QueueImprovementHTTPClient(responses: [response]),
                authTokenProvider: { "entra-token" }
            )
            do {
                _ = try await client.postImprovementEventBatch(encodedBatch: Data("{}".utf8))
                XCTFail("Expected response rejection")
            } catch {
                XCTAssertEqual(error as? WebCDLSyncError, .invalidResponse)
            }
        }
    }

    func testWebClientMapsImprovement403And404WithoutInspectingResponseBody() async throws {
        for (statusCode, expectedError) in [
            (403, WebCDLSyncError.insufficientRole),
            (404, WebCDLSyncError.syncDisabled)
        ] {
            let client = try WebCDLSyncClient(
                httpClient: QueueImprovementHTTPClient(responses: [
                    (statusCode, #"{"error":"safe_code_only"}"#)
                ]),
                authTokenProvider: { "entra-token" }
            )
            do {
                _ = try await client.fetchImprovementConfig()
                XCTFail("Expected HTTP status mapping")
            } catch {
                XCTAssertEqual(error as? WebCDLSyncError, expectedError)
            }
        }
    }

    // MARK: - Batched upload (uploadAll)

    func testUploadAllDrainsQueueInDistinctBatches() async throws {
        let seededIDs = try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        let remote = try ScriptedImprovementRemoteClient()
        let log = ProgressLog()

        let outcome = await makeRunService(outbox: outbox, remote: remote).uploadAll { log.items.append($0) }

        XCTAssertEqual(outcome, .completed(progress(3, 250, 0, 0)))
        XCTAssertEqual(remote.configCallCount, 1)
        XCTAssertEqual(remote.postedEventIDs.map(\.count), [100, 100, 50])
        let flattened = remote.postedEventIDs.flatMap { $0 }
        XCTAssertEqual(flattened.count, 250)
        XCTAssertEqual(Set(flattened), Set(seededIDs))
        XCTAssertEqual(flattened, seededIDs)
        XCTAssertEqual(Set(remote.postedBodies).count, 3)
        XCTAssertEqual(log.items, [progress(1, 100, 0, 150), progress(2, 200, 0, 50), progress(3, 250, 0, 0)])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 0)
        XCTAssertFalse(outcome.isFailure)
    }

    func testMidRunFailureKeepsRemainingEventsAndDurableReservation() async throws {
        let cases: [(WebCDLSyncError, ImprovementUploadStopReason)] = [
            (.networkUnavailable, .networkUnavailable),
            (.syncDisabled, .unavailable),
            (.serverUnavailable, .unavailable),
            (.unauthorized, .authenticationRequired),
            (.rateLimited, .unavailable),
            (.insufficientRole, .exactScopeRequired)
        ]
        for (index, item) in cases.enumerated() {
            let fileName = "mid-run-\(index).json"
            try seedOutbox(count: 250, fileName: fileName)
            let outbox = try makeOutbox(fileName: fileName)
            let remote = try ScriptedImprovementRemoteClient(steps: [.auto, .fail(item.0)])

            let outcome = await makeRunService(outbox: outbox, remote: remote).uploadAll()

            XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 150), stoppedBy: item.1), "\(item.0)")
            XCTAssertTrue(outcome.isFailure)
            XCTAssertTrue(outcome.message.contains("150 queued events remain on this device."))
            XCTAssertEqual(remote.postedEventIDs.count, 2)
            XCTAssertEqual(outbox.status().queuedEventCount, 150)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 100)
            let retained = try XCTUnwrap(outbox.dequeueBatch(limit: 100))
            XCTAssertEqual(retained.batch.events.map(\.eventId), remote.postedEventIDs[1])
            let reopened = try makeOutbox(fileName: fileName)
            XCTAssertEqual(reopened.status().queuedEventCount, 150)
            XCTAssertEqual(try reopened.dequeueBatch(limit: 100), retained)
        }
    }

    func testRetryResendsSameReservationThenContinuesWithoutDoubleRemoval() async throws {
        let seededIDs = try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        // Second POST reaches the server but the response is lost.
        let remote = try ScriptedImprovementRemoteClient(steps: [.auto, .deliverThenFail(.networkUnavailable)])
        let service = makeRunService(outbox: outbox, remote: remote)

        let first = await service.uploadAll()
        XCTAssertEqual(first, .partial(progress(1, 100, 0, 150), stoppedBy: .networkUnavailable))
        let retained = try XCTUnwrap(outbox.dequeueBatch(limit: 100))
        XCTAssertEqual(retained.batch.events.map(\.eventId), remote.postedEventIDs[1])

        let second = await service.uploadAll()

        XCTAssertEqual(second, .completed(progress(2, 50, 100, 0)))
        XCTAssertEqual(remote.postedEventIDs.count, 4)
        XCTAssertEqual(remote.postedEventIDs[2], remote.postedEventIDs[1])
        XCTAssertEqual(remote.serverEventIDs, Set(seededIDs))
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(
            try outbox.acknowledge(
                reservationId: retained.reservationId,
                eventIDs: retained.batch.events.map(\.eventId)
            ),
            .alreadyAcknowledged
        )
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(remote.configCallCount, 2)
    }

    func testReceiptMismatchKeepsEverything() async throws {
        let wrongCount = receipt(accepted: 0, duplicates: 0)
        let wrongSchema = ImprovementEventUploadReceiptV1(
            schemaVersion: "wrong-schema",
            accepted: 100,
            duplicates: 0,
            expiredPruned: 0
        )
        for (index, badReceipt) in [wrongCount, wrongSchema].enumerated() {
            let firstFile = "mismatch-first-\(index).json"
            try seedOutbox(count: 250, fileName: firstFile)
            let firstOutbox = try makeOutbox(fileName: firstFile)
            let firstRemote = try ScriptedImprovementRemoteClient(steps: [.fixed(badReceipt)])

            let firstOutcome = await makeRunService(outbox: firstOutbox, remote: firstRemote).uploadAll()

            XCTAssertEqual(firstOutcome, .failed(.retainedForRetry, remainingEventCount: 250))
            XCTAssertTrue(firstOutcome.message.contains("250 queued events remain on this device."))
            XCTAssertEqual(firstOutbox.status().queuedEventCount, 250)
            XCTAssertEqual(firstOutbox.status().activeBatchEventCount, 100)

            let laterFile = "mismatch-later-\(index).json"
            try seedOutbox(count: 250, fileName: laterFile)
            let laterOutbox = try makeOutbox(fileName: laterFile)
            let laterRemote = try ScriptedImprovementRemoteClient(steps: [.auto, .fixed(badReceipt)])

            let laterOutcome = await makeRunService(outbox: laterOutbox, remote: laterRemote).uploadAll()

            XCTAssertEqual(laterOutcome, .partial(progress(1, 100, 0, 150), stoppedBy: .retainedForRetry))
            XCTAssertEqual(laterOutbox.status().queuedEventCount, 150)
            XCTAssertEqual(laterOutbox.status().activeBatchEventCount, 100)
        }
    }

    func testAcknowledgePersistenceFailureStopsRunWithoutLoss() async throws {
        let fake = try FakeUploadingOutbox(events: makeEvents(250))
        fake.acknowledgeError = CocoaError(.fileWriteNoPermission)
        let remote = try ScriptedImprovementRemoteClient()

        let outcome = await makeRunService(outbox: fake, remote: remote).uploadAll()

        XCTAssertEqual(outcome, .failed(.retainedForRetry, remainingEventCount: 250))
        XCTAssertEqual(remote.postedEventIDs.count, 1)
        XCTAssertEqual(fake.acknowledgeCallCount, 1)
        XCTAssertEqual(fake.events.count, 250)
        XCTAssertNotNil(fake.reservation)
        // The server did store and confirm the batch; only the local acknowledgement failed.
        XCTAssertEqual(remote.serverEventIDs.count, 100)
        XCTAssertEqual(
            outcome.message,
            "The upload result could not be verified. No batches were acknowledged on this device. 250 queued events remain on this device."
        )
    }

    func testLostFirstResponseSaysNoBatchAcknowledgedThenRetryReportsDuplicates() async throws {
        let seededIDs = try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        // The first POST is stored by the server but its response never arrives.
        let remote = try ScriptedImprovementRemoteClient(steps: [.deliverThenFail(.networkUnavailable)])
        let service = makeRunService(outbox: outbox, remote: remote)

        let first = await service.uploadAll()

        XCTAssertEqual(first, .failed(.networkUnavailable, remainingEventCount: 250))
        XCTAssertEqual(remote.serverEventIDs.count, 100, "the server already holds the first batch")
        XCTAssertEqual(
            first.message,
            "The backend could not be reached. No batches were acknowledged on this device. 250 queued events remain on this device."
        )
        XCTAssertFalse(first.message.contains("No events were uploaded"))
        XCTAssertEqual(outbox.status().activeBatchEventCount, 100)

        let second = await service.uploadAll()

        XCTAssertEqual(second, .completed(progress(3, 150, 100, 0)))
        XCTAssertEqual(remote.postedEventIDs.count, 4)
        XCTAssertEqual(remote.postedEventIDs[1], remote.postedEventIDs[0], "the same reservation is re-sent first")
        XCTAssertEqual(
            second.message,
            "Upload complete: server confirmed 250 events in 3 batches (150 accepted, 100 already received)."
        )
        XCTAssertEqual(remote.serverEventIDs, Set(seededIDs))
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
    }

    func testCancellationBetweenBatchesKeepsRemainingEvents() async throws {
        try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        let remote = try ScriptedImprovementRemoteClient()
        let service = makeRunService(outbox: outbox, remote: remote)

        // Run in an unstructured task so cancelling it does not cancel the test itself.
        let outcome = await Task {
            await service.uploadAll { _ in cancelCurrentTask() }
        }.value

        XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 150), stoppedBy: .cancelled))
        XCTAssertTrue(outcome.message.contains("150 queued events remain on this device."))
        XCTAssertEqual(remote.postedEventIDs.count, 1)
        XCTAssertEqual(outbox.status().queuedEventCount, 150)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0, "a cancelled run must not reserve a new batch")
    }

    func testCancellationDuringPostDoesNotAcknowledge() async throws {
        try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        let remote = try ScriptedImprovementRemoteClient(steps: [.cancelThenFail(.networkUnavailable)])
        let service = makeRunService(outbox: outbox, remote: remote)

        let outcome = await Task { await service.uploadAll() }.value

        XCTAssertEqual(outcome, .failed(.cancelled, remainingEventCount: 250))
        XCTAssertEqual(outbox.status().queuedEventCount, 250)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 100)

        let retry = await service.uploadAll()

        XCTAssertEqual(retry, .completed(progress(3, 250, 0, 0)))
        XCTAssertEqual(remote.postedEventIDs[1], remote.postedEventIDs[0])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
    }

    func testCancellationAfterMatchedReceiptAcknowledgesThatBatchOnly() async throws {
        try seedOutbox(count: 250)
        let outbox = try makeOutbox()
        let remote = try ScriptedImprovementRemoteClient(steps: [.cancelThenAuto])
        let service = makeRunService(outbox: outbox, remote: remote)

        let outcome = await Task { await service.uploadAll() }.value

        XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 150), stoppedBy: .cancelled))
        XCTAssertEqual(remote.postedEventIDs.count, 1)
        XCTAssertEqual(outbox.status().queuedEventCount, 150)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
    }

    func testNoProgressGuardTerminates() async throws {
        // 1. Acknowledged events stay queued and the same IDs would be re-offered.
        let fake = try FakeUploadingOutbox(events: makeEvents(250))
        fake.acknowledgeBehavior = .keep
        let remote = try ScriptedImprovementRemoteClient()

        let outcome = await makeRunService(outbox: fake, remote: remote).uploadAll()

        XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 250), stoppedBy: .noProgress))
        XCTAssertEqual(remote.postedEventIDs.count, 1)
        XCTAssertEqual(fake.events.count, 250)

        // 2. Flat queue with distinct replacement IDs: acknowledged events are moved to the back instead of
        //    removed, so the next reservation has fresh IDs and the repeated-ID check alone would not fire.
        let rotating = try FakeUploadingOutbox(events: makeEvents(250))
        rotating.acknowledgeBehavior = .keepAndRotate
        let rotatingRemote = try ScriptedImprovementRemoteClient()

        let rotatingOutcome = await makeRunService(outbox: rotating, remote: rotatingRemote).uploadAll()

        XCTAssertEqual(rotatingOutcome, .partial(progress(1, 100, 0, 250), stoppedBy: .noProgress))
        XCTAssertEqual(rotatingRemote.postedEventIDs.count, 1)
        let nextOffered = try XCTUnwrap(rotating.dequeueBatch(limit: 100)).batch.events.map(\.eventId)
        XCTAssertTrue(Set(nextOffered).isDisjoint(with: rotatingRemote.postedEventIDs[0]), "next batch would have had distinct IDs")
        XCTAssertEqual(rotating.events.count, 250)

        // 3. The acknowledgement removed nothing (already acknowledged) and the queue did not shrink, even though
        //    the batch's IDs left the queue and were replaced with distinct ones.
        let replaced = try FakeUploadingOutbox(events: makeEvents(250))
        replaced.acknowledgeResult = .alreadyAcknowledged
        replaced.replacementsOnAcknowledge = [try makeEvents(100), try makeEvents(100)]
        let replacedRemote = try ScriptedImprovementRemoteClient()

        let replacedOutcome = await makeRunService(outbox: replaced, remote: replacedRemote).uploadAll()

        XCTAssertEqual(replacedOutcome, .partial(progress(1, 100, 0, 250), stoppedBy: .noProgress))
        XCTAssertEqual(replacedRemote.postedEventIDs.count, 1)
    }

    func testEventsRecordedDuringRunAreNotMistakenForNoProgress() async throws {
        // Each of the first two acknowledgements removes its 100 events while 100 new ones are recorded,
        // so the queue depth stays flat at 250 even though every batch made real progress.
        let fake = try FakeUploadingOutbox(events: makeEvents(250))
        fake.replacementsOnAcknowledge = [try makeEvents(100), try makeEvents(100)]
        let remote = try ScriptedImprovementRemoteClient()
        let log = ProgressLog()

        let outcome = await makeRunService(outbox: fake, remote: remote).uploadAll { log.items.append($0) }

        XCTAssertEqual(outcome, .completed(progress(5, 450, 0, 0)))
        XCTAssertEqual(log.items.map(\.remainingEventCount), [250, 250, 150, 50, 0])
        XCTAssertEqual(Set(remote.postedEventIDs.flatMap { $0 }).count, 450)
        XCTAssertEqual(fake.events.count, 0)
    }

    func testCancellationDuringFinalBatchWithMatchingReceiptReportsCompleted() async throws {
        // Cancelled while the only POST is in flight; the matching receipt still arrives.
        try seedOutbox(count: 50, fileName: "final-post.json")
        let outbox = try makeOutbox(fileName: "final-post.json")
        let remote = try ScriptedImprovementRemoteClient(steps: [.cancelThenAuto])
        let service = makeRunService(outbox: outbox, remote: remote)

        let outcome = await Task { await service.uploadAll() }.value

        XCTAssertEqual(outcome, .completed(progress(1, 50, 0, 0)))
        XCTAssertFalse(outcome.isFailure)
        XCTAssertNil(outcome.stopReason)
        XCTAssertEqual(remote.postedEventIDs.count, 1)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)

        // Cancelled inside the progress callback that reports the final, zero-remaining batch.
        try seedOutbox(count: 150, fileName: "final-progress.json")
        let progressOutbox = try makeOutbox(fileName: "final-progress.json")
        let progressService = makeRunService(outbox: progressOutbox, remote: try ScriptedImprovementRemoteClient())

        let progressOutcome = await Task {
            await progressService.uploadAll { progress in
                if progress.remainingEventCount == 0 { cancelCurrentTask() }
            }
        }.value

        XCTAssertEqual(progressOutcome, .completed(progress(2, 150, 0, 0)))
        XCTAssertEqual(progressOutbox.status().queuedEventCount, 0)
    }

    // MARK: - Connection binding

    @MainActor
    func testConnectionSwitchAfterFirstAcknowledgementNeverSendsNewTokenToPreviousBackend() async throws {
        let backendA = "https://improvement-a.example.test"
        let backendB = "https://improvement-b.example.test"
        let switches: [(String, String, String?)] = [
            (backendB, "synthetic-account-b", "synthetic-token-b"), // different backend and account
            (backendA, "synthetic-account-b", "synthetic-token-b"), // same backend, different verified account
            (backendA, "synthetic-account-a", "synthetic-token-b"), // new sign-in before account re-verification
            (backendA, "synthetic-account-a", nil)                  // disconnected
        ]
        for (index, target) in switches.enumerated() {
            let fileName = "switch-\(index).json"
            try seedOutbox(count: 250, fileName: fileName)
            let outbox = try makeOutbox(fileName: fileName)
            let connection = FakeSyncConnection(backendURL: backendA, accountIdentifier: "synthetic-account-a", accessToken: "synthetic-token-a")
            let server = try ContractImprovementServer()
            let recorder = RequestRecorder()
            let service = makeBoundService(outbox: outbox, connection: connection, server: server, recorder: recorder)

            let outcome = await service.uploadAll { progress in
                if progress.batchesCompleted == 1 {
                    connection.switchTo(backendURL: target.0, accountIdentifier: target.1, accessToken: target.2)
                }
            }

            XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 150), stoppedBy: .connectionChanged), "\(target)")
            XCTAssertEqual(recorder.sent, [
                SentImprovementRequest(backendURL: backendA, token: "synthetic-token-a", route: Self.configRoute),
                SentImprovementRequest(backendURL: backendA, token: "synthetic-token-a", route: Self.postRoute)
            ])
            XCTAssertFalse(recorder.sent.contains { $0.backendURL == backendA && $0.token != "synthetic-token-a" })
            XCTAssertEqual(outbox.status().queuedEventCount, 150)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 0, "no reservation is created after the switch")
            XCTAssertTrue(outcome.message.hasSuffix("150 queued events remain on this device."))
        }
    }

    @MainActor
    func testConnectionSwitchBetweenRunCheckAndTokenLookupIsRefusedByBoundTokenProvider() async throws {
        let backendA = "https://improvement-a.example.test"
        let backendB = "https://improvement-b.example.test"
        try seedOutbox(count: 250, fileName: "switch-late.json")
        let outbox = try makeOutbox(fileName: "switch-late.json")
        let connection = FakeSyncConnection(backendURL: backendA, accountIdentifier: "synthetic-account-a", accessToken: "synthetic-token-a")
        let server = try ContractImprovementServer()
        let recorder = RequestRecorder()
        var postTokenLookups = 0
        // Lands after the run's own "still bound" check for the 2nd POST, right before that request's token lookup.
        recorder.beforeTokenLookup = { route in
            guard route == Self.postRoute else { return }
            postTokenLookups += 1
            if postTokenLookups == 2 {
                connection.switchTo(backendURL: backendB, accountIdentifier: "synthetic-account-b", accessToken: "synthetic-token-b")
            }
        }
        let service = makeBoundService(outbox: outbox, connection: connection, server: server, recorder: recorder)

        let outcome = await service.uploadAll()

        XCTAssertEqual(outcome, .partial(progress(1, 100, 0, 150), stoppedBy: .connectionChanged))
        XCTAssertEqual(recorder.sent.map(\.token), ["synthetic-token-a", "synthetic-token-a"])
        XCTAssertEqual(recorder.sent.map(\.backendURL), [backendA, backendA])
        XCTAssertEqual(server.batchSizes, [100])
        let retained = try XCTUnwrap(outbox.dequeueBatch(limit: 100))
        XCTAssertEqual(outbox.status().queuedEventCount, 150)

        // The next run binds to B and sends B's token only to B, starting with the same retained reservation.
        recorder.beforeTokenLookup = nil
        let next = await service.uploadAll()

        XCTAssertEqual(next, .completed(progress(2, 150, 0, 0)))
        XCTAssertEqual(Array(recorder.sent.dropFirst(2)), [
            SentImprovementRequest(backendURL: backendB, token: "synthetic-token-b", route: Self.configRoute),
            SentImprovementRequest(backendURL: backendB, token: "synthetic-token-b", route: Self.postRoute),
            SentImprovementRequest(backendURL: backendB, token: "synthetic-token-b", route: Self.postRoute)
        ])
        XCTAssertEqual(server.postedEventIDs[1], retained.batch.events.map(\.eventId))
        XCTAssertFalse(recorder.sent.contains { $0.backendURL == backendA && $0.token == "synthetic-token-b" })
    }

    @MainActor
    func testRunMayRefreshItsOwnSessionAndRequiresASavedConnection() async throws {
        let backendA = "https://improvement-a.example.test"
        try seedOutbox(count: 250, fileName: "refresh.json")
        let outbox = try makeOutbox(fileName: "refresh.json")
        let connection = FakeSyncConnection(backendURL: backendA, accountIdentifier: "synthetic-account-a", accessToken: "synthetic-token-a")
        let server = try ContractImprovementServer()
        let recorder = RequestRecorder()
        let service = makeBoundService(outbox: outbox, connection: connection, server: server, recorder: recorder)

        let outcome = await service.uploadAll { progress in
            // The access token expires; the run's own token lookup refreshes the same session.
            if progress.batchesCompleted == 1 { connection.pendingRefreshToken = "synthetic-token-a-refreshed" }
        }

        XCTAssertEqual(outcome, .completed(progress(3, 250, 0, 0)))
        XCTAssertEqual(recorder.sent.map(\.token), [
            "synthetic-token-a", "synthetic-token-a", "synthetic-token-a-refreshed", "synthetic-token-a-refreshed"
        ])
        XCTAssertEqual(Set(recorder.sent.map(\.backendURL)), [backendA])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)

        // No saved session: nothing is bound, requested or reserved.
        try seedOutbox(count: 3, fileName: "no-session.json")
        let noSessionOutbox = try makeOutbox(fileName: "no-session.json")
        let signedOut = FakeSyncConnection(backendURL: backendA, accountIdentifier: "synthetic-account-a", accessToken: nil)
        let noSessionRecorder = RequestRecorder()
        let noSession = await makeBoundService(
            outbox: noSessionOutbox,
            connection: signedOut,
            server: server,
            recorder: noSessionRecorder
        ).uploadAll()
        XCTAssertEqual(noSession, .failed(.oidcConfigurationRequired, remainingEventCount: 3))
        XCTAssertTrue(noSessionRecorder.sent.isEmpty)
        XCTAssertEqual(noSessionOutbox.status().activeBatchEventCount, 0)
    }

    /// Uses the real `WebCDLSyncConnectionSettings` (in-memory token/session stores, no keychain or network) wired
    /// exactly like `ImprovementEventUploadService.live`. A's expired session starts a refresh that suspends; the
    /// user signs in to B (or disconnects) meanwhile; the refresh then succeeds or reports expiry. B's saved
    /// backend, account, session and bearer token must be untouched, and nothing is sent.
    @MainActor
    func testSuspendedRefreshNeverOverwritesOrClearsANewerConnection() async throws {
        enum Change { case signInToB, disconnect }
        enum Completion { case success, expired }
        let scenarios: [(Change, Completion)] = [(.signInToB, .success), (.signInToB, .expired), (.disconnect, .success)]

        for (index, (change, completion)) in scenarios.enumerated() {
            // Settings only accept the approved production host, so A and B differ by account and sign-in
            // (the realistic switch); the backend comparison is covered by the FakeSyncConnection tests above.
            let backendA = WebCDLSyncClient.defaultBackendURLString
            let backendB = WebCDLSyncClient.defaultBackendURLString
            let fixedNow = Date(timeIntervalSince1970: 1_000_000)
            let suiteName = "\(defaultsSuiteName!).refresh-race-\(index)"
            let settingsDefaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
            defer { settingsDefaults.removePersistentDomain(forName: suiteName) }
            settingsDefaults.set(backendA, forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
            settingsDefaults.set("synthetic-account-a", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)

            let expiredSessionA = WebCDLSyncOIDCTokenSession(
                accessToken: "synthetic-token-a-expired", refreshToken: "synthetic-refresh-a",
                expiresAt: fixedNow.addingTimeInterval(-60), tokenType: "Bearer", scope: nil
            )
            let sessionB = WebCDLSyncOIDCTokenSession(
                accessToken: "synthetic-token-b", refreshToken: "synthetic-refresh-b",
                expiresAt: fixedNow.addingTimeInterval(7_200), tokenType: "Bearer", scope: nil
            )
            let refreshedA = WebCDLSyncOIDCTokenSession(
                accessToken: "synthetic-token-a-refreshed", refreshToken: "synthetic-refresh-a2",
                expiresAt: fixedNow.addingTimeInterval(7_200), tokenType: "Bearer", scope: nil
            )
            let tokenStore = InMemorySyncTokenStore(token: expiredSessionA.accessToken)
            let sessionStore = InMemoryOIDCSessionStore(session: expiredSessionA)
            let authenticator = SuspendedRefreshAuthenticator(signInSession: sessionB)
            let settings = WebCDLSyncConnectionSettings(
                defaults: settingsDefaults,
                tokenStore: tokenStore,
                oidcSessionStore: sessionStore,
                oidcAuthenticator: authenticator,
                now: { fixedNow },
                syncFeatureEnabled: true
            )

            let fileName = "refresh-race-\(index).json"
            try seedOutbox(count: 3, fileName: fileName)
            let outbox = try makeOutbox(fileName: fileName)
            let server = try ContractImprovementServer()
            let recorder = RequestRecorder()
            let service = makeLiveWiredService(outbox: outbox, settings: settings, server: server, recorder: recorder)

            let run = Task { await service.uploadAll() }
            await authenticator.waitUntilRefreshStarts()
            XCTAssertEqual(authenticator.refreshTokens, ["synthetic-refresh-a"])

            switch change {
            case .signInToB:
                settings.backendURL = backendB
                try settings.prepareOIDCSignIn()
                _ = try await settings.completeOIDCDeviceCodeSignIn(challenge: SuspendedRefreshAuthenticator.challenge)
                settings.accountIdentifier = "synthetic-account-b"
                try settings.saveSettings()
            case .disconnect:
                try settings.disconnectAndClearLocalState()
            }
            let expectedSession = sessionStore.session
            let expectedStoredToken = tokenStore.token
            let expectedBearer = settings.bearerToken
            let expectedBackend = settingsDefaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
            let expectedAccount = settingsDefaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)

            switch completion {
            case .success: authenticator.completeRefresh(with: .success(refreshedA))
            case .expired: authenticator.completeRefresh(with: .failure(WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn))
            }
            let outcome = await run.value

            let label = "\(change)/\(completion)"
            XCTAssertEqual(outcome, .failed(.connectionChanged, remainingEventCount: 3), label)
            XCTAssertEqual(sessionStore.session, expectedSession, label)
            XCTAssertEqual(tokenStore.token, expectedStoredToken, label)
            XCTAssertEqual(settings.bearerToken, expectedBearer, label)
            XCTAssertNil(settings.tokenStorageMessage, label)
            XCTAssertEqual(settingsDefaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey), expectedBackend, label)
            XCTAssertEqual(settingsDefaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey), expectedAccount, label)
            XCTAssertTrue(recorder.sent.isEmpty, "no improvement request (config or POST) is sent: \(label)")
            XCTAssertEqual(outbox.status().queuedEventCount, 3, label)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 0, label)

            switch change {
            case .signInToB:
                XCTAssertEqual(sessionStore.session, sessionB, label)
                XCTAssertEqual(tokenStore.token, "synthetic-token-b", label)
                XCTAssertEqual(settings.bearerToken, "synthetic-token-b", label)
                // The next run binds to B and sends only B's token, only to B.
                let next = await service.uploadAll()
                XCTAssertEqual(next, .completed(progress(1, 3, 0, 0)), label)
                XCTAssertEqual(recorder.sent, [
                    SentImprovementRequest(backendURL: backendB, token: "synthetic-token-b", route: Self.configRoute),
                    SentImprovementRequest(backendURL: backendB, token: "synthetic-token-b", route: Self.postRoute)
                ], label)
                XCTAssertEqual(authenticator.refreshTokens, ["synthetic-refresh-a"], label)
            case .disconnect:
                XCTAssertNil(sessionStore.session, "a disconnect is not undone by the late refresh")
                XCTAssertEqual(tokenStore.token, "")
                XCTAssertEqual(settings.bearerToken, "")
            }
        }
    }

    // MARK: - Service-level server contract

    func testServiceContractFlagOffThenUnauthorizedThenDrains4425EventsIn45Batches() async throws {
        let seededIDs = try seedOutbox(count: 4_425, fileName: "service-contract.json")
        let outbox = try makeOutbox(fileName: "service-contract.json")
        let server = try ContractImprovementServer()
        let service = ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { true },
            makeRemoteClient: { ContractImprovementRemoteClient(server: server) }
        )

        server.mode = .flagOff // backend returns 404 -> WebCDLSyncError.syncDisabled
        let flagOff = await service.uploadAll()
        XCTAssertEqual(flagOff, .failed(.unavailable, remainingEventCount: 4_425))
        XCTAssertEqual(server.requestLog, [Self.configRoute])
        XCTAssertEqual(outbox.status().queuedEventCount, 4_425)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)

        server.mode = .unauthorized // 401 -> WebCDLSyncError.unauthorized
        let unauthorized = await service.uploadAll()
        XCTAssertEqual(unauthorized, .failed(.authenticationRequired, remainingEventCount: 4_425))
        XCTAssertEqual(server.requestLog, [Self.configRoute, Self.configRoute])
        XCTAssertEqual(outbox.status().queuedEventCount, 4_425)
        XCTAssertEqual(try makeOutbox(fileName: "service-contract.json").status().queuedEventCount, 4_425)

        server.mode = .live
        let log = ProgressLog()
        let live = await service.uploadAll { log.items.append($0) }

        XCTAssertEqual(live, .completed(progress(45, 4_425, 0, 0)))
        XCTAssertEqual(server.requestLog, [Self.configRoute, Self.configRoute, Self.configRoute] + Array(repeating: Self.postRoute, count: 45))
        XCTAssertEqual(server.batchSizes, Array(repeating: 100, count: 44) + [25])
        XCTAssertEqual(server.storedEventIDs, Set(seededIDs))
        XCTAssertEqual(server.postedEventIDs.flatMap { $0 }, seededIDs)
        XCTAssertEqual(server.duplicateCount, 0)
        XCTAssertEqual(server.rejectedRequestCount, 0)
        XCTAssertEqual(log.items.map(\.remainingEventCount), (1...44).map { 4_425 - 100 * $0 } + [0])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(try makeOutbox(fileName: "service-contract.json").status().queuedEventCount, 0)

        // The stub really enforces the contract: oversized, wrong-schema and duplicate-ID batches are rejected.
        let strict = try ContractImprovementServer()
        let oversized = try JSONSerialization.data(withJSONObject: [
            "schemaVersion": ImprovementEventBatchV1.schemaVersion,
            "events": (0..<101).map { _ in ["eventId": UUID().uuidString] }
        ])
        let wrongSchema = try JSONSerialization.data(withJSONObject: [
            "schemaVersion": "wrong-schema",
            "events": [["eventId": UUID().uuidString]]
        ])
        let repeatedID = UUID().uuidString
        let duplicateIDs = try JSONSerialization.data(withJSONObject: [
            "schemaVersion": ImprovementEventBatchV1.schemaVersion,
            "events": [["eventId": repeatedID], ["eventId": repeatedID]]
        ])
        for body in [oversized, wrongSchema, duplicateIDs] {
            XCTAssertThrowsError(try strict.receiveBatch(body)) { error in
                XCTAssertEqual(error as? WebCDLSyncError, .invalidResponse)
            }
        }
        XCTAssertEqual(strict.rejectedRequestCount, 3)
        XCTAssertTrue(strict.storedEventIDs.isEmpty)
    }

    func testBatchCapBoundsRun() async throws {
        XCTAssertEqual(ImprovementEventUploadService.defaultMaxBatchesPerRun(batchLimit: 100), 101)
        let defaultService = ImprovementEventUploadService(
            outbox: FakeUploadingOutbox(events: []),
            hasSavedOIDCConfiguration: { true },
            makeRemoteClient: { try ScriptedImprovementRemoteClient() }
        )
        XCTAssertEqual(defaultService.maxBatchesPerRun, 101)

        try seedOutbox(count: 250, fileName: "cap-2.json")
        let cappedOutbox = try makeOutbox(fileName: "cap-2.json")
        let cappedRemote = try ScriptedImprovementRemoteClient()
        let capped = await makeRunService(outbox: cappedOutbox, remote: cappedRemote, maxBatchesPerRun: 2).uploadAll()

        XCTAssertEqual(capped, .partial(progress(2, 200, 0, 50), stoppedBy: .batchLimitReached))
        XCTAssertEqual(cappedRemote.postedEventIDs.count, 2)
        XCTAssertEqual(cappedOutbox.status().queuedEventCount, 50)

        try seedOutbox(count: 250, fileName: "cap-3.json")
        let exactOutbox = try makeOutbox(fileName: "cap-3.json")
        let exact = await makeRunService(
            outbox: exactOutbox,
            remote: try ScriptedImprovementRemoteClient(),
            maxBatchesPerRun: 3
        ).uploadAll()
        XCTAssertEqual(exact, .completed(progress(3, 250, 0, 0)))
    }

    func testUploadAllPreflightFailuresReportRemainingAndReserveNothing() async throws {
        let cases: [(WebCDLSyncError, ImprovementUploadStopReason)] = [
            (.insufficientRole, .exactScopeRequired),
            (.syncDisabled, .unavailable),
            (.serverUnavailable, .unavailable),
            (.networkUnavailable, .networkUnavailable),
            (.unauthorized, .authenticationRequired)
        ]
        for (index, item) in cases.enumerated() {
            let fileName = "run-preflight-\(index).json"
            try seedOutbox(count: 3, fileName: fileName)
            let outbox = try makeOutbox(fileName: fileName)
            let remote = try ScriptedImprovementRemoteClient(configError: item.0)

            let outcome = await makeRunService(outbox: outbox, remote: remote).uploadAll()

            XCTAssertEqual(outcome, .failed(item.1, remainingEventCount: 3))
            XCTAssertTrue(outcome.message.contains("3 queued events remain on this device."))
            XCTAssertEqual(remote.configCallCount, 1)
            XCTAssertEqual(remote.postedEventIDs.count, 0)
            XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
            XCTAssertEqual(outbox.status().queuedEventCount, 3)
        }

        try seedOutbox(count: 3, fileName: "run-no-oidc.json")
        let noOIDCOutbox = try makeOutbox(fileName: "run-no-oidc.json")
        let noOIDCRemote = try ScriptedImprovementRemoteClient()
        let noOIDC = await makeRunService(outbox: noOIDCOutbox, remote: noOIDCRemote, hasOIDCConfiguration: false).uploadAll()
        XCTAssertEqual(noOIDC, .failed(.oidcConfigurationRequired, remainingEventCount: 3))
        XCTAssertEqual(noOIDCRemote.configCallCount, 0)
        XCTAssertEqual(noOIDCOutbox.status().activeBatchEventCount, 0)

        let emptyOutbox = try makeOutbox(fileName: "run-empty.json")
        let empty = await makeRunService(outbox: emptyOutbox, remote: try ScriptedImprovementRemoteClient()).uploadAll()
        XCTAssertEqual(empty, .noEvents)
    }

    func testExistingOnDiskQueueDecodesIntactAndUploadsInBatches() async throws {
        // Shaped exactly like the file written by the current outbox: sortedKeys, iso8601 dates,
        // uppercase UUIDs, nil optionals omitted. Synthetic identifiers only.
        let occurredAt = ISO8601DateFormatter().string(
            from: Date(timeIntervalSince1970: floor(Date().timeIntervalSince1970) - 86_400)
        )
        let event1 = #"{"appSurface":"iphone","appVersion":"test-1","buildVersion":"1","configurationVersion":"local-foundation-v1","count":1,"eventId":"A1000000-0000-4000-8000-000000000001","eventType":"parser_missed_field","occurredAt":"\#(occurredAt)","outcomeCode":"partial","parserVersion":"parser-v1","schemaVersion":"ccm.improvementEvent.v1","stage":"parse","workflow":"case_import","workflowRunId":"B1000000-0000-4000-8000-000000000001"}"#
        let event2 = #"{"appSurface":"iphone","appVersion":"test-1","buildVersion":"1","configurationVersion":"local-foundation-v1","count":1,"errorCode":"unknown","eventId":"A1000000-0000-4000-8000-000000000002","eventType":"ai_failed","occurredAt":"\#(occurredAt)","outcomeCode":"retryable_failure","schemaVersion":"ccm.improvementEvent.v1","stage":"ai_review","workflow":"case_import","workflowRunId":"B1000000-0000-4000-8000-000000000001"}"#
        let event3 = #"{"appSurface":"iphone","appVersion":"test-1","buildVersion":"1","confidenceBand":"low","configurationVersion":"local-foundation-v1","disposition":"corrected","durationBucket":"1s_to_5s","eventId":"A1000000-0000-4000-8000-000000000003","eventType":"field_corrected","fieldKey":"shade","occurredAt":"\#(occurredAt)","schemaVersion":"ccm.improvementEvent.v1","stage":"human_check","workflow":"case_import","workflowRunId":"B1000000-0000-4000-8000-000000000002"}"#
        let fixture = #"{"acknowledgedReservationIDs":["D1000000-0000-4000-8000-0000000000A1"],"activeReservation":{"batch":{"events":[\#(event1),\#(event2)],"schemaVersion":"ccm.improvementEventBatch.v1"},"reservationId":"C1000000-0000-4000-8000-0000000000B1"},"droppedEventCount":2,"events":[\#(event1),\#(event2),\#(event3)],"recoveredCorruptionCount":1}"#
        let fixtureData = Data(fixture.utf8)

        // The fixture is byte-identical to what the current encoder writes for the same state.
        let mirror = try ImprovementEventOutbox.wireDecoder().decode(PersistedStateMirror.self, from: fixtureData)
        XCTAssertEqual(try ImprovementEventOutbox.wireEncoder().encode(mirror), fixtureData)

        let fileURL = directoryURL.appendingPathComponent("existing-queue.json")
        try fixtureData.write(to: fileURL)
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)

        XCTAssertEqual(try Data(contentsOf: fileURL), fixtureData, "load must not recover, prune or rewrite")
        XCTAssertEqual(outbox.status().queuedEventCount, 3)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 2)
        XCTAssertEqual(outbox.status().droppedEventCount, 2)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 1)
        let previouslyAcknowledged = try XCTUnwrap(UUID(uuidString: "D1000000-0000-4000-8000-0000000000A1"))
        XCTAssertEqual(try outbox.acknowledge(reservationId: previouslyAcknowledged, eventIDs: []), .alreadyAcknowledged)

        let remote = try ScriptedImprovementRemoteClient()
        let outcome = await makeRunService(outbox: outbox, remote: remote).uploadAll()

        let ids = (1...3).compactMap { UUID(uuidString: "A1000000-0000-4000-8000-00000000000\($0)") }
        XCTAssertEqual(remote.postedEventIDs, [[ids[0], ids[1]], [ids[2]]])
        XCTAssertEqual(outcome, .completed(progress(2, 3, 0, 0)))
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 1)
        XCTAssertEqual(outbox.status().droppedEventCount, 2)
    }

    func testHTTPContractFlagOffThenUnauthorizedThenDrains4425EventsIn45Batches() async throws {
        let seededIDs = try seedOutbox(count: 4_425, fileName: "contract.json")
        let outbox = try makeOutbox(fileName: "contract.json")
        let server = ContractImprovementHTTPServer()
        let service = ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { true },
            makeRemoteClient: {
                try WebCDLSyncClient(httpClient: server, authTokenProvider: { "synthetic-token" })
            }
        )
        let config = "GET /v1/improvement/config"
        let post = "POST /v1/improvement/events/batch"

        server.mode = .flagOff
        let flagOff = await service.uploadAll()
        XCTAssertEqual(flagOff, .failed(.unavailable, remainingEventCount: 4_425))
        XCTAssertEqual(server.requestLog, [config])
        XCTAssertEqual(outbox.status().queuedEventCount, 4_425)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)

        server.mode = .unauthorized
        let unauthorized = await service.uploadAll()
        XCTAssertEqual(unauthorized, .failed(.authenticationRequired, remainingEventCount: 4_425))
        XCTAssertEqual(server.requestLog, [config, config])
        XCTAssertEqual(outbox.status().queuedEventCount, 4_425)

        server.mode = .live
        let live = await service.uploadAll()
        XCTAssertEqual(live, .completed(progress(45, 4_425, 0, 0)))
        XCTAssertEqual(server.requestLog, [config, config, config] + Array(repeating: post, count: 45))
        XCTAssertEqual(server.batchSizes, Array(repeating: 100, count: 44) + [25])
        XCTAssertEqual(server.storedEventIDs, Set(seededIDs))
        XCTAssertEqual(server.duplicateCount, 0)
        XCTAssertEqual(server.rejectedRequestCount, 0)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(try makeOutbox(fileName: "contract.json").status().queuedEventCount, 0)
    }

    private func makeRunService(
        outbox: any ImprovementEventOutboxUploading,
        remote: ScriptedImprovementRemoteClient,
        hasOIDCConfiguration: Bool = true,
        batchLimit: Int = 100,
        maxBatchesPerRun: Int? = nil
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { hasOIDCConfiguration },
            makeRemoteClient: { remote },
            batchLimit: batchLimit,
            maxBatchesPerRun: maxBatchesPerRun
        )
    }

    /// Wired like `ImprovementEventUploadService.live`: identity from the saved connection, client base URL from the
    /// binding, and every request's token looked up through `binding.boundAccessToken`.
    private func makeBoundService(
        outbox: any ImprovementEventOutboxUploading,
        connection: FakeSyncConnection,
        server: ContractImprovementServer,
        recorder: RequestRecorder
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { true },
            currentConnectionIdentity: { connection.identity },
            makeBoundRemoteClient: { binding in
                guard let binding else { throw WebCDLSyncError.invalidBackendURL }
                return BoundRecordingRemoteClient(
                    backendURL: binding.boundIdentity.backendURL,
                    server: server,
                    recorder: recorder,
                    tokenProvider: {
                        try await binding.boundAccessToken { connection.fetchToken() }
                    }
                )
            }
        )
    }

    /// Same closures as `ImprovementEventUploadService.live` (main-actor settings reads, bound token lookup through
    /// the real settings), with a recording client instead of the network.
    private func makeLiveWiredService(
        outbox: any ImprovementEventOutboxUploading,
        settings: WebCDLSyncConnectionSettings,
        server: ContractImprovementServer,
        recorder: RequestRecorder
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: {
                await MainActor.run { settings.hasSavedOIDCConfigurationForImprovementUpload }
            },
            currentConnectionIdentity: {
                await MainActor.run { settings.improvementUploadConnectionIdentity }
            },
            makeBoundRemoteClient: { binding in
                guard let binding else { throw WebCDLSyncError.invalidBackendURL }
                return BoundRecordingRemoteClient(
                    backendURL: binding.boundIdentity.backendURL,
                    server: server,
                    recorder: recorder,
                    tokenProvider: {
                        try await binding.boundAccessToken {
                            try await settings.validOIDCAccessTokenForImprovementUpload()
                        }
                    }
                )
            }
        )
    }

    fileprivate static let configRoute = "GET /v1/improvement/config"
    fileprivate static let postRoute = "POST /v1/improvement/events/batch"

    private func progress(_ batches: Int, _ accepted: Int, _ duplicates: Int, _ remaining: Int) -> ImprovementUploadProgress {
        ImprovementUploadProgress(
            batchesCompleted: batches,
            accepted: accepted,
            duplicates: duplicates,
            remainingEventCount: remaining
        )
    }

    private func makeEvents(_ count: Int) throws -> [ImprovementEventEnvelopeV1] {
        try (0..<count).map { _ in try makeEvent() }
    }

    /// Writes the outbox file directly (like the existing `writeState` helper) so large synthetic queues
    /// do not need thousands of `record` rewrites.
    @discardableResult
    private func seedOutbox(count: Int, fileName: String = "events.json") throws -> [UUID] {
        let events = try makeEvents(count)
        let state = PersistedStateMirror(
            events: events,
            activeReservation: nil,
            acknowledgedReservationIDs: [],
            droppedEventCount: 0,
            recoveredCorruptionCount: 0
        )
        try ImprovementEventOutbox.wireEncoder().encode(state).write(to: directoryURL.appendingPathComponent(fileName))
        return events.map(\.eventId)
    }

    private func makeService(
        outbox: ImprovementEventOutbox,
        remote: StubImprovementEventRemoteClient,
        hasOIDCConfiguration: Bool = true
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { hasOIDCConfiguration },
            makeRemoteClient: { remote }
        )
    }

    private func makeOutbox(fileName: String = "events.json") throws -> ImprovementEventOutbox {
        try ImprovementEventOutbox(fileURL: directoryURL.appendingPathComponent(fileName), defaults: defaults)
    }

    private func makeEvent() throws -> ImprovementEventEnvelopeV1 {
        try ImprovementEventEnvelopeV1(
            appSurface: .iphone,
            workflow: .caseImport,
            stage: .parse,
            eventType: .parserMissedField,
            appVersion: try ImprovementVersionToken("test-1"),
            buildVersion: try ImprovementVersionToken("1"),
            configurationVersion: try ImprovementVersionToken("local-foundation-v1"),
            count: 1,
            parserVersion: try ImprovementVersionToken("parser-v1")
        )
    }

    private func receipt(accepted: Int, duplicates: Int) -> ImprovementEventUploadReceiptV1 {
        ImprovementEventUploadReceiptV1(
            schemaVersion: ImprovementEventBatchV1.schemaVersion,
            accepted: accepted,
            duplicates: duplicates,
            expiredPruned: 0
        )
    }

    fileprivate static let configJSON = #"{"schemaVersion":"1.0.0","configVersion":"builtin.v1","source":"builtin","activeReleaseId":null,"rollbackAvailable":false,"layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}"#
}

private final class StubImprovementEventRemoteClient: ImprovementEventRemoteClient {
    private let config: ImprovementRemoteConfigV1
    private let configError: Error?
    private let receipt: ImprovementEventUploadReceiptV1
    private let uploadError: Error?
    private(set) var configCallCount = 0
    private(set) var uploadCallCount = 0
    private(set) var uploadedBodies: [Data] = []

    init(
        config: ImprovementRemoteConfigV1? = nil,
        configError: Error? = nil,
        receipt: ImprovementEventUploadReceiptV1 = ImprovementEventUploadReceiptV1(
            schemaVersion: ImprovementEventBatchV1.schemaVersion,
            accepted: 0,
            duplicates: 0,
            expiredPruned: 0
        ),
        uploadError: Error? = nil
    ) throws {
        if let config {
            self.config = config
        } else {
            self.config = ImprovementRemoteConfigV1(
                schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
                configVersion: try ImprovementVersionToken("builtin.v1"),
                source: .builtin,
                activeReleaseId: nil,
                rollbackAvailable: false,
                layoutDensity: .comfortable,
                defaultTab: .overview,
                defaultSort: .updatedDescending,
                optionalShortcuts: [],
                workflowPresentation: .standard
            )
        }
        self.configError = configError
        self.receipt = receipt
        self.uploadError = uploadError
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        configCallCount += 1
        if let configError { throw configError }
        return config
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        uploadCallCount += 1
        uploadedBodies.append(encodedBatch)
        if let uploadError { throw uploadError }
        return receipt
    }
}

/// Mirror of the outbox's private `PersistedState` with identical coding keys.
private struct PersistedStateMirror: Codable {
    let events: [ImprovementEventEnvelopeV1]
    let activeReservation: ImprovementEventBatchReservationV1?
    let acknowledgedReservationIDs: [UUID]
    let droppedEventCount: Int
    let recoveredCorruptionCount: Int
}

private final class ProgressLog {
    var items: [ImprovementUploadProgress] = []
}

private func makeBuiltinImprovementConfig() throws -> ImprovementRemoteConfigV1 {
    ImprovementRemoteConfigV1(
        schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
        configVersion: try ImprovementVersionToken("builtin.v1"),
        source: .builtin,
        activeReleaseId: nil,
        rollbackAvailable: false,
        layoutDensity: .comfortable,
        defaultTab: .overview,
        defaultSort: .updatedDescending,
        optionalShortcuts: [],
        workflowPresentation: .standard
    )
}

/// Cancels the task that is currently executing (deterministic cancellation for tests).
private func cancelCurrentTask() {
    withUnsafeCurrentTask { task in
        if let task { task.cancel() }
    }
}

private func batchEventIDs(in body: Data) -> [UUID] {
    guard let object = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
          let events = object["events"] as? [[String: Any]] else { return [] }
    return events.compactMap { ($0["eventId"] as? String).flatMap(UUID.init(uuidString:)) }
}

/// Remote client that behaves like the server (dedupes by event ID) unless a scripted step overrides a POST.
private final class ScriptedImprovementRemoteClient: ImprovementEventRemoteClient {
    enum Step {
        /// Server stores new IDs and returns a matching receipt.
        case auto
        /// Request never reaches the server.
        case fail(WebCDLSyncError)
        /// Server stores the batch but the response is lost.
        case deliverThenFail(WebCDLSyncError)
        /// Server returns this receipt verbatim.
        case fixed(ImprovementEventUploadReceiptV1)
        /// The calling task is cancelled while the request is in flight; the request fails.
        case cancelThenFail(WebCDLSyncError)
        /// The calling task is cancelled while in flight, but a matching receipt still arrives.
        case cancelThenAuto
    }

    var steps: [Step]
    private let configError: Error?
    private let config: ImprovementRemoteConfigV1
    private(set) var configCallCount = 0
    private(set) var postedBodies: [Data] = []
    private(set) var postedEventIDs: [[UUID]] = []
    private(set) var serverEventIDs = Set<UUID>()

    init(steps: [Step] = [], configError: Error? = nil) throws {
        self.steps = steps
        self.configError = configError
        self.config = try makeBuiltinImprovementConfig()
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        configCallCount += 1
        if let configError { throw configError }
        return config
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        let ids = batchEventIDs(in: encodedBatch)
        postedBodies.append(encodedBatch)
        postedEventIDs.append(ids)
        let step: Step = steps.isEmpty ? .auto : steps.removeFirst()
        switch step {
        case .auto:
            return deliver(ids)
        case let .fail(error):
            throw error
        case let .deliverThenFail(error):
            _ = deliver(ids)
            throw error
        case let .fixed(receipt):
            return receipt
        case let .cancelThenFail(error):
            cancelCurrentTask()
            throw error
        case .cancelThenAuto:
            cancelCurrentTask()
            return deliver(ids)
        }
    }

    private func deliver(_ ids: [UUID]) -> ImprovementEventUploadReceiptV1 {
        var accepted = 0
        for id in ids {
            if serverEventIDs.insert(id).inserted { accepted += 1 }
        }
        return ImprovementEventUploadReceiptV1(
            schemaVersion: ImprovementEventBatchV1.schemaVersion,
            accepted: accepted,
            duplicates: ids.count - accepted,
            expiredPruned: 0
        )
    }
}

/// In-memory outbox used to force failure modes the real outbox cannot produce on demand.
private final class FakeUploadingOutbox: ImprovementEventOutboxUploading {
    enum AcknowledgeBehavior {
        /// Like the real outbox: acknowledged events leave the queue.
        case remove
        /// Broken store: acknowledged events stay where they are.
        case keep
        /// Broken store: acknowledged events stay queued but move to the back, so the next batch has fresh IDs.
        case keepAndRotate
    }

    var events: [ImprovementEventEnvelopeV1]
    var acknowledgeBehavior = AcknowledgeBehavior.remove
    var acknowledgeResult = ImprovementAckResult.acknowledged
    /// Each acknowledgement appends the next group, simulating events recorded while the run is in progress.
    var replacementsOnAcknowledge: [[ImprovementEventEnvelopeV1]] = []
    var acknowledgeError: Error?
    private(set) var reservation: ImprovementEventBatchReservationV1?
    private(set) var acknowledgeCallCount = 0

    init(events: [ImprovementEventEnvelopeV1]) {
        self.events = events
    }

    func status() -> ImprovementOutboxStatus {
        ImprovementOutboxStatus(
            collectionEnabled: true,
            queuedEventCount: events.count,
            queuedByteCount: 0,
            activeBatchEventCount: reservation?.batch.events.count ?? 0,
            droppedEventCount: 0,
            recoveredCorruptionCount: 0,
            configurationVersion: "test",
            appVersion: "test",
            buildVersion: "test",
            parserVersion: "test",
            modelLabel: "test",
            uploadStatus: "test",
            rollbackStatus: "test"
        )
    }

    func dequeueBatch(limit: Int) throws -> ImprovementEventBatchReservationV1? {
        if let reservation { return reservation }
        let next = Array(events.prefix(limit))
        guard !next.isEmpty else { return nil }
        let created = ImprovementEventBatchReservationV1(reservationId: UUID(), batch: try ImprovementEventBatchV1(events: next))
        reservation = created
        return created
    }

    func encodedBatch(for reservationId: UUID) throws -> Data {
        guard let reservation, reservation.reservationId == reservationId else {
            throw ImprovementOutboxError.invalidBatch
        }
        return try ImprovementEventOutbox.wireEncoder().encode(reservation.batch)
    }

    func acknowledge(reservationId: UUID, eventIDs: [UUID]) throws -> ImprovementAckResult {
        acknowledgeCallCount += 1
        if let acknowledgeError { throw acknowledgeError }
        let acknowledged = Set(eventIDs)
        switch acknowledgeBehavior {
        case .remove:
            events.removeAll { acknowledged.contains($0.eventId) }
        case .keep:
            break
        case .keepAndRotate:
            let moved = events.filter { acknowledged.contains($0.eventId) }
            events.removeAll { acknowledged.contains($0.eventId) }
            events.append(contentsOf: moved)
        }
        if !replacementsOnAcknowledge.isEmpty {
            events.append(contentsOf: replacementsOnAcknowledge.removeFirst())
        }
        reservation = nil
        return acknowledgeResult
    }

    func queuedEventCount(matching eventIDs: Set<UUID>) -> Int {
        events.filter { eventIDs.contains($0.eventId) }.count
    }
}

/// Stand-in for the saved web sync connection (backend, verified account, Microsoft Entra session).
private final class FakeSyncConnection {
    private(set) var backendURL: String
    private(set) var accountIdentifier: String
    private(set) var accessToken: String?
    /// When set, the next token lookup refreshes this session and saves the new token (like an expired access token).
    var pendingRefreshToken: String?

    init(backendURL: String, accountIdentifier: String, accessToken: String?) {
        self.backendURL = backendURL
        self.accountIdentifier = accountIdentifier
        self.accessToken = accessToken
    }

    /// Mirrors `WebCDLSyncConnectionSettings.improvementUploadConnectionIdentity`.
    var identity: ImprovementUploadConnectionIdentity? {
        guard let accessToken else { return nil }
        return ImprovementUploadConnectionIdentity(
            backendURL: backendURL,
            accountIdentifier: accountIdentifier,
            accessToken: accessToken
        )
    }

    /// Another connection or sign-in is saved (or, with a nil token, the user disconnected).
    func switchTo(backendURL: String, accountIdentifier: String, accessToken: String?) {
        self.backendURL = backendURL
        self.accountIdentifier = accountIdentifier
        self.accessToken = accessToken
        pendingRefreshToken = nil
    }

    /// Mirrors `validOIDCAccessTokenForImprovementUpload`: returns the saved token, refreshing and saving it first when due.
    func fetchToken() -> String? {
        if let refreshed = pendingRefreshToken {
            pendingRefreshToken = nil
            accessToken = refreshed
        }
        return accessToken
    }
}

private struct SentImprovementRequest: Equatable {
    let backendURL: String
    let token: String
    let route: String
}

private final class RequestRecorder {
    private(set) var sent: [SentImprovementRequest] = []
    /// Runs immediately before a request's token lookup.
    var beforeTokenLookup: ((String) -> Void)?

    func record(_ request: SentImprovementRequest) {
        sent.append(request)
    }
}

private final class InMemorySyncTokenStore: WebCDLSyncSecureTokenStoring {
    private(set) var token: String

    init(token: String) { self.token = token }

    func loadToken() throws -> String { token }
    func saveToken(_ token: String) throws { self.token = token.trimmingCharacters(in: .whitespacesAndNewlines) }
    func deleteToken() throws { token = "" }
}

private final class InMemoryOIDCSessionStore: WebCDLSyncOIDCSessionStoring {
    private(set) var session: WebCDLSyncOIDCTokenSession?

    init(session: WebCDLSyncOIDCTokenSession?) { self.session = session }

    func loadSession() throws -> WebCDLSyncOIDCTokenSession? { session }
    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws { self.session = session }
    func deleteSession() throws { session = nil }
}

/// Device-code sign-in returns `signInSession` immediately; a refresh suspends until the test completes it.
private final class SuspendedRefreshAuthenticator: WebCDLSyncOIDCAuthenticating, @unchecked Sendable {
    static let challenge = WebCDLSyncOIDCDeviceCodeChallenge(
        userCode: "SYNT-HETC",
        deviceCode: "synthetic-device-code",
        verificationURL: URL(string: "https://microsoft.com/devicelogin")!,
        expiresAt: Date(timeIntervalSince1970: 2_000_000),
        interval: 5,
        message: nil
    )

    private let lock = NSLock()
    private let signInSession: WebCDLSyncOIDCTokenSession
    private var pendingRefresh: CheckedContinuation<WebCDLSyncOIDCTokenSession, Error>?
    private var refreshStartedWaiter: CheckedContinuation<Void, Never>?
    private var refreshStarted = false
    private var recordedRefreshTokens: [String] = []

    init(signInSession: WebCDLSyncOIDCTokenSession) {
        self.signInSession = signInSession
    }

    var refreshTokens: [String] {
        lock.lock()
        defer { lock.unlock() }
        return recordedRefreshTokens
    }

    func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge { Self.challenge }

    func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
        signInSession
    }

    func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession {
        try await withCheckedThrowingContinuation { continuation in
            lock.lock()
            recordedRefreshTokens.append(refreshToken)
            pendingRefresh = continuation
            refreshStarted = true
            let waiter = refreshStartedWaiter
            refreshStartedWaiter = nil
            lock.unlock()
            waiter?.resume()
        }
    }

    func waitUntilRefreshStarts() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            lock.lock()
            if refreshStarted {
                lock.unlock()
                continuation.resume()
            } else {
                refreshStartedWaiter = continuation
                lock.unlock()
            }
        }
    }

    func completeRefresh(with result: Result<WebCDLSyncOIDCTokenSession, Error>) {
        lock.lock()
        let continuation = pendingRefresh
        pendingRefresh = nil
        lock.unlock()
        continuation?.resume(with: result)
    }
}

/// Remote client shaped like `WebCDLSyncClient`: fixed base URL, token looked up per request, request recorded
/// only once a token was obtained (that is, only requests that would actually leave the device).
private final class BoundRecordingRemoteClient: ImprovementEventRemoteClient {
    private let backendURL: String
    private let server: ContractImprovementServer
    private let recorder: RequestRecorder
    private let tokenProvider: () async throws -> String?

    init(
        backendURL: String,
        server: ContractImprovementServer,
        recorder: RequestRecorder,
        tokenProvider: @escaping () async throws -> String?
    ) {
        self.backendURL = backendURL
        self.server = server
        self.recorder = recorder
        self.tokenProvider = tokenProvider
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        try await authorize(route: ImprovementEventUploadServiceTests.configRoute)
        return try server.fetchConfig()
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        try await authorize(route: ImprovementEventUploadServiceTests.postRoute)
        return try server.receiveBatch(encodedBatch)
    }

    private func authorize(route: String) async throws {
        recorder.beforeTokenLookup?(route)
        guard let token = try await tokenProvider()?.trimmingCharacters(in: .whitespacesAndNewlines),
              !token.isEmpty else {
            throw WebCDLSyncError.missingAuthToken
        }
        recorder.record(SentImprovementRequest(backendURL: backendURL, token: token, route: route))
    }
}

/// In-memory backend enforcing the improvement route contract (sync-backend improvementContracts.ts, read only):
/// GET config first, then POST batches of 1...100 events with the batch schemaVersion and unique event IDs,
/// deduplicated by event ID, answered with {schemaVersion, accepted, duplicates, expiredPruned}.
private final class ContractImprovementServer {
    enum Mode { case flagOff, unauthorized, live }

    var mode: Mode = .live
    private(set) var requestLog: [String] = []
    private(set) var storedEventIDs = Set<UUID>()
    private(set) var postedEventIDs: [[UUID]] = []
    private(set) var batchSizes: [Int] = []
    private(set) var duplicateCount = 0
    private(set) var rejectedRequestCount = 0
    private let config: ImprovementRemoteConfigV1

    init() throws {
        config = try makeBuiltinImprovementConfig()
    }

    func fetchConfig() throws -> ImprovementRemoteConfigV1 {
        requestLog.append(ImprovementEventUploadServiceTests.configRoute)
        try gate()
        return config
    }

    func receiveBatch(_ body: Data) throws -> ImprovementEventUploadReceiptV1 {
        requestLog.append(ImprovementEventUploadServiceTests.postRoute)
        try gate()
        guard let object = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              object["schemaVersion"] as? String == ImprovementEventBatchV1.schemaVersion,
              let events = object["events"] as? [[String: Any]],
              (1...100).contains(events.count) else {
            rejectedRequestCount += 1
            throw WebCDLSyncError.invalidResponse // 400 validation_failed maps to invalidResponse
        }
        let ids = batchEventIDs(in: body)
        guard ids.count == events.count, Set(ids).count == ids.count else {
            rejectedRequestCount += 1
            throw WebCDLSyncError.invalidResponse
        }
        var accepted = 0
        for id in ids where storedEventIDs.insert(id).inserted {
            accepted += 1
        }
        postedEventIDs.append(ids)
        batchSizes.append(ids.count)
        duplicateCount += ids.count - accepted
        return ImprovementEventUploadReceiptV1(
            schemaVersion: ImprovementEventBatchV1.schemaVersion,
            accepted: accepted,
            duplicates: ids.count - accepted,
            expiredPruned: 0
        )
    }

    private func gate() throws {
        switch mode {
        case .flagOff: throw WebCDLSyncError.syncDisabled // HTTP 404
        case .unauthorized: throw WebCDLSyncError.unauthorized // HTTP 401
        case .live: break
        }
    }
}

private final class ContractImprovementRemoteClient: ImprovementEventRemoteClient {
    private let server: ContractImprovementServer

    init(server: ContractImprovementServer) {
        self.server = server
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        try server.fetchConfig()
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        try server.receiveBatch(encodedBatch)
    }
}

/// HTTP stub enforcing the backend improvement route contract
/// (sync-backend improvementContracts.ts / postgresImprovementStore.ts, read only).
private final class ContractImprovementHTTPServer: WebCDLSyncHTTPClient {
    enum Mode { case flagOff, unauthorized, live }

    var mode: Mode = .live
    private(set) var requestLog: [String] = []
    private(set) var storedEventIDs = Set<UUID>()
    private(set) var batchSizes: [Int] = []
    private(set) var duplicateCount = 0
    private(set) var rejectedRequestCount = 0

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let method = request.httpMethod ?? "GET"
        let path = request.url?.path ?? ""
        requestLog.append("\(method) \(path)")

        guard let authorization = request.value(forHTTPHeaderField: "Authorization"),
              authorization.hasPrefix("Bearer "), authorization.count > "Bearer ".count else {
            return try respond(request, 401, #"{"error":"unauthorized"}"#)
        }
        switch mode {
        case .flagOff:
            return try respond(request, 404, #"{"error":"not_found"}"#)
        case .unauthorized:
            return try respond(request, 401, #"{"error":"unauthorized"}"#)
        case .live:
            break
        }

        switch (method, path) {
        case ("GET", "/v1/improvement/config"):
            return try respond(request, 200, ImprovementEventUploadServiceTests.configJSON)
        case ("POST", "/v1/improvement/events/batch"):
            guard let body = request.httpBody,
                  let object = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
                  object["schemaVersion"] as? String == ImprovementEventBatchV1.schemaVersion,
                  let events = object["events"] as? [[String: Any]],
                  (1...100).contains(events.count) else {
                rejectedRequestCount += 1
                return try respond(request, 400, #"{"error":"validation_failed"}"#)
            }
            let ids = batchEventIDs(in: body)
            guard ids.count == events.count else {
                rejectedRequestCount += 1
                return try respond(request, 400, #"{"error":"validation_failed"}"#)
            }
            var accepted = 0
            for id in ids {
                if storedEventIDs.insert(id).inserted { accepted += 1 }
            }
            batchSizes.append(ids.count)
            duplicateCount += ids.count - accepted
            return try respond(
                request,
                202,
                #"{"schemaVersion":"ccm.improvementEventBatch.v1","accepted":\#(accepted),"duplicates":\#(ids.count - accepted),"expiredPruned":0}"#
            )
        default:
            return try respond(request, 404, #"{"error":"not_found"}"#)
        }
    }

    private func respond(_ request: URLRequest, _ statusCode: Int, _ body: String) throws -> (Data, HTTPURLResponse) {
        guard let url = request.url,
              let response = HTTPURLResponse(
                  url: url,
                  statusCode: statusCode,
                  httpVersion: nil,
                  headerFields: ["Content-Type": "application/json"]
              ) else {
            throw WebCDLSyncError.invalidResponse
        }
        return (Data(body.utf8), response)
    }
}

private final class QueueImprovementHTTPClient: WebCDLSyncHTTPClient {
    private var responses: [(Int, String)]
    private(set) var requests: [URLRequest] = []

    init(responses: [(Int, String)]) {
        self.responses = responses
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let next = responses.removeFirst()
        guard let url = request.url,
              let response = HTTPURLResponse(
                  url: url,
                  statusCode: next.0,
                  httpVersion: nil,
                  headerFields: ["Content-Type": "application/json"]
              ) else {
            throw WebCDLSyncError.invalidResponse
        }
        return (Data(next.1.utf8), response)
    }
}
