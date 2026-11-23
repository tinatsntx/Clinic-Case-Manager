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

    func testUnsentEventOlderThanRetentionSurvivesInitRecordAndDequeue() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        let oldEvent = try makeEvent(occurredAt: Date().addingTimeInterval(-120 * 24 * 60 * 60))
        let freshEvent = try makeEvent()
        try writeState(events: [oldEvent, freshEvent], to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
        let newEvent = try makeEvent()
        XCTAssertTrue(outbox.record(newEvent))
        XCTAssertEqual(outbox.status().queuedEventCount, 3)
        XCTAssertEqual(
            try outbox.dequeueBatch()?.batch.events.map(\.eventId),
            [oldEvent.eventId, freshEvent.eventId, newEvent.eventId]
        )

        let reloaded = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)
        XCTAssertEqual(reloaded.status().queuedEventCount, 3)
    }

    func testRetentionBoundaryMatchesBackendWindow() {
        let now = Date(timeIntervalSince1970: 2_000_000_000)
        let cutoff = now.addingTimeInterval(-ImprovementEventOutbox.retention)

        XCTAssertTrue(ImprovementEventOutbox.isExpired(cutoff, now: now))
        XCTAssertFalse(ImprovementEventOutbox.isExpired(cutoff.addingTimeInterval(1), now: now))
    }

    func testCorruptFileIsDeletedAndReplacedWithEmptyProtectedState() throws {
        let fileURL = directoryURL.appendingPathComponent("events.json")
        try Data("not-json".utf8).write(to: fileURL)

        let outbox = try ImprovementEventOutbox(fileURL: fileURL, defaults: defaults)

        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 1)
        XCTAssertTrue(FileManager.default.fileExists(atPath: fileURL.path))
        let names = try FileManager.default.contentsOfDirectory(atPath: directoryURL.path)
        XCTAssertFalse(names.contains(where: { $0.contains("corrupt") }))
    }

    func testOptOutClearsUnsentEventsAndStopsRecording() throws {
        let outbox = try makeOutbox()
        XCTAssertTrue(outbox.record(try makeEvent()))

        try outbox.setCollectionEnabled(false)

        XCTAssertFalse(outbox.status().collectionEnabled)
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
        XCTAssertFalse(outbox.record(try makeEvent()))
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

    private func writeState(events: [ImprovementEventEnvelopeV1], to fileURL: URL) throws {
        struct State: Codable {
            let events: [ImprovementEventEnvelopeV1]
            let activeReservation: ImprovementEventBatchReservationV1?
            let acknowledgedReservationIDs: [UUID]
            let droppedEventCount: Int
            let recoveredCorruptionCount: Int
        }
        let data = try ImprovementEventOutbox.wireEncoder().encode(State(
            events: events,
            activeReservation: nil,
            acknowledgedReservationIDs: [],
            droppedEventCount: 0,
            recoveredCorruptionCount: 0
        ))
        try data.write(to: fileURL)
    }
}
