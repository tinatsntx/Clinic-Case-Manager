import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncSyntheticSmokeRunnerTests: XCTestCase {
    func testSyntheticSmokeSuccessPushesPullsArchivesAndReportsCounts() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(accepted: [acceptedUpsert(stableId: stableId, syncVersion: 1)]),
            pushResponse(accepted: [acceptedArchive(stableId: stableId, syncVersion: 2)])
        ]
        client.pullResponses = [
            pullResponse(cases: [syntheticEnvelope(stableId: stableId, syncVersion: 1)])
        ]
        let runner = makeSyntheticSmokeRunner(stableId: stableId, client: client)

        let summary = await runner.run()

        XCTAssertTrue(summary.passed)
        XCTAssertEqual(summary.pushed, 1)
        XCTAssertEqual(summary.pulled, 1)
        XCTAssertEqual(summary.archived, 1)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(summary.rejected, 0)
        XCTAssertTrue(summary.tombstoneSeen)
        XCTAssertTrue(summary.cleanupComplete)
        XCTAssertEqual(client.identityTokens, ["synthetic-token"])
        XCTAssertEqual(client.pushRequests.count, 2)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.operation, .upsert)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.patientIdentifier, "SYNTHETIC, S9701")
        XCTAssertEqual(client.pushRequests.last?.changes.first?.operation, .archive)
        XCTAssertNil(client.pushRequests.last?.changes.first?.caseRecord)
        XCTAssertEqual(client.pullRequests.count, 1)
    }

    func testSyntheticSmokeRejectsNonAdminsBeforeAnyWriteOrCleanup() async {
        for role in ["operator", "viewer"] {
            let client = SyntheticSmokeFakeClient()
            client.role = role
            let runner = makeSyntheticSmokeRunner(client: client)

            let summary = await runner.run()

            XCTAssertFalse(summary.passed)
            XCTAssertEqual(summary.failureStep, "verify admin role")
            XCTAssertEqual(summary.failureReason, "Synthetic Sync Smoke is admin only.")
            XCTAssertNil(summary.syntheticStableId)
            XCTAssertEqual(client.identityTokens, ["synthetic-token"])
            XCTAssertTrue(client.pushRequests.isEmpty)
            XCTAssertTrue(client.pullRequests.isEmpty)
        }
    }

    func testDisabledFeatureReturnsBeforeTokenOrNetwork() async throws {
        let client = SyntheticSmokeFakeClient()
        let factory = SyntheticSmokeFakeClientFactory(client: client)
        let tokenProbe = SyntheticSmokeTokenProbe(token: "synthetic-token")
        let runner = makeSyntheticSmokeRunner(
            isEnabled: false,
            client: client,
            factory: factory,
            authTokenProvider: tokenProbe.token
        )

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "configuration")
        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenProbe.callCount, 0)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertTrue(client.pullRequests.isEmpty)
    }

    func testSyntheticSmokeDoesNotRequireCompleteSnapshotApproval() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(accepted: [acceptedUpsert(stableId: stableId, syncVersion: 1)]),
            pushResponse(accepted: [acceptedArchive(stableId: stableId, syncVersion: 2)])
        ]
        client.pullResponses = [
            pullResponse(cases: [syntheticEnvelope(stableId: stableId, syncVersion: 1)])
        ]
        let runner = makeSyntheticSmokeRunner(
            stableId: stableId,
            client: client
        )

        let summary = await runner.run()

        XCTAssertTrue(summary.passed)
        XCTAssertEqual(client.pushRequests.count, 2)
        XCTAssertEqual(client.pullRequests.count, 1)
    }

    func testInvalidBackendURLReturnsBeforeTokenOrNetwork() async throws {
        // Plain http to a non-loopback host is invalid in every build (IP-08c allows http only to
        // loopback, in Debug simulator builds, which is where CI runs).
        let client = SyntheticSmokeFakeClient()
        let factory = SyntheticSmokeFakeClientFactory(client: client)
        let tokenProbe = SyntheticSmokeTokenProbe(token: "synthetic-token")
        let runner = makeSyntheticSmokeRunner(
            backendURLString: "http://sync.example.invalid:8788",
            client: client,
            factory: factory,
            authTokenProvider: tokenProbe.token
        )

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "configuration")
        XCTAssertEqual(summary.failureReason, WebCDLSyncError.invalidBackendURL.userMessage)
        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenProbe.callCount, 0)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertTrue(client.pullRequests.isEmpty)
    }

    func testMissingAuthReturnsSafeErrorBeforeClientCreation() async throws {
        let client = SyntheticSmokeFakeClient()
        let factory = SyntheticSmokeFakeClientFactory(client: client)
        let tokenProbe = SyntheticSmokeTokenProbe(token: nil)
        let runner = makeSyntheticSmokeRunner(
            token: " ",
            client: client,
            factory: factory,
            authTokenProvider: tokenProbe.token
        )

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "configuration")
        XCTAssertEqual(summary.failureReason, WebCDLSyncManualActionError.missingAuthToken.userMessage)
        XCTAssertEqual(factory.makeClientCallCount, 0)
        XCTAssertEqual(tokenProbe.callCount, 1)
        XCTAssertTrue(client.pushRequests.isEmpty)
        XCTAssertTrue(client.pullRequests.isEmpty)
    }

    func testSyntheticPayloadConstructionIsDeterministicAndContainsNoLocalCaseFields() async throws {
        let stableId = syntheticSmokeStableId()
        let envelope = syntheticEnvelope(stableId: stableId, syncVersion: 0, baseSyncVersion: 0)

        XCTAssertEqual(envelope.record.patientIdentifier, "SYNTHETIC, S9701")
        XCTAssertEqual(envelope.record.doctorCaseId, "SYNC-SMOKE-S9701")
        XCTAssertEqual(envelope.record.caseType, "sync-smoke")
        XCTAssertEqual(envelope.record.providerName, "Synthetic Sync Smoke")
        XCTAssertEqual(envelope.record.labName, "Synthetic Web Sync Lab")
        XCTAssertNil(envelope.record.product)
        XCTAssertNil(envelope.record.tooth)
        XCTAssertNil(envelope.record.shade)
        XCTAssertEqual(envelope.sync.updateSource, "iphone")
        XCTAssertEqual(envelope.sync.baseSyncVersion, 0)
    }

    func testRunnerUsesSyntheticPayloadProviderWithoutLocalProjection() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(accepted: [acceptedUpsert(stableId: stableId, syncVersion: 1)]),
            pushResponse(accepted: [acceptedArchive(stableId: stableId, syncVersion: 2)])
        ]
        client.pullResponses = [
            pullResponse(cases: [syntheticEnvelope(stableId: stableId, syncVersion: 1)])
        ]
        var payloadProviderCallCount = 0
        let runner = makeSyntheticSmokeRunner(
            stableId: stableId,
            client: client,
            syntheticPayloadProvider: { stableId, sourceDeviceId, now in
                payloadProviderCallCount += 1
                return WebCDLCaseSyncEnvelope.syntheticSmoke(
                    stableId: stableId,
                    sourceDeviceId: sourceDeviceId,
                    now: now
                )
            }
        )

        let summary = await runner.run()

        XCTAssertTrue(summary.passed)
        XCTAssertEqual(payloadProviderCallCount, 1)
        XCTAssertEqual(client.pushRequests.first?.changes.first?.caseRecord?.record.patientIdentifier, "SYNTHETIC, S9701")
    }

    func testPushConflictReportsSafeFailureSummary() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(conflicts: [syntheticConflict(stableId: stableId)])
        ]
        let runner = makeSyntheticSmokeRunner(stableId: stableId, client: client)

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "push synthetic case")
        XCTAssertEqual(summary.pushed, 0)
        XCTAssertEqual(summary.conflicts, 1)
        XCTAssertEqual(summary.rejected, 0)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pullRequests.isEmpty)
    }

    func testRejectedPushReportsRejectedCount() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(rejected: [
                WebCDLSyncRejectedChange(
                    stableId: stableId,
                    operation: WebCDLSyncOperation.upsert.rawValue,
                    error: "validation_failed"
                )
            ])
        ]
        let runner = makeSyntheticSmokeRunner(stableId: stableId, client: client)

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "push synthetic case")
        XCTAssertEqual(summary.pushed, 0)
        XCTAssertEqual(summary.conflicts, 0)
        XCTAssertEqual(summary.rejected, 1)
        XCTAssertEqual(client.pushRequests.count, 1)
        XCTAssertTrue(client.pullRequests.isEmpty)
    }

    func testArchiveCleanupFailureReportsActionableSafeSummary() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(accepted: [acceptedUpsert(stableId: stableId, syncVersion: 1)])
        ]
        client.pushErrors = [nil, WebCDLSyncError.insufficientRole]
        client.pullResponses = [
            pullResponse(cases: [syntheticEnvelope(stableId: stableId, syncVersion: 1)])
        ]
        let runner = makeSyntheticSmokeRunner(stableId: stableId, client: client)

        let summary = await runner.run()

        XCTAssertFalse(summary.passed)
        XCTAssertEqual(summary.failureStep, "archive cleanup")
        XCTAssertEqual(summary.failureReason, WebCDLSyncError.insufficientRole.userMessage)
        XCTAssertEqual(summary.pushed, 1)
        XCTAssertEqual(summary.pulled, 1)
        XCTAssertEqual(summary.archived, 0)
        XCTAssertFalse(summary.cleanupComplete)
        XCTAssertEqual(client.pushRequests.count, 2)
    }

    func testLeakyUnderlyingErrorIsRedactedFromOutput() async throws {
        let stableId = syntheticSmokeStableId()
        let client = SyntheticSmokeFakeClient()
        client.pushResponses = [
            pushResponse(accepted: [acceptedUpsert(stableId: stableId, syncVersion: 1)]),
            pushResponse(accepted: [acceptedArchive(stableId: stableId, syncVersion: 2)])
        ]
        client.pullErrors = [LeakySyntheticSmokeError()]
        let runner = makeSyntheticSmokeRunner(stableId: stableId, client: client)

        let summary = await runner.run()
        let rendered = [
            summary.failureReason,
            summary.recoveryAction,
            summary.failureStep
        ]
            .compactMap { $0 }
            .joined(separator: " ")

        XCTAssertFalse(summary.passed)
        XCTAssertFalse(rendered.contains("super-secret-token"))
        XCTAssertFalse(rendered.contains("Bearer"))
        XCTAssertFalse(rendered.contains("eyJ"))
    }

    private func makeSyntheticSmokeRunner(
        isEnabled: Bool = true,
        backendURLString: String = WebCDLSyncClient.defaultBackendURLString,
        stableId: UUID = syntheticSmokeStableId(),
        token: String = "synthetic-token",
        client: SyntheticSmokeFakeClient,
        factory: SyntheticSmokeFakeClientFactory? = nil,
        authTokenProvider: (() async throws -> String?)? = nil,
        syntheticPayloadProvider: WebCDLSyncSyntheticSmokeRunner.SyntheticPayloadProvider? = nil
    ) -> WebCDLSyncSyntheticSmokeRunner {
        WebCDLSyncSyntheticSmokeRunner(
            isEnabled: isEnabled,
            backendURLString: backendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: token,
            authTokenProvider: authTokenProvider,
            sourceDeviceId: "iphone-device-under-test",
            clientFactory: factory ?? SyntheticSmokeFakeClientFactory(client: client),
            stableIdProvider: { stableId },
            syntheticPayloadProvider: syntheticPayloadProvider ?? { stableId, sourceDeviceId, now in
                WebCDLCaseSyncEnvelope.syntheticSmoke(
                    stableId: stableId,
                    sourceDeviceId: sourceDeviceId,
                    now: now
                )
            },
            now: { syntheticSmokeDate(1) }
        )
    }
}

private final class SyntheticSmokeFakeClientFactory: WebCDLSyncManualClientMaking {
    let client: SyntheticSmokeFakeClient
    private(set) var makeClientCallCount = 0

    init(client: SyntheticSmokeFakeClient) {
        self.client = client
    }

    func makeClient(
        baseURLString: String,
        recordFailure _: @escaping (WebCDLSyncSupportReference?) -> Void,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        makeClientCallCount += 1
        _ = try WebCDLSyncClient.validatedBaseURL(baseURLString)
        client.authTokenProvider = authTokenProvider
        return client
    }
}

private final class SyntheticSmokeFakeClient: WebCDLSyncClienting, WebCDLSyncDashboardSnapshotClienting, WebCDLSyncIdentityClienting {
    var role = "admin"
    var identityTokens: [String] = []
    var authTokenProvider: (() async throws -> String?)?
    var pullRequests: [WebCDLSyncPullRequest] = []
    var pushRequests: [WebCDLSyncPushRequest] = []
    var dashboardSnapshotRequests: [WebCDLDashboardSnapshotRequest] = []
    var pullResponses: [WebCDLSyncPullResponse] = []
    var pushResponses: [WebCDLSyncPushResponse] = []
    var pullErrors: [Error?] = []
    var pushErrors: [Error?] = []

    func me() async throws -> WebCDLSyncAuthenticatedActor {
        if let token = try await authTokenProvider?() {
            identityTokens.append(token)
        }
        return WebCDLSyncAuthenticatedActor(id: "synthetic-account", role: role, email: nil, authMode: "oidc")
    }

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        _ = try await authTokenProvider?()
        pullRequests.append(request)
        if !pullErrors.isEmpty, let error = pullErrors.removeFirst() {
            throw error
        }
        if !pullResponses.isEmpty {
            return pullResponses.removeFirst()
        }
        return pullResponse()
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        _ = try await authTokenProvider?()
        pushRequests.append(request)
        if !pushErrors.isEmpty, let error = pushErrors.removeFirst() {
            throw error
        }
        if !pushResponses.isEmpty {
            return pushResponses.removeFirst()
        }
        return pushResponse()
    }

    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse {
        _ = try await authTokenProvider?()
        dashboardSnapshotRequests.append(request)
        return WebCDLDashboardSnapshotResponse(snapshot: nil)
    }
}

private final class SyntheticSmokeTokenProbe {
    private(set) var callCount = 0
    private let storedToken: String?

    init(token: String?) {
        storedToken = token
    }

    func token() async throws -> String? {
        callCount += 1
        return storedToken
    }
}

private struct LeakySyntheticSmokeError: LocalizedError {
    var errorDescription: String? {
        "Bearer super-secret-token eyJ.synthetic.jwt"
    }
}

private func syntheticSmokeStableId() -> UUID {
    UUID(uuidString: "00000000-0000-0000-0000-000000009701")!
}

private func syntheticSmokeDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}

private func syntheticEnvelope(
    stableId: UUID,
    syncVersion: Int,
    baseSyncVersion: Int = 0
) -> WebCDLCaseSyncEnvelope {
    WebCDLCaseSyncEnvelope.syntheticSmoke(
        stableId: stableId,
        sourceDeviceId: "iphone-device-under-test",
        now: syntheticSmokeDate(1),
        syncVersion: syncVersion,
        baseSyncVersion: baseSyncVersion
    )
}

private func pullResponse(
    cases: [WebCDLCaseSyncEnvelope] = [],
    tombstones: [WebCDLSyncTombstone] = []
) -> WebCDLSyncPullResponse {
    WebCDLSyncPullResponse(
        serverTime: syntheticSmokeDate(2),
        nextCursor: "cursor-\(cases.count)-\(tombstones.count)",
        hasMore: false,
        cases: cases,
        tombstones: tombstones
    )
}

private func pushResponse(
    accepted: [WebCDLSyncAcceptedChange] = [],
    conflicts: [WebCDLSyncConflict] = [],
    rejected: [WebCDLSyncRejectedChange] = []
) -> WebCDLSyncPushResponse {
    WebCDLSyncPushResponse(
        serverTime: syntheticSmokeDate(3),
        accepted: accepted,
        conflicts: conflicts,
        rejected: rejected,
        nextCursor: "push-cursor"
    )
}

private func acceptedUpsert(stableId: UUID, syncVersion: Int) -> WebCDLSyncAcceptedChange {
    WebCDLSyncAcceptedChange(
        stableId: stableId,
        operation: .upsert,
        status: "inserted",
        syncVersion: syncVersion,
        caseRecord: syntheticEnvelope(stableId: stableId, syncVersion: syncVersion),
        tombstone: nil
    )
}

private func acceptedArchive(stableId: UUID, syncVersion: Int) -> WebCDLSyncAcceptedChange {
    WebCDLSyncAcceptedChange(
        stableId: stableId,
        operation: .archive,
        status: "archived",
        syncVersion: syncVersion,
        caseRecord: nil,
        tombstone: WebCDLSyncTombstone(
            stableId: stableId,
            syncVersion: syncVersion,
            updatedAt: syntheticSmokeDate(4),
            deletedAt: syntheticSmokeDate(4)
        )
    )
}

private func syntheticConflict(stableId: UUID) -> WebCDLSyncConflict {
    WebCDLSyncConflict(
        stableId: stableId,
        operation: .upsert,
        reason: "stale_base_version",
        serverSyncVersion: 2,
        clientBaseSyncVersion: 0,
        conflictingFields: ["status"],
        serverRecord: syntheticEnvelope(stableId: stableId, syncVersion: 2),
        attemptedRecord: syntheticEnvelope(stableId: stableId, syncVersion: 0)
    )
}
