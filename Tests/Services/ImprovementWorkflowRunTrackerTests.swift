import XCTest
@testable import ClinicCaseManagerAgent

/// Pure-Foundation tests: compile with ImprovementEventEnvelopeV1.swift,
/// ImprovementEventOutbox.swift, ImportTelemetryService.swift and
/// ImprovementWorkflowRunTracker.swift only. Synthetic data only.
final class ImprovementWorkflowRunTrackerTests: XCTestCase {
    private final class SinkRecorder {
        private(set) var events: [ImprovementEventEnvelopeV1] = []
        var accepts = true

        func record(_ event: ImprovementEventEnvelopeV1) -> Bool {
            events.append(event)
            return accepts
        }
    }

    private final class FakeUptime {
        var value: TimeInterval = 1_000
    }

    private var directoryURL: URL!
    private var defaults: UserDefaults!
    private var defaultsSuiteName: String!

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementWorkflowRunTrackerTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        defaultsSuiteName = "ImprovementWorkflowRunTrackerTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        defaults = nil
        defaultsSuiteName = nil
        directoryURL = nil
    }

    // MARK: - Enums

    func testNewEnumCasesEncodeExactServerStrings() throws {
        let encoder = ImprovementEventOutbox.wireEncoder()
        func encoded<T: Encodable>(_ value: T) throws -> String {
            try XCTUnwrap(String(data: encoder.encode([value]), encoding: .utf8))
        }
        XCTAssertEqual(try encoded(ImprovementEventTypeV1.workflowStarted), #"["workflow_started"]"#)
        XCTAssertEqual(try encoded(ImprovementEventTypeV1.workflowCompleted), #"["workflow_completed"]"#)
        XCTAssertEqual(try encoded(ImprovementEventTypeV1.workflowAbandoned), #"["workflow_abandoned"]"#)
        XCTAssertEqual(try encoded(ImprovementStageV1.capture), #"["capture"]"#)
        XCTAssertEqual(ImprovementEventTypeV1(rawValue: "workflow_started"), .workflowStarted)
        XCTAssertEqual(ImprovementStageV1(rawValue: "capture"), .capture)
    }

    // MARK: - Envelope validation

    func testEnvelopeAcceptsAllowedWorkflowLifecycleCombinations() throws {
        let workflows: [ImprovementWorkflowV1] = [.caseImport, .caseManagement, .labWork, .sync]
        for workflow in workflows {
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, .capture, .workflowStarted), "started \(workflow)")
        }

        let completed: [(ImprovementWorkflowV1, ImprovementStageV1)] = [
            (.caseImport, .humanCheck), (.sync, .transport), (.caseManagement, .persistence), (.labWork, .persistence)
        ]
        for (workflow, stage) in completed {
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowCompleted, outcome: .success), "completed \(workflow)")
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowCompleted, outcome: .partial, duration: .over60s))
        }

        let abandoned: [(ImprovementWorkflowV1, ImprovementStageV1)] = [
            (.caseImport, .capture), (.caseImport, .parse), (.caseImport, .aiReview), (.caseImport, .humanCheck),
            (.sync, .capture), (.sync, .transport),
            (.caseManagement, .capture), (.caseManagement, .persistence),
            (.labWork, .capture), (.labWork, .persistence)
        ]
        for (workflow, stage) in abandoned {
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowAbandoned, outcome: .notMeasured), "abandoned \(workflow) \(stage)")
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowAbandoned))
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowAbandoned, outcome: .retryableFailure, error: .network, duration: .from1sTo5s))
            XCTAssertNoThrow(try makeLifecycleEvent(workflow, stage, .workflowAbandoned, outcome: .terminalFailure, error: .unknown))
        }
    }

    func testEnvelopeRejectsDisallowedWorkflowLifecycleCombinations() {
        // workflow_started: capture only, no outcome/error/duration/detail fields.
        assertRejected(.caseImport, .parse, .workflowStarted)
        assertRejected(.sync, .transport, .workflowStarted)
        assertRejected(.caseImport, .capture, .workflowStarted, outcome: .success)
        // Spelled out: `.none` on an Optional parameter would mean nil, not the error code.
        assertRejected(.caseImport, .capture, .workflowStarted, error: ImprovementErrorCodeV1.none)
        assertRejected(.caseImport, .capture, .workflowStarted, duration: .under1s)
        assertRejected(.caseImport, .capture, .workflowStarted, fieldKey: .patientIdentifier)
        assertRejected(.caseImport, .capture, .workflowStarted, count: 1)

        // workflow_completed: success/partial required, no errorCode, per-workflow stage.
        assertRejected(.caseImport, .humanCheck, .workflowCompleted)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .retryableFailure)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .notMeasured)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .success, error: ImprovementErrorCodeV1.none)
        assertRejected(.caseImport, .transport, .workflowCompleted, outcome: .success)
        assertRejected(.caseImport, .capture, .workflowCompleted, outcome: .success)
        assertRejected(.sync, .humanCheck, .workflowCompleted, outcome: .success)
        assertRejected(.labWork, .transport, .workflowCompleted, outcome: .success)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .success, fieldKey: .tooth)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .success, count: 3)
        assertRejected(.caseImport, .humanCheck, .workflowCompleted, outcome: .success, disposition: .confirmed)

        // workflow_abandoned: never success/partial; errorCode only with a failure outcome.
        assertRejected(.caseImport, .humanCheck, .workflowAbandoned, outcome: .success)
        assertRejected(.caseImport, .humanCheck, .workflowAbandoned, outcome: .partial)
        assertRejected(.caseImport, .humanCheck, .workflowAbandoned, outcome: .notMeasured, error: .network)
        assertRejected(.caseImport, .humanCheck, .workflowAbandoned, error: .network)
        assertRejected(.sync, .parse, .workflowAbandoned)
        assertRejected(.caseManagement, .humanCheck, .workflowAbandoned)
        assertRejected(.caseImport, .persistence, .workflowAbandoned)
        assertRejected(.caseImport, .capture, .workflowAbandoned, fieldKey: .shade)
        assertRejected(.caseImport, .capture, .workflowAbandoned, count: 1)

        // Pre-existing event types gain no access to the new capture stage.
        assertRejected(.caseImport, .capture, .parserMissedField, outcome: .partial)
        assertRejected(.sync, .capture, .syncSucceeded, outcome: .success)
    }

    // MARK: - Tracker

    func testTrackerEmitsOneStartAndOneFinishWithSameRunId() throws {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)

        let runId = tracker.startIfNeeded()
        XCTAssertEqual(tracker.activeRunId, runId)
        XCTAssertTrue(tracker.complete(outcome: .success, stage: .humanCheck))
        XCTAssertNil(tracker.activeRunId)

        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted, .workflowCompleted])
        XCTAssertEqual(Set(sink.events.map(\.workflowRunId)), [runId])
        XCTAssertEqual(sink.events.map(\.stage), [.capture, .humanCheck])
        XCTAssertTrue(sink.events.allSatisfy { $0.workflow == .caseImport && $0.appSurface == .iphone })
        XCTAssertNil(sink.events[0].outcomeCode)
        XCTAssertNil(sink.events[0].durationBucket)
        XCTAssertEqual(sink.events[1].outcomeCode, .success)
        XCTAssertNotEqual(sink.events[0].eventId, sink.events[1].eventId)
    }

    func testStartIfNeededIsIdempotentWithinRun() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)

        let first = tracker.startIfNeeded()
        let second = tracker.startIfNeeded()
        let third = tracker.startIfNeeded()

        XCTAssertEqual(first, second)
        XCTAssertEqual(second, third)
        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted])
    }

    func testFinishIsIdempotentCompleteThenAbandonEmitsNothing() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)
        tracker.startIfNeeded()

        XCTAssertTrue(tracker.complete(stage: .humanCheck))
        XCTAssertFalse(tracker.abandon(stage: .humanCheck))
        XCTAssertFalse(tracker.complete(stage: .humanCheck))

        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted, .workflowCompleted])
    }

    func testFinishIsIdempotentAbandonThenCompleteEmitsNothing() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)
        tracker.startIfNeeded()

        XCTAssertTrue(tracker.abandon(stage: .capture))
        XCTAssertFalse(tracker.complete(stage: .humanCheck))
        XCTAssertFalse(tracker.abandon(stage: .capture))

        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted, .workflowAbandoned])
    }

    func testAbandonPathCarriesStageOutcomeAndErrorCode() throws {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .sync, sink: sink)
        let runId = tracker.startIfNeeded()

        XCTAssertTrue(tracker.abandon(stage: .transport, outcome: .retryableFailure, errorCode: .network, duration: 2))

        let finish = try XCTUnwrap(sink.events.last)
        XCTAssertEqual(finish.eventType, .workflowAbandoned)
        XCTAssertEqual(finish.workflowRunId, runId)
        XCTAssertEqual(finish.workflow, .sync)
        XCTAssertEqual(finish.stage, .transport)
        XCTAssertEqual(finish.outcomeCode, .retryableFailure)
        XCTAssertEqual(finish.errorCode, .network)
        XCTAssertEqual(finish.durationBucket, .from1sTo5s)
        XCTAssertNil(finish.fieldKey)
        XCTAssertNil(finish.count)

        // Default abandon (view closed without a save) is not_measured with no error code.
        let importSink = SinkRecorder()
        let importTracker = makeTracker(workflow: .caseImport, sink: importSink)
        importTracker.startIfNeeded()
        importTracker.abandon(stage: .humanCheck)
        XCTAssertEqual(importSink.events.last?.outcomeCode, .notMeasured)
        XCTAssertNil(importSink.events.last?.errorCode)
    }

    func testFinishWithoutStartEmitsNothing() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)

        XCTAssertNil(tracker.activeRunId)
        XCTAssertFalse(tracker.complete(stage: .humanCheck))
        XCTAssertFalse(tracker.abandon(stage: .capture))
        XCTAssertTrue(sink.events.isEmpty)
    }

    func testNewRunAfterFinishGetsNewRunId() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)

        let firstRun = tracker.startIfNeeded()
        tracker.complete(stage: .humanCheck)
        let secondRun = tracker.startIfNeeded()
        tracker.abandon(stage: .capture)

        XCTAssertNotEqual(firstRun, secondRun)
        XCTAssertEqual(
            sink.events.map(\.eventType),
            [.workflowStarted, .workflowCompleted, .workflowStarted, .workflowAbandoned]
        )
        XCTAssertEqual(sink.events.map(\.workflowRunId), [firstRun, firstRun, secondRun, secondRun])
    }

    func testDurationBucketMappingFromMonotonicClock() {
        let cases: [(TimeInterval, ImprovementDurationBucketV1)] = [
            (0, .under1s), (0.999, .under1s),
            (1, .from1sTo5s), (4.999, .from1sTo5s),
            (5, .from5sTo15s), (15, .from15sTo30s), (30, .from30sTo60s),
            (59.999, .from30sTo60s), (60, .over60s), (3_600, .over60s),
            (-1, .notMeasured)
        ]
        for (elapsed, expected) in cases {
            let sink = SinkRecorder()
            let clock = FakeUptime()
            let tracker = makeTracker(workflow: .caseImport, sink: sink, clock: clock)
            tracker.startIfNeeded()
            clock.value += elapsed
            tracker.complete(stage: .humanCheck)
            XCTAssertEqual(sink.events.last?.durationBucket, expected, "elapsed \(elapsed)")
        }

        XCTAssertEqual(ImprovementWorkflowDuration.bucket(for: .nan), .notMeasured)
        XCTAssertEqual(ImprovementWorkflowDuration.bucket(for: .infinity), .notMeasured)

        // An explicit duration overrides the monotonic clock.
        let sink = SinkRecorder()
        let clock = FakeUptime()
        let tracker = makeTracker(workflow: .sync, sink: sink, clock: clock)
        tracker.startIfNeeded()
        clock.value += 500
        tracker.complete(stage: .transport, duration: 20)
        XCTAssertEqual(sink.events.last?.durationBucket, .from15sTo30s)

        let nanSink = SinkRecorder()
        let nanTracker = makeTracker(workflow: .sync, sink: nanSink)
        nanTracker.startIfNeeded()
        nanTracker.abandon(stage: .transport, duration: .nan)
        XCTAssertEqual(nanSink.events.last?.durationBucket, .notMeasured)
    }

    func testTrackerStampsInjectedConfigurationVersion() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink, configurationVersion: "local-foundation-v1")
        tracker.startIfNeeded()
        tracker.complete(stage: .humanCheck)

        XCTAssertEqual(sink.events.count, 2)
        XCTAssertTrue(sink.events.allSatisfy { $0.configurationVersion.rawValue == "local-foundation-v1" })
    }

    func testInvalidConfigurationVersionEmitsNothingButStillClosesRun() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink, configurationVersion: "not a token")
        tracker.startIfNeeded()
        XCTAssertNotNil(tracker.activeRunId)
        XCTAssertTrue(tracker.complete(stage: .humanCheck))
        XCTAssertNil(tracker.activeRunId)
        XCTAssertTrue(sink.events.isEmpty)
    }

    func testRefusedStartSuppressesFinishAndClosesRun() {
        let sink = SinkRecorder()
        sink.accepts = false // e.g. collection turned off: outbox.record returns false
        let tracker = makeTracker(workflow: .caseImport, sink: sink)

        tracker.startIfNeeded()
        XCTAssertTrue(tracker.complete(stage: .humanCheck))
        XCTAssertNil(tracker.activeRunId)
        XCTAssertFalse(tracker.complete(stage: .humanCheck))
        XCTAssertFalse(tracker.abandon(stage: .humanCheck))

        // One start attempt; no finish attempt for a run whose start was refused.
        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted])
    }

    func testStartRefusedThenCollectionOnDoesNotEmitOrphanFinish() {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .sync, sink: sink)

        // Collection off when the run starts, turned on while the run is still open.
        sink.accepts = false
        let refusedRun = tracker.startIfNeeded()
        sink.accepts = true
        XCTAssertTrue(tracker.complete(outcome: .success, stage: .transport))
        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted])
        XCTAssertEqual(sink.events.map(\.workflowRunId), [refusedRun])

        // Abandon path is suppressed the same way.
        sink.accepts = false
        tracker.startIfNeeded()
        sink.accepts = true
        XCTAssertTrue(tracker.abandon(stage: .transport, outcome: .retryableFailure, errorCode: .network))
        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted, .workflowStarted])

        // The next run, started with collection on, emits its full pair.
        let acceptedRun = tracker.startIfNeeded()
        tracker.complete(outcome: .success, stage: .transport)
        XCTAssertEqual(
            sink.events.suffix(2).map(\.eventType),
            [.workflowStarted, .workflowCompleted]
        )
        XCTAssertEqual(sink.events.suffix(2).map(\.workflowRunId), [acceptedRun, acceptedRun])
    }

    func testConcurrentCompleteDuringStartWaitsForAcceptanceAndEmitsFinish() throws {
        let sink = SinkRecorder()
        let startEntered = DispatchSemaphore(value: 0)
        let releaseStart = DispatchSemaphore(value: 0)
        let completeDispatched = DispatchSemaphore(value: 0)
        let startDone = DispatchSemaphore(value: 0)
        let completeDone = DispatchSemaphore(value: 0)
        let tracker = ImprovementWorkflowRunTracker(
            workflow: .sync,
            configurationVersion: { "local-foundation-v1" },
            sink: { event in
                if event.eventType == .workflowStarted {
                    // Pause inside the sink before reporting acceptance.
                    startEntered.signal()
                    releaseStart.wait()
                }
                return sink.record(event)
            },
            uptime: { 1_000 },
            now: { Date(timeIntervalSince1970: 1_900_000_000) }
        )

        DispatchQueue.global().async {
            tracker.startIfNeeded()
            startDone.signal()
        }
        XCTAssertEqual(startEntered.wait(timeout: .now() + 5), .success)

        DispatchQueue.global().async {
            completeDispatched.signal()
            tracker.complete(outcome: .success, stage: .transport)
            completeDone.signal()
        }
        XCTAssertEqual(completeDispatched.wait(timeout: .now() + 5), .success)
        // While the start's acceptance is unresolved, the finish must be blocked rather
        // than closing the run with `startAccepted == false` (which would drop it).
        XCTAssertEqual(completeDone.wait(timeout: .now() + 0.2), .timedOut)

        releaseStart.signal()
        XCTAssertEqual(startDone.wait(timeout: .now() + 5), .success)
        XCTAssertEqual(completeDone.wait(timeout: .now() + 5), .success)

        XCTAssertEqual(sink.events.map(\.eventType), [.workflowStarted, .workflowCompleted])
        XCTAssertEqual(Set(sink.events.map(\.workflowRunId)).count, 1)
        XCTAssertEqual(sink.events.last?.outcomeCode, .success)
        XCTAssertNil(tracker.activeRunId)
    }

    // MARK: - Queue bounds

    func testFullQueueRefusesLifecycleWritesAndPreservesExistingEventsAndReservation() throws {
        // Synthetic queue exactly at the 10,000-event bound, with an active reservation.
        let occurredAt = ISO8601DateFormatter().string(from: Date().addingTimeInterval(-3_600))
        let events: [[String: Any]] = (0..<ImprovementEventOutbox.maximumEventCount).map { _ in
            [
                "schemaVersion": "ccm.improvementEvent.v1",
                "eventId": UUID().uuidString,
                "workflowRunId": UUID().uuidString,
                "occurredAt": occurredAt,
                "appSurface": "iphone",
                "workflow": "sync",
                "stage": "transport",
                "eventType": "sync_succeeded",
                "appVersion": "1.0",
                "buildVersion": "100",
                "configurationVersion": "local-foundation-v1",
                "outcomeCode": "success",
                "durationBucket": "1s_to_5s"
            ]
        }
        let reservationId = UUID()
        let state: [String: Any] = [
            "events": events,
            "activeReservation": [
                "reservationId": reservationId.uuidString,
                "batch": ["schemaVersion": "ccm.improvementEventBatch.v1", "events": Array(events.prefix(2))]
            ],
            "acknowledgedReservationIDs": [String](),
            "droppedEventCount": 0,
            "recoveredCorruptionCount": 0
        ]
        let fileURL = directoryURL.appendingPathComponent("improvement-events-v1.json")
        try JSONSerialization.data(withJSONObject: state, options: [.sortedKeys]).write(to: fileURL)
        let fixtureEventIDs = events.compactMap { ($0["eventId"] as? String).flatMap(UUID.init(uuidString:)) }
        XCTAssertEqual(fixtureEventIDs.count, ImprovementEventOutbox.maximumEventCount)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let before = outbox.status()
        XCTAssertEqual(before.queuedEventCount, ImprovementEventOutbox.maximumEventCount)
        XCTAssertLessThanOrEqual(before.queuedByteCount, ImprovementEventOutbox.maximumByteCount)
        XCTAssertEqual(before.droppedEventCount, 0)

        let tracker = ImprovementWorkflowRunTracker(
            workflow: .sync,
            configurationVersion: { "local-foundation-v1" },
            sink: ImprovementWorkflowRunTracker.boundedOutboxSink(outbox),
            uptime: { 1_000 },
            now: Date.init
        )
        tracker.startIfNeeded()
        XCTAssertTrue(tracker.complete(outcome: .success, stage: .transport))
        tracker.startIfNeeded()
        XCTAssertTrue(tracker.abandon(stage: .transport))

        let after = outbox.status()
        XCTAssertEqual(after.queuedEventCount, ImprovementEventOutbox.maximumEventCount)
        XCTAssertEqual(after.droppedEventCount, 0, "A refused lifecycle write must not evict queued events")
        XCTAssertEqual(after.activeBatchEventCount, 2)

        // The active reservation keeps its id and events.
        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertEqual(reservation.reservationId, reservationId)
        XCTAssertEqual(reservation.batch.events.map(\.eventId), Array(fixtureEventIDs.prefix(2)))

        // The persisted queue still holds exactly the fixture events, in order.
        let persisted = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any]
        )
        let persistedEvents = try XCTUnwrap(persisted["events"] as? [[String: Any]])
        let persistedIDs = persistedEvents.compactMap { ($0["eventId"] as? String).flatMap(UUID.init(uuidString:)) }
        XCTAssertEqual(persistedIDs, fixtureEventIDs)
        XCTAssertFalse(persistedEvents.contains { ($0["eventType"] as? String)?.hasPrefix("workflow_") == true })
    }

    func testBoundedOutboxSinkRecordsLifecyclePairBelowBounds() throws {
        let outbox = try ImprovementEventOutbox(
            fileURL: directoryURL.appendingPathComponent("improvement-events-v1.json"),
            defaults: defaults
        )
        let tracker = ImprovementWorkflowRunTracker(
            workflow: .caseImport,
            configurationVersion: { "local-foundation-v1" },
            sink: ImprovementWorkflowRunTracker.boundedOutboxSink(outbox),
            uptime: { 1_000 },
            now: Date.init
        )
        tracker.startIfNeeded()
        tracker.complete(outcome: .success, stage: .humanCheck)

        let status = outbox.status()
        XCTAssertEqual(status.queuedEventCount, 2)
        XCTAssertEqual(status.droppedEventCount, 0)
    }

    func testHasRoomRefusesAtCountAndByteBounds() throws {
        let event = try makeLifecycleEvent(.sync, .capture, .workflowStarted)
        let eventBytes = try ImprovementEventOutbox.wireEncoder().encode(event).count
        let maxCount = ImprovementEventOutbox.maximumEventCount
        let maxBytes = ImprovementEventOutbox.maximumByteCount

        XCTAssertTrue(ImprovementWorkflowRunTracker.hasRoom(for: event, in: status(count: 0, bytes: 100)))
        XCTAssertTrue(ImprovementWorkflowRunTracker.hasRoom(for: event, in: status(count: maxCount - 1, bytes: 100)))
        XCTAssertFalse(ImprovementWorkflowRunTracker.hasRoom(for: event, in: status(count: maxCount, bytes: 100)))
        XCTAssertFalse(ImprovementWorkflowRunTracker.hasRoom(for: event, in: status(count: maxCount + 1, bytes: 100)))
        XCTAssertTrue(ImprovementWorkflowRunTracker.hasRoom(
            for: event, in: status(count: 1, bytes: maxBytes - eventBytes - 1)
        ))
        XCTAssertFalse(ImprovementWorkflowRunTracker.hasRoom(
            for: event, in: status(count: 1, bytes: maxBytes - eventBytes)
        ))
        XCTAssertFalse(ImprovementWorkflowRunTracker.hasRoom(for: event, in: status(count: 1, bytes: maxBytes)))
    }

    // MARK: - On-disk compatibility and wire shape

    func testOldFormatQueueFixtureDecodesWithNewEnums() throws {
        // Hand-built with JSONSerialization (not the Swift encoder) to mimic a file queued
        // by the shipped build: every pre-existing event type, plus an active reservation.
        let occurredAt = ISO8601DateFormatter().string(from: Date().addingTimeInterval(-3_600))
        func event(
            _ eventType: String,
            _ workflow: String,
            _ stage: String,
            _ extras: [String: Any]
        ) -> [String: Any] {
            var object: [String: Any] = [
                "schemaVersion": "ccm.improvementEvent.v1",
                "eventId": UUID().uuidString,
                "workflowRunId": UUID().uuidString,
                "occurredAt": occurredAt,
                "appSurface": "iphone",
                "workflow": workflow,
                "stage": stage,
                "eventType": eventType,
                "appVersion": "1.0",
                "buildVersion": "100",
                "configurationVersion": "local-foundation-v1"
            ]
            extras.forEach { object[$0.key] = $0.value }
            return object
        }
        let events: [[String: Any]] = [
            event("parser_missed_field", "case_import", "parse", ["outcomeCode": "partial", "count": 2, "parserVersion": "parser-v1"]),
            event("ai_requested", "case_import", "ai_review", ["outcomeCode": "not_measured", "count": 1]),
            event("ai_succeeded", "case_import", "ai_review", ["outcomeCode": "success", "count": 3]),
            event("ai_failed", "case_import", "ai_review", ["outcomeCode": "retryable_failure", "errorCode": "unknown", "count": 1]),
            event("ai_suggestion_accepted", "case_import", "human_check", ["fieldKey": "patient_identifier", "disposition": "confirmed", "confidenceBand": "high", "outcomeCode": "success", "durationBucket": "not_measured"]),
            event("ai_suggestion_rejected", "case_import", "human_check", ["fieldKey": "tooth", "disposition": "rejected", "confidenceBand": "low", "outcomeCode": "human_override", "durationBucket": "not_measured"]),
            event("field_corrected", "case_import", "human_check", ["fieldKey": "provider", "disposition": "corrected", "confidenceBand": "medium", "outcomeCode": "human_override", "durationBucket": "not_measured"]),
            event("case_status_changed", "case_management", "persistence", ["outcomeCode": "success", "durationBucket": "not_measured"]),
            event("case_rework_recorded", "case_management", "persistence", ["outcomeCode": "rework", "durationBucket": "not_measured"]),
            event("lab_task_started", "lab_work", "persistence", ["outcomeCode": "success", "durationBucket": "not_measured"]),
            event("lab_task_completed", "lab_work", "persistence", ["outcomeCode": "success", "durationBucket": "not_measured"]),
            event("sync_succeeded", "sync", "transport", ["outcomeCode": "success", "durationBucket": "5s_to_15s"]),
            event("sync_failed", "sync", "transport", ["outcomeCode": "retryable_failure", "errorCode": "network", "durationBucket": "under_1s"]),
            event("sync_conflict", "sync", "transport", ["outcomeCode": "partial", "errorCode": "conflict", "count": 2, "durationBucket": "1s_to_5s"])
        ]
        XCTAssertEqual(Set(events.compactMap { $0["eventType"] as? String }).count, 14)
        let state: [String: Any] = [
            "events": events,
            "activeReservation": [
                "reservationId": UUID().uuidString,
                "batch": ["schemaVersion": "ccm.improvementEventBatch.v1", "events": Array(events.prefix(2))]
            ],
            "acknowledgedReservationIDs": [UUID().uuidString],
            "droppedEventCount": 0,
            "recoveredCorruptionCount": 0
        ]
        let fileURL = directoryURL.appendingPathComponent("improvement-events-v1.json")
        try JSONSerialization.data(withJSONObject: state, options: [.sortedKeys]).write(to: fileURL)

        // Each event also decodes individually with the outbox's decoder.
        let decoder = ImprovementEventOutbox.wireDecoder()
        for object in events {
            let data = try JSONSerialization.data(withJSONObject: object)
            XCTAssertNoThrow(try decoder.decode(ImprovementEventEnvelopeV1.self, from: data), "\(object["eventType"] ?? "")")
        }

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let status = outbox.status()
        XCTAssertEqual(status.queuedEventCount, 14)
        XCTAssertEqual(status.activeBatchEventCount, 2)
        XCTAssertEqual(status.recoveredCorruptionCount, 0, "Queued file must not be treated as corrupt")
        XCTAssertTrue(FileManager.default.fileExists(atPath: fileURL.path))
    }

    func testWorkflowStartedWireShapeUsesOnlyStrictServerKeys() throws {
        let sink = SinkRecorder()
        let tracker = makeTracker(workflow: .caseImport, sink: sink)
        tracker.startIfNeeded()
        tracker.complete(outcome: .partial, stage: .humanCheck)
        XCTAssertEqual(sink.events.count, 2)

        let baseKeys: Set<String> = [
            "schemaVersion", "eventId", "workflowRunId", "occurredAt", "appSurface", "workflow",
            "stage", "eventType", "appVersion", "buildVersion", "configurationVersion"
        ]
        let started = try jsonObject(sink.events[0])
        XCTAssertEqual(Set(started.keys), baseKeys)
        XCTAssertEqual(started["eventType"] as? String, "workflow_started")
        XCTAssertEqual(started["stage"] as? String, "capture")
        XCTAssertEqual(started["workflow"] as? String, "case_import")
        XCTAssertEqual(started["appSurface"] as? String, "iphone")
        XCTAssertEqual(started["schemaVersion"] as? String, "ccm.improvementEvent.v1")
        XCTAssertTrue(started["occurredAt"] is String)

        let completed = try jsonObject(sink.events[1])
        XCTAssertEqual(Set(completed.keys), baseKeys.union(["outcomeCode", "durationBucket"]))
        XCTAssertEqual(completed["eventType"] as? String, "workflow_completed")
        XCTAssertEqual(completed["outcomeCode"] as? String, "partial")
        XCTAssertEqual(completed["workflowRunId"] as? String, started["workflowRunId"] as? String)

        // The full strict server key set; nothing outside it may ever appear.
        let serverKeys = baseKeys.union([
            "fieldKey", "disposition", "confidenceBand", "outcomeCode", "errorCode", "count",
            "durationBucket", "promptVersion", "parserVersion", "modelLabel", "evaluatorVersion"
        ])
        XCTAssertTrue(Set(started.keys).isSubset(of: serverKeys))
        XCTAssertTrue(Set(completed.keys).isSubset(of: serverKeys))

        // Round-trips through the outbox decoder unchanged.
        let decoder = ImprovementEventOutbox.wireDecoder()
        let encoder = ImprovementEventOutbox.wireEncoder()
        for event in sink.events {
            XCTAssertEqual(try decoder.decode(ImprovementEventEnvelopeV1.self, from: encoder.encode(event)), event)
        }
    }

    // MARK: - Helpers

    private func makeTracker(
        workflow: ImprovementWorkflowV1,
        sink: SinkRecorder,
        clock: FakeUptime = FakeUptime(),
        configurationVersion: String = "local-foundation-v1"
    ) -> ImprovementWorkflowRunTracker {
        ImprovementWorkflowRunTracker(
            workflow: workflow,
            configurationVersion: { configurationVersion },
            sink: { sink.record($0) },
            uptime: { clock.value },
            now: { Date(timeIntervalSince1970: 1_900_000_000) }
        )
    }

    private func status(count: Int, bytes: Int) -> ImprovementOutboxStatus {
        ImprovementOutboxStatus(
            collectionEnabled: true,
            queuedEventCount: count,
            queuedByteCount: bytes,
            activeBatchEventCount: 0,
            droppedEventCount: 0,
            recoveredCorruptionCount: 0,
            configurationVersion: "local-foundation-v1",
            appVersion: "test-1",
            buildVersion: "1",
            parserVersion: "parser-v1",
            modelLabel: "Not configured",
            uploadStatus: "synthetic",
            rollbackStatus: "synthetic"
        )
    }

    @discardableResult
    private func makeLifecycleEvent(
        _ workflow: ImprovementWorkflowV1,
        _ stage: ImprovementStageV1,
        _ eventType: ImprovementEventTypeV1,
        outcome: ImprovementOutcomeCodeV1? = nil,
        error: ImprovementErrorCodeV1? = nil,
        duration: ImprovementDurationBucketV1? = nil,
        fieldKey: ImprovementFieldKeyV1? = nil,
        disposition: ImprovementDispositionV1? = nil,
        count: Int? = nil
    ) throws -> ImprovementEventEnvelopeV1 {
        try ImprovementEventEnvelopeV1(
            appSurface: .iphone,
            workflow: workflow,
            stage: stage,
            eventType: eventType,
            appVersion: ImprovementVersionToken("test-1"),
            buildVersion: ImprovementVersionToken("1"),
            configurationVersion: ImprovementVersionToken("local-foundation-v1"),
            fieldKey: fieldKey,
            disposition: disposition,
            outcomeCode: outcome,
            errorCode: error,
            count: count,
            durationBucket: duration
        )
    }

    private func assertRejected(
        _ workflow: ImprovementWorkflowV1,
        _ stage: ImprovementStageV1,
        _ eventType: ImprovementEventTypeV1,
        outcome: ImprovementOutcomeCodeV1? = nil,
        error: ImprovementErrorCodeV1? = nil,
        duration: ImprovementDurationBucketV1? = nil,
        fieldKey: ImprovementFieldKeyV1? = nil,
        disposition: ImprovementDispositionV1? = nil,
        count: Int? = nil,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        XCTAssertThrowsError(
            try makeLifecycleEvent(
                workflow, stage, eventType,
                outcome: outcome, error: error, duration: duration,
                fieldKey: fieldKey, disposition: disposition, count: count
            ),
            "\(eventType) \(workflow) \(stage) should be rejected",
            file: file,
            line: line
        ) { thrown in
            XCTAssertEqual(thrown as? ImprovementEventValidationError, .invalidEventCombination, file: file, line: line)
        }
    }

    private func jsonObject(_ event: ImprovementEventEnvelopeV1) throws -> [String: Any] {
        try XCTUnwrap(
            JSONSerialization.jsonObject(with: ImprovementEventOutbox.wireEncoder().encode(event)) as? [String: Any]
        )
    }
}
