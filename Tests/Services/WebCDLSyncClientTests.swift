import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncClientTests: XCTestCase {
    func testSupportReferenceValidatesBackendUUIDPattern() {
        for requestId in [
            "ABCDEF12-0000-8000-B000-000000000001",
            "00000000-0000-0000-0000-000000000000",
            "ffffffff-ffff-ffff-ffff-ffffffffffff"
        ] {
            XCTAssertNotNil(WebCDLSyncSupportReference(requestId: requestId, failureCode: nil))
        }
        for requestId in [
            "abcdef12-0000-9000-b000-000000000001",
            "abcdef12-0000-4000-7000-000000000001",
            "abcdef12-0000-4000-b000-000000000001\n",
            "fictional patient text"
        ] {
            XCTAssertNil(WebCDLSyncSupportReference(requestId: requestId, failureCode: "cdl_sync_pull_failed"))
        }
    }

    func testPullFailureUsesHeaderAndOnlyDisplaysBoundedSupportText() async throws {
        let requestId = "abcdef12-0000-4000-b000-000000000001"
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (500, #"{"error":"fictional patient text","requestId":"ffffffff-ffff-ffff-ffff-ffffffffffff","failureCode":"cdl_sync_pull_failed"}"#),
            (500, #"{"error":"unexpected_error","failureCode":"fictional patient text"}"#),
            (503, #"{"failureCode":"cdl_sync_pull_failed"}"#)
        ])
        http.headers = ["x-request-id": requestId]
        var reference: WebCDLSyncSupportReference?
        let client = try WebCDLSyncClient(
            httpClient: http,
            recordFailure: { reference = $0 },
            authTokenProvider: { "synthetic-token" }
        )
        let request = WebCDLSyncPullRequest(clientId: "synthetic-phone", sinceCursor: nil, limit: nil)

        let expectedCodes: [String?] = ["cdl_sync_pull_failed", nil, nil]
        for expectedCode in expectedCodes {
            do {
                _ = try await client.pull(request)
                XCTFail("Expected pull failure")
            } catch {
                XCTAssertEqual(error as? WebCDLSyncError, .serverUnavailable)
            }
            XCTAssertEqual(reference?.label, "Support reference: abcdef12")
            XCTAssertEqual(reference?.failureCode, expectedCode)
            XCTAssertEqual(reference?.copyText, expectedCode.map { "\(requestId)\n\($0)" } ?? requestId)
        }
    }

    func testOfflineFailureClearsPreviousSupportReferenceFromStatus() async throws {
        let key = "WebCDLSyncClientTests.\(UUID())"
        let store = WebCDLSyncStateStore(key: key)
        defer { store.clear() }
        let http = FakeWebCDLSyncHTTPClient(statusCode: 500, body: #"{"failureCode":"cdl_sync_pull_failed"}"#)
        http.headers = ["X-Request-Id": "abcdef12-0000-4000-b000-000000000001"]
        let client = try WebCDLSyncClient(
            httpClient: http,
            recordFailure: { store.recordSupportReference($0) },
            authTokenProvider: { "synthetic-token" }
        )
        let request = WebCDLSyncPullRequest(clientId: "synthetic-phone", sinceCursor: nil, limit: nil)

        do {
            _ = try await client.pull(request)
            XCTFail("Expected server failure")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .serverUnavailable)
        }
        XCTAssertEqual(store.supportReference()?.failureCode, "cdl_sync_pull_failed")
        XCTAssertEqual(store.load(), .empty)

        http.transportError = URLError(.notConnectedToInternet)
        do {
            _ = try await client.pull(request)
            XCTFail("Expected offline failure")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .networkUnavailable)
        }
        XCTAssertNil(store.supportReference())
    }

    func testLegacyRequestReferenceWithoutSyncOutcomeIsHidden() throws {
        let suiteName = "WebCDLSyncClientTests.\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        defaults.set(
            ["requestId": "abcdef12-0000-4000-b000-000000000001"],
            forKey: "state.lastFailureSupportReference"
        )

        XCTAssertNil(WebCDLSyncStateStore(defaults: defaults, key: "state").supportReference())
    }

    func testRejectsInvalidBackendURLs() throws {
        XCTAssertThrowsError(try WebCDLSyncClient(
            baseURLString: "http://api.cliniccasemanager.app",
            authTokenProvider: { "synthetic-token" }
        )) { error in
            XCTAssertEqual(error as? WebCDLSyncError, .invalidBackendURL)
        }

        XCTAssertThrowsError(try WebCDLSyncClient(
            baseURLString: "https://sync.example.com",
            authTokenProvider: { "synthetic-token" }
        )) { error in
            XCTAssertEqual(error as? WebCDLSyncError, .invalidBackendURL)
        }
    }

    func testAllowsExplicitHTTPSTestHostButStillRejectsLocalTargets() throws {
        XCTAssertNoThrow(try WebCDLSyncClient(
            baseURLString: "https://sync.example.com",
            allowTestHosts: true,
            authTokenProvider: { "synthetic-token" }
        ))

        XCTAssertThrowsError(try WebCDLSyncClient(
            baseURLString: "https://localhost",
            allowTestHosts: true,
            authTokenProvider: { "synthetic-token" }
        )) { error in
            XCTAssertEqual(error as? WebCDLSyncError, .invalidBackendURL)
        }
    }

    func testLoopbackHTTPIsRejectedOnHTTPSOnlyPathEvenWithTestHosts() {
        for address in ["http://localhost:8788", "http://127.0.0.1:49152", "http://[::1]"] {
            XCTAssertThrowsError(try WebCDLSyncClient.validatedBaseURL(
                address, allowTestHosts: true, allowSimulatorLoopbackHTTP: false
            )) { error in
                XCTAssertEqual(error as? WebCDLSyncError, .invalidBackendURL)
            }
        }
    }

    func testOnlyDebugSimulatorAcceptsExactLoopbackHTTP() throws {
        for address in ["http://localhost:8788", "http://127.0.0.1:49152", "http://[::1]"] {
            #if DEBUG && targetEnvironment(simulator)
            XCTAssertEqual(try WebCDLSyncClient.validatedBaseURL(address).absoluteString, address)
            #else
            XCTAssertThrowsError(try WebCDLSyncClient.validatedBaseURL(address))
            #endif
        }

        for address in [
            "http://127.0.0.2", "http://127.1", "http://phone.localhost", "http://192.168.1.1",
            "http://localhost.example.com", "http://user@localhost", "https://localhost"
        ] {
            XCTAssertThrowsError(try WebCDLSyncClient.validatedBaseURL(address, allowTestHosts: true))
        }
    }

    #if DEBUG && targetEnvironment(simulator)
    func testSimulatorDevIdentityBuildsHeadersForLoopback() async throws {
        for suffix in ["alice", "bob"] {
            let actorID = "synthetic-ip08-\(suffix)"
            let client = try WebCDLSyncClient(
                baseURLString: "http://localhost:8788",
                authTokenProvider: { "simulator-dev:\(actorID)" }
            )
            let request = try await client.buildMeURLRequest()

            XCTAssertEqual(request.url?.absoluteString, "http://localhost:8788/v1/me")
            XCTAssertEqual(request.value(forHTTPHeaderField: "X-Dev-User"), actorID)
            XCTAssertEqual(request.value(forHTTPHeaderField: "X-Dev-Role"), "admin")
            XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
        }
    }

    func testSimulatorDevIdentityCannotBeSentToHTTPSBackend() async throws {
        let client = try WebCDLSyncClient(authTokenProvider: { "simulator-dev:synthetic-ip08-alice" })
        do {
            _ = try await client.buildMeURLRequest()
            XCTFail("Expected simulator dev identity to be rejected for the clinic backend")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .unauthorized)
        }
    }
    #endif

    func testBuildsPullRequestWithTrimmedBaseURLAndAuthorizationHeader() async throws {
        let client = try WebCDLSyncClient(
            baseURLString: "https://api.cliniccasemanager.app/base/",
            authTokenProvider: { "  synthetic-token  " }
        )

        let request = try await client.buildPullURLRequest(WebCDLSyncPullRequest(
            clientId: "iphone-local-client-id",
            sinceCursor: "opaque-cursor",
            limit: 50
        ))

        XCTAssertEqual(request.url?.absoluteString, "https://api.cliniccasemanager.app/base/v1/sync/cdl-cases/pull")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer synthetic-token")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        let body = String(data: try XCTUnwrap(request.httpBody), encoding: .utf8) ?? ""
        XCTAssertTrue(body.contains("\"clientId\":\"iphone-local-client-id\""))
        XCTAssertTrue(body.contains("\"sinceCursor\":\"opaque-cursor\""))
        XCTAssertTrue(body.contains("\"limit\":50"))
    }

    func testBuildsMeRequestWithAuthorizationHeader() async throws {
        let client = try WebCDLSyncClient(
            baseURLString: "https://api.cliniccasemanager.app/base/",
            authTokenProvider: { "  entra-access-token  " }
        )

        let request = try await client.buildMeURLRequest()

        XCTAssertEqual(request.url?.absoluteString, "https://api.cliniccasemanager.app/base/v1/me")
        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer entra-access-token")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Accept"), "application/json")
        XCTAssertNil(request.httpBody)
    }

    func testActiveCaseLookupRequiresExplicitCaseNotFoundBeforeConfirmingAbsence() async throws {
        let stableId = UUID()
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, "{}"),
            (404, #"{"error":"not_found","reason":"case_not_found"}"#),
            (404, #"{"error":"not_found"}"#)
        ])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        let active = try await client.activeCaseExists(stableId)
        let absent = try await client.activeCaseExists(stableId)

        XCTAssertTrue(active)
        XCTAssertFalse(absent)
        XCTAssertEqual(http.requests.first?.httpMethod, "GET")
        XCTAssertEqual(http.requests.first?.url?.path, "/v1/cdl-cases/\(stableId.uuidString.lowercased())")
        do {
            _ = try await client.activeCaseExists(stableId)
            XCTFail("Expected an unrecognized 404 to leave case existence unverified")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .syncDisabled)
        }
    }

    func testMissingTokenStopsBeforeNetwork() async throws {
        let httpClient = FakeWebCDLSyncHTTPClient(statusCode: 200, body: Self.pullJSON())
        let client = try WebCDLSyncClient(
            httpClient: httpClient,
            authTokenProvider: { nil }
        )

        do {
            _ = try await client.pull(WebCDLSyncPullRequest(clientId: "iphone-local-client-id", sinceCursor: nil, limit: nil))
            XCTFail("Expected missing token to throw")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .missingAuthToken)
        }
        XCTAssertTrue(httpClient.requests.isEmpty)
    }

    func testURLSessionClientRejectsRedirects() throws {
        let delegate = URLSessionWebCDLSyncHTTPClient.RedirectBlockerDelegate()
        let session = URLSession(configuration: .ephemeral)
        let task = session.dataTask(with: URL(string: "https://api.cliniccasemanager.app/v1/sync/cdl-cases/pull")!)
        let response = HTTPURLResponse(
            url: URL(string: "https://api.cliniccasemanager.app/v1/sync/cdl-cases/pull")!,
            statusCode: 307,
            httpVersion: nil,
            headerFields: ["Location": "https://api.cliniccasemanager.app/next"]
        )!
        let request = URLRequest(url: URL(string: "https://api.cliniccasemanager.app/next")!)
        let expectation = expectation(description: "redirect completion")

        delegate.urlSession(
            session,
            task: task,
            willPerformHTTPRedirection: response,
            newRequest: request
        ) { redirectedRequest in
            XCTAssertNil(redirectedRequest)
            expectation.fulfill()
        }

        wait(for: [expectation], timeout: 1)
    }

    func testParsesBackendVerifiedIdentity() async throws {
        let httpClient = FakeWebCDLSyncHTTPClient(statusCode: 200, body: Self.meJSON())
        let client = try WebCDLSyncClient(
            httpClient: httpClient,
            authTokenProvider: { "entra-access-token" }
        )

        let actor = try await client.me()

        XCTAssertEqual(actor.id, "entra-subject")
        XCTAssertEqual(actor.role, "admin")
        XCTAssertEqual(actor.email, "admin@example.invalid")
        XCTAssertEqual(actor.authMode, "oidc")
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, ["/v1/me"])
    }

    @MainActor
    func testConflictPushRechecksPermissionAfterTokenAcquisition() async throws {
        let http = FakeWebCDLSyncHTTPClient(statusCode: 200, body: "{}")
        let permission = ConflictPushTestPermission()
        let client: WebCDLSyncClienting = try WebCDLSyncClient(
            httpClient: http,
            authTokenProvider: {
                await permission.revoke()
                return "fictional-token"
            }
        )
        let request = WebCDLSyncPushRequest(clientId: "synthetic-phone", baseCursor: nil, changes: [])
        do {
            _ = try await client.pushConflictResolution(request, authorize: { permission.isAllowed })
            XCTFail("The request should stop when permission changes during token acquisition")
        } catch is WebCDLSyncConflictAuthorizationError {
            XCTAssertFalse(permission.isAllowed)
            XCTAssertTrue(http.requests.isEmpty)
        }
    }

    func testParsesPullAndPushResponses() async throws {
        let httpClient = FakeWebCDLSyncHTTPClient(
            responses: [
                (200, Self.pullJSON()),
                (200, Self.pushJSON())
            ]
        )
        let client = try WebCDLSyncClient(
            httpClient: httpClient,
            authTokenProvider: { "synthetic-token" }
        )

        let pull = try await client.pull(WebCDLSyncPullRequest(clientId: "iphone-local-client-id", sinceCursor: nil, limit: nil))
        let push = try await client.push(WebCDLSyncPushRequest(clientId: "iphone-local-client-id", baseCursor: pull.nextCursor, changes: []))

        XCTAssertEqual(pull.cases.count, 1)
        XCTAssertNil(pull.cases.first?.sync.baseSyncVersion)
        XCTAssertEqual(pull.tombstones.count, 1)
        XCTAssertEqual(pull.nextCursor, "next-cursor")
        XCTAssertEqual(push.accepted.first?.status, "updated")
        XCTAssertEqual(push.conflicts.first?.reason, "backend_newer")
        XCTAssertEqual(push.rejected.first?.error, "invalid_change")
        XCTAssertEqual(httpClient.requests.map { $0.url?.path }, [
            "/v1/sync/cdl-cases/pull",
            "/v1/sync/cdl-cases/push"
        ])
    }

    func testMapsHTTPStatusCodesToSafeErrors() async throws {
        let cases: [(Int, WebCDLSyncError)] = [
            (401, .unauthorized),
            (403, .insufficientRole),
            (404, .syncDisabled),
            (409, .conflict),
            (413, .payloadTooLarge),
            (429, .rateLimited),
            (500, .serverUnavailable)
        ]

        for (statusCode, expectedError) in cases {
            let client = try WebCDLSyncClient(
                httpClient: FakeWebCDLSyncHTTPClient(statusCode: statusCode, body: #"{"error":"Bearer eyJpayload SYNTHETIC, S0001"}"#),
                authTokenProvider: { "secret-token-value" }
            )

            do {
                _ = try await client.pull(WebCDLSyncPullRequest(clientId: "iphone-local-client-id", sinceCursor: nil, limit: nil))
                XCTFail("Expected HTTP \(statusCode) to throw")
            } catch let error as WebCDLSyncError {
                XCTAssertEqual(error, expectedError)
                XCTAssertFalse(error.userMessage.contains("secret-token-value"))
                XCTAssertFalse(error.userMessage.contains("SYNTHETIC, S0001"))
                XCTAssertFalse(error.userMessage.contains("eyJ"))
            }
        }
    }

    func testCaseSyncMapsCursorResetStatusAndCodesOnBothEndpoints() async throws {
        let cases: [(Int, String, WebCDLSyncError)] = [
            (410, "synthetic non-JSON response", .cursorReset),
            (400, #"{"error":"invalid_cursor"}"#, .cursorReset),
            (400, #"{"error":"unknown_cursor"}"#, .cursorReset),
            (400, #"{"error":"cursor_reset"}"#, .cursorReset),
            (400, #"{"error":"validation_failed"}"#, .invalidResponse),
            (400, "synthetic non-JSON response", .invalidResponse),
            (409, #"{"error":"cursor_reset"}"#, .conflict)
        ]
        for (status, body, expected) in cases {
            let http = FakeWebCDLSyncHTTPClient(responses: [(status, body), (status, body)])
            http.headers = ["X-Request-Id": "abcdef12-0000-4000-b000-000000000001"]
            var references: [WebCDLSyncSupportReference] = []
            let client = try WebCDLSyncClient(
                httpClient: http,
                recordFailure: { if let reference = $0 { references.append(reference) } },
                authTokenProvider: { "synthetic-token" }
            )
            do {
                _ = try await client.pull(WebCDLSyncPullRequest(clientId: "synthetic", sinceCursor: nil, limit: nil))
                XCTFail("Expected pull to fail")
            } catch let error as WebCDLSyncError {
                XCTAssertEqual(error, expected)
                XCTAssertFalse(error.userMessage.contains(body))
            }
            do {
                _ = try await client.push(WebCDLSyncPushRequest(clientId: "synthetic", baseCursor: nil, changes: []))
                XCTFail("Expected push to fail")
            } catch let error as WebCDLSyncError {
                XCTAssertEqual(error, expected)
                XCTAssertFalse(error.userMessage.contains(body))
            }
            XCTAssertEqual(references.count, expected == .cursorReset ? 0 : 2)
        }
    }

    func testBestEffortResolutionRequestFailureDoesNotRecordSupportReference() async throws {
        let http = FakeWebCDLSyncHTTPClient(statusCode: 500, body: "{}")
        http.headers = ["X-Request-Id": "abcdef12-0000-4000-b000-000000000001"]
        let client = try WebCDLSyncClient(
            httpClient: http,
            recordFailure: { _ in XCTFail("Best-effort requests must not record support references.") },
            authTokenProvider: { "synthetic-token" }
        )

        do {
            _ = try await client.fetchPendingReviewResolutionRequests()
            XCTFail("Expected the request to fail.")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .serverUnavailable)
        }
    }

    func testEpochDecodingAndOptionalPushEncoding() async throws {
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, #"{"serverTime":"2026-01-01T00:00:00Z","hasMore":false,"cases":[],"tombstones":[],"feedEpoch":"one"}"#),
            (200, #"{"serverTime":"2026-01-01T00:00:00Z","accepted":[],"conflicts":[],"rejected":[],"feedEpoch":"two"}"#),
            (200, #"{"serverTime":"2026-01-01T00:00:00Z","accepted":[],"conflicts":[],"rejected":[]}"#)
        ])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        let pull = try await client.pull(WebCDLSyncPullRequest(clientId: "synthetic", sinceCursor: nil, limit: nil))
        let withEpoch = try await client.push(WebCDLSyncPushRequest(
            clientId: "synthetic", baseCursor: nil, changes: [], baseFeedEpoch: pull.feedEpoch
        ))
        let legacy = try await client.push(WebCDLSyncPushRequest(clientId: "synthetic", baseCursor: nil, changes: []))
        XCTAssertEqual(pull.feedEpoch, "one")
        XCTAssertEqual(withEpoch.feedEpoch, "two")
        XCTAssertNil(legacy.feedEpoch)
        let firstBody = try XCTUnwrap(http.requests[1].httpBody)
        let secondBody = try XCTUnwrap(http.requests[2].httpBody)
        XCTAssertEqual((try JSONSerialization.jsonObject(with: firstBody) as? [String: Any])?["baseFeedEpoch"] as? String, "one")
        XCTAssertNil((try JSONSerialization.jsonObject(with: secondBody) as? [String: Any])?["baseFeedEpoch"])
    }

    func testIdentifiesOnlyLegacyDashboardContractValidationForSafeV1Fallback() async throws {
        let legacyBackendClient = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(statusCode: 400, body: #"{"error":"validation_failed"}"#),
            authTokenProvider: { "synthetic-token" }
        )

        do {
            _ = try await legacyBackendClient.putDashboardSnapshot(Self.dashboardSnapshotRequest())
            XCTFail("Expected the old backend contract rejection to be identified.")
        } catch let error as WebCDLDashboardSnapshotUploadError {
            XCTAssertEqual(error, .unsupportedContract)
        }

        let unrelatedBadRequestClient = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(statusCode: 400, body: #"{"error":"other_bad_request"}"#),
            authTokenProvider: { "synthetic-token" }
        )
        do {
            _ = try await unrelatedBadRequestClient.putDashboardSnapshot(Self.dashboardSnapshotRequest())
            XCTFail("Expected an unrelated bad request to surface.")
        } catch let error as WebCDLSyncError {
            XCTAssertEqual(error, .invalidResponse)
        }
    }

    private static func dashboardSnapshotRequest() -> WebCDLDashboardSnapshotRequest {
        WebCDLDashboardSnapshotRequest(
            capturedAt: Date(timeIntervalSince1970: 1_780_000_000),
            deviceId: "iphone-synthetic",
            counts: WebCDLDashboardSnapshotCounts(
                patients: 0,
                openTasks: 0,
                dueTodayTasks: 0,
                casesOpen: 0,
                overdueCases: 0,
                reviewQueue: 0,
                inHouseLab: 0,
                overdueLab: 0,
                reports: 0,
                equipmentDue: 0,
                equipmentDueSoon: 0,
                assetDataMissing: 0
            ),
            overdue: WebCDLDashboardSnapshotOverdue(
                policyVersion: WebCDLDashboardSnapshotOverdue.currentPolicyVersion,
                timeZone: "America/Chicago",
                caseStableIds: []
            )
        )
    }

    private static func meJSON() -> String {
        """
        {
          "id": "entra-subject",
          "role": "admin",
          "email": "admin@example.invalid",
          "authMode": "oidc"
        }
        """
    }

    private static func pullJSON() -> String {
        """
        {
          "serverTime": "2026-05-29T12:00:00.000Z",
          "nextCursor": "next-cursor",
          "hasMore": false,
          "cases": [
            \(caseEnvelopeJSON(stableId: "00000000-0000-0000-0000-000000000001", baseSyncVersionJSON: "null"))
          ],
          "tombstones": [
            {
              "stableId": "00000000-0000-0000-0000-000000000002",
              "syncVersion": 2,
              "updatedAt": "2026-05-29T11:00:00.000Z",
              "deletedAt": "2026-05-29T11:00:00.000Z"
            }
          ]
        }
        """
    }

    private static func pushJSON() -> String {
        """
        {
          "serverTime": "2026-05-29T12:01:00.000Z",
          "accepted": [
            {
              "stableId": "00000000-0000-0000-0000-000000000001",
              "operation": "upsert",
              "status": "updated",
              "syncVersion": 2,
              "case": \(caseEnvelopeJSON(stableId: "00000000-0000-0000-0000-000000000001", syncVersion: 2))
            }
          ],
          "conflicts": [
            {
              "stableId": "00000000-0000-0000-0000-000000000003",
              "operation": "upsert",
              "reason": "backend_newer",
              "serverSyncVersion": 3,
              "clientBaseSyncVersion": 2,
              "conflictingFields": ["status"],
              "serverRecord": \(caseEnvelopeJSON(stableId: "00000000-0000-0000-0000-000000000003", syncVersion: 3)),
              "attemptedRecord": \(caseEnvelopeJSON(stableId: "00000000-0000-0000-0000-000000000003", syncVersion: 2))
            }
          ],
          "rejected": [
            {
              "stableId": null,
              "operation": "upsert",
              "error": "invalid_change"
            }
          ],
          "nextCursor": "push-cursor"
        }
        """
    }

    private static func caseEnvelopeJSON(
        stableId: String,
        syncVersion: Int = 1,
        baseSyncVersionJSON: String = "0"
    ) -> String {
        """
        {
          "contractVersion": 1,
          "recordType": "cdlCaseLog",
          "record": {
            "id": "\(stableId)",
            "caseDate": "2026-05-29T10:00:00.000Z",
            "direction": "Outgoing",
            "status": "at-CDL",
            "providerName": "Synthetic Provider",
            "patientIdentifier": "SYNTHETIC, S0001",
            "caseType": "Crown",
            "priority": "routine",
            "labName": "CDL",
            "doctorCaseId": "SYN-001",
            "product": "Synthetic Product",
            "tooth": "12",
            "shade": "A1",
            "requestedReturnDate": null,
            "sentToCdlAt": null,
            "receivedFromCdlAt": null,
            "completedAt": null,
            "needsReview": false
          },
          "sync": {
            "stableId": "\(stableId)",
            "syncVersion": \(syncVersion),
            "createdAt": "2026-05-29T10:00:00.000Z",
            "updatedAt": "2026-05-29T10:00:00.000Z",
            "deletedAt": null,
            "lastSyncedAt": null,
            "baseSyncVersion": \(baseSyncVersionJSON),
            "updateSource": "web",
            "sourceDeviceId": null,
            "updatedByUserId": "synthetic-actor",
            "conflict": null
          }
        }
        """
    }
}

@MainActor
private final class ConflictPushTestPermission {
    private(set) var isAllowed = true

    func revoke() {
        isAllowed = false
    }
}

final class FakeWebCDLSyncHTTPClient: WebCDLSyncHTTPClient {
    private(set) var requests: [URLRequest] = []
    private var responses: [(Int, String)]
    var headers: [String: String]?
    var transportError: URLError?

    init(statusCode: Int, body: String) {
        responses = [(statusCode, body)]
    }

    init(responses: [(Int, String)]) {
        self.responses = responses
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        if let transportError { throw transportError }
        let responsePair = responses.isEmpty ? (500, "{}") : responses.removeFirst()
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://api.cliniccasemanager.app")!,
            statusCode: responsePair.0,
            httpVersion: nil,
            headerFields: headers
        )!
        return (Data(responsePair.1.utf8), response)
    }
}
