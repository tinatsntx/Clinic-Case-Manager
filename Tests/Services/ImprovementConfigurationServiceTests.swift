import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class ImprovementConfigurationServiceTests: XCTestCase {
    private var directoryURL: URL!

    // Synthetic release identifiers only.
    private static let releaseA = "6F1C2B3A-0000-4000-8000-0000000000A1"
    private static let releaseB = "6F1C2B3A-0000-4000-8000-0000000000B2"

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementConfigurationServiceTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        directoryURL = nil
    }

    func testRefresh404KeepsConfigAndReportsUnavailable() async throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let remote = StubConfigurationRemoteClient(result: .failure(WebCDLSyncError.syncDisabled))

        let outcome = await makeService(store: store, remote: remote).refresh()

        XCTAssertEqual(outcome, .unavailableOnServer)
        XCTAssertEqual(outcome.message, "Improvement configuration is unavailable on the server. Current configuration kept.")
        XCTAssertTrue(outcome.isFailure)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.lastCheck?.result, .unavailableOnServer)
        XCTAssertEqual(store.labels().lastCheck, "Unavailable on server")
        XCTAssertEqual(remote.configCallCount, 1)
        XCTAssertEqual(remote.uploadCallCount, 0)
    }

    func testRefresh401ReportsAuthenticationRequired() async throws {
        for error in [WebCDLSyncError.unauthorized, .missingAuthToken] {
            let store = try makeStore(fileName: "auth-\(error).json")
            let remote = StubConfigurationRemoteClient(result: .failure(error))

            let outcome = await makeService(store: store, remote: remote).refresh()

            XCTAssertEqual(outcome, .authenticationRequired)
            XCTAssertTrue(outcome.message.hasSuffix("Current configuration kept."))
            XCTAssertEqual(store.active, .bundledDefault)
            XCTAssertEqual(store.lastCheck?.result, .authenticationRequired)
        }
    }

    func testRefreshValidConfigIsApplied() async throws {
        let store = try makeStore()
        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)))
        let service = makeService(store: store, remote: remote)

        let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_000))
        XCTAssertEqual(outcome, .applied(version: "2026.11.23-r1"))
        XCTAssertFalse(outcome.isFailure)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.previous, .bundledDefault)
        XCTAssertEqual(store.lastCheck, ImprovementConfigurationCheckRecord(
            at: Date(timeIntervalSince1970: 1_900_000_000),
            result: .applied,
            rejection: nil
        ))

        let again = await service.refresh()
        XCTAssertEqual(again, .unchanged(version: "2026.11.23-r1"))
        XCTAssertEqual(store.previous, .bundledDefault)

        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloaded.lastCheck?.result, .unchanged)
    }

    func testRefreshInvalidConfigIsRejectedAndKept() async throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let activeBefore = store.active

        let invalid = StubConfigurationRemoteClient(result: .success(
            try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB, schemaVersion: "2.0.0")
        ))
        let outcome = await makeService(store: store, remote: invalid).refresh()
        XCTAssertEqual(outcome, .rejected(.schemaVersionMismatch))
        XCTAssertTrue(outcome.isFailure)
        XCTAssertTrue(outcome.message.hasSuffix("Current configuration kept."))
        XCTAssertEqual(store.active, activeBefore)
        XCTAssertEqual(store.lastCheck?.result, .rejected)
        XCTAssertEqual(store.lastCheck?.rejection, .schemaVersionMismatch)
        XCTAssertEqual(store.labels().lastCheck, "Rejected: unsupported schema version")

        let malformed = StubConfigurationRemoteClient(result: .failure(WebCDLSyncError.invalidResponse))
        let malformedOutcome = await makeService(store: store, remote: malformed).refresh()
        XCTAssertEqual(malformedOutcome, .rejected(.malformedResponse))
        XCTAssertEqual(store.active, activeBefore)
        XCTAssertEqual(store.lastCheck?.rejection, .malformedResponse)
    }

    func testRefreshWithoutOIDCConfigurationMakesNoRequest() async throws {
        let store = try makeStore()
        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)))
        var factoryCalls = 0
        let service = ImprovementConfigurationService(
            store: store,
            hasSavedOIDCConfiguration: { false },
            makeRemoteClient: {
                factoryCalls += 1
                return remote
            }
        )

        let outcome = await service.refresh()

        XCTAssertEqual(outcome, .oidcConfigurationRequired)
        XCTAssertEqual(factoryCalls, 0)
        XCTAssertEqual(remote.configCallCount, 0)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.lastCheck?.result, .oidcConfigurationRequired)
    }

    func testRefreshMapsNetworkScopeAndBusyErrors() async throws {
        let cases: [(Error, ImprovementConfigurationRefreshOutcome)] = [
            (WebCDLSyncError.insufficientRole, .exactScopeRequired),
            (WebCDLSyncError.networkUnavailable, .networkUnavailable),
            (WebCDLSyncError.rateLimited, .temporarilyUnavailable),
            (WebCDLSyncError.serverUnavailable, .temporarilyUnavailable),
            (WebCDLSyncError.invalidBackendURL, .oidcConfigurationRequired),
            (WebCDLSyncError.conflict, .rejected(.malformedResponse)),
            (WebCDLSyncError.payloadTooLarge, .rejected(.malformedResponse)),
            (CocoaError(.fileReadUnknown), .rejected(.malformedResponse))
        ]
        for (index, item) in cases.enumerated() {
            let store = try makeStore(fileName: "map-\(index).json")
            let remote = StubConfigurationRemoteClient(result: .failure(item.0))

            let outcome = await makeService(store: store, remote: remote).refresh()

            XCTAssertEqual(outcome, item.1, "\(item.0)")
            XCTAssertTrue(outcome.isFailure)
            XCTAssertTrue(outcome.message.hasSuffix("Current configuration kept."), outcome.message)
            XCTAssertEqual(store.active, .bundledDefault)
            XCTAssertEqual(store.lastCheck?.result, item.1.checkResult)
        }

        let store = try makeStore(fileName: "factory.json")
        let service = ImprovementConfigurationService(
            store: store,
            hasSavedOIDCConfiguration: { true },
            makeRemoteClient: { throw WebCDLSyncError.invalidBackendURL }
        )
        let outcome = await service.refresh()
        XCTAssertEqual(outcome, .oidcConfigurationRequired)
    }

    func testRefreshDoesNotReapplyVersionRolledBackOnDevice() async throws {
        let store = try makeStore()
        let r1 = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)
        let r2 = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)
        XCTAssertEqual(store.apply(remote: r1), .applied)
        XCTAssertEqual(store.apply(remote: r2), .applied)
        XCTAssertEqual(store.rollbackToPrevious(), .rolledBack)

        let offersRolledBack = StubConfigurationRemoteClient(result: .success(r2))
        let kept = await makeService(store: store, remote: offersRolledBack).refresh()
        XCTAssertEqual(kept, .keptRolledBack(version: "2026.11.24-r2"))
        XCTAssertFalse(kept.isFailure)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.labels().rollback, "Rolled back to 2026.11.23-r1 from 2026.11.24-r2")

        // Resetting to the bundled default is protected the same way.
        XCTAssertEqual(store.resetToBundledDefault(), .rolledBack)
        let offersReplaced = StubConfigurationRemoteClient(result: .success(r1))
        let keptAfterReset = await makeService(store: store, remote: offersReplaced).refresh()
        XCTAssertEqual(keptAfterReset, .keptRolledBack(version: "2026.11.23-r1"))
        XCTAssertEqual(store.active, .bundledDefault)

        // A different server version is applied normally.
        let r3 = try releaseRemote(version: "2026.12.01-r3", releaseId: Self.releaseB)
        let applied = await makeService(store: store, remote: StubConfigurationRemoteClient(result: .success(r3))).refresh()
        XCTAssertEqual(applied, .applied(version: "2026.12.01-r3"))
        XCTAssertEqual(store.previous, .bundledDefault)
    }

    func testRefreshRejectsConflictingContentForRolledBackVersion() async throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied)
        XCTAssertEqual(store.rollbackToPrevious(now: Date(timeIntervalSince1970: 1_900_000_500)), .rolledBack)

        // The server reuses the rolled-back version with different content: this is a validation
        // failure, not a successful "kept rollback".
        let conflicting = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB, layoutDensity: .comfortable)
        let outcome = await makeService(store: store, remote: StubConfigurationRemoteClient(result: .success(conflicting))).refresh()

        XCTAssertEqual(outcome, .rejected(.versionReusedWithDifferentContent))
        XCTAssertTrue(outcome.isFailure)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.previous?.layoutDensity, .compact)
        XCTAssertEqual(store.lastTransition, .rolledBack)
        XCTAssertEqual(store.appliedAt, Date(timeIntervalSince1970: 1_900_000_500))
        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.lastCheck?.result, .rejected)
        XCTAssertEqual(reloaded.lastCheck?.rejection, .versionReusedWithDifferentContent)
        XCTAssertEqual(reloaded.labels().rollback, "Rolled back to 2026.11.23-r1 from 2026.11.24-r2")
    }

    func testCancelledRefreshChangesNothing() async throws {
        let store = try makeStore()
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA), now: appliedAt), .applied)
        let checkedAt = Date(timeIntervalSince1970: 1_900_000_050)
        XCTAssertTrue(store.recordCheck(.unchanged, now: checkedAt))
        let expectedCheck = ImprovementConfigurationCheckRecord(at: checkedAt, result: .unchanged, rejection: nil)
        let bytesBefore = try Data(contentsOf: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName))

        let resumes: [Result<ImprovementRemoteConfigV1, Error>] = [
            .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)),
            .failure(WebCDLSyncError.networkUnavailable)
        ]
        for resume in resumes {
            let remote = SuspendedConfigurationRemoteClient()
            let service = ImprovementConfigurationService(
                store: store,
                hasSavedOIDCConfiguration: { true },
                makeRemoteClient: { remote }
            )
            let task = Task { await service.refresh() }
            try await remote.waitUntilRequested()
            task.cancel()
            remote.resume(with: resume)

            let outcome = await task.value
            XCTAssertEqual(outcome, .cancelled)
            XCTAssertNil(outcome.checkResult)
            XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
            XCTAssertEqual(store.previous, .bundledDefault)
            XCTAssertEqual(store.appliedAt, appliedAt)
            XCTAssertEqual(store.lastCheck, expectedCheck)
            XCTAssertEqual(
                try Data(contentsOf: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)),
                bytesBefore
            )
        }
    }

    func testPreCancelledRefreshWithoutOIDCChangesNothing() async throws {
        let store = try makeStore()
        let checkedAt = Date(timeIntervalSince1970: 1_900_000_050)
        XCTAssertTrue(store.recordCheck(.unchanged, now: checkedAt))
        let expectedCheck = ImprovementConfigurationCheckRecord(at: checkedAt, result: .unchanged, rejection: nil)
        let configURL = directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)
        let bytesBefore = try Data(contentsOf: configURL)

        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)))
        let oidcChecks = ConfigurationCallCounter()
        let factoryCalls = ConfigurationCallCounter()
        let service = ImprovementConfigurationService(
            store: store,
            hasSavedOIDCConfiguration: {
                oidcChecks.count += 1
                return false
            },
            makeRemoteClient: {
                factoryCalls.count += 1
                return remote
            }
        )

        // The body waits until it observes cancellation, so refresh() always starts pre-cancelled.
        let task = Task { () -> ImprovementConfigurationRefreshOutcome in
            while !Task.isCancelled { await Task.yield() }
            return await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))
        }
        task.cancel()
        let outcome = await task.value

        XCTAssertEqual(outcome, .cancelled)
        XCTAssertNil(outcome.checkResult)
        XCTAssertEqual(oidcChecks.count, 0, "Cancellation is checked before the OIDC guard")
        XCTAssertEqual(factoryCalls.count, 0)
        XCTAssertEqual(remote.configCallCount, 0)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.lastCheck, expectedCheck)
        XCTAssertEqual(try makeStore().lastCheck, expectedCheck)
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)
    }

    func testWebClientRejectsOversizedConfigResponse() async throws {
        let padded = Self.builtinJSON + String(repeating: " ", count: ImprovementConfigurationValidator.maximumResponseBytes)
        let oversizedClient = try WebCDLSyncClient(
            httpClient: QueueConfigurationHTTPClient(responses: [(200, padded)]),
            authTokenProvider: { "entra-token" }
        )
        do {
            _ = try await oversizedClient.fetchImprovementConfig()
            XCTFail("Expected oversized response rejection")
        } catch {
            XCTAssertEqual(error as? WebCDLSyncError, .invalidResponse)
        }

        let normalClient = try WebCDLSyncClient(
            httpClient: QueueConfigurationHTTPClient(responses: [(200, Self.builtinJSON)]),
            authTokenProvider: { "entra-token" }
        )
        let config = try await normalClient.fetchImprovementConfig()
        XCTAssertEqual(config.configVersion.rawValue, "builtin.v1")
    }

    // MARK: Helpers

    private func makeStore(fileName: String = ImprovementConfigurationStore.fileName) throws -> ImprovementConfigurationStore {
        try ImprovementConfigurationStore(fileURL: directoryURL.appendingPathComponent(fileName))
    }

    private func makeService(
        store: ImprovementConfigurationStore,
        remote: StubConfigurationRemoteClient,
        hasOIDCConfiguration: Bool = true
    ) -> ImprovementConfigurationService {
        ImprovementConfigurationService(
            store: store,
            hasSavedOIDCConfiguration: { hasOIDCConfiguration },
            makeRemoteClient: { remote }
        )
    }

    private func releaseRemote(
        version: String,
        releaseId: String?,
        schemaVersion: String = ImprovementRemoteConfigV1.schemaVersion,
        layoutDensity: ImprovementRemoteConfigV1.LayoutDensity = .compact
    ) throws -> ImprovementRemoteConfigV1 {
        ImprovementRemoteConfigV1(
            schemaVersion: schemaVersion,
            configVersion: try ImprovementVersionToken(version),
            source: .release,
            activeReleaseId: releaseId,
            rollbackAvailable: true,
            layoutDensity: layoutDensity,
            defaultTab: .cases,
            defaultSort: .dueDateAscending,
            optionalShortcuts: [.newCase, .syncStatus],
            workflowPresentation: .guided
        )
    }

    private static let builtinJSON = #"{"schemaVersion":"1.0.0","configVersion":"builtin.v1","source":"builtin","activeReleaseId":null,"rollbackAvailable":false,"layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}"#
}

private final class ConfigurationCallCounter: @unchecked Sendable {
    var count = 0
}

/// Mirrors `GET /v1/improvement/config`: returns a decoded config or throws the client's
/// mapped status error (404 -> .syncDisabled, 401 -> .unauthorized, 403 -> .insufficientRole).
private final class StubConfigurationRemoteClient: ImprovementEventRemoteClient {
    private let result: Result<ImprovementRemoteConfigV1, Error>
    private(set) var configCallCount = 0
    private(set) var uploadCallCount = 0

    init(result: Result<ImprovementRemoteConfigV1, Error>) {
        self.result = result
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        configCallCount += 1
        return try result.get()
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        uploadCallCount += 1
        throw WebCDLSyncError.invalidResponse
    }
}

/// Suspends `fetchImprovementConfig()` until the test resumes it, so a refresh can be cancelled
/// while the request is in flight.
private final class SuspendedConfigurationRemoteClient: ImprovementEventRemoteClient, @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<ImprovementRemoteConfigV1, Error>?

    var isRequested: Bool {
        lock.lock()
        defer { lock.unlock() }
        return continuation != nil
    }

    func waitUntilRequested() async throws {
        var attempts = 0
        while !isRequested, attempts < 2_000 {
            attempts += 1
            try await Task.sleep(nanoseconds: 1_000_000)
        }
        guard isRequested else {
            throw WebCDLSyncError.networkUnavailable
        }
    }

    func resume(with result: Result<ImprovementRemoteConfigV1, Error>) {
        lock.lock()
        let pending = continuation
        continuation = nil
        lock.unlock()
        pending?.resume(with: result)
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        try await withCheckedThrowingContinuation { continuation in
            lock.lock()
            self.continuation = continuation
            lock.unlock()
        }
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        throw WebCDLSyncError.invalidResponse
    }
}

private final class QueueConfigurationHTTPClient: WebCDLSyncHTTPClient {
    private var responses: [(Int, String)]

    init(responses: [(Int, String)]) {
        self.responses = responses
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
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
