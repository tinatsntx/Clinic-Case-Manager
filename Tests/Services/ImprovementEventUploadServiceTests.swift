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
        try outbox.setCollectionEnabled(false)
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

    func testUploadPreflightIgnoresAdditiveUnknownTopLevelConfigKey() async throws {
        let configWithExtraKey = Self.configJSON.replacingOccurrences(
            of: #""workflowPresentation":"standard"}"#,
            with: #""workflowPresentation":"standard","futureField":{"added":true}}"#
        )
        XCTAssertNotEqual(configWithExtraKey, Self.configJSON)

        // Validator level: the lenient decode used by the pre-check accepts the body; the strict
        // config-apply check does not.
        XCTAssertEqual(
            try ImprovementConfigurationValidator.decodeRemote(
                Data(configWithExtraKey.utf8),
                enforcingExactTopLevelKeys: false
            ).get().configVersion.rawValue,
            "builtin.v1"
        )
        XCTAssertEqual(ImprovementConfigurationValidator.topLevelKeyRejection(in: Data(configWithExtraKey.utf8)), .unexpectedKeySet)

        // Service level, through the real client's raw-body path (no URLSession).
        let outbox = try makeOutbox(fileName: "extra-key.json")
        XCTAssertTrue(outbox.record(try makeEvent()))
        let httpClient = QueueImprovementHTTPClient(responses: [
            (200, configWithExtraKey),
            (202, #"{"schemaVersion":"ccm.improvementEventBatch.v1","accepted":1,"duplicates":0,"expiredPruned":0}"#)
        ])
        let service = ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: { true },
            makeRemoteClient: { try WebCDLSyncClient(httpClient: httpClient, authTokenProvider: { "entra-token" }) }
        )

        let outcome = await service.uploadNow()

        XCTAssertEqual(outcome, .uploaded(accepted: 1, duplicates: 0))
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, [
            "/v1/improvement/config",
            "/v1/improvement/events/batch"
        ])
        XCTAssertEqual(outbox.status().queuedEventCount, 0)
        XCTAssertEqual(outbox.status().activeBatchEventCount, 0)
    }

    func testUploadPreflightStillRejectsInvalidConfigBodies() async throws {
        let invalidBodies = [
            Self.configJSON.replacingOccurrences(of: #""layoutDensity":"comfortable""#, with: #""layoutDensity":"dense""#),
            Self.configJSON.replacingOccurrences(of: #""schemaVersion":"1.0.0""#, with: #""schemaVersion":"2.0.0""#),
            Self.configJSON.replacingOccurrences(of: #""activeReleaseId":null"#, with: #""activeReleaseId":42"#),
            Self.configJSON + String(repeating: " ", count: ImprovementConfigurationValidator.maximumResponseBytes)
        ]
        for (index, body) in invalidBodies.enumerated() {
            XCTAssertNotEqual(body, Self.configJSON)
            let outbox = try makeOutbox(fileName: "invalid-config-\(index).json")
            XCTAssertTrue(outbox.record(try makeEvent()))
            let httpClient = QueueImprovementHTTPClient(responses: [(200, body)])
            let service = ImprovementEventUploadService(
                outbox: outbox,
                hasSavedOIDCConfiguration: { true },
                makeRemoteClient: { try WebCDLSyncClient(httpClient: httpClient, authTokenProvider: { "entra-token" }) }
            )

            let outcome = await service.uploadNow()

            XCTAssertEqual(outcome, .retainedForRetry, "\(index)")
            XCTAssertEqual(httpClient.requests.count, 1, "\(index)")
            XCTAssertEqual(outbox.status().queuedEventCount, 1, "\(index)")
            XCTAssertEqual(outbox.status().activeBatchEventCount, 0, "\(index)")
        }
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

    private static let configJSON = #"{"schemaVersion":"1.0.0","configVersion":"builtin.v1","source":"builtin","activeReleaseId":null,"rollbackAvailable":false,"layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}"#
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
