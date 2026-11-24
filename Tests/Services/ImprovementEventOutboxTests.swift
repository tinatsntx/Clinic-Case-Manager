import XCTest
@testable import ClinicCaseManagerAgent

final class ImprovementEventOutboxTests: XCTestCase {
    private var directoryURL: URL!
    private var defaults: UserDefaults!
    private var defaultsSuiteName: String!

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory.appendingPathComponent("ImprovementEventOutboxTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        defaultsSuiteName = "ImprovementEventOutboxTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        defaults = nil
        defaultsSuiteName = nil
        directoryURL = nil
    }

    func testEncodesExactPublicEventWireShape() throws {
        let object = try eventJSONObject(try makeEvent())
        XCTAssertEqual(object["schemaVersion"] as? String, "ccm.improvementEvent.v1")
        XCTAssertNotNil(object["eventId"])
        XCTAssertNotNil(object["workflowRunId"])
        XCTAssertTrue(object["occurredAt"] is String)
        XCTAssertEqual(object["appSurface"] as? String, "iphone")
        XCTAssertEqual(object["workflow"] as? String, "case_import")
        XCTAssertEqual(object["stage"] as? String, "parse")
        XCTAssertEqual(object["eventType"] as? String, "parser_missed_field")
        XCTAssertNotNil(object["appVersion"])
        XCTAssertNotNil(object["buildVersion"])
        XCTAssertNotNil(object["configurationVersion"])
        XCTAssertEqual(
            Set(object.keys),
            Set([
                "schemaVersion", "eventId", "workflowRunId", "occurredAt", "appSurface", "workflow",
                "stage", "eventType", "appVersion", "buildVersion", "configurationVersion",
                "outcomeCode", "count", "parserVersion"
            ])
        )
        XCTAssertNil(object["roleClass"])
        XCTAssertNil(object["accountId"])
        XCTAssertNil(object["contributorHash"])
        XCTAssertNil(object["actor"])
        XCTAssertNil(object["device"])
        XCTAssertNil(object["payload"])
    }

    func testRejectsInvalidVersionAndEventCombination() throws {
        XCTAssertThrowsError(try ImprovementVersionToken("contains space"))
        XCTAssertThrowsError(try makeEvent(stage: .parse, eventType: .aiFailed))
    }

    // MARK: - No time-based deletion of unacknowledged events (replaces the 90-day expiry tests)

    func testUnsentEventsOlderThan200DaysSurviveInit() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try (0..<3).map { _ in try makeEvent(occurredAt: Self.daysAgo(200)) }
        let reservation = ImprovementEventBatchReservationV1(
            reservationId: UUID(),
            batch: try ImprovementEventBatchV1(events: Array(old.prefix(2)))
        )
        try writeState(events: old, activeReservation: reservation, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "init does not rewrite the file")
        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, old.map(\.eventId))
        XCTAssertEqual(onDisk.reserved, old.prefix(2).map(\.eventId))
        XCTAssertEqual(outbox.status().queuedEventCount, 3)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 2)
        XCTAssertEqual(outbox.queuedEventCount(matching: Set(old.map(\.eventId))), 3)
        XCTAssertEqual(outbox.status().heldOutsideServerWindowCount, 3)
        // Outside the server window: the reservation is released (not uploaded), and every event is kept.
        XCTAssertNil(try outbox.dequeueBatch())
        let released = try onDiskEventIDs(fileURL)
        XCTAssertEqual(released.queued, old.map(\.eventId))
        XCTAssertNil(released.reserved)
        let releasedBytes = try Data(contentsOf: fileURL)

        // The retrying initializer loads the same way and does not rewrite the file.
        let retrying = ImprovementEventOutbox(retryingFileURL: fileURL, defaults: defaults)
        XCTAssertEqual(retrying.queuedEventCount(matching: Set(old.map(\.eventId))), 3)
        XCTAssertEqual(try Data(contentsOf: fileURL), releasedBytes)
    }

    func testUnsentEventsOlderThan200DaysSurviveRecord() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try (0..<3).map { _ in try makeEvent(occurredAt: Self.daysAgo(200)) }
        let reservation = ImprovementEventBatchReservationV1(
            reservationId: UUID(),
            batch: try ImprovementEventBatchV1(events: [old[0]])
        )
        try writeState(events: old, activeReservation: reservation, to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let fresh = try makeEvent()
        XCTAssertTrue(outbox.record(fresh))

        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, (old + [fresh]).map(\.eventId), "every old event is still on disk after record")
        XCTAssertEqual(onDisk.reserved, [old[0].eventId])
        // The out-of-window reservation is released and only the fresh event is reserved; old events stay queued.
        let next = try XCTUnwrap(try makeOutbox().dequeueBatch())
        XCTAssertNotEqual(next.reservationId, reservation.reservationId)
        XCTAssertEqual(next.batch.events.map(\.eventId), [fresh.eventId])
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, (old + [fresh]).map(\.eventId))
    }

    func testUnsentEventsOlderThan200DaysSurviveDequeue() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try (0..<3).map { _ in try makeEvent(occurredAt: Self.daysAgo(200)) }
        try writeState(events: old, to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertNil(try outbox.dequeueBatch(), "old events are kept but not reserved (outside the server window)")

        let reopened = try makeOutbox()
        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, old.map(\.eventId))
        XCTAssertNil(onDisk.reserved)
        XCTAssertEqual(reopened.queuedEventCount(matching: Set(old.map(\.eventId))), 3)
        XCTAssertEqual(reopened.status().heldOutsideServerWindowCount, 3)
        XCTAssertNil(try reopened.dequeueBatch())
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, old.map(\.eventId))
    }

    // MARK: - Server occurredAt window (#162 round 5, P1)

    func testServerWindowBoundariesMatchBackend() {
        let now = Date(timeIntervalSince1970: 1_900_000_000)
        let day: TimeInterval = 24 * 60 * 60
        // Server cap stays visible as 180 days; the client holds back a 1-day clock-lag margin (effective 179 days).
        XCTAssertEqual(ImprovementEventOutbox.serverMaximumAge, 180 * day)
        XCTAssertEqual(ImprovementEventOutbox.clientClockMargin, day)
        XCTAssertEqual(ImprovementEventOutbox.clientMaximumAge, 179 * day)
        XCTAssertEqual(ImprovementEventOutbox.maximumFutureSkew, 300)
        let maximumAge: TimeInterval = 179 * day
        XCTAssertFalse(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(-maximumAge), now: now), "exactly 179 days old is held")
        XCTAssertTrue(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(-maximumAge + 1), now: now), "179 days minus 1 s is eligible")
        XCTAssertFalse(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(-179.5 * day), now: now), "inside the margin is held")
        XCTAssertTrue(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(-120 * day), now: now), "120 days is now inside")
        XCTAssertFalse(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(-200 * day), now: now))
        XCTAssertTrue(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(300), now: now))
        XCTAssertFalse(ImprovementEventOutbox.isInsideServerWindow(now.addingTimeInterval(301), now: now))
    }

    /// O1: an event 179.5 days old is still inside the server's 180 days but inside the client's 1-day clock margin,
    /// so it is held: never reserved, still on disk after reopen.
    func testClientMarginHoldsEventsBetween179And180DaysOld() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let inMargin = try makeEvent(occurredAt: Self.daysAgo(179.5))
        try writeState(events: [inMargin], to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertNil(try outbox.dequeueBatch())
        XCTAssertEqual(outbox.status().heldOutsideServerWindowCount, 1)
        XCTAssertEqual(outbox.uploadCounts(eligibility: .unrestricted).eligible, 0)

        let reopened = try makeOutbox()
        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, [inMargin.eventId])
        XCTAssertNil(onDisk.reserved)
        XCTAssertEqual(reopened.queuedEventCount(matching: [inMargin.eventId]), 1)
        XCTAssertNil(try reopened.dequeueBatch())
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [inMargin.eventId])
    }

    /// NEW-2: a 200-day-old event is held: never reserved, still on disk after reopen.
    func testEventAged200DaysIsHeldNotReservedAndKeptOnDisk() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try makeEvent(occurredAt: Self.daysAgo(200))
        try writeState(events: [old], to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertNil(try outbox.dequeueBatch())
        XCTAssertEqual(outbox.status().heldOutsideServerWindowCount, 1)

        let reopened = try makeOutbox()
        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, [old.eventId])
        XCTAssertNil(onDisk.reserved)
        XCTAssertEqual(reopened.queuedEventCount(matching: [old.eventId]), 1)
        XCTAssertNil(try reopened.dequeueBatch())
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [old.eventId])
    }

    func testDequeueSkipsEventsOutsideServerWindowAndKeepsThem() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try (0..<2).map { _ in try makeEvent(occurredAt: Self.daysAgo(200)) }
        let recent = try (0..<2).map { _ in try makeEvent(occurredAt: Self.daysAgo(1)) }
        let mixed = [old[0], recent[0], old[1], recent[1]]
        try writeState(events: mixed, to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertEqual(reservation.batch.events.map(\.eventId), recent.map(\.eventId))
        XCTAssertEqual(outbox.uploadCounts(eligibility: .unrestricted).eligible, 2)

        let reopened = try makeOutbox()
        let onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, mixed.map(\.eventId), "every event, old ones included, is still on disk")
        XCTAssertEqual(onDisk.reserved, recent.map(\.eventId))
        XCTAssertEqual(reopened.queuedEventCount(matching: Set(mixed.map(\.eventId))), 4)
        XCTAssertEqual(reopened.status().heldOutsideServerWindowCount, 2)
        XCTAssertEqual(try reopened.dequeueBatch(), reservation, "an in-window reservation is kept as is")

        // The injectable clock decides the window: 200 days later every event is outside it.
        var clock = Date().addingTimeInterval(200 * 24 * 60 * 60)
        let later = ImprovementEventOutbox(retryingFileURL: fileURL, defaults: defaults, now: { clock })
        XCTAssertEqual(later.status().heldOutsideServerWindowCount, 4)
        XCTAssertNil(try later.dequeueBatch())
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, mixed.map(\.eventId))
        clock = Date()
        XCTAssertEqual(try later.dequeueBatch()?.batch.events.map(\.eventId), recent.map(\.eventId))
    }

    func testPersistedReservationWithOutOfWindowEventIsReleasedNotDeleted() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let old = try makeEvent(occurredAt: Self.daysAgo(200))
        let recent = try (0..<2).map { _ in try makeEvent() }
        let stale = ImprovementEventBatchReservationV1(
            reservationId: UUID(),
            batch: try ImprovementEventBatchV1(events: [old, recent[0]])
        )
        try writeState(events: [old] + recent, activeReservation: stale, to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let next = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertNotEqual(next.reservationId, stale.reservationId)
        XCTAssertEqual(next.batch.events.map(\.eventId), recent.map(\.eventId))
        var onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, ([old] + recent).map(\.eventId), "release removes nothing")
        XCTAssertEqual(onDisk.reserved, recent.map(\.eventId))

        // A late acknowledgement for the released reservation removes nothing.
        XCTAssertThrowsError(try outbox.acknowledge(reservationId: stale.reservationId, eventIDs: [old.eventId, recent[0].eventId])) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .invalidAcknowledgement)
        }
        onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, ([old] + recent).map(\.eventId))
        XCTAssertEqual(try makeOutbox().status().heldOutsideServerWindowCount, 1)
    }

    func testAcknowledgingInWindowBatchNeverRemovesHeldOldEvents() throws {
        let identity = "synthetic-identity-hash-a"
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity })
        let old = try (0..<2).map { _ in try makeEvent(occurredAt: Self.daysAgo(200)) }
        let recent = try (0..<2).map { _ in try makeEvent() }
        for event in [old[0], recent[0], old[1], recent[1]] { XCTAssertTrue(outbox.record(event)) }

        var status = outbox.status()
        XCTAssertEqual(status.eligibleEventCount, 2, "eligible excludes out-of-window events")
        XCTAssertEqual(status.heldOutsideServerWindowCount, 2)
        let reservation = try XCTUnwrap(outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)))
        XCTAssertEqual(reservation.batch.events.map(\.eventId), recent.map(\.eventId))
        XCTAssertEqual(try outbox.acknowledge(reservationId: reservation.reservationId, eventIDs: recent.map(\.eventId)), .acknowledged)

        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, old.map(\.eventId), "only the acknowledged events left")
        XCTAssertNil(try outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)))
        let counts = outbox.uploadCounts(eligibility: .captureIdentity(identity))
        XCTAssertEqual(counts.queued, 2)
        XCTAssertEqual(counts.eligible, 0)
        status = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity }).status()
        XCTAssertEqual(status.queuedEventCount, 2)
        XCTAssertEqual(status.eligibleEventCount, 0)
        XCTAssertEqual(status.heldOutsideServerWindowCount, 2)
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, old.map(\.eventId))
    }

    func testStorageCapPausesCollectionAndWarnsWithoutDeleting() throws {
        // Count cap.
        let countURL = directoryURL.appendingPathComponent("count.json")
        let counted = try ImprovementEventOutbox(fileURL: countURL, defaults: defaults, maximumEventCount: 3)
        let queued = try (0..<3).map { _ in try makeEvent() }
        for event in queued { XCTAssertTrue(counted.record(event)) }
        XCTAssertFalse(counted.status().collectionPausedForStorage, "at the cap after admission, not yet refused")
        let reservation = try XCTUnwrap(counted.dequeueBatch(limit: 2, eligibility: .unrestricted))
        let fullBytes = try Data(contentsOf: countURL)

        XCTAssertFalse(counted.record(try makeEvent()))
        XCTAssertFalse(counted.record(try makeEvent()), "while paused every record is refused")
        XCTAssertEqual(try Data(contentsOf: countURL), fullBytes, "refusal and pause write nothing")
        var status = counted.status()
        XCTAssertTrue(status.collectionPausedForStorage)
        XCTAssertTrue(status.collectionEnabled, "the opt-in flag is not flipped")
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"), "the opt-out path is never taken")
        XCTAssertEqual(status.droppedEventCount, 2)
        XCTAssertEqual(status.queuedEventCount, 3)
        XCTAssertEqual(status.activeBatchEventCount, 2)
        XCTAssertEqual(counted.collectionState(), .pausedForStorage)
        var onDisk = try onDiskEventIDs(countURL)
        XCTAssertEqual(onDisk.queued, queued.map(\.eventId))
        XCTAssertEqual(onDisk.reserved, queued.prefix(2).map(\.eventId))

        // Reload derives the pause again (queue still at the cap) and still keeps everything.
        let reopened = try ImprovementEventOutbox(fileURL: countURL, defaults: defaults, maximumEventCount: 3)
        XCTAssertTrue(reopened.status().collectionPausedForStorage)
        XCTAssertEqual(try Data(contentsOf: countURL), fullBytes)
        XCTAssertEqual(try reopened.dequeueBatch(), reservation)

        // Acknowledgement brings the queue under the cap: the pause clears and recording resumes.
        XCTAssertEqual(try reopened.acknowledge(reservationId: reservation.reservationId, eventIDs: reservation.batch.events.map(\.eventId)), .acknowledged)
        XCTAssertFalse(reopened.status().collectionPausedForStorage)
        XCTAssertEqual(reopened.collectionState(), .on)
        let resumed = try makeEvent()
        XCTAssertTrue(reopened.record(resumed))
        onDisk = try onDiskEventIDs(countURL)
        XCTAssertEqual(onDisk.queued, [queued[2].eventId, resumed.eventId])
        XCTAssertNil(onDisk.reserved)

        // Byte cap. Probe: the size of 3 events plus one acknowledged reservation ID (the state after the ack below
        // and one more record). Every synthetic event and UUID encodes to the same length.
        let probeURL = directoryURL.appendingPathComponent("probe.json")
        let probe = try ImprovementEventOutbox(fileURL: probeURL, defaults: defaults)
        for _ in 0..<4 { XCTAssertTrue(probe.record(try makeEvent())) }
        let probeReservation = try XCTUnwrap(probe.dequeueBatch(limit: 1, eligibility: .unrestricted))
        try probe.acknowledge(reservationId: probeReservation.reservationId, eventIDs: probeReservation.batch.events.map(\.eventId))
        let byteCap = try Data(contentsOf: probeURL).count

        let byteURL = directoryURL.appendingPathComponent("bytes.json")
        let bounded = try ImprovementEventOutbox(fileURL: byteURL, defaults: defaults, maximumByteCount: byteCap)
        let byteQueued = try (0..<3).map { _ in try makeEvent() }
        for event in byteQueued { XCTAssertTrue(bounded.record(event)) }
        let byteReservation = try XCTUnwrap(bounded.dequeueBatch(limit: 1, eligibility: .unrestricted))
        let byteFullBytes = try Data(contentsOf: byteURL)

        XCTAssertFalse(bounded.record(try makeEvent()), "the byte cap refuses the incoming event")
        XCTAssertEqual(try Data(contentsOf: byteURL), byteFullBytes)
        status = bounded.status()
        XCTAssertTrue(status.collectionPausedForStorage, "paused by bytes while under the count cap")
        XCTAssertTrue(status.collectionEnabled)
        XCTAssertEqual(status.droppedEventCount, 1)
        onDisk = try onDiskEventIDs(byteURL)
        XCTAssertEqual(onDisk.queued, byteQueued.map(\.eventId))
        XCTAssertEqual(onDisk.reserved, [byteQueued[0].eventId])

        XCTAssertEqual(try bounded.acknowledge(reservationId: byteReservation.reservationId, eventIDs: [byteQueued[0].eventId]), .acknowledged)
        XCTAssertFalse(bounded.status().collectionPausedForStorage)
        let byteResumed = try makeEvent()
        XCTAssertTrue(bounded.record(byteResumed))
        XCTAssertEqual(try onDiskEventIDs(byteURL).queued, [byteQueued[1].eventId, byteQueued[2].eventId, byteResumed.eventId])
        XCTAssertLessThanOrEqual(try Data(contentsOf: byteURL).count, byteCap)
    }

    private static func daysAgo(_ days: Double) -> Date {
        Date().addingTimeInterval(-days * 24 * 60 * 60)
    }

    /// Queued and reserved event IDs exactly as written on disk, in file order.
    private func onDiskEventIDs(_ fileURL: URL) throws -> (queued: [UUID], reserved: [UUID]?) {
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        func ids(_ events: Any?) throws -> [UUID] {
            try XCTUnwrap(events as? [[String: Any]]).map { try XCTUnwrap(UUID(uuidString: XCTUnwrap($0["eventId"] as? String))) }
        }
        let queued = try ids(object["events"])
        let reserved = try (object["activeReservation"] as? [String: Any]).map { reservation in
            try ids((reservation["batch"] as? [String: Any])?["events"])
        }
        return (queued, reserved)
    }

    // MARK: - Undecodable queue is preserved (#162 round 3, P1; replaces testCorruptFileIsDeletedAndReplacedWithEmptyProtectedState)

    func testUnknownEnumInQueuedEventsKeepsFileByteIdenticalAndQueueUnavailable() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let known = try eventJSONString(try makeEvent())
        let future = try futureStageEventJSONString()
        let bytes = Data(#"{"acknowledgedReservationIDs":[],"droppedEventCount":0,"events":[\#(known),\#(future)],"recoveredCorruptionCount":0}"#.utf8)
        try bytes.write(to: fileURL)

        try assertUndecodableQueueIsPreserved(fileURL: fileURL, originalBytes: bytes)
    }

    func testUnknownEnumInsideReservedBatchKeepsFileByteIdenticalAndRecordIsRefused() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        // The queued events decode; only the copy inside the active reservation carries a newer value.
        let known = try eventJSONString(try makeEvent())
        let alsoKnown = try eventJSONString(try makeEvent())
        let future = try futureStageEventJSONString()
        let reservation = #"{"batch":{"events":[\#(future)],"schemaVersion":"ccm.improvementEventBatch.v1"},"reservationId":"C2000000-0000-4000-8000-0000000000B2"}"#
        let bytes = Data(#"{"acknowledgedReservationIDs":[],"activeReservation":\#(reservation),"droppedEventCount":0,"events":[\#(known),\#(alsoKnown)],"recoveredCorruptionCount":0}"#.utf8)
        try bytes.write(to: fileURL)

        try assertUndecodableQueueIsPreserved(fileURL: fileURL, originalBytes: bytes)
        // Round 6 (expectation changed): non-JSON bytes are no longer kept in place forever; they are set aside
        // (see `testDamagedQueueFilesAreSetAsideByteIdenticalAndAnEmptyQueueStarts`).
    }

    /// Both initializers refuse to replace the file; every mutating entry point is refused; lazy retries re-read but
    /// never write; the file stays byte-identical throughout.
    private func assertUndecodableQueueIsPreserved(fileURL: URL, originalBytes: Data, file: StaticString = #filePath, line: UInt = #line) throws {
        XCTAssertThrowsError(try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults), file: file, line: line) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unreadableByThisVersion, file: file, line: line)
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "the throwing initializer leaves the file intact", file: file, line: line)

        var readAttempts = 0
        var clock = Date(timeIntervalSince1970: 1_900_000_000)
        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL,
            defaults: defaults,
            readData: { url in
                readAttempts += 1
                return try Data(contentsOf: url)
            },
            captureIdentity: { "synthetic-identity-hash-a" },
            retryInterval: 3,
            now: { clock }
        )
        let status = outbox.status()
        XCTAssertTrue(status.storageUnavailable, file: file, line: line)
        XCTAssertEqual(status.storageUnavailableReason, .unreadableByThisVersion, file: file, line: line)
        XCTAssertEqual(ImprovementQueueCopy.unavailableMessage(status.storageUnavailableReason), "Queue can't be read by this app version. Events are kept on this iPhone.", file: file, line: line)
        XCTAssertFalse(status.collectionEnabled, file: file, line: line)
        XCTAssertEqual(status.queuedEventCount, 0, file: file, line: line)
        XCTAssertEqual(status.recoveredCorruptionCount, 0, "nothing was deleted, so nothing is counted as recovered", file: file, line: line)
        XCTAssertEqual(status.corruptFileSetAsideCount, 0, "an outbox-shaped unreadable file is never set aside automatically", file: file, line: line)
        XCTAssertEqual(status.unreadableFileSetAsideCount, 0, file: file, line: line)
        XCTAssertEqual(status.unreadableFileDigest, ImprovementEventOutbox.sha256Hex(originalBytes), file: file, line: line)
        XCTAssertEqual(outbox.collectionState(), .unreadableByThisVersion, file: file, line: line)
        XCTAssertTrue(outbox.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-a")).storageUnavailable, file: file, line: line)

        // A record attempt (and every other mutation) is refused without touching the file.
        XCTAssertFalse(outbox.record(try makeEvent()), file: file, line: line)
        XCTAssertNil(try outbox.dequeueBatch(), file: file, line: line)
        XCTAssertNil(try outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity("synthetic-identity-hash-a")), file: file, line: line)
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 0), file: file, line: line)
        XCTAssertThrowsError(try outbox.setCollectionEnabled(true), file: file, line: line)
        XCTAssertThrowsError(try outbox.confirmUnstampedEvents(expectedCount: 0, as: "synthetic-identity-hash-a"), file: file, line: line)
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"), file: file, line: line)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "a record attempt leaves the file byte-identical", file: file, line: line)

        // Lazy retry, as for read errors: re-read after the interval, still unavailable, still not written.
        XCTAssertEqual(readAttempts, 1, file: file, line: line)
        clock = clock.addingTimeInterval(3)
        XCTAssertFalse(outbox.record(try makeEvent()), file: file, line: line)
        XCTAssertEqual(readAttempts, 2, file: file, line: line)
        XCTAssertEqual(outbox.status().storageUnavailableReason, .unreadableByThisVersion, file: file, line: line)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, file: file, line: line)
        let siblings = try FileManager.default.contentsOfDirectory(atPath: fileURL.deletingLastPathComponent().path)
        XCTAssertEqual(siblings, [fileURL.lastPathComponent], "no replacement or temporary file was written", file: file, line: line)
    }

    private func eventJSONString(_ event: ImprovementEventEnvelopeV1) throws -> String {
        String(decoding: try ImprovementEventOutbox.wireEncoder().encode(event), as: UTF8.self)
    }

    /// A valid event as written, except for a stage value this build does not know (as a newer build might write).
    private func futureStageEventJSONString() throws -> String {
        let known = try eventJSONString(try makeEvent())
        let future = known.replacingOccurrences(of: #""stage":"parse""#, with: #""stage":"synthetic_future_stage""#)
        XCTAssertNotEqual(future, known)
        return future
    }

    // MARK: - Damaged queue file is set aside, never deleted (#162 round 6, Riley P2)

    /// 1_900_000_000 is 2030-03-17T17:46:40Z.
    private static let quarantineClock = Date(timeIntervalSince1970: 1_900_000_000)
    private static let quarantineTimestamp = "20300317T174640Z"

    private func siblingNames(_ directory: URL, prefix: String) throws -> [String] {
        try FileManager.default.contentsOfDirectory(atPath: directory.path)
            .filter { $0.hasPrefix(prefix) && $0.hasSuffix(".json") }
            .sorted()
    }

    func testDamagedQueueFilesAreSetAsideByteIdenticalAndAnEmptyQueueStarts() throws {
        let event = try eventJSONString(try makeEvent())
        let samples: [(name: String, bytes: Data, recovered: Int)] = [
            ("truncated", Data(#"{"acknowledgedReservationIDs":[],"droppedEventCount":0,"events":[\#(event)"#.utf8), 1),
            ("non-json", Data("not-json".utf8), 1),
            ("empty", Data(), 1),
            ("json-array", Data("[1,2,3]".utf8), 1),
            // Valid JSON object without an `events` array: not outbox-shaped; its counter is carried forward.
            ("no-events-array", Data(#"{"droppedEventCount":3,"recoveredCorruptionCount":2}"#.utf8), 3)
        ]
        for sample in samples {
            let directory = directoryURL.appendingPathComponent(sample.name, isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let fileURL = directory.appendingPathComponent("improvement-events-v1.json")
            try sample.bytes.write(to: fileURL)
            let defaults = makeIsolatedDefaults()

            let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock })

            let setAside = try siblingNames(directory, prefix: "improvement-events-v1.corrupt-\(Self.quarantineTimestamp)-")
            XCTAssertEqual(setAside.count, 1, sample.name)
            let setAsideURL = directory.appendingPathComponent(try XCTUnwrap(setAside.first))
            XCTAssertEqual(try Data(contentsOf: setAsideURL), sample.bytes, "byte-identical: \(sample.name)")
            let status = outbox.status()
            XCTAssertFalse(status.storageUnavailable, sample.name)
            XCTAssertTrue(status.collectionEnabled, sample.name)
            XCTAssertEqual(status.queuedEventCount, 0, sample.name)
            XCTAssertEqual(status.recoveredCorruptionCount, sample.recovered, sample.name)
            XCTAssertEqual(status.corruptFileSetAsideCount, 1, sample.name)
            XCTAssertEqual(status.unreadableFileSetAsideCount, 0, "a damaged file is not reported as unreadable: \(sample.name)")
            XCTAssertEqual(outbox.collectionState(), .on, sample.name)

            let recorded = try makeEvent()
            XCTAssertTrue(outbox.record(recorded), sample.name)
            XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [recorded.eventId], "the original path holds a fresh queue: \(sample.name)")
            XCTAssertEqual(try Data(contentsOf: setAsideURL), sample.bytes, "the set-aside file is never rewritten: \(sample.name)")

            let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
            XCTAssertEqual(reopened.status().queuedEventCount, 1, sample.name)
            XCTAssertEqual(reopened.status().recoveredCorruptionCount, sample.recovered, "the counter is persisted: \(sample.name)")
            XCTAssertEqual(reopened.status().corruptFileSetAsideCount, 1, sample.name)
            XCTAssertEqual(try siblingNames(directory, prefix: "improvement-events-v1.corrupt-").count, 1, sample.name)
        }
        XCTAssertEqual(
            ImprovementQueueCopy.damagedQueueSetAside,
            "A damaged queue file was set aside on this iPhone. Set-aside files are kept up to 3 of each kind (20 MB in total); older ones are removed."
        )
        XCTAssertFalse(ImprovementQueueCopy.damagedQueueSetAside.contains("not deleted"), "only the newest set-aside files are kept")
    }

    func testFailedMoveOfDamagedQueueKeepsBytesInPlaceAndStaysUnavailable() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let bytes = Data(#"{"events":[{"eventId":"#.utf8)
        try bytes.write(to: fileURL)

        XCTAssertThrowsError(try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, moveFile: { _, _ in throw CocoaError(.fileWriteNoPermission) }
        ))
        XCTAssertEqual(try Data(contentsOf: fileURL), bytes)

        var moveAllowed = false
        var moveAttempts = 0
        var clock = Self.quarantineClock
        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL,
            defaults: defaults,
            retryInterval: 3,
            now: { clock },
            moveFile: { source, destination in
                moveAttempts += 1
                guard moveAllowed else { throw CocoaError(.fileWriteNoPermission) }
                try FileManager.default.moveItem(at: source, to: destination)
            }
        )
        let status = outbox.status()
        XCTAssertTrue(status.storageUnavailable)
        XCTAssertEqual(status.storageUnavailableReason, .storageBusy)
        XCTAssertEqual(status.recoveredCorruptionCount, 0)
        XCTAssertFalse(outbox.record(try makeEvent()))
        XCTAssertNil(try outbox.dequeueBatch())
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 0)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
        }
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
        XCTAssertEqual(try Data(contentsOf: fileURL), bytes, "no write and no delete after a failed move")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])
        XCTAssertEqual(moveAttempts, 1)

        // The move succeeds on the next retry: the file is set aside and the outbox recovers.
        moveAllowed = true
        clock = clock.addingTimeInterval(3)
        let recovered = outbox.status()
        XCTAssertFalse(recovered.storageUnavailable)
        XCTAssertEqual(recovered.recoveredCorruptionCount, 1)
        XCTAssertEqual(moveAttempts, 2)
        let setAside = try siblingNames(directoryURL, prefix: "events.corrupt-")
        XCTAssertEqual(setAside.count, 1)
        XCTAssertEqual(try Data(contentsOf: directoryURL.appendingPathComponent(setAside[0])), bytes)
    }

    func testDamagedQueueQuarantinesNeverOverwriteEachOther() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let first = Data("synthetic-damaged-first".utf8)
        let second = Data("synthetic-damaged-second".utf8)
        try first.write(to: fileURL)
        let firstOutbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock })
        XCTAssertEqual(firstOutbox.status().recoveredCorruptionCount, 1)
        // Same second: the short UUID keeps the names apart. Non-JSON again, so no counter is salvaged from the file.
        try second.write(to: fileURL)
        let secondOutbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock })

        let setAside = try siblingNames(directoryURL, prefix: "events.corrupt-\(Self.quarantineTimestamp)-")
        XCTAssertEqual(setAside.count, 2)
        XCTAssertEqual(
            Set(try setAside.map { try Data(contentsOf: directoryURL.appendingPathComponent($0)) }),
            [first, second]
        )
        XCTAssertEqual(secondOutbox.status().recoveredCorruptionCount, 2, "two recoveries, two set-aside files")
        XCTAssertEqual(secondOutbox.status().corruptFileSetAsideCount, 2)
        let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(reopened.status().recoveredCorruptionCount, 2, "the counter survives reopen")
        XCTAssertEqual(reopened.status().corruptFileSetAsideCount, 2)

        // Even if the chosen destination is occupied, nothing is overwritten: the move fails and both files stay.
        let third = Data("synthetic-damaged-third".utf8)
        try third.write(to: fileURL)
        let occupant = Data("synthetic-occupant".utf8)
        var occupiedDestination: URL?
        XCTAssertThrowsError(try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, moveFile: { source, destination in
            try occupant.write(to: destination)
            occupiedDestination = destination
            try FileManager.default.moveItem(at: source, to: destination)
        }))
        XCTAssertEqual(try Data(contentsOf: fileURL), third)
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(occupiedDestination)), occupant)
    }

    // MARK: - Set-aside files: confirmed opt-out removes them, retention bounds them (NEW-1)

    private func directoryNames() throws -> Set<String> {
        Set(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path))
    }

    func testConfirmedOptOutRemovesSetAsideSiblingsAndNothingElse() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let queued = try (0..<2).map { _ in try makeEvent() }
        try writeState(events: queued, to: fileURL)
        let siblings = ["events.corrupt-20300101T000000Z-aaaaaaaa.json", "events.unreadable-20300101T000000Z-bbbbbbbb.json"]
        let unrelated = ["notes.txt", "other.corrupt-20300101T000000Z-cccccccc.json",
                         "events.corrupt-20300101T000000Z-dddddddd.txt", "events.corrupt-not-a-timestamp.json"]
        for name in siblings + unrelated {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let status = outbox.status()
        XCTAssertEqual(status.corruptFileSetAsideCount, 1)
        XCTAssertEqual(status.unreadableFileSetAsideCount, 1)
        let setAsideCount = status.corruptFileSetAsideCount + status.unreadableFileSetAsideCount
        XCTAssertTrue(
            ImprovementQueueCopy.optOutMessage(count: status.queuedEventCount, setAsideFileCount: setAsideCount)
                .hasPrefix("Deletes 2 queued events from this iPhone and 2 set-aside queue files.")
        )

        let confirmation = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(confirmation, ImprovementOptOutConfirmation(queuedEventCount: 2, setAsideFileNames: siblings.sorted()))
        XCTAssertEqual(status.setAsideFileNames, siblings.sorted())

        // A refused (unconfirmed / stale count / unnamed siblings) opt-out removes nothing.
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false))
        XCTAssertThrowsError(try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: 1, expectedSetAsideFileNames: siblings
        ))
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 2)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .setAsideFilesChanged(current: confirmation))
        }
        XCTAssertEqual(try directoryNames(), Set(siblings + unrelated + ["events.json"]))
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, queued.map(\.eventId))
        XCTAssertEqual(outbox.collectionState(), .on)

        let outcome = try outbox.setCollectionEnabled(
            false,
            confirmedDeletionOfQueuedEventCount: confirmation.queuedEventCount,
            expectedSetAsideFileNames: confirmation.setAsideFileNames
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(removedSetAsideFileCount: 2, failedSetAsideFileCount: 0))
        XCTAssertEqual(try directoryNames(), Set(unrelated + ["events.json"]), "only the exact set-aside siblings are removed")
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [])
        XCTAssertEqual(outbox.collectionState(), .off)
        XCTAssertEqual(outbox.status().corruptFileSetAsideCount, 0)
        XCTAssertEqual(outbox.status().unreadableFileSetAsideCount, 0)
    }

    func testFailedSetAsideRemovalDuringOptOutIsReportedAndRetriable() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let stuck = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        let removable = "events.unreadable-20300101T000000Z-bbbbbbbb.json"
        for name in [stuck, removable] {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, removeFile: { url in
            if url.lastPathComponent == stuck { throw CocoaError(.fileWriteNoPermission) }
            try FileManager.default.removeItem(at: url)
        })

        let outcome = try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: 1, expectedSetAsideFileNames: [stuck, removable]
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(removedSetAsideFileCount: 1, failedSetAsideFileCount: 1))
        XCTAssertTrue(outcome.cleanupIncomplete)
        XCTAssertEqual(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome), ImprovementQueueCopy.setAsideRemovalFailed(1))
        XCTAssertEqual(outbox.collectionState(), .off, "the opt-out itself succeeded")
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [])
        XCTAssertEqual(try directoryNames(), [stuck, "events.json"])
        XCTAssertEqual(outbox.status().corruptFileSetAsideCount, 1)

        // Retry: on, then the confirmed opt-out with an empty queue naming the remaining file.
        let retry = try makeOutbox()
        try retry.setCollectionEnabled(true)
        let fresh = try XCTUnwrap(retry.optOutConfirmation())
        XCTAssertEqual(fresh, ImprovementOptOutConfirmation(queuedEventCount: 0, setAsideFileNames: [stuck]))
        XCTAssertEqual(
            try retry.setCollectionEnabled(
                false, confirmedDeletionOfQueuedEventCount: 0, expectedSetAsideFileNames: fresh.setAsideFileNames
            ),
            ImprovementOptOutOutcome(removedSetAsideFileCount: 1, failedSetAsideFileCount: 0)
        )
        XCTAssertEqual(try directoryNames(), ["events.json"])
    }

    /// P2: the empty-queue, no-dialog opt-out re-checks siblings under the lock and refuses if any exist (so the UI
    /// re-shows the dialog naming them) instead of turning off and leaving them behind.
    func testUnconfirmedEmptyQueueOptOutRefusesWhenSetAsideFilesExist() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [], to: fileURL)
        let sibling = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(sibling))
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false)) { error in
            XCTAssertEqual(
                error as? ImprovementOutboxError,
                .setAsideFilesChanged(current: ImprovementOptOutConfirmation(queuedEventCount: 0, setAsideFileNames: [sibling]))
            )
        }
        // A confirmed count without the names is refused the same way.
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 0))
        XCTAssertEqual(try directoryNames(), [sibling, "events.json"], "nothing removed")
        XCTAssertEqual(outbox.collectionState(), .on, "nothing turned off")
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
    }

    /// P2: a sibling that appears after the dialog was shown (same live count) is never deleted unnamed: the opt-out
    /// refuses, changes nothing, and returns fresh names for the re-shown dialog.
    func testOptOutRefusesWhenSetAsideSetChangedSinceDialogAndChangesNothing() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let queued = try (0..<2).map { _ in try makeEvent() }
        try writeState(events: queued, to: fileURL)
        let shownSibling = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(shownSibling))
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown.setAsideFileNames, [shownSibling])

        // A new sibling appears; the live count is unchanged.
        let newSibling = "events.unreadable-20300102T000000Z-bbbbbbbb.json"
        try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(newSibling))
        let before = try Data(contentsOf: fileURL)
        XCTAssertThrowsError(try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: shown.queuedEventCount, expectedSetAsideFileNames: shown.setAsideFileNames
        )) { error in
            XCTAssertEqual(
                error as? ImprovementOutboxError,
                .setAsideFilesChanged(current: ImprovementOptOutConfirmation(
                    queuedEventCount: 2, setAsideFileNames: [shownSibling, newSibling]
                ))
            )
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), before, "the live queue is byte-identical")
        XCTAssertEqual(try directoryNames(), [shownSibling, newSibling, "events.json"])
        XCTAssertEqual(outbox.collectionState(), .on)

        // A sibling that disappeared is also a mismatch.
        try FileManager.default.removeItem(at: directoryURL.appendingPathComponent(shownSibling))
        XCTAssertThrowsError(try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: 2, expectedSetAsideFileNames: [shownSibling, newSibling]
        ))
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, queued.map(\.eventId))
        XCTAssertEqual(try directoryNames(), [newSibling, "events.json"])

        // Re-shown with fresh names: succeeds and removes exactly the named file.
        let fresh = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(
            try outbox.setCollectionEnabled(
                false, confirmedDeletionOfQueuedEventCount: fresh.queuedEventCount, expectedSetAsideFileNames: fresh.setAsideFileNames
            ),
            ImprovementOptOutOutcome(removedSetAsideFileCount: 1, failedSetAsideFileCount: 0)
        )
        XCTAssertEqual(try directoryNames(), ["events.json"])
    }

    /// P2: a directory-listing failure is reported as incomplete cleanup (with retry copy), never as success; nothing
    /// is removed, and the count-confirmed opt-out itself still happens.
    func testDirectoryListingFailureDuringOptOutReportsIncompleteCleanup() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let sibling = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(sibling))
        var listingFails = false
        var removals = 0
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults,
            removeFile: { url in
                removals += 1
                try FileManager.default.removeItem(at: url)
            },
            listDirectory: { url in
                if listingFails { throw CocoaError(.fileReadNoPermission) }
                return try FileManager.default.contentsOfDirectory(atPath: url.path)
            }
        )
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown.setAsideFileNames, [sibling])

        listingFails = true
        let outcome = try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: shown.queuedEventCount, expectedSetAsideFileNames: shown.setAsideFileNames
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(removedSetAsideFileCount: 0, failedSetAsideFileCount: 0, setAsideListingFailed: true))
        XCTAssertTrue(outcome.cleanupIncomplete)
        let message = try XCTUnwrap(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome))
        XCTAssertTrue(message.contains("Turn collection on and off again to retry."), message)
        XCTAssertNil(ImprovementQueueCopy.setAsideCleanupIncomplete(ImprovementOptOutOutcome(removedSetAsideFileCount: 2)))
        XCTAssertEqual(removals, 0, "nothing is removed without a verified listing")
        XCTAssertEqual(outbox.collectionState(), .off)
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [])
        XCTAssertEqual(try directoryNames(), [sibling, "events.json"])

        // Retry once listing works again.
        listingFails = false
        try outbox.setCollectionEnabled(true)
        let fresh = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(
            try outbox.setCollectionEnabled(
                false, confirmedDeletionOfQueuedEventCount: fresh.queuedEventCount, expectedSetAsideFileNames: fresh.setAsideFileNames
            ),
            ImprovementOptOutOutcome(removedSetAsideFileCount: 1)
        )
        XCTAssertEqual(try directoryNames(), ["events.json"])
    }

    /// P2: a listed exact-pattern sibling whose metadata cannot be read is indeterminate: it is named in the dialog
    /// (so the set comparison stays exact), never removed, and the opt-out reports incomplete cleanup with retry copy.
    func testUnreadableSiblingMetadataIsBoundToDialogNeverRemovedAndReportsIncompleteCleanup() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let opaque = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        let removable = "events.unreadable-20300101T000000Z-bbbbbbbb.json"
        for name in [opaque, removable] {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        var metadataFails = true
        var removed: [String] = []
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults,
            removeFile: { url in
                removed.append(url.lastPathComponent)
                try FileManager.default.removeItem(at: url)
            },
            readFileMetadata: { url in
                if metadataFails, url.lastPathComponent == opaque { throw CocoaError(.fileReadUnknown) }
                return try ImprovementEventOutbox.defaultFileMetadataReader(url)
            }
        )
        let status = outbox.status()
        XCTAssertEqual(status.setAsideFileNames, [opaque, removable].sorted())
        XCTAssertEqual(status.corruptFileSetAsideCount, 1, "counted by its name's kind")
        XCTAssertEqual(status.unreadableFileSetAsideCount, 1)
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown, ImprovementOptOutConfirmation(queuedEventCount: 1, setAsideFileNames: [opaque, removable].sorted()))

        // Omitting the indeterminate name is a mismatch: refused, nothing changed.
        XCTAssertThrowsError(try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: 1, expectedSetAsideFileNames: [removable]
        )) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .setAsideFilesChanged(current: shown))
        }
        XCTAssertEqual(outbox.collectionState(), .on)
        XCTAssertEqual(removed, [])

        let outcome = try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: shown.queuedEventCount, expectedSetAsideFileNames: shown.setAsideFileNames
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(removedSetAsideFileCount: 1, indeterminateSetAsideFileCount: 1))
        XCTAssertTrue(outcome.cleanupIncomplete)
        XCTAssertEqual(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome), ImprovementQueueCopy.setAsideRemovalFailed(1))
        XCTAssertEqual(removed, [removable], "the indeterminate file is never handed to the remover")
        XCTAssertEqual(try directoryNames(), [opaque, "events.json"])
        XCTAssertEqual(outbox.collectionState(), .off, "the opt-out itself succeeded")
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [])

        // Retry once metadata is readable again.
        metadataFails = false
        try outbox.setCollectionEnabled(true)
        let fresh = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(fresh.setAsideFileNames, [opaque])
        XCTAssertEqual(
            try outbox.setCollectionEnabled(
                false, confirmedDeletionOfQueuedEventCount: fresh.queuedEventCount, expectedSetAsideFileNames: fresh.setAsideFileNames
            ),
            ImprovementOptOutOutcome(removedSetAsideFileCount: 1)
        )
        XCTAssertEqual(try directoryNames(), ["events.json"])
    }

    /// P2: a non-throwing metadata read that does not report the file type (`isRegularFile == nil`) is unknown, not
    /// "not a file": the exact-named entry is indeterminate, bound to the dialog, never removed, reported as
    /// incomplete cleanup with retry copy, and removed on retry once its type is known.
    func testUnknownSiblingFileTypeIsIndeterminateNeverRemovedAndRemovedOnRetry() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let unknownType = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(unknownType))
        var typeUnknown = true
        var removed: [String] = []
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults,
            removeFile: { url in
                removed.append(url.lastPathComponent)
                try FileManager.default.removeItem(at: url)
            },
            readFileMetadata: { url in
                var metadata = try ImprovementEventOutbox.defaultFileMetadataReader(url)
                if typeUnknown, url.lastPathComponent == unknownType { metadata.isRegularFile = nil }
                return metadata
            }
        )
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown, ImprovementOptOutConfirmation(queuedEventCount: 1, setAsideFileNames: [unknownType]))
        XCTAssertEqual(outbox.status().corruptFileSetAsideCount, 1, "counted by its name's kind")

        let outcome = try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: shown.queuedEventCount, expectedSetAsideFileNames: shown.setAsideFileNames
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(indeterminateSetAsideFileCount: 1))
        XCTAssertTrue(outcome.cleanupIncomplete)
        XCTAssertEqual(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome), ImprovementQueueCopy.setAsideRemovalFailed(1))
        XCTAssertEqual(removed, [], "an entry of unknown type is never handed to the remover")
        XCTAssertEqual(try directoryNames(), [unknownType, "events.json"])
        XCTAssertEqual(outbox.collectionState(), .off, "the opt-out itself succeeded")

        // Retry once the file type is reported.
        typeUnknown = false
        try outbox.setCollectionEnabled(true)
        let fresh = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(fresh.setAsideFileNames, [unknownType])
        XCTAssertEqual(
            try outbox.setCollectionEnabled(
                false, confirmedDeletionOfQueuedEventCount: fresh.queuedEventCount, expectedSetAsideFileNames: fresh.setAsideFileNames
            ),
            ImprovementOptOutOutcome(removedSetAsideFileCount: 1)
        )
        XCTAssertEqual(removed, [unknownType])
        XCTAssertEqual(try directoryNames(), ["events.json"])
    }

    /// P2: a definite "no such file" metadata result means the listed entry is gone, not indeterminate.
    func testSiblingMetadataNotFoundIsTreatedAsAbsent() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [], to: fileURL)
        let vanished = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults,
            listDirectory: { url in try FileManager.default.contentsOfDirectory(atPath: url.path) + [vanished] },
            readFileMetadata: { url in
                if url.lastPathComponent == vanished { throw CocoaError(.fileReadNoSuchFile) }
                return try ImprovementEventOutbox.defaultFileMetadataReader(url)
            }
        )
        XCTAssertEqual(outbox.optOutConfirmation()?.setAsideFileNames, [])
        XCTAssertEqual(try outbox.setCollectionEnabled(false), ImprovementOptOutOutcome())
        XCTAssertEqual(outbox.collectionState(), .off)
    }

    /// P3: opting out before the queue directory exists lists as empty (no false retry message); access and I/O
    /// listing errors still report incomplete cleanup.
    func testOptOutWithMissingQueueDirectoryCompletesCleanupButAccessErrorsStillReportRetry() throws {
        let missingDirectory = directoryURL.appendingPathComponent("not-created-yet", isDirectory: true)
        let fileURL = missingDirectory.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertFalse(FileManager.default.fileExists(atPath: missingDirectory.path))
        XCTAssertEqual(outbox.optOutConfirmation(), ImprovementOptOutConfirmation(queuedEventCount: 0, setAsideFileNames: []))
        let outcome = try outbox.setCollectionEnabled(false)
        XCTAssertEqual(outcome, ImprovementOptOutOutcome())
        XCTAssertFalse(outcome.cleanupIncomplete)
        XCTAssertNil(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome))
        XCTAssertEqual(outbox.collectionState(), .off)

        let cases: [(error: Error, listsAsEmpty: Bool)] = [
            (CocoaError(.fileReadNoSuchFile), true),
            (CocoaError(.fileNoSuchFile), true),
            (NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.ENOENT.rawValue)), true),
            (CocoaError(.fileReadNoPermission), false),
            (NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.EACCES.rawValue)), false),
            (NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.EIO.rawValue)), false)
        ]
        for (index, sample) in cases.enumerated() {
            let directory = directoryURL.appendingPathComponent("lister-\(index)", isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let queueURL = directory.appendingPathComponent("events.json")
            try writeState(events: [], to: queueURL)
            let outbox = try ImprovementEventOutbox(
                fileURL: queueURL, defaults: makeIsolatedDefaults(), listDirectory: { _ in throw sample.error }
            )
            let outcome = try outbox.setCollectionEnabled(false)
            XCTAssertEqual(outcome.setAsideListingFailed, !sample.listsAsEmpty, "\(sample.error)")
            XCTAssertEqual(ImprovementQueueCopy.setAsideCleanupIncomplete(outcome) != nil, !sample.listsAsEmpty, "\(sample.error)")
            XCTAssertEqual(outbox.collectionState(), .off, "\(sample.error)")
        }
    }

    /// P3: a healthy load seeds the independent recovery counter from the queue file (upgrade path), so a later
    /// non-JSON queue in a fresh process still counts up from the historical total. Never lowered.
    func testHealthyLoadSeedsRecoveryCounterSoLaterDamageKeepsHistoricalTotal() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let key = "improvement.recovered-corruption-count.v1"
        XCTAssertNil(defaults.object(forKey: key), "upgraded device: no defaults copy yet")
        try Data(#"{"acknowledgedReservationIDs":[],"droppedEventCount":0,"events":[],"recoveredCorruptionCount":7}"#.utf8)
            .write(to: fileURL)
        XCTAssertEqual(try makeOutbox().status().recoveredCorruptionCount, 7)
        XCTAssertEqual(defaults.integer(forKey: key), 7, "seeded on healthy decode")

        // The queue later becomes non-JSON; a fresh process recovers with no surviving siblings.
        try Data("synthetic-damaged".utf8).write(to: fileURL)
        let recovered = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock })
        XCTAssertEqual(recovered.status().recoveredCorruptionCount, 8)
        XCTAssertEqual(defaults.integer(forKey: key), 8)

        // A healthy file with a smaller counter never lowers the defaults copy.
        try Data(#"{"acknowledgedReservationIDs":[],"droppedEventCount":0,"events":[],"recoveredCorruptionCount":2}"#.utf8)
            .write(to: fileURL)
        XCTAssertEqual(try makeOutbox().status().recoveredCorruptionCount, 8)
        XCTAssertEqual(defaults.integer(forKey: key), 8)
    }

    /// P2: only canonical quarantine names that are regular, non-symlink files are counted, removed or marked.
    func testLookAlikeTimestampsAndNonRegularEntriesAreNeverSetAsideCandidates() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let real = "events.corrupt-20300101T000000Z-aaaaaaaa.json"
        // P3: every look-alike has its own ID (no two names differ only by case), so on a case-insensitive volume
        // each fixture is an independent file and none aliases `real`.
        let lookAlikes = [
            "events.corrupt-20300230T000000Z-a0000001.json",   // Feb 30: does not round-trip
            "events.corrupt-20300101T246000Z-a0000002.json",   // hour 24 / minute 60
            "events.corrupt-20300101T000060Z-a0000003.json",   // second 60
            "events.corrupt-2030010１T000000Z-a0000004.json",   // fullwidth digit
            "events.corrupt-٢٠٣٠0101T000000Z-a0000005.json",   // Arabic-Indic digits
            "events.corrupt-+0300101T000000Z-a0000006.json",   // sign
            "events.corrupt- 0300101T000000Z-a0000007.json",   // space
            "events.corrupt-20300101t000000Z-a0000008.json",   // lowercase t
            "events.corrupt-20300101T000000z-a0000009.json",   // lowercase z
            "events.corrupt-20300101T000000Z-A000000A.json",   // uppercase hex
            "events.corrupt-20300101T000000Z-a00000b.json",    // short id
            "events.corrupt-20300101T000000Z-a000000c.json.bak"
        ]
        let allLowercased = ([real] + lookAlikes).map { $0.lowercased() }
        XCTAssertEqual(Set(allLowercased).count, allLowercased.count, "no fixture name aliases another case-insensitively")
        for name in [real] + lookAlikes {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        XCTAssertEqual(try directoryNames().intersection(lookAlikes).count, lookAlikes.count, "every look-alike exists")
        // A directory with an exact quarantine name.
        let directoryEntry = "events.unreadable-20300101T000000Z-cccccccc.json"
        try FileManager.default.createDirectory(at: directoryURL.appendingPathComponent(directoryEntry), withIntermediateDirectories: false)
        // A symlink with an exact quarantine name pointing at a regular file outside the pattern.
        let symlinkTarget = directoryURL.appendingPathComponent("synthetic-target.txt")
        try Data("synthetic-target".utf8).write(to: symlinkTarget)
        let symlink = "events.corrupt-20300102T000000Z-dddddddd.json"
        var symlinkCreated = true
        do {
            try FileManager.default.createSymbolicLink(at: directoryURL.appendingPathComponent(symlink), withDestinationURL: symlinkTarget)
        } catch {
            symlinkCreated = false
        }

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        let status = outbox.status()
        XCTAssertEqual(status.setAsideFileNames, [real])
        XCTAssertEqual(status.corruptFileSetAsideCount, 1)
        XCTAssertEqual(status.unreadableFileSetAsideCount, 0)
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown.setAsideFileNames, [real])

        let before = try directoryNames()
        let outcome = try outbox.setCollectionEnabled(
            false, confirmedDeletionOfQueuedEventCount: 1, expectedSetAsideFileNames: shown.setAsideFileNames
        )
        XCTAssertEqual(outcome, ImprovementOptOutOutcome(removedSetAsideFileCount: 1))
        XCTAssertEqual(try directoryNames(), before.subtracting([real]), "only the canonical regular file was removed")
        XCTAssertEqual(try Data(contentsOf: symlinkTarget), Data("synthetic-target".utf8))
        if symlinkCreated {
            let values = try directoryURL.appendingPathComponent(symlink).resourceValues(forKeys: [.isSymbolicLinkKey])
            XCTAssertEqual(values.isSymbolicLink, true, "the symlink itself is kept")
        }
        #if canImport(Darwin)
        let targetValues = try symlinkTarget.resourceValues(forKeys: [.isExcludedFromBackupKey])
        XCTAssertNotEqual(targetValues.isExcludedFromBackup, true, "a symlink target is never marked")
        for name in lookAlikes {
            let values = try directoryURL.appendingPathComponent(name).resourceValues(forKeys: [.isExcludedFromBackupKey])
            XCTAssertNotEqual(values.isExcludedFromBackup, true, name)
        }
        #endif
        try XCTSkipUnless(symlinkCreated, "symbolic links are not supported here; non-symlink cases were checked")
    }

    /// P3: set-aside files that already exist when a healthy queue loads (for example after an upgrade) are marked
    /// excluded from backup on load; the live queue and look-alikes are not.
    func testExistingSetAsideFilesAreExcludedFromBackupOnHealthyLoad() throws {
        #if canImport(Darwin)
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: [try makeEvent()], to: fileURL)
        let existing = ["events.corrupt-20300101T000000Z-aaaaaaaa.json", "events.unreadable-20300101T000000Z-bbbbbbbb.json"]
        let lookAlike = "events.corrupt-20300230T000000Z-cccccccc.json"
        for name in existing + [lookAlike] {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(outbox.status().queuedEventCount, 1)
        for name in existing {
            let values = try directoryURL.appendingPathComponent(name).resourceValues(forKeys: [.isExcludedFromBackupKey])
            XCTAssertEqual(values.isExcludedFromBackup, true, name)
        }
        let lookAlikeValues = try directoryURL.appendingPathComponent(lookAlike).resourceValues(forKeys: [.isExcludedFromBackupKey])
        XCTAssertNotEqual(lookAlikeValues.isExcludedFromBackup, true)
        let liveValues = try fileURL.resourceValues(forKeys: [.isExcludedFromBackupKey])
        XCTAssertNotEqual(liveValues.isExcludedFromBackup, true, "the live queue stays in backups")
        #else
        throw XCTSkip("backup exclusion is Darwin-only")
        #endif
    }

    /// P3: the cumulative recovery counter is persisted apart from the queue file and the pruned siblings, so five
    /// non-JSON recoveries in fresh processes with K = 3 report 5 (not 4 reconstructed from surviving files).
    func testFiveRecoveriesInFreshProcessesReportFive() throws {
        XCTAssertEqual(ImprovementEventOutbox.setAsideFileLimitPerKind, 3)
        let fileURL = directoryURL.appendingPathComponent("events.json")
        var clock = Self.quarantineClock
        for recovery in 1...5 {
            try Data("synthetic-damaged-\(recovery)".utf8).write(to: fileURL)
            let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, now: { clock })
            XCTAssertEqual(outbox.status().recoveredCorruptionCount, recovery, "recovery \(recovery)")
            XCTAssertEqual(outbox.status().corruptFileSetAsideCount, min(recovery, 3))
            clock = clock.addingTimeInterval(60)
        }
        XCTAssertEqual(try makeOutbox().status().recoveredCorruptionCount, 5, "survives a healthy relaunch too")
    }

    func testCorruptRecoveriesBeyondLimitKeepNewestPerKind() throws {
        XCTAssertEqual(ImprovementEventOutbox.setAsideFileLimitPerKind, 3)
        XCTAssertEqual(ImprovementEventOutbox.setAsideByteLimit, 20 * 1024 * 1024)
        let limit = 2
        let fileURL = directoryURL.appendingPathComponent("events.json")
        // An older unreadable set-aside file is a different kind and is not counted against the corrupt limit.
        let unreadable = "events.unreadable-20290101T000000Z-bbbbbbbb.json"
        try Data("synthetic-unreadable".utf8).write(to: directoryURL.appendingPathComponent(unreadable))
        var clock = Self.quarantineClock
        var latest: ImprovementEventOutbox?
        for index in 0...limit {
            try Data("synthetic-damaged-\(index)".utf8).write(to: fileURL)
            latest = try ImprovementEventOutbox(
                fileURL: fileURL, defaults: defaults, now: { clock }, setAsideFileLimitPerKind: limit
            )
            clock = clock.addingTimeInterval(60)
        }
        let corrupt = try siblingNames(directoryURL, prefix: "events.corrupt-")
        XCTAssertEqual(corrupt.count, limit)
        XCTAssertEqual(
            Set(try corrupt.map { try Data(contentsOf: directoryURL.appendingPathComponent($0)) }),
            [Data("synthetic-damaged-1".utf8), Data("synthetic-damaged-2".utf8)],
            "the oldest recovery is removed; the newest are kept"
        )
        XCTAssertTrue(try directoryNames().contains(unreadable))
        let outbox = try XCTUnwrap(latest)
        XCTAssertEqual(outbox.status().corruptFileSetAsideCount, limit)
        XCTAssertGreaterThanOrEqual(outbox.status().recoveredCorruptionCount, limit + 1)
        let recorded = try makeEvent()
        XCTAssertTrue(outbox.record(recorded))
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [recorded.eventId])

        #if canImport(Darwin)
        for name in corrupt {
            let values = try directoryURL.appendingPathComponent(name).resourceValues(forKeys: [.isExcludedFromBackupKey])
            XCTAssertEqual(values.isExcludedFromBackup, true, name)
        }
        let liveValues = try fileURL.resourceValues(forKeys: [.isExcludedFromBackupKey])
        XCTAssertNotEqual(liveValues.isExcludedFromBackup, true, "the live queue stays in backups")
        #endif
    }

    func testSetAsideByteCapRemovesOldestFirstNeverNewestOrLiveQueue() throws {
        // A healthy live queue shares the directory; its file, events and siblings are never touched.
        let liveURL = directoryURL.appendingPathComponent("events.json")
        let liveEvents = try (0..<3).map { _ in try makeEvent() }
        try writeState(events: liveEvents, to: liveURL)
        let liveBytes = try Data(contentsOf: liveURL)
        let liveSibling = "events.corrupt-20200101T000000Z-eeeeeeee.json"
        try Data(repeating: UInt8(ascii: "e"), count: 100).write(to: directoryURL.appendingPathComponent(liveSibling))

        let fileURL = directoryURL.appendingPathComponent("improvement.json")
        let oldest = "improvement.unreadable-20291231T000000Z-aaaaaaaa.json"
        let older = "improvement.corrupt-20300101T000000Z-bbbbbbbb.json"
        let old = "improvement.corrupt-20300102T000000Z-cccccccc.json"
        for name in [oldest, older, old] {
            try Data(repeating: UInt8(ascii: "x"), count: 10).write(to: directoryURL.appendingPathComponent(name))
        }
        // Newest (10 bytes) + three older 10-byte files = 40 > 25: remove the two oldest, across kinds.
        try Data(repeating: UInt8(ascii: "n"), count: 10).write(to: fileURL)
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock }, setAsideByteLimit: 25
        )
        let newest = try XCTUnwrap(try siblingNames(directoryURL, prefix: "improvement.corrupt-\(Self.quarantineTimestamp)-").first)
        XCTAssertEqual(try directoryNames(), [old, newest, "improvement.json", "events.json", liveSibling])
        let recorded = try makeEvent()
        XCTAssertTrue(outbox.record(recorded))
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [recorded.eventId])

        // A newest file larger than the cap is still kept; every older one goes.
        try Data(repeating: UInt8(ascii: "m"), count: 100).write(to: fileURL)
        _ = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock.addingTimeInterval(60) }, setAsideByteLimit: 25
        )
        let remaining = try siblingNames(directoryURL, prefix: "improvement.")
        XCTAssertEqual(remaining.filter { $0 != "improvement.json" }.count, 1)
        let kept = try XCTUnwrap(remaining.first { $0 != "improvement.json" })
        XCTAssertEqual(try Data(contentsOf: directoryURL.appendingPathComponent(kept)), Data(repeating: UInt8(ascii: "m"), count: 100))

        XCTAssertEqual(try Data(contentsOf: liveURL), liveBytes, "the other live queue file is byte-identical")
        XCTAssertEqual(try onDiskEventIDs(liveURL).queued, liveEvents.map(\.eventId))
        XCTAssertTrue(try directoryNames().contains(liveSibling))
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 3)
    }

    /// Two queued events, one with a stage value this build does not know.
    private func unreadableQueueBytes() throws -> Data {
        let known = try eventJSONString(try makeEvent())
        let future = try futureStageEventJSONString()
        return Data(#"{"acknowledgedReservationIDs":[],"droppedEventCount":0,"events":[\#(known),\#(future)],"recoveredCorruptionCount":0}"#.utf8)
    }

    /// P1 (#162 round 7): the ordinary opt-out never moves or purges an unreadable file; only the move-only
    /// `setAsideUnreadableQueueFile` does, for the confirmed count and digest.
    func testSetAsideUnreadableQueueFileMovesItByteIdenticalAndOrdinaryOptOutStillThrows() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let bytes = try unreadableQueueBytes()
        try bytes.write(to: fileURL)
        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL, defaults: defaults, retryInterval: 3, now: { Self.quarantineClock }
        )
        let status = outbox.status()
        XCTAssertEqual(status.storageUnavailableReason, .unreadableByThisVersion)
        XCTAssertEqual(status.unreadableEventCount, 2)
        let digest = try XCTUnwrap(status.unreadableFileDigest)
        XCTAssertEqual(digest, ImprovementEventOutbox.sha256Hex(bytes))

        // The ordinary opt-out throws `storageUnavailable` for every count, as for any unavailable queue.
        for count: Int? in [nil, 0, 1, 2, 3] {
            XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: count)) { error in
                XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
            }
        }
        XCTAssertThrowsError(try outbox.setCollectionEnabled(true)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
        }
        // Wrong count or wrong digest: refused, nothing changed.
        for (count, expected) in [(1, digest), (3, digest), (0, digest), (2, String(repeating: "0", count: 64))] {
            XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: count, expectedDigest: expected)) { error in
                XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
            }
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), bytes)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))

        try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: digest)

        let setAside = try siblingNames(directoryURL, prefix: "events.unreadable-\(Self.quarantineTimestamp)-")
        XCTAssertEqual(setAside.count, 1)
        XCTAssertEqual(try Data(contentsOf: directoryURL.appendingPathComponent(setAside[0])), bytes, "moved aside byte-identical, not deleted")
        XCTAssertEqual(defaults.object(forKey: "improvement.collection-enabled.v1") as? Bool, false)
        let after = outbox.status()
        XCTAssertFalse(after.storageUnavailable)
        XCTAssertFalse(after.collectionEnabled)
        XCTAssertEqual(after.queuedEventCount, 0)
        XCTAssertEqual(after.unreadableFileSetAsideCount, 1)
        XCTAssertEqual(after.corruptFileSetAsideCount, 0, "an unreadable set-aside is not reported as damaged")
        XCTAssertNil(after.unreadableFileDigest)
        XCTAssertEqual(after.recoveredCorruptionCount, 0, "setting aside is not corruption recovery")
        XCTAssertEqual(outbox.collectionState(), .off)
        XCTAssertFalse(outbox.record(try makeEvent()), "collection is off")
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [])
        // Loaded now: the move-only op refuses to touch a readable queue.
        XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 0, expectedDigest: digest)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
        }
        // Survives relaunch (derived from the sibling file).
        let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(reopened.status().unreadableFileSetAsideCount, 1)
        XCTAssertEqual(reopened.status().corruptFileSetAsideCount, 0)
        XCTAssertEqual(ImprovementQueueCopy.unreadableOptOutButton(count: 2), "Turn off and set aside 2 queued events")
        XCTAssertTrue(ImprovementQueueCopy.unreadableOptOutMessage(count: 2).contains("It is not deleted"))
        XCTAssertEqual(
            ImprovementQueueCopy.unreadableQueueSetAside,
            "A queue file this app version couldn't read was set aside on this iPhone. Set-aside files are kept up to 3 of each kind (20 MB in total); older ones are removed."
        )
        XCTAssertFalse(ImprovementQueueCopy.unreadableQueueSetAside.contains("not deleted"), "only the newest set-aside files are kept")
    }

    /// P1 (#162 round 7): the dialog was shown for an unreadable file, but by confirmation time the file loads (for
    /// example a retry read it). The move-only op must refuse and leave every queued event in place.
    func testSetAsideUnreadableQueueFileRefusesWhenQueueBecameReadableAndKeepsEvents() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let bytes = try unreadableQueueBytes()
        try bytes.write(to: fileURL)
        var clock = Self.quarantineClock
        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL, defaults: defaults, retryInterval: 3, now: { clock }
        )
        let shown = outbox.status()
        XCTAssertEqual(shown.unreadableEventCount, 2)

        // Replaced by a readable queue with the same count (before the retry interval, so not yet loaded).
        let readable = [try makeEvent(occurredAt: clock), try makeEvent(occurredAt: clock)]
        try writeState(events: readable, to: fileURL)
        let readableBytes = try Data(contentsOf: fileURL)
        for digest in [try XCTUnwrap(shown.unreadableFileDigest), ImprovementEventOutbox.sha256Hex(readableBytes)] {
            XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: digest)) { error in
                XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
            }
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), readableBytes, "nothing moved, written or purged")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"), "collection is unchanged")

        // The refusal reset the retry throttle: the next status loads every event.
        let loaded = outbox.status()
        XCTAssertFalse(loaded.storageUnavailable)
        XCTAssertEqual(loaded.queuedEventCount, 2)
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, readable.map(\.eventId))
        clock = clock.addingTimeInterval(10)
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
    }

    func testSetAsideUnreadableQueueFileRefusesWhenFileChangedMissingOrMoveFails() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let bytes = try unreadableQueueBytes()
        try bytes.write(to: fileURL)
        var moveAllowed = false
        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL, defaults: defaults, retryInterval: 3, now: { Self.quarantineClock },
            moveFile: { source, destination in
                guard moveAllowed else { throw CocoaError(.fileWriteNoPermission) }
                try FileManager.default.moveItem(at: source, to: destination)
            }
        )
        let digest = try XCTUnwrap(outbox.status().unreadableFileDigest)

        // A failed move: the error is thrown, the file stays byte-identical in place and collection is unchanged.
        XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: digest)) { error in
            XCTAssertNotEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), bytes)
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
        moveAllowed = true

        // Still unreadable with the same event count but different bytes (a counter changed): refused by digest.
        let changed = Data(String(decoding: bytes, as: UTF8.self).replacingOccurrences(of: #""droppedEventCount":0"#, with: #""droppedEventCount":1"#).utf8)
        XCTAssertNotEqual(changed, bytes)
        try changed.write(to: fileURL)
        XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: digest)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
        }
        XCTAssertEqual(try Data(contentsOf: fileURL), changed)
        XCTAssertNotEqual(ImprovementEventOutbox.sha256Hex(changed), digest)
        XCTAssertEqual(try siblingNames(directoryURL, prefix: "events.unreadable-"), [], "nothing moved")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"), "collection is unchanged")

        // Damaged now: refused (normal load will set it aside as corrupt, not via this op).
        try Data("synthetic-damaged".utf8).write(to: fileURL)
        XCTAssertThrowsError(try outbox.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: digest)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
        }
        XCTAssertEqual(try siblingNames(directoryURL, prefix: "events.unreadable-"), [])

        // Missing: refused.
        let missingURL = directoryURL.appendingPathComponent("missing", isDirectory: true).appendingPathComponent("events.json")
        try FileManager.default.createDirectory(at: missingURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try bytes.write(to: missingURL)
        let missing = ImprovementEventOutbox(retryingFileURL: missingURL, defaults: defaults, retryInterval: 3, now: { Self.quarantineClock })
        let missingDigest = try XCTUnwrap(missing.status().unreadableFileDigest)
        XCTAssertEqual(missing.status().unreadableEventCount, 2)
        try FileManager.default.removeItem(at: missingURL)
        XCTAssertThrowsError(try missing.setAsideUnreadableQueueFile(confirmedEventCount: 2, expectedDigest: missingDigest)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unreadableQueueFileChanged)
        }
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
    }

    // MARK: - Salvaged counters never trap (#162 round 7, P2)

    func testDamagedFileSalvagedCounterIsSaturatedOrDiscarded() throws {
        XCTAssertEqual(ImprovementEventOutbox.saturatingIncrement(Int.max), Int.max)
        XCTAssertEqual(ImprovementEventOutbox.saturatingIncrement(4), 5)
        let samples: [(json: String, recovered: Int)] = [
            (#"{"recoveredCorruptionCount":\#(Int.max)}"#, 1),
            (#"{"recoveredCorruptionCount":-7}"#, 1),
            (#"{"recoveredCorruptionCount":1e300}"#, 1),
            (#"{"recoveredCorruptionCount":"9"}"#, 1),
            (#"{"recoveredCorruptionCount":\#(ImprovementEventOutbox.maximumSalvagedCounter + 1)}"#, 1),
            (#"{"recoveredCorruptionCount":\#(ImprovementEventOutbox.maximumSalvagedCounter)}"#, ImprovementEventOutbox.maximumSalvagedCounter + 1),
            (#"{"recoveredCorruptionCount":2}"#, 3)
        ]
        for (index, sample) in samples.enumerated() {
            let directory = directoryURL.appendingPathComponent("salvage-\(index)", isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let fileURL = directory.appendingPathComponent("events.json")
            try Data(sample.json.utf8).write(to: fileURL)
            let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: makeIsolatedDefaults())
            XCTAssertEqual(outbox.status().recoveredCorruptionCount, sample.recovered, sample.json)
            XCTAssertEqual(try siblingNames(directory, prefix: "events.corrupt-").count, 1, sample.json)
        }
    }

    func testDroppedCounterAtIntMaxDoesNotTrapWhenRecordIsRefused() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let queued = try makeEvent()
        try writeState(events: [queued], to: fileURL)
        var object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        object["droppedEventCount"] = Int.max
        try JSONSerialization.data(withJSONObject: object).write(to: fileURL)
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, maximumEventCount: 1)
        XCTAssertTrue(outbox.status().collectionPausedForStorage)
        XCTAssertFalse(outbox.record(try makeEvent()))
        XCTAssertEqual(outbox.status().droppedEventCount, Int.max)
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, [queued.eventId], "the queued event is kept")
    }

    // MARK: - Set-aside notices derive from sibling files (#162 round 7, P3)

    func testSetAsideCountsAreDerivedFromDistinctSiblingFilesAndSurviveFailedRecoveryWrite() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        // Unrelated or differently named files are not counted.
        for name in ["events.unreadable-20300101T000000Z-aaaaaaaa.json", "events.unreadable-20300101T000000Z-bbbbbbbb.json",
                     "other.corrupt-20300101T000000Z-cccccccc.json", "events.corrupt-20300101T000000Z-dddddddd.txt"] {
            try Data("synthetic".utf8).write(to: directoryURL.appendingPathComponent(name))
        }
        try Data("synthetic-damaged".utf8).write(to: fileURL)
        let directory: URL = directoryURL
        defer { try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: directory.path) }
        // The recovery write of the fresh queue fails (directory made read-only right after the move).
        let outbox = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, now: { Self.quarantineClock },
            moveFile: { source, destination in
                try FileManager.default.moveItem(at: source, to: destination)
                try FileManager.default.setAttributes([.posixPermissions: 0o555], ofItemAtPath: directory.path)
            }
        )
        try XCTSkipIf(
            FileManager.default.fileExists(atPath: fileURL.path),
            "this runner can write into a read-only directory, so the failed recovery write can't be simulated"
        )
        let status = outbox.status()
        XCTAssertEqual(status.corruptFileSetAsideCount, 1)
        XCTAssertEqual(status.unreadableFileSetAsideCount, 2)

        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: directoryURL.path)
        let relaunched = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(relaunched.status().corruptFileSetAsideCount, 1, "survives relaunch without a persisted counter")
        XCTAssertEqual(relaunched.status().unreadableFileSetAsideCount, 2)
    }

    // MARK: - Pause clears when a released reservation shrinks the file (#162 round 6, Astra P2)

    func testReleasingOverCapReservationWithoutReplacementClearsPauseAndRecordSucceeds() throws {
        let identity = "synthetic-identity-hash-a"
        // Probe: the size of three stamped events without a reservation (every synthetic event encodes the same length).
        let probeURL = directoryURL.appendingPathComponent("probe.json")
        let probe = try ImprovementEventOutbox(fileURL: probeURL, defaults: defaults, captureIdentity: { identity })
        for _ in 0..<3 { XCTAssertTrue(probe.record(try makeEvent())) }
        let cap = try Data(contentsOf: probeURL).count

        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: cap)
        let queued = try (0..<2).map { _ in try makeEvent() }
        for event in queued { XCTAssertTrue(outbox.record(event)) }
        _ = try XCTUnwrap(outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)))
        XCTAssertGreaterThan(try Data(contentsOf: fileURL).count, cap, "the reservation's duplicate copies take the file over the cap")
        XCTAssertFalse(outbox.record(try makeEvent()), "over the cap: the incoming event is refused")
        XCTAssertTrue(outbox.status().collectionPausedForStorage)

        // Another identity's run releases the reservation and has nothing of its own to reserve.
        XCTAssertNil(try outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity("synthetic-identity-hash-b")))
        XCTAssertFalse(outbox.status().collectionPausedForStorage, "the release shrank the file under the cap")
        XCTAssertEqual(outbox.collectionState(), .on)
        var onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, queued.map(\.eventId), "the release kept every event")
        XCTAssertNil(onDisk.reserved)

        let resumed = try makeEvent()
        XCTAssertTrue(outbox.record(resumed))
        onDisk = try onDiskEventIDs(fileURL)
        XCTAssertEqual(onDisk.queued, (queued + [resumed]).map(\.eventId))
        XCTAssertLessThanOrEqual(try Data(contentsOf: fileURL).count, cap)
    }

    // MARK: - Legacy vs recorded-without-identity (#162 round 6, Riley P3)

    func testUnstampedEventsDistinguishLegacyFromRecordedWithoutIdentity() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let legacy = try (0..<2).map { _ in try makeEvent() }
        try writeState(events: legacy, to: fileURL) // pre-stamping format: no stamps, no marker
        var currentIdentity: String?
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { currentIdentity })
        let signedOut = try makeEvent()
        XCTAssertTrue(outbox.record(signedOut))
        currentIdentity = "synthetic-identity-hash-a"
        XCTAssertTrue(outbox.record(try makeEvent()))

        func assertSplit(_ outbox: ImprovementEventOutbox, file: StaticString = #filePath, line: UInt = #line) {
            let status = outbox.status()
            XCTAssertEqual(status.awaitingConfirmationEventCount, 3, file: file, line: line)
            XCTAssertEqual(status.awaitingLegacyEventCount, 2, file: file, line: line)
            XCTAssertEqual(status.awaitingNoIdentityEventCount, 1, file: file, line: line)
            XCTAssertEqual(status.eligibleEventCount, 1, file: file, line: line)
            XCTAssertEqual(outbox.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-a")).awaitingNoIdentity, 1, file: file, line: line)
        }
        assertSplit(outbox)
        let onDisk = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        XCTAssertEqual(onDisk["noIdentityEventIDs"] as? [String], [signedOut.eventId.uuidString])
        let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { currentIdentity })
        assertSplit(reopened)

        // One confirmation covers both kinds; the marker then leaves the file.
        XCTAssertEqual(try reopened.confirmUnstampedEvents(expectedCount: 3, as: "synthetic-identity-hash-a"), 3)
        let confirmed = reopened.status()
        XCTAssertEqual(confirmed.awaitingConfirmationEventCount, 0)
        XCTAssertEqual(confirmed.awaitingLegacyEventCount, 0)
        XCTAssertEqual(confirmed.awaitingNoIdentityEventCount, 0)
        XCTAssertEqual(confirmed.eligibleEventCount, 4)
        let afterConfirm = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        XCTAssertNil(afterConfirm["noIdentityEventIDs"])

        // Copy names each kind accurately.
        let legacyOnly = ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: 2, noIdentityCount: 0)
        XCTAssertEqual(legacyOnly, ImprovementQueueCopy.legacyConfirmMessage(count: 2))
        XCTAssertTrue(legacyOnly.contains("queued before this iPhone recorded which account captured them"))
        XCTAssertFalse(legacyOnly.contains("couldn't confirm the signed-in account"))
        // Round 7 P3: a nil identity can also come from a session read failure, so the copy doesn't claim sign-out.
        let noIdentityOnly = ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: 0, noIdentityCount: 1)
        XCTAssertTrue(noIdentityOnly.contains("This event was recorded when this iPhone couldn't confirm the signed-in account."))
        XCTAssertFalse(noIdentityOnly.contains("queued before this iPhone"))
        let both = ImprovementQueueCopy.unstampedConfirmMessage(legacyCount: 2, noIdentityCount: 1)
        XCTAssertTrue(both.contains("2 events were queued before this iPhone recorded which account captured them"))
        XCTAssertTrue(both.contains("1 event was recorded when this iPhone couldn't confirm the signed-in account"))
        XCTAssertEqual(ImprovementQueueCopy.awaitingLegacyLabel(2), "2 events queued before this iPhone recorded which account captured them")
        XCTAssertEqual(ImprovementQueueCopy.awaitingNoIdentityLabel(1), "1 event recorded when this iPhone couldn't confirm the signed-in account")
        XCTAssertEqual(ImprovementQueueCopy.awaitingNoIdentityLabel(3), "3 events recorded when this iPhone couldn't confirm the signed-in account")
        for copy in [noIdentityOnly, both, ImprovementQueueCopy.awaitingNoIdentityLabel(1)] {
            XCTAssertFalse(copy.contains("no account was signed in"), copy)
        }
    }

    // MARK: - Byte bound includes the capture-identity side map (#162 round 3, P3)

    func testByteBoundCountsCaptureIdentitySideMapWhenRecording() throws {
        let identity = "synthetic-identity-hash-a"
        // Every synthetic event encodes to the same length, so these sizes predict the bounded file exactly.
        func fileSize(recording count: Int, stamp: String?, name: String) throws -> Int {
            let url = directoryURL.appendingPathComponent(name)
            let outbox = try ImprovementEventOutbox(fileURL: url, defaults: defaults, captureIdentity: { stamp })
            for _ in 0..<count { XCTAssertTrue(outbox.record(try makeEvent())) }
            let size = try Data(contentsOf: url).count
            XCTAssertEqual(outbox.status().queuedByteCount, size, "Queue storage equals the file on disk")
            return size
        }
        let stampedFour = try fileSize(recording: 4, stamp: identity, name: "stamped-4.json")
        let stampedThree = try fileSize(recording: 3, stamp: identity, name: "stamped-3.json")
        let unstampedFour = try fileSize(recording: 4, stamp: nil, name: "unstamped-4.json")
        let limit = stampedFour - 1
        XCTAssertLessThanOrEqual(unstampedFour, limit, "measured without the side map, the fourth event would have fit")

        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: limit)
        let events = try (0..<4).map { _ in try makeEvent() }
        for event in events.prefix(3) { XCTAssertTrue(outbox.record(event)) }
        let bytesBeforeRefusal = try Data(contentsOf: fileURL)

        // Round 4 (expectation changed): the incoming event is refused; no queued event is evicted.
        XCTAssertFalse(outbox.record(events[3]), "the stamped fourth event would exceed the bound, so it is refused")
        XCTAssertEqual(try Data(contentsOf: fileURL), bytesBeforeRefusal, "a refused record writes nothing")

        let status = outbox.status()
        XCTAssertEqual(status.queuedEventCount, 3)
        XCTAssertEqual(status.droppedEventCount, 1, "the refused incoming event is counted as dropped after bounds")
        XCTAssertEqual(status.eligibleEventCount, 3)
        XCTAssertEqual(outbox.queuedEventCount(matching: [events[3].eventId]), 0)
        let size = try Data(contentsOf: fileURL).count
        XCTAssertLessThanOrEqual(size, limit, "the file on disk never exceeds the bound")
        XCTAssertEqual(size, stampedThree)
        XCTAssertEqual(status.queuedByteCount, size)
        XCTAssertEqual(
            try outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity))?.batch.events.map(\.eventId),
            events.prefix(3).map(\.eventId),
            "every earlier event is kept, oldest first"
        )
    }

    // MARK: - Bounds never evict queued events (#162 round 4, P1/P2)

    func testExactBoundaryConfirmThenDequeueThenReopenKeepsEveryEventAndReservation() throws {
        let identity = "synthetic-identity-hash-a"
        let events = try (0..<5).map { _ in try makeEvent() }
        let ids = events.map(\.eventId)
        let probeURL = directoryURL.appendingPathComponent("probe.json")
        try writeState(events: events, to: probeURL)
        let probe = try ImprovementEventOutbox(fileURL: probeURL, defaults: defaults)
        XCTAssertEqual(try probe.confirmUnstampedEvents(expectedCount: 5, as: identity), 5)
        let stampedSize = try Data(contentsOf: probeURL).count

        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: events, to: fileURL)
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: stampedSize)
        XCTAssertEqual(try outbox.confirmUnstampedEvents(expectedCount: 5, as: identity), 5)
        XCTAssertEqual(try Data(contentsOf: fileURL).count, stampedSize, "confirmed exactly at the bound")

        // The reservation duplicates the events in the file, taking it past the bound; that is allowed.
        let reservation = try XCTUnwrap(outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)))
        XCTAssertEqual(reservation.batch.events.map(\.eventId), ids)
        let reservedBytes = try Data(contentsOf: fileURL)
        XCTAssertGreaterThan(reservedBytes.count, stampedSize)
        XCTAssertEqual(outbox.status().droppedEventCount, 0)

        // Relaunch before acknowledgement: loading the over-bound file keeps everything and does not rewrite it.
        let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: stampedSize)
        XCTAssertEqual(try Data(contentsOf: fileURL), reservedBytes, "load does not shrink an over-bound file")
        let status = reopened.status()
        XCTAssertEqual(status.queuedEventCount, 5)
        XCTAssertEqual(status.eligibleEventCount, 5)
        XCTAssertEqual(status.activeBatchEventCount, 5)
        XCTAssertEqual(status.droppedEventCount, 0)
        XCTAssertEqual(reopened.queuedEventCount(matching: Set(ids)), 5)
        XCTAssertEqual(try reopened.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)), reservation)

        // While over the bound, a new event is refused and nothing is written.
        XCTAssertFalse(reopened.record(try makeEvent()))
        XCTAssertEqual(try Data(contentsOf: fileURL), reservedBytes)
        XCTAssertEqual(reopened.queuedEventCount(matching: Set(ids)), 5)

        // Acknowledgement still removes exactly the reserved batch.
        XCTAssertEqual(try reopened.acknowledge(reservationId: reservation.reservationId, eventIDs: ids), .acknowledged)
        XCTAssertEqual(reopened.status().queuedEventCount, 0)
    }

    func testFullQueueRecordIsRefusedAndKeepsEveryEventAndReservation() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { "synthetic-identity-hash-a" }, maximumEventCount: 3)
        let events = try (0..<3).map { _ in try makeEvent() }
        for event in events { XCTAssertTrue(outbox.record(event)) }
        let reservation = try XCTUnwrap(outbox.dequeueBatch(limit: 2, eligibility: .captureIdentity("synthetic-identity-hash-a")))
        let fullBytes = try Data(contentsOf: fileURL)

        let incoming = try makeEvent()
        XCTAssertFalse(outbox.record(incoming), "the count bound refuses the incoming event")
        XCTAssertEqual(try Data(contentsOf: fileURL), fullBytes, "a refused record writes nothing")
        let status = outbox.status()
        XCTAssertEqual(status.queuedEventCount, 3)
        XCTAssertEqual(status.eligibleEventCount, 3)
        XCTAssertEqual(status.activeBatchEventCount, 2)
        XCTAssertEqual(status.droppedEventCount, 1)
        XCTAssertEqual(outbox.queuedEventCount(matching: Set(events.map(\.eventId))), 3)
        XCTAssertEqual(outbox.queuedEventCount(matching: [incoming.eventId]), 0)
        XCTAssertEqual(try outbox.dequeueBatch(limit: 2, eligibility: .captureIdentity("synthetic-identity-hash-a")), reservation)

        let reopened = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, maximumEventCount: 3)
        XCTAssertEqual(reopened.queuedEventCount(matching: Set(events.map(\.eventId))), 3)
        XCTAssertEqual(try reopened.dequeueBatch(), reservation)
    }

    func testLoadingOverBoundQueueKeepsEveryEventAndReservationWithoutRewriting() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let events = try (0..<5).map { _ in try makeEvent() }
        let reservation = ImprovementEventBatchReservationV1(
            reservationId: UUID(),
            batch: try ImprovementEventBatchV1(events: Array(events.prefix(2)))
        )
        try writeState(events: events, activeReservation: reservation, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)

        // Over the count bound and the byte bound at once.
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, maximumByteCount: originalBytes.count / 2, maximumEventCount: 3)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "load does not rewrite an over-bound file")
        XCTAssertEqual(outbox.status().queuedEventCount, 5)
        XCTAssertEqual(outbox.status().droppedEventCount, 0)
        XCTAssertEqual(outbox.queuedEventCount(matching: Set(events.map(\.eventId))), 5)
        XCTAssertEqual(try outbox.dequeueBatch(), reservation)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes)
    }

    func testFailedWriteOfStampedRecordRestoresPriorStateIncludingStampsAndReservation() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let identity = "synthetic-identity-hash-a"
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { identity })
        let events = try (0..<2).map { _ in try makeEvent() }
        for event in events { XCTAssertTrue(outbox.record(event)) }
        let reservation = try XCTUnwrap(outbox.dequeueBatch(limit: 1, eligibility: .captureIdentity(identity)))
        let before = outbox.status()

        try FileManager.default.removeItem(at: fileURL)
        try FileManager.default.removeItem(at: directoryURL)
        try Data("blocked-parent".utf8).write(to: directoryURL)

        let failed = try makeEvent()
        XCTAssertFalse(outbox.record(failed))
        let after = outbox.status()
        XCTAssertEqual(after.queuedEventCount, before.queuedEventCount)
        XCTAssertEqual(after.eligibleEventCount, 2)
        XCTAssertEqual(after.activeBatchEventCount, 1)
        XCTAssertEqual(after.droppedEventCount, before.droppedEventCount, "a write failure is not a bounds drop")
        XCTAssertEqual(outbox.queuedEventCount(matching: [failed.eventId]), 0)

        // Storage returns: the next write commits exactly the prior state plus the new event.
        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        let later = try makeEvent()
        XCTAssertTrue(outbox.record(later))
        let onDisk = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        let groups = try XCTUnwrap(onDisk["captureIdentityGroups"] as? [[String: Any]])
        XCTAssertEqual(groups.first?["eventIDs"] as? [String], (events + [later]).map(\.eventId.uuidString))
        let reopened = try makeOutbox()
        XCTAssertEqual(reopened.queuedEventCount(matching: Set((events + [later]).map(\.eventId))), 3)
        XCTAssertEqual(reopened.queuedEventCount(matching: [failed.eventId]), 0)
        XCTAssertEqual(reopened.status().droppedEventCount, 0)
        XCTAssertEqual(try reopened.dequeueBatch(), reservation)
    }

    func testConfirmUnstampedOverByteCapSucceedsAndPausesWithoutDeleting() throws {
        let identity = "synthetic-identity-hash-a"
        let events = try (0..<5).map { _ in try makeEvent() }
        let probeURL = directoryURL.appendingPathComponent("probe.json")
        try writeState(events: events, to: probeURL)
        let probe = try ImprovementEventOutbox(fileURL: probeURL, defaults: defaults)
        XCTAssertEqual(try probe.confirmUnstampedEvents(expectedCount: 5, as: identity), 5)
        let stampedSize = try Data(contentsOf: probeURL).count
        XCTAssertEqual(probe.status().queuedByteCount, stampedSize)

        let fileURL = directoryURL.appendingPathComponent("events.json")
        try writeState(events: events, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)
        XCTAssertLessThan(originalBytes.count, stampedSize - 1)

        // One byte short of the stamped size: confirmation still succeeds (stamps only), exceeds the cap and pauses
        // collection. Nothing is deleted, evicted or dropped.
        let tight = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: stampedSize - 1
        )
        XCTAssertFalse(tight.status().collectionPausedForStorage, "under the cap before stamping")
        XCTAssertEqual(try tight.confirmUnstampedEvents(expectedCount: 5, as: identity), 5)
        XCTAssertEqual(try Data(contentsOf: fileURL).count, stampedSize)
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, events.map(\.eventId))
        let confirmed = tight.status()
        XCTAssertTrue(confirmed.collectionPausedForStorage)
        XCTAssertEqual(tight.collectionState(), .pausedForStorage)
        XCTAssertEqual(confirmed.queuedEventCount, 5)
        XCTAssertEqual(confirmed.awaitingConfirmationEventCount, 0)
        XCTAssertEqual(confirmed.eligibleEventCount, 5)
        XCTAssertEqual(confirmed.droppedEventCount, 0)
        XCTAssertFalse(tight.record(try makeEvent()), "paused: new events are refused, queued ones kept")
        XCTAssertEqual(try onDiskEventIDs(fileURL).queued, events.map(\.eventId))

        // Loading the over-cap file never evicts; the stamped events can now upload.
        let reopened = try ImprovementEventOutbox(
            fileURL: fileURL, defaults: defaults, captureIdentity: { identity }, maximumByteCount: stampedSize - 1
        )
        XCTAssertTrue(reopened.status().collectionPausedForStorage)
        XCTAssertEqual(reopened.status().queuedEventCount, 5)
        let reservation = try XCTUnwrap(reopened.dequeueBatch(limit: 100, eligibility: .captureIdentity(identity)))
        XCTAssertEqual(reservation.batch.events.map(\.eventId), events.map(\.eventId))
        try reopened.acknowledge(reservationId: reservation.reservationId, eventIDs: events.map(\.eventId))
        XCTAssertFalse(reopened.status().collectionPausedForStorage, "acknowledged upload clears the pause")
    }

    func testReadFailurePropagatesWithoutDeletingOrRewritingQueue() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let events = [try makeEvent(), try makeEvent(), try makeEvent()]
        try writeState(events: events, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)
        var readAttempts = 0

        // e.g. data protection before first unlock: the file exists but cannot be read yet.
        XCTAssertThrowsError(try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, readData: { _ in
            readAttempts += 1
            throw CocoaError(.fileReadNoPermission)
        })) { error in
            XCTAssertEqual((error as? CocoaError)?.code, .fileReadNoPermission)
        }

        XCTAssertEqual(readAttempts, 1)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "a read error must not delete or rewrite the queue")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])

        // Once the file is readable again every event is still there and no corruption was recorded.
        let outbox = try makeOutbox()
        XCTAssertEqual(outbox.status().queuedEventCount, 3)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 0)
        XCTAssertEqual(try outbox.dequeueBatch()?.batch.events.map(\.eventId), events.map(\.eventId))
        XCTAssertEqual(outbox.queuedEventCount(matching: Set(events.map(\.eventId))), 3)
        XCTAssertEqual(outbox.queuedEventCount(matching: [UUID()]), 0)
    }

    func testOnlyDefiniteFileNotFoundStartsEmptyQueue() throws {
        // A genuinely missing file (real read, no injection) starts an empty queue and writes nothing.
        let missingURL = directoryURL.appendingPathComponent("missing", isDirectory: true).appendingPathComponent("events.json")
        let fresh = try ImprovementEventOutbox(fileURL: missingURL, defaults: defaults)
        XCTAssertEqual(fresh.status().queuedEventCount, 0)
        XCTAssertEqual(fresh.status().recoveredCorruptionCount, 0)
        XCTAssertFalse(FileManager.default.fileExists(atPath: missingURL.path))

        // Injected explicit not-found errors in each accepted form also start empty.
        for notFound: Error in [
            CocoaError(.fileReadNoSuchFile),
            CocoaError(.fileNoSuchFile),
            NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.ENOENT.rawValue))
        ] {
            let outbox = try ImprovementEventOutbox(fileURL: missingURL, defaults: defaults, readData: { _ in throw notFound })
            XCTAssertEqual(outbox.status().queuedEventCount, 0)
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: missingURL.path))

        // Indeterminate / permission / protection / other I/O errors are not "missing".
        for indeterminate: Error in [
            CocoaError(.fileReadNoPermission),
            CocoaError(.fileReadUnknown),
            NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.EACCES.rawValue)),
            NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.EIO.rawValue)),
            URLError(.unknown)
        ] {
            XCTAssertFalse(ImprovementEventOutbox.isDefiniteFileNotFound(indeterminate), "\(indeterminate)")
        }
    }

    func testInaccessiblePathDoesNotReplaceQueueAndOriginalReopensWhenAccessReturns() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let events = [try makeEvent(), try makeEvent()]
        try writeState(events: events, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)

        // Inaccessible parent directory: `fileExists(atPath:)` would answer false, the read reports no permission.
        XCTAssertThrowsError(try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, readData: { _ in
            throw CocoaError(.fileReadNoPermission)
        })) { error in
            XCTAssertEqual((error as? CocoaError)?.code, .fileReadNoPermission)
        }
        // Same for an inaccessible path whose file does not exist at all: init still refuses and writes nothing.
        let unknownURL = directoryURL.appendingPathComponent("locked", isDirectory: true).appendingPathComponent("events.json")
        XCTAssertThrowsError(try ImprovementEventOutbox(fileURL: unknownURL, defaults: defaults, readData: { _ in
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(POSIXErrorCode.EACCES.rawValue))
        }))
        XCTAssertFalse(FileManager.default.fileExists(atPath: unknownURL.deletingLastPathComponent().path))

        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])

        // Access returns: the original queue reopens intact, and a new record appends instead of replacing it.
        let outbox = try makeOutbox()
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 0)
        let later = try makeEvent()
        XCTAssertTrue(outbox.record(later))
        XCTAssertEqual(
            try makeOutbox().queuedEventCount(matching: Set((events + [later]).map(\.eventId))),
            3
        )
    }

    func testOptOutClearsUnsentEventsAndStopsRecording() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))

        try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 1)

        XCTAssertFalse(outbox.status().collectionEnabled)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        XCTAssertFalse(outbox.record(try makeEvent()))
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 0)
    }

    func testOptOutWithoutConfirmationThrowsAndKeepsQueueAndCollectionOn() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertTrue(outbox.record(try makeEvent()))
        let reservation = try XCTUnwrap(outbox.dequeueBatch())

        XCTAssertThrowsError(try outbox.setCollectionEnabled(false)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .queuedEventDeletionNotConfirmed(queuedEventCount: 2))
        }

        XCTAssertTrue(outbox.status().collectionEnabled)
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 2)
        XCTAssertEqual(try outbox.dequeueBatch(), reservation)
        XCTAssertTrue(outbox.record(try makeEvent()))

        let reopened = try makeOutbox()
        XCTAssertTrue(reopened.status().collectionEnabled)
        XCTAssertEqual(reopened.status().queuedEventCount, 3)
        XCTAssertEqual(try reopened.dequeueBatch(), reservation)
    }

    func testOptOutWithWrongCountThrowsAndKeepsQueue() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertTrue(outbox.record(try makeEvent()))

        for staleCount in [0, 1, 3] {
            XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: staleCount)) { error in
                XCTAssertEqual(error as? ImprovementOutboxError, .queuedEventDeletionNotConfirmed(queuedEventCount: 2))
            }
        }

        XCTAssertTrue(outbox.status().collectionEnabled)
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 2)
    }

    /// P2: the dialog showed 1 event, the last event was acknowledged while it was open (no siblings). The stale
    /// confirmed opt-out is refused; the fresh snapshot is empty, so the view retries the unconfirmed opt-out, which
    /// succeeds and turns collection off; later records are refused.
    func testLastEventAcknowledgedWhileDialogOpenCompletesOptOutViaUnconfirmedRetry() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        let shown = try XCTUnwrap(outbox.optOutConfirmation())
        XCTAssertEqual(shown, ImprovementOptOutConfirmation(queuedEventCount: 1, setAsideFileNames: []))

        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertEqual(
            try outbox.acknowledge(reservationId: reservation.reservationId, eventIDs: reservation.batch.events.map(\.eventId)),
            .acknowledged
        )

        XCTAssertThrowsError(try outbox.setCollectionEnabled(
            false,
            confirmedDeletionOfQueuedEventCount: shown.queuedEventCount,
            expectedSetAsideFileNames: shown.setAsideFileNames
        )) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .queuedEventDeletionNotConfirmed(queuedEventCount: 0))
        }
        XCTAssertTrue(outbox.status().collectionEnabled)

        let fresh = outbox.optOutConfirmation()
        XCTAssertEqual(ImprovementOptOutRetryDecision.after(refusalWith: fresh, afterUnconfirmedRetry: false), .performUnconfirmedOptOut)

        try outbox.setCollectionEnabled(false)

        XCTAssertFalse(outbox.status().collectionEnabled)
        XCTAssertFalse(outbox.record(try makeEvent()))
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertFalse(try makeOutbox().status().collectionEnabled)
    }

    func testOptOutWithEmptyQueueNeedsNoConfirmation() throws {
        let outbox = try makeOutbox()

        try outbox.setCollectionEnabled(false)

        XCTAssertFalse(outbox.status().collectionEnabled)
        XCTAssertFalse(outbox.record(try makeEvent()))

        try outbox.setCollectionEnabled(true)
        try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 0)
        XCTAssertFalse(outbox.status().collectionEnabled)
    }

    func testReEnableDoesNotResurrectOrAlterState() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertTrue(outbox.record(try makeEvent()))
        _ = try outbox.dequeueBatch()

        try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 2)
        let purgedBytes = try Data(contentsOf: fileURL)
        let purgedStatus = outbox.status()

        try outbox.setCollectionEnabled(true)

        XCTAssertTrue(outbox.status().collectionEnabled)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        XCTAssertEqual(outbox.status().droppedEventCount, purgedStatus.droppedEventCount)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, purgedStatus.recoveredCorruptionCount)
        XCTAssertEqual(try Data(contentsOf: fileURL), purgedBytes)
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 0)
        XCTAssertNil(try outbox.dequeueBatch())

        // Off and on again with an empty queue leaves counters and file untouched apart from the flag.
        try outbox.setCollectionEnabled(false)
        try outbox.setCollectionEnabled(true)
        XCTAssertEqual(outbox.status().droppedEventCount, purgedStatus.droppedEventCount)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, purgedStatus.recoveredCorruptionCount)
        XCTAssertEqual(try Data(contentsOf: fileURL), purgedBytes)
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertEqual(outbox.status().queuedEventCount, 1)
    }

    func testFailedOptOutPersistenceLeavesCollectionOnAndQueueIntact() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertTrue(outbox.record(try makeEvent()))
        let reservation = try XCTUnwrap(outbox.dequeueBatch())

        try FileManager.default.removeItem(at: fileURL)
        try FileManager.default.removeItem(at: directoryURL)
        try Data("blocked-parent".utf8).write(to: directoryURL)

        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 1)) { error in
            XCTAssertNotEqual(error as? ImprovementOutboxError, .queuedEventDeletionNotConfirmed(queuedEventCount: 1))
        }
        XCTAssertTrue(outbox.status().collectionEnabled)
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"))
        XCTAssertEqual(outbox.status().queuedEventCount, 1)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 1)

        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        XCTAssertEqual(try outbox.dequeueBatch(), reservation)
    }

    func testDequeueRetryAcknowledgementAndPublicBatchEncoding() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertTrue(outbox.record(try makeEvent()))

        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertEqual(try outbox.dequeueBatch(), reservation)
        let batchObject = try XCTUnwrap(JSONSerialization.jsonObject(with: outbox.encodedBatch(for: reservation.reservationId)) as? [String: Any])
        XCTAssertEqual(batchObject["schemaVersion"] as? String, "ccm.improvementEventBatch.v1")
        XCTAssertNil(batchObject["reservationId"])
        XCTAssertEqual((batchObject["events"] as? [[String: Any]])?.count, 2)

        let retryOutbox = try makeOutbox()
        XCTAssertEqual(try retryOutbox.dequeueBatch(), reservation)
        let eventIDs = reservation.batch.events.map(\.eventId)
        XCTAssertEqual(try retryOutbox.acknowledge(reservationId: reservation.reservationId, eventIDs: eventIDs), .acknowledged)
        XCTAssertEqual(retryOutbox.status().queuedEventCount, 0)
        XCTAssertEqual(try retryOutbox.acknowledge(reservationId: reservation.reservationId, eventIDs: eventIDs), .alreadyAcknowledged)
    }

    func testFailedReservationPersistenceRollsBackActiveBatch() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertTrue(outbox.record(try makeEvent()))

        try FileManager.default.removeItem(at: fileURL)
        try FileManager.default.removeItem(at: directoryURL)
        try Data("blocked-parent".utf8).write(to: directoryURL)

        XCTAssertThrowsError(try outbox.dequeueBatch())
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)

        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        XCTAssertNotNil(try outbox.dequeueBatch())
    }

    func testEventTimestampUsesStableISO8601WirePrecision() throws {
        let input = Date(timeIntervalSince1970: 1_900_000_000.625)
        let event = try makeEvent(occurredAt: input)

        XCTAssertEqual(event.occurredAt, Date(timeIntervalSince1970: 1_900_000_001))
        let encoded = try ImprovementEventOutbox.wireEncoder().encode(event)
        XCTAssertEqual(try ImprovementEventOutbox.wireDecoder().decode(ImprovementEventEnvelopeV1.self, from: encoded), event)
    }

    func testEncodedUploadUsesBackendCompatibleISO8601OccurredAtAndRoundTripsPersistedQueue() throws {
        let occurredAt = Date(timeIntervalSince1970: floor(Date().timeIntervalSince1970)).addingTimeInterval(-60)
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent(occurredAt: occurredAt)))
        let reservation = try XCTUnwrap(outbox.dequeueBatch())

        let batchData = try outbox.encodedBatch(for: reservation.reservationId)
        let batchObject = try XCTUnwrap(JSONSerialization.jsonObject(with: batchData) as? [String: Any])
        let events = try XCTUnwrap(batchObject["events"] as? [[String: Any]])
        let encodedTimestamp = try XCTUnwrap(events.first?["occurredAt"] as? String)

        XCTAssertFalse(events.first?["occurredAt"] is NSNumber)
        XCTAssertNotNil(ISO8601DateFormatter().date(from: encodedTimestamp))

        let decodedBatch = try ImprovementEventOutbox.wireDecoder().decode(ImprovementEventBatchV1.self, from: batchData)
        XCTAssertEqual(decodedBatch.events.first?.occurredAt, occurredAt)
        let reloaded = try makeOutbox()
        XCTAssertEqual(try reloaded.dequeueBatch()?.batch.events.first?.occurredAt, occurredAt)
    }

    func testInvalidAcknowledgementLeavesQueueUntouched() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))
        let reservation = try XCTUnwrap(outbox.dequeueBatch())

        XCTAssertThrowsError(try outbox.acknowledge(reservationId: UUID(), eventIDs: reservation.batch.events.map(\.eventId)))
        XCTAssertEqual(outbox.status().queuedEventCount, 1)
    }

    // MARK: - Capture identity (#162 F1)

    func testRecordStampsCurrentIdentityAndStampNeverAppearsInEncodedBatch() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        var currentIdentity: String? = "synthetic-identity-hash-a"
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { currentIdentity })
        let stamped = try makeEvent()
        XCTAssertTrue(outbox.record(stamped))
        currentIdentity = nil // no verifiable connection at record time
        let unstamped = try makeEvent()
        XCTAssertTrue(outbox.record(unstamped))

        XCTAssertEqual(
            outbox.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-a")),
            ImprovementOutboxUploadCounts(storageUnavailable: false, collectionEnabled: true, queued: 2, eligible: 1, heldOtherIdentity: 0, awaitingConfirmation: 1, awaitingNoIdentity: 1)
        )
        XCTAssertEqual(
            outbox.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-b")),
            ImprovementOutboxUploadCounts(storageUnavailable: false, collectionEnabled: true, queued: 2, eligible: 0, heldOtherIdentity: 1, awaitingConfirmation: 1, awaitingNoIdentity: 1)
        )
        XCTAssertNil(try outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity("synthetic-identity-hash-b")))

        let reservation = try XCTUnwrap(outbox.dequeueBatch(limit: 100, eligibility: .captureIdentity("synthetic-identity-hash-a")))
        XCTAssertEqual(reservation.batch.events.map(\.eventId), [stamped.eventId])
        let encoded = try outbox.encodedBatch(for: reservation.reservationId)
        XCTAssertFalse(String(decoding: encoded, as: UTF8.self).contains("synthetic-identity-hash"), "the stamp is never uploaded")
        let batchObject = try XCTUnwrap(JSONSerialization.jsonObject(with: encoded) as? [String: Any])
        XCTAssertEqual(Set(batchObject.keys), ["schemaVersion", "events"])
        let eventObject = try XCTUnwrap((batchObject["events"] as? [[String: Any]])?.first)
        XCTAssertEqual(Set(eventObject.keys), Set(try eventJSONObject(stamped).keys), "the wire envelope is unchanged")

        // Stored only in the local side map, and it survives a relaunch.
        let onDisk = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        let groups = try XCTUnwrap(onDisk["captureIdentityGroups"] as? [[String: Any]])
        XCTAssertEqual(groups.count, 1)
        XCTAssertEqual(groups.first?["identity"] as? String, "synthetic-identity-hash-a")
        XCTAssertEqual(groups.first?["eventIDs"] as? [String], [stamped.eventId.uuidString])
        let reopened = try makeOutbox()
        XCTAssertEqual(reopened.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-a")).eligible, 1)
        XCTAssertEqual(reopened.uploadCounts(eligibility: .captureIdentity("synthetic-identity-hash-a")).awaitingConfirmation, 1)

        // Acknowledged events leave the side map too; an all-unstamped queue is written without the key.
        XCTAssertEqual(try reopened.acknowledge(reservationId: reservation.reservationId, eventIDs: [stamped.eventId]), .acknowledged)
        let afterAck = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        XCTAssertNil(afterAck["captureIdentityGroups"])
        XCTAssertEqual(reopened.status().queuedEventCount, 1)
    }

    func testStampingAndConfirmNeverTriggerByteBoundDropsOrDeleteEvents() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let events = try (0..<40).map { _ in try makeEvent() }
        try writeState(events: events, to: fileURL)
        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults, captureIdentity: { "synthetic-identity-hash-a" })
        let before = outbox.status()
        XCTAssertEqual(before.awaitingConfirmationEventCount, 40)

        XCTAssertEqual(try outbox.confirmUnstampedEvents(expectedCount: 40, as: "synthetic-identity-hash-a"), 40)

        let after = outbox.status()
        // Round 3 P3 (expectation changed): "Queue storage" now measures the full file, side map included.
        XCTAssertGreaterThan(after.queuedByteCount, before.queuedByteCount, "the side map counts towards the byte bound")
        XCTAssertEqual(after.queuedByteCount, try Data(contentsOf: fileURL).count)
        XCTAssertEqual(after.queuedEventCount, 40)
        XCTAssertEqual(after.droppedEventCount, 0)
        XCTAssertEqual(after.eligibleEventCount, 40)
        XCTAssertEqual(after.awaitingConfirmationEventCount, 0)
        XCTAssertGreaterThan(try Data(contentsOf: fileURL).count, before.queuedByteCount)
        // Confirming again with nothing left is a no-op; a wrong count is refused.
        XCTAssertEqual(try outbox.confirmUnstampedEvents(expectedCount: 0, as: "synthetic-identity-hash-a"), 0)
        XCTAssertThrowsError(try outbox.confirmUnstampedEvents(expectedCount: 1, as: "synthetic-identity-hash-a")) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .unstampedConfirmationStale(currentCount: 0))
        }

        // Opt-out still removes everything (with confirmation), including stamps.
        try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 40)
        let purged = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fileURL)) as? [String: Any])
        XCTAssertNil(purged["captureIdentityGroups"])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
    }

    // MARK: - Lazy retry (#162 F4)

    func testLazyRetryRecoversOriginalEventsAndNeverRewritesUnreadableFile() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let events = [try makeEvent(), try makeEvent(), try makeEvent()]
        try writeState(events: events, to: fileURL)
        let originalBytes = try Data(contentsOf: fileURL)
        var readable = false
        var readAttempts = 0
        // Near the events' occurredAt so the dequeue below is inside the server window.
        var clock = Date()

        let outbox = ImprovementEventOutbox(
            retryingFileURL: fileURL,
            defaults: defaults,
            readData: { url in
                readAttempts += 1
                guard readable else { throw CocoaError(.fileReadNoPermission) } // locked before first unlock
                return try Data(contentsOf: url)
            },
            captureIdentity: { "synthetic-identity-hash-a" },
            retryInterval: 3,
            now: { clock }
        )

        XCTAssertEqual(readAttempts, 1)
        let unavailable = outbox.status()
        XCTAssertTrue(unavailable.storageUnavailable)
        XCTAssertFalse(unavailable.collectionEnabled)
        XCTAssertEqual(outbox.collectionState(), .storageUnavailable)
        XCTAssertTrue(outbox.uploadCounts(eligibility: .unrestricted).storageUnavailable)
        XCTAssertFalse(outbox.record(try makeEvent()))
        XCTAssertNil(try outbox.dequeueBatch())
        XCTAssertThrowsError(try outbox.setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount: 0)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
        }
        XCTAssertThrowsError(try outbox.setCollectionEnabled(true)) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
        }
        XCTAssertThrowsError(try outbox.confirmUnstampedEvents(expectedCount: 0, as: "synthetic-identity-hash-a")) { error in
            XCTAssertEqual(error as? ImprovementOutboxError, .storageUnavailable)
        }
        XCTAssertNil(defaults.object(forKey: "improvement.collection-enabled.v1"), "opt-out never flips the flag while unreadable")
        XCTAssertEqual(readAttempts, 1, "no retry before the retry interval elapses")

        // Interval elapsed but still locked: one more attempt, still nothing written.
        clock = clock.addingTimeInterval(3)
        XCTAssertTrue(outbox.status().storageUnavailable)
        XCTAssertEqual(readAttempts, 2)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "the unreadable file is never rewritten")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directoryURL.path), ["events.json"])

        // Unlocked: the next call after the interval loads the original events.
        readable = true
        clock = clock.addingTimeInterval(1)
        XCTAssertTrue(outbox.status().storageUnavailable, "still within the interval")
        clock = clock.addingTimeInterval(2)
        let recovered = outbox.status()
        XCTAssertFalse(recovered.storageUnavailable)
        XCTAssertTrue(recovered.collectionEnabled)
        XCTAssertEqual(recovered.queuedEventCount, 3)
        XCTAssertEqual(recovered.recoveredCorruptionCount, 0)
        XCTAssertEqual(recovered.awaitingConfirmationEventCount, 3, "legacy events await confirmation")
        XCTAssertEqual(outbox.collectionState(), .on)
        XCTAssertEqual(try Data(contentsOf: fileURL), originalBytes, "loading alone does not rewrite the file")
        XCTAssertEqual(try outbox.dequeueBatch()?.batch.events.map(\.eventId), events.map(\.eventId))
        XCTAssertTrue(outbox.record(try makeEvent()))
        XCTAssertEqual(try makeOutbox().status().queuedEventCount, 4)
        XCTAssertEqual(readAttempts, 3, "no further reads once available")
    }

    /// A separate defaults domain (one simulated device), removed at teardown. The cumulative recovery counter lives
    /// in defaults, so per-sample loops that model independent devices need their own domain.
    private func makeIsolatedDefaults() -> UserDefaults {
        let suiteName = "ImprovementEventOutboxTests.isolated.\(UUID().uuidString)"
        let isolated = UserDefaults(suiteName: suiteName)!
        addTeardownBlock { isolated.removePersistentDomain(forName: suiteName) }
        return isolated
    }

    private func makeOutbox() throws -> ImprovementEventOutbox {
        try ImprovementEventOutbox(fileURL: directoryURL.appendingPathComponent("events.json"), defaults: defaults)
    }

    private func makeEvent(
        occurredAt: Date = Date(),
        stage: ImprovementStageV1 = .parse,
        eventType: ImprovementEventTypeV1 = .parserMissedField
    ) throws -> ImprovementEventEnvelopeV1 {
        try ImprovementEventEnvelopeV1(
            occurredAt: occurredAt,
            appSurface: .iphone,
            workflow: .caseImport,
            stage: stage,
            eventType: eventType,
            appVersion: try ImprovementVersionToken("test-1"),
            buildVersion: try ImprovementVersionToken("1"),
            configurationVersion: try ImprovementVersionToken("local-foundation-v1"),
            outcomeCode: .partial,
            count: 1,
            parserVersion: try ImprovementVersionToken("parser-v1")
        )
    }

    private func eventJSONObject(_ event: ImprovementEventEnvelopeV1) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: ImprovementEventOutbox.wireEncoder().encode(event)) as? [String: Any])
    }

    private func writeState(
        events: [ImprovementEventEnvelopeV1],
        activeReservation: ImprovementEventBatchReservationV1? = nil,
        to fileURL: URL
    ) throws {
        struct State: Codable {
            let events: [ImprovementEventEnvelopeV1]
            let activeReservation: ImprovementEventBatchReservationV1?
            let acknowledgedReservationIDs: [UUID]
            let droppedEventCount: Int
            let recoveredCorruptionCount: Int
        }
        let data = try ImprovementEventOutbox.wireEncoder().encode(State(
            events: events,
            activeReservation: activeReservation,
            acknowledgedReservationIDs: [],
            droppedEventCount: 0,
            recoveredCorruptionCount: 0
        ))
        try data.write(to: fileURL)
    }
}
