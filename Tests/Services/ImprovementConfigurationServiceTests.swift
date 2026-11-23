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
            readContext: { nil },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in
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
            readContext: { Self.contextA },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in throw WebCDLSyncError.invalidBackendURL }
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
                readContext: { Self.contextA },
                resolveBearer: { _ in Self.bearerA },
                makeRemoteClient: { _, _ in remote }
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
            readContext: {
                oidcChecks.count += 1
                return nil
            },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in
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

    func testRefreshRejectsMissingOrUnexpectedTopLevelKeysAndKeepsActive() async throws {
        let variants: [(String, String)] = [
            ("missing activeReleaseId", Self.builtinJSON.replacingOccurrences(of: #""activeReleaseId":null,"#, with: "")),
            ("unexpected key", Self.builtinJSON.replacingOccurrences(
                of: #""workflowPresentation":"standard"}"#,
                with: #""workflowPresentation":"standard","extra":true}"#
            )),
            ("both", Self.builtinJSON
                .replacingOccurrences(of: #""activeReleaseId":null,"#, with: "")
                .replacingOccurrences(of: #""workflowPresentation":"standard"}"#, with: #""workflowPresentation":"standard","extra":true}"#))
        ]
        for (index, variant) in variants.enumerated() {
            XCTAssertNotEqual(variant.1, Self.builtinJSON, variant.0)

            // Fresh store: the builtin must not be applied.
            let fresh = try makeStore(fileName: "keys-fresh-\(index).json")
            let freshOutcome = await makeService(store: fresh, json: variant.1).refresh()
            XCTAssertEqual(freshOutcome, .rejected(.unexpectedKeySet), variant.0)
            XCTAssertTrue(freshOutcome.message.hasSuffix("Current configuration kept."))
            XCTAssertEqual(fresh.active, .bundledDefault, variant.0)
            XCTAssertNil(fresh.previous, variant.0)
            XCTAssertEqual(fresh.lastCheck?.result, .rejected, variant.0)
            XCTAssertEqual(fresh.lastCheck?.rejection, .unexpectedKeySet, variant.0)
            XCTAssertEqual(fresh.labels().lastCheck, "Rejected: missing or unexpected fields", variant.0)

            // Store with an active release: it stays active, with its history.
            let released = try makeStore(fileName: "keys-release-\(index).json")
            XCTAssertEqual(released.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
            let activeBefore = released.active
            let outcome = await makeService(store: released, json: variant.1).refresh()
            XCTAssertEqual(outcome, .rejected(.unexpectedKeySet), variant.0)
            XCTAssertEqual(released.active, activeBefore, variant.0)
            XCTAssertEqual(released.previous, .bundledDefault, variant.0)
            XCTAssertEqual(released.lastCheck?.rejection, .unexpectedKeySet, variant.0)
        }

        // Control: the canonical body through the same client path applies.
        let control = try makeStore(fileName: "keys-control.json")
        let applied = await makeService(store: control, json: Self.builtinJSON).refresh()
        XCTAssertEqual(applied, .applied(version: "builtin.v1"))
    }

    /// The body the upload pre-check accepts (unknown additive key) is still refused on apply.
    func testConfigApplyRejectsUnknownTopLevelKeyThatUploadAcceptsAndKeepsActive() async throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let activeBefore = store.active
        let offered = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)
        let body = try Self.body(for: offered, adding: ["futureField": ["added": true]])
        let remote = StubConfigurationRemoteClient(result: .success(offered), rawBody: body)

        let outcome = await makeService(store: store, remote: remote).refresh(now: Date(timeIntervalSince1970: 1_900_000_100))

        XCTAssertEqual(outcome, .rejected(.unexpectedKeySet))
        XCTAssertTrue(outcome.message.hasSuffix("Current configuration kept."))
        XCTAssertEqual(store.active, activeBefore)
        XCTAssertEqual(store.previous, .bundledDefault)
        XCTAssertEqual(store.lastCheck, ImprovementConfigurationCheckRecord(
            at: Date(timeIntervalSince1970: 1_900_000_100),
            result: .rejected,
            rejection: .unexpectedKeySet
        ))
        XCTAssertEqual(try makeStore().active, activeBefore)

        // The same raw body through the real client: lenient fetch succeeds (as for upload),
        // the apply path still rejects it.
        let builtinWithExtra = Self.builtinJSON.replacingOccurrences(
            of: #""workflowPresentation":"standard"}"#,
            with: #""workflowPresentation":"standard","futureField":{"added":true}}"#
        )
        let client = try WebCDLSyncClient(
            httpClient: QueueConfigurationHTTPClient(responses: [(200, builtinWithExtra)]),
            authTokenProvider: { "entra-token" }
        )
        let lenient = try await client.fetchImprovementConfig()
        XCTAssertEqual(lenient.configVersion.rawValue, "builtin.v1")
        let viaClient = await makeService(store: store, json: builtinWithExtra).refresh()
        XCTAssertEqual(viaClient, .rejected(.unexpectedKeySet))
        XCTAssertEqual(store.active, activeBefore)
        XCTAssertEqual(store.lastCheck?.rejection, .unexpectedKeySet)
    }

    func testConfigApplyStillRejectsMissingTopLevelKeyAndKeepsActive() async throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let activeBefore = store.active

        // Service level: a body missing a contract key is `unexpected_key_set`.
        let offered = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)
        for missing in ["activeReleaseId", "layoutDensity"] {
            let body = try Self.body(for: offered, removing: [missing])
            let outcome = await makeService(
                store: store,
                remote: StubConfigurationRemoteClient(result: .success(offered), rawBody: body)
            ).refresh()
            XCTAssertEqual(outcome, .rejected(.unexpectedKeySet), missing)
            XCTAssertEqual(store.active, activeBefore, missing)
            XCTAssertEqual(store.lastCheck?.rejection, .unexpectedKeySet, missing)
        }

        // Real client: a missing optional key decodes leniently and is caught by the apply-path
        // key check; a missing required key fails typed decoding. Both are refused.
        let missingRelease = Self.builtinJSON.replacingOccurrences(of: #""activeReleaseId":null,"#, with: "")
        let missingReleaseOutcome = await makeService(store: store, json: missingRelease).refresh()
        XCTAssertEqual(missingReleaseOutcome, .rejected(.unexpectedKeySet))
        XCTAssertEqual(store.active, activeBefore)

        let missingDensity = Self.builtinJSON.replacingOccurrences(of: #""layoutDensity":"comfortable","#, with: "")
        XCTAssertNotEqual(missingDensity, Self.builtinJSON)
        let missingDensityOutcome = await makeService(store: store, json: missingDensity).refresh()
        XCTAssertEqual(missingDensityOutcome, .rejected(.malformedResponse))
        XCTAssertEqual(store.active, activeBefore)
        XCTAssertEqual(store.lastCheck?.result, .rejected)
    }

    func testRefreshUsesSavedBackendURLFromContext() async throws {
        let store = try makeStore()
        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)))
        let receivedURLs = ConfigurationValueRecorder()
        let service = ImprovementConfigurationService(
            store: store,
            readContext: { Self.contextA },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { context, _ in
                receivedURLs.values.append(context.backendURL)
                return remote
            }
        )

        let outcome = await service.refresh()

        XCTAssertEqual(outcome, .applied(version: "2026.11.23-r1"))
        XCTAssertEqual(receivedURLs.values, [Self.contextA.backendURL])
    }

    func testRefreshDiscardsResultWhenIdentityChangesInFlight() async throws {
        let otherAccount = ImprovementConfigurationRefreshContext(backendURL: Self.contextA.backendURL, identity: Self.identityB)
        let otherBackend = ImprovementConfigurationRefreshContext(backendURL: "https://other-sync.example.test", identity: Self.identityA)
        let cases: [(String, ImprovementConfigurationRefreshContext?, Result<ImprovementRemoteConfigV1, Error>)] = [
            ("account changed", otherAccount, .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB))),
            ("backend changed", otherBackend, .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB))),
            ("disconnected", nil, .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB))),
            ("error after account change", otherAccount, .failure(WebCDLSyncError.unauthorized))
        ]
        for (index, (label, second, result)) in cases.enumerated() {
            // The store's own identity source keeps reporting A throughout.
            let fileName = "discard-in-flight-\(index).json"
            let store = try makeStore(fileName: fileName)
            let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA), now: appliedAt), .applied, label)
            let checkedAt = Date(timeIntervalSince1970: 1_900_000_050)
            XCTAssertTrue(store.recordCheck(.unchanged, now: checkedAt), label)
            let expectedCheck = ImprovementConfigurationCheckRecord(at: checkedAt, result: .unchanged, rejection: nil)
            let configURL = directoryURL.appendingPathComponent(fileName)
            let bytesBefore = try Data(contentsOf: configURL)

            // Start and pre-request reads see A; the change is seen by the post-fetch read.
            let contexts = ConfigurationContextSequence([Self.contextA, Self.contextA, second])
            let remote = StubConfigurationRemoteClient(result: result)
            let service = ImprovementConfigurationService(
                store: store,
                readContext: { contexts.next() },
                resolveBearer: { _ in Self.bearerA },
                makeRemoteClient: { _, _ in remote }
            )

            let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

            XCTAssertEqual(outcome, .identityChanged, label)
            XCTAssertNil(outcome.checkResult, label)
            XCTAssertTrue(outcome.isFailure, label)
            XCTAssertEqual(outcome.message, "The web sync account changed during the check. Current configuration kept.")
            XCTAssertEqual(remote.configCallCount, 1, label)
            XCTAssertEqual(contexts.readCount, 3, label)
            if second?.identity == Self.identityB {
                // An observed switch away from A invalidates A's content even though the store
                // still reads A: nothing from B was applied, A's release and history are gone.
                XCTAssertEqual(store.active, .bundledDefault, label)
                XCTAssertNil(store.previous, label)
                XCTAssertNil(store.appliedAt, label)
                XCTAssertEqual(store.lastCheck?.result, .identityChanged, label)
                XCTAssertEqual(try makeStore(fileName: fileName).active, .bundledDefault, label)
            } else {
                // Same identity (only the URL text differs) or disconnect seen only by the
                // service: the store's live identity is still A, so A's configuration is kept.
                XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1", label)
                XCTAssertEqual(store.previous, .bundledDefault, label)
                XCTAssertEqual(store.appliedAt, appliedAt, label)
                XCTAssertEqual(store.lastCheck, expectedCheck, label)
                XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore, label)
            }
        }
    }

    func testStoreRefusesApplyWhenCurrentIdentityDiffersFromFetchedIdentity() async throws {
        // The service saw account A throughout, but the store's identity source already reports
        // account B (for example, the keychain session changed between reads).
        let identityBox = ConfigurationIdentityBox(.identity(Self.identityA))
        let store = try ImprovementConfigurationStore(
            fileURL: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName),
            identityProvider: { identityBox.reading }
        )
        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)))
        let service = ImprovementConfigurationService(
            store: store,
            readContext: {
                identityBox.reading = .identity(Self.identityB)
                return Self.contextA
            },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in remote }
        )

        let outcome = await service.refresh()

        XCTAssertEqual(outcome, .identityChanged)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.lastCheck)
        XCTAssertFalse(FileManager.default.fileExists(
            atPath: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName).path
        ))
    }

    func testRefreshSendsNoRequestWhenAccountSwitchesBeforeRequestConstruction() async throws {
        // 1: the account switches to B while A's bearer is being resolved (for example, during an
        //    asynchronous token refresh). 2: the resolved bearer belongs to another identity.
        // The store's own identity source keeps reporting A, so only the carried observation
        // invalidates A's content.
        for switchesDuringResolution in [true, false] {
            let label = switchesDuringResolution ? "switch during token refresh" : "bearer for other identity"
            let fileName = "switch-before-request-\(switchesDuringResolution).json"
            let store = try makeStore(fileName: fileName)
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, label)
            XCTAssertTrue(store.recordCheck(.unchanged, now: Date(timeIntervalSince1970: 1_900_000_050)), label)
            let current = ConfigurationContextBox(Self.contextA)
            let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)))
            let factoryCalls = ConfigurationCallCounter()
            let resolvedFor = ConfigurationValueRecorder()
            let service = ImprovementConfigurationService(
                store: store,
                readContext: { current.context },
                resolveBearer: { context in
                    resolvedFor.values.append(context.identity.hash)
                    guard switchesDuringResolution else { throw ImprovementConfigurationBearerIdentityMismatch() }
                    current.context = Self.contextB
                    return "synthetic-bearer-b"
                },
                makeRemoteClient: { _, _ in
                    factoryCalls.count += 1
                    return remote
                }
            )

            let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

            XCTAssertEqual(outcome, .identityChanged, label)
            XCTAssertNil(outcome.checkResult, label)
            XCTAssertEqual(resolvedFor.values, [Self.identityA.hash], label)
            XCTAssertEqual(factoryCalls.count, 0, label)
            XCTAssertEqual(remote.configCallCount, 0, label)
            XCTAssertEqual(store.active, .bundledDefault, label)
            XCTAssertNil(store.previous, label)
            XCTAssertNil(store.appliedAt, label)
            XCTAssertEqual(store.lastCheck?.result, .identityChanged, label)
            let reopened = try makeStore(fileName: fileName)
            XCTAssertEqual(reopened.active, .bundledDefault, label)
            XCTAssertNil(reopened.previous, label)
            XCTAssertEqual(reopened.lastCheck?.result, .identityChanged, label)
        }

        // No usable (unexpired) bearer: no request; the check never refreshes credentials, so
        // it asks for a refreshed sign-in and records `authenticationRequired`.
        let store = try makeStore()
        let factoryCalls = ConfigurationCallCounter()
        let noBearer = ImprovementConfigurationService(
            store: store,
            readContext: { Self.contextA },
            resolveBearer: { _ in nil },
            makeRemoteClient: { _, _ in
                factoryCalls.count += 1
                throw WebCDLSyncError.invalidResponse
            }
        )
        let outcome = await noBearer.refresh()
        XCTAssertEqual(outcome, .signInNeedsRefresh)
        XCTAssertEqual(outcome.message, "Sign-in needs refreshing; open Web Sync or upload first. Current configuration kept.")
        XCTAssertTrue(outcome.isFailure)
        XCTAssertEqual(factoryCalls.count, 0)
        XCTAssertEqual(store.lastCheck?.result, .authenticationRequired)
    }

    func testRefreshSendsExactlyTheCapturedBearer() async throws {
        let store = try makeStore()
        let http = QueueConfigurationHTTPClient(responses: [(200, Self.builtinJSON)])
        let receivedBearers = ConfigurationValueRecorder()
        let service = ImprovementConfigurationService(
            store: store,
            readContext: { Self.contextA },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, bearer in
                receivedBearers.values.append(bearer)
                return try WebCDLSyncClient(httpClient: http, authTokenProvider: { bearer })
            }
        )

        let outcome = await service.refresh()

        XCTAssertEqual(outcome, .applied(version: "builtin.v1"))
        XCTAssertEqual(receivedBearers.values, [Self.bearerA])
        XCTAssertEqual(http.requests.count, 1)
        XCTAssertEqual(http.requests.first?.value(forHTTPHeaderField: "Authorization"), "Bearer \(Self.bearerA)")
    }

    func testDisconnectAfterFinalIdentityCheckKeepsIdentityChangedReason() async throws {
        let cases: [(String, Result<ImprovementRemoteConfigV1, Error>)] = [
            ("new config", .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB))),
            ("same config", .success(try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA))),
            ("server error", .failure(WebCDLSyncError.unauthorized)),
            ("invalid config", .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB, schemaVersion: "2.0.0")))
        ]
        for (index, item) in cases.enumerated() {
            let label = item.0
            let fileURL = directoryURL.appendingPathComponent("disconnect-\(index).json")
            let identityBox = ConfigurationIdentityBox(.identity(Self.identityA))
            let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { identityBox.reading })
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, label)
            let reads = ConfigurationCallCounter()
            let result = item.1
            let service = ImprovementConfigurationService(
                store: store,
                readContext: {
                    reads.count += 1
                    // A disconnects right after the post-fetch identity check passes.
                    if reads.count == 3 { identityBox.reading = .signedOut }
                    return Self.contextA
                },
                resolveBearer: { _ in Self.bearerA },
                makeRemoteClient: { _, _ in StubConfigurationRemoteClient(result: result) }
            )

            let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

            XCTAssertEqual(outcome, .identityChanged, label)
            XCTAssertEqual(reads.count, 3, label)
            XCTAssertEqual(store.active, .bundledDefault, label)
            XCTAssertNil(store.previous, label)
            XCTAssertEqual(store.lastCheck?.result, .identityChanged, label)
            XCTAssertNil(store.lastCheck?.rejection, label)

            let reloaded = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { identityBox.reading })
            XCTAssertEqual(reloaded.active, .bundledDefault, label)
            XCTAssertNil(reloaded.previous, label)
            XCTAssertEqual(reloaded.lastCheck?.result, .identityChanged, label)
        }
    }

    func testSignedOutRefreshKeepsIdentityChangedReason() async throws {
        let fileURL = directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)
        let identityBox = ConfigurationIdentityBox(.identity(Self.identityA))
        let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { identityBox.reading })
        let r1 = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)
        XCTAssertEqual(store.apply(remote: r1), .applied)
        let signedOut = ImprovementConfigurationService(
            store: store,
            readContext: { nil },
            resolveBearer: { _ in nil },
            makeRemoteClient: { _, _ in throw WebCDLSyncError.invalidBackendURL }
        )

        // The refresh itself is the first read after disconnect, so it discovers the reset.
        identityBox.reading = .signedOut
        let first = await signedOut.refresh()
        XCTAssertEqual(first, .oidcConfigurationRequired)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)

        // A later signed-out check does not hide the reason either.
        let second = await signedOut.refresh()
        XCTAssertEqual(second, .oidcConfigurationRequired)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)

        let reloaded = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { identityBox.reading })
        XCTAssertEqual(reloaded.active, .bundledDefault)
        XCTAssertEqual(reloaded.lastCheck?.result, .identityChanged)
        XCTAssertEqual(reloaded.labels().lastCheck, "Web sync account changed; using bundled default")

        // A check bound to a signed-in identity replaces it; apply and check persist together.
        identityBox.reading = .identity(Self.identityA)
        let appliedAt = Date(timeIntervalSince1970: 1_900_001_000)
        let applied = await makeService(store: store, remote: StubConfigurationRemoteClient(result: .success(r1))).refresh(now: appliedAt)
        XCTAssertEqual(applied, .applied(version: "2026.11.23-r1"))
        let reloadedApplied = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { identityBox.reading })
        XCTAssertEqual(reloadedApplied.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloadedApplied.appliedAt, appliedAt)
        XCTAssertEqual(reloadedApplied.lastCheck, ImprovementConfigurationCheckRecord(at: appliedAt, result: .applied, rejection: nil))
    }

    func testDiscardedCheckResetsPreviousIdentityEvenIfOriginalAccountReturnsBeforeNextRead() async throws {
        // The context reader and the store read the same identity source. The switch to B is
        // observed by the pre-request guard (during bearer resolution) or the post-fetch guard
        // (during the request); A signs back in before any store getter or reload.
        for switchesDuringFetch in [false, true] {
            let label = switchesDuringFetch ? "switch during fetch" : "switch during bearer resolution"
            let fileURL = directoryURL.appendingPathComponent("discard-\(switchesDuringFetch).json")
            let account = ConfigurationAccountSource(Self.contextA)
            let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, label)
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied, label)

            let r3 = try releaseRemote(version: "2026.11.25-r3", releaseId: Self.releaseB)
            let remote = ClosureConfigurationRemoteClient {
                if switchesDuringFetch { account.current = Self.contextB }
                return r3
            }
            let service = ImprovementConfigurationService(
                store: store,
                readContext: { account.current },
                resolveBearer: { _ in
                    if !switchesDuringFetch { account.current = Self.contextB }
                    return Self.bearerA
                },
                makeRemoteClient: { _, _ in remote }
            )

            let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))
            XCTAssertEqual(outcome, .identityChanged, label)
            XCTAssertEqual(remote.callCount, switchesDuringFetch ? 1 : 0, label)

            // A returns before the store is read again.
            account.current = Self.contextA
            let reopened = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
            XCTAssertEqual(reopened.active, .bundledDefault, label)
            XCTAssertNil(reopened.previous, label)
            XCTAssertNil(reopened.appliedAt, label)
            XCTAssertNil(reopened.lastTransition, label)
            XCTAssertEqual(reopened.lastCheck?.result, .identityChanged, label)
            XCTAssertEqual(reopened.rollbackToPrevious(), .noPrevious, label)
        }
    }

    func testDiscardCarriesObservedSwitchEvenIfOriginalAccountReturnsBeforeStoreReconciles() async throws {
        // The reader observes B, then A signs back in before the store's own identity read, so
        // the store alone would see A's digest match. The observed switch must still reset A.
        for observedAt in [2, 3] {
            let label = observedAt == 2 ? "observed by pre-request guard" : "observed by post-fetch guard"
            let fileName = "carried-switch-\(observedAt).json"
            let account = ConfigurationAccountSource(Self.contextA)
            let store = try ImprovementConfigurationStore(
                fileURL: directoryURL.appendingPathComponent(fileName),
                identityProvider: { account.reading }
            )
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, label)
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied, label)
            let reads = ConfigurationCallCounter()
            let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.25-r3", releaseId: Self.releaseB)))
            let service = ImprovementConfigurationService(
                store: store,
                readContext: {
                    reads.count += 1
                    guard reads.count == observedAt else { return account.current }
                    // Observes B; A is back before anything else reads the identity.
                    account.current = Self.contextA
                    return Self.contextB
                },
                resolveBearer: { _ in Self.bearerA },
                makeRemoteClient: { _, _ in remote }
            )

            let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

            XCTAssertEqual(outcome, .identityChanged, label)
            XCTAssertNil(outcome.checkResult, label)
            XCTAssertEqual(reads.count, observedAt, label)
            XCTAssertEqual(remote.configCallCount, observedAt == 3 ? 1 : 0, label)
            XCTAssertEqual(account.current, Self.contextA, label)
            let reopened = try ImprovementConfigurationStore(
                fileURL: directoryURL.appendingPathComponent(fileName),
                identityProvider: { account.reading }
            )
            XCTAssertEqual(reopened.active, .bundledDefault, label)
            XCTAssertNil(reopened.previous, label)
            XCTAssertNil(reopened.appliedAt, label)
            XCTAssertNil(reopened.lastTransition, label)
            XCTAssertEqual(reopened.lastCheck?.result, .identityChanged, label)
            XCTAssertEqual(reopened.rollbackToPrevious(), .noPrevious, label)
        }
    }

    func testBearerMismatchIsNotMaskedByNilContextAtPreRequestGuard() async throws {
        // The resolver sees B's token, then the pre-request read returns nil (for example, the
        // editable URL differs from the saved one). The store's identity source keeps reporting A,
        // so only the carried mismatch invalidates A's release and history.
        let fileURL = directoryURL.appendingPathComponent("mismatch-nil-context.json")
        let account = ConfigurationAccountSource(Self.contextA)
        let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied)
        let contexts = ConfigurationContextSequence([Self.contextA, nil])
        let factoryCalls = ConfigurationCallCounter()
        let service = ImprovementConfigurationService(
            store: store,
            readContext: { contexts.next() },
            resolveBearer: { _ in throw ImprovementConfigurationBearerIdentityMismatch() },
            makeRemoteClient: { _, _ in
                factoryCalls.count += 1
                throw WebCDLSyncError.invalidResponse
            }
        )

        let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

        XCTAssertEqual(outcome, .identityChanged)
        XCTAssertNil(outcome.checkResult)
        XCTAssertEqual(contexts.readCount, 2)
        XCTAssertEqual(factoryCalls.count, 0)
        XCTAssertEqual(account.current, Self.contextA)
        let reopened = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(reopened.active, .bundledDefault)
        XCTAssertNil(reopened.previous)
        XCTAssertNil(reopened.appliedAt)
        XCTAssertNil(reopened.lastTransition)
        XCTAssertEqual(reopened.lastCheck?.result, .identityChanged)
        XCTAssertEqual(reopened.rollbackToPrevious(), .noPrevious)
    }

    func testDiscardReportsStorageFailedWhenRequiredResetCannotBeSaved() async throws {
        let subdirectoryURL = directoryURL.appendingPathComponent("blocked", isDirectory: true)
        try FileManager.default.createDirectory(at: subdirectoryURL, withIntermediateDirectories: true)
        let fileURL = subdirectoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)
        let account = ConfigurationAccountSource(Self.contextA)
        let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let aBytes = try Data(contentsOf: fileURL)

        // Storage fails while A's file stays intact: park the directory, put a file at its path.
        let parkedURL = directoryURL.appendingPathComponent("blocked-parked", isDirectory: true)
        try FileManager.default.moveItem(at: subdirectoryURL, to: parkedURL)
        try Data("blocked-parent".utf8).write(to: subdirectoryURL)

        // Observed switch to B during bearer resolution: the required reset cannot be written.
        let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)))
        let switching = ImprovementConfigurationService(
            store: store,
            readContext: { account.current },
            resolveBearer: { _ in
                account.current = Self.contextB
                return Self.bearerA
            },
            makeRemoteClient: { _, _ in remote }
        )
        let first = await switching.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))
        XCTAssertEqual(first, .storageFailed)
        XCTAssertTrue(first.isFailure)
        XCTAssertEqual(remote.configCallCount, 0)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)

        // A is back; a discarded check (context becomes nil) still reports the pending reset.
        account.current = Self.contextA
        let contexts = ConfigurationContextSequence([Self.contextA, nil])
        let reconciling = ImprovementConfigurationService(
            store: store,
            readContext: { contexts.next() },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in remote }
        )
        let second = await reconciling.refresh(now: Date(timeIntervalSince1970: 1_900_000_950))
        XCTAssertEqual(second, .storageFailed)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)

        // Storage recovers with A's file still present: the retained reset is written.
        try FileManager.default.removeItem(at: subdirectoryURL)
        try FileManager.default.moveItem(at: parkedURL, to: subdirectoryURL)
        XCTAssertEqual(try Data(contentsOf: fileURL), aBytes)
        XCTAssertEqual(store.labels().configuration, "local-foundation-v1 (bundled)")
        XCTAssertNotEqual(try Data(contentsOf: fileURL), aBytes)
        let reopened = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(reopened.active, .bundledDefault)
        XCTAssertNil(reopened.previous)
        XCTAssertEqual(reopened.lastCheck?.result, .identityChanged)
        XCTAssertEqual(remote.configCallCount, 0)
    }

    func testDiscardKeepsConfigurationAlreadyAppliedForTheNewIdentity() async throws {
        // B signs in during A's request and applies its own configuration; A's discarded check
        // must invalidate only what A still owns, never B's newer configuration.
        let fileURL = directoryURL.appendingPathComponent("carried-switch-new-identity.json")
        let account = ConfigurationAccountSource(Self.contextA)
        let store = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let bAppliedAt = Date(timeIntervalSince1970: 1_900_000_500)
        let bRelease = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)
        let fetchedForA = try releaseRemote(version: "2026.11.25-r3", releaseId: Self.releaseA)
        let bApply = ConfigurationValueRecorder()
        let remote = ClosureConfigurationRemoteClient {
            account.current = Self.contextB
            let result = store.apply(remote: bRelease, now: bAppliedAt, expectedIdentity: Self.identityB)
            bApply.values.append(result == .applied ? "applied" : "not applied")
            return fetchedForA
        }
        let service = ImprovementConfigurationService(
            store: store,
            readContext: { account.current },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in remote }
        )

        let outcome = await service.refresh(now: Date(timeIntervalSince1970: 1_900_000_900))

        XCTAssertEqual(outcome, .identityChanged)
        XCTAssertEqual(remote.callCount, 1)
        XCTAssertEqual(bApply.values, ["applied"])
        // B's apply already replaced A's content (A's release is not B's rollback target).
        let reopened = try ImprovementConfigurationStore(fileURL: fileURL, identityProvider: { account.reading })
        XCTAssertEqual(reopened.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(reopened.previous, .bundledDefault)
        XCTAssertEqual(reopened.appliedAt, bAppliedAt)
        XCTAssertEqual(reopened.lastTransition, .applied)
    }

    func testBoundBearerReturnsOnlyTheCapturedIdentitysUsableToken() throws {
        let backend = "https://sync.example.test"
        let account = "synthetic-account"
        let tokenA = Self.syntheticJWT(oid: "synthetic-oid-a")
        let tokenB = Self.syntheticJWT(oid: "synthetic-oid-b")
        guard case let .identity(identityA) = ImprovementConfigurationIdentityBuilder.reading(
            savedBackendURL: backend,
            savedAccountIdentifier: account,
            accessToken: tokenA
        ) else {
            return XCTFail("expected an identity")
        }
        let context = ImprovementConfigurationRefreshContext(backendURL: backend, identity: identityA)

        XCTAssertEqual(
            try ImprovementConfigurationService.boundBearer(
                usableAccessToken: tokenA, context: context, savedBackendURL: backend, savedAccountIdentifier: account
            ),
            tokenA
        )
        // Expired or absent token: nil, never a refresh.
        XCTAssertNil(try ImprovementConfigurationService.boundBearer(
            usableAccessToken: nil, context: context, savedBackendURL: backend, savedAccountIdentifier: account
        ))
        XCTAssertNil(try ImprovementConfigurationService.boundBearer(
            usableAccessToken: "  ", context: context, savedBackendURL: backend, savedAccountIdentifier: account
        ))
        // Another subject, account or backend: never sent.
        XCTAssertThrowsError(try ImprovementConfigurationService.boundBearer(
            usableAccessToken: tokenB, context: context, savedBackendURL: backend, savedAccountIdentifier: account
        )) { XCTAssertTrue($0 is ImprovementConfigurationBearerIdentityMismatch) }
        XCTAssertThrowsError(try ImprovementConfigurationService.boundBearer(
            usableAccessToken: tokenA, context: context, savedBackendURL: backend, savedAccountIdentifier: "synthetic-other"
        ))
        XCTAssertThrowsError(try ImprovementConfigurationService.boundBearer(
            usableAccessToken: tokenA, context: context, savedBackendURL: "https://other-sync.example.test", savedAccountIdentifier: account
        ))
    }

    #if canImport(Security)
    func testLiveResolverWithExpiredTokenSendsNoRequestAndNeverMutatesCredentials() async throws {
        let suiteName = "ImprovementConfigurationServiceTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        defaults.set(WebCDLSyncClient.defaultBackendURLString, forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-account", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let now = Date(timeIntervalSince1970: 10_000)
        let accessToken = Self.syntheticJWT(oid: "synthetic-oid-a")

        for expired in [true, false] {
            let label = expired ? "expired" : "valid control"
            let session = WebCDLSyncOIDCTokenSession(
                accessToken: accessToken,
                refreshToken: "synthetic-refresh-token",
                // Inside the 300 s refresh leeway when "expired".
                expiresAt: now.addingTimeInterval(expired ? 60 : 3_600),
                tokenType: "Bearer",
                scope: nil
            )
            let sessionStore = RecordingConfigurationOIDCSessionStore(session)
            let tokenStore = RecordingConfigurationTokenStore(accessToken)
            let authenticator = RecordingConfigurationOIDCAuthenticator()
            let settings = WebCDLSyncConnectionSettings(
                defaults: defaults,
                tokenStore: tokenStore,
                oidcSessionStore: sessionStore,
                oidcAuthenticator: authenticator,
                now: { now },
                syncFeatureEnabled: true
            )
            let fileURL = directoryURL.appendingPathComponent("live-\(expired).json")
            let store = try ImprovementConfigurationStore(
                fileURL: fileURL,
                identityProvider: {
                    ImprovementConfigurationIdentityBuilder.liveReading(defaults: defaults, sessionStore: sessionStore)
                }
            )
            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, label)
            let remote = StubConfigurationRemoteClient(result: .success(try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)))
            let receivedBearers = ConfigurationValueRecorder()
            let service = ImprovementConfigurationService(
                store: store,
                readContext: ImprovementConfigurationService.liveContextReader(
                    settings: settings,
                    defaults: defaults,
                    sessionStore: sessionStore
                ),
                resolveBearer: ImprovementConfigurationService.liveBearerResolver(
                    defaults: defaults,
                    sessionStore: sessionStore,
                    now: { now }
                ),
                makeRemoteClient: { _, bearer in
                    receivedBearers.values.append(bearer)
                    return remote
                }
            )

            let outcome = await service.refresh(now: now)

            if expired {
                XCTAssertEqual(outcome, .signInNeedsRefresh, label)
                XCTAssertEqual(receivedBearers.values, [], label)
                XCTAssertEqual(remote.configCallCount, 0, label)
                XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1", label)
                XCTAssertEqual(store.lastCheck?.result, .authenticationRequired, label)
            } else {
                XCTAssertEqual(outcome, .applied(version: "2026.11.24-r2"), label)
                XCTAssertEqual(receivedBearers.values, [accessToken], label)
                XCTAssertEqual(remote.configCallCount, 1, label)
            }
            // Read-only either way: no token refresh, no credential write or deletion.
            XCTAssertEqual(authenticator.refreshCallCount, 0, label)
            XCTAssertEqual(sessionStore.saveCount, 0, label)
            XCTAssertEqual(sessionStore.deleteCount, 0, label)
            XCTAssertEqual(try sessionStore.loadSession(), session, label)
            XCTAssertEqual(tokenStore.saveCount, 0, label)
            XCTAssertEqual(tokenStore.deleteCount, 0, label)
            XCTAssertEqual(settings.bearerToken, accessToken, label)
            XCTAssertNil(settings.tokenStorageMessage, label)
        }
    }
    #endif

    // MARK: Helpers

    /// Unsigned synthetic JWT carrying only an `oid` claim.
    private static func syntheticJWT(oid: String) -> String {
        func base64URL(_ json: String) -> String {
            Data(json.utf8).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
        }
        return "\(base64URL(#"{"alg":"none"}"#)).\(base64URL("{\"oid\":\"\(oid)\"}")).synthetic-signature"
    }

    // Synthetic identity digests only.
    private static let identityA = ImprovementConfigurationIdentity(hash: String(repeating: "a", count: 64))
    private static let identityB = ImprovementConfigurationIdentity(hash: String(repeating: "b", count: 64))
    private static let contextA = ImprovementConfigurationRefreshContext(
        backendURL: "https://sync.example.test",
        identity: identityA
    )
    private static let contextB = ImprovementConfigurationRefreshContext(
        backendURL: "https://sync.example.test",
        identity: identityB
    )
    private static let bearerA = "synthetic-bearer-a"

    /// Stores in these tests are scoped to synthetic identity A, matching `contextA`.
    private func makeStore(fileName: String = ImprovementConfigurationStore.fileName) throws -> ImprovementConfigurationStore {
        try ImprovementConfigurationStore(
            fileURL: directoryURL.appendingPathComponent(fileName),
            identityProvider: { .identity(Self.identityA) }
        )
    }

    private func makeService(
        store: ImprovementConfigurationStore,
        remote: StubConfigurationRemoteClient,
        hasOIDCConfiguration: Bool = true
    ) -> ImprovementConfigurationService {
        ImprovementConfigurationService(
            store: store,
            readContext: { hasOIDCConfiguration ? Self.contextA : nil },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, _ in remote }
        )
    }

    /// Routes the refresh through the real `WebCDLSyncClient` raw-body path.
    private func makeService(store: ImprovementConfigurationStore, json: String) -> ImprovementConfigurationService {
        ImprovementConfigurationService(
            store: store,
            readContext: { Self.contextA },
            resolveBearer: { _ in Self.bearerA },
            makeRemoteClient: { _, bearer in
                try WebCDLSyncClient(
                    httpClient: QueueConfigurationHTTPClient(responses: [(200, json)]),
                    authTokenProvider: { bearer }
                )
            }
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

    /// The canonical contract body for `remote` with top-level keys added or removed.
    private static func body(
        for remote: ImprovementRemoteConfigV1,
        adding added: [String: Any] = [:],
        removing removed: [String] = []
    ) throws -> String {
        var object = try XCTUnwrap(JSONSerialization.jsonObject(with: remote.canonicalTestBody) as? [String: Any])
        for (key, value) in added { object[key] = value }
        for key in removed { object.removeValue(forKey: key) }
        let data = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        return try XCTUnwrap(String(data: data, encoding: .utf8))
    }
}

private final class ConfigurationCallCounter: @unchecked Sendable {
    var count = 0
}

private final class ConfigurationValueRecorder: @unchecked Sendable {
    var values: [String] = []
}

private final class ConfigurationIdentityBox: @unchecked Sendable {
    var reading: ImprovementConfigurationIdentityReading

    init(_ reading: ImprovementConfigurationIdentityReading) {
        self.reading = reading
    }
}

private final class ConfigurationContextBox: @unchecked Sendable {
    var context: ImprovementConfigurationRefreshContext?

    init(_ context: ImprovementConfigurationRefreshContext?) {
        self.context = context
    }
}

/// One account source shared by the context reader and the store's identity provider.
private final class ConfigurationAccountSource: @unchecked Sendable {
    var current: ImprovementConfigurationRefreshContext

    init(_ current: ImprovementConfigurationRefreshContext) {
        self.current = current
    }

    var reading: ImprovementConfigurationIdentityReading {
        .identity(current.identity)
    }
}

/// Runs a closure when the config is fetched (for example, to switch accounts mid-request).
private final class ClosureConfigurationRemoteClient: ImprovementEventRemoteClient, ImprovementConfigurationRemoteClient {
    private let onFetch: () -> ImprovementRemoteConfigV1
    private(set) var callCount = 0

    init(_ onFetch: @escaping () -> ImprovementRemoteConfigV1) {
        self.onFetch = onFetch
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        callCount += 1
        return onFetch()
    }

    func fetchImprovementConfigResponse() async throws -> ImprovementFetchedRemoteConfigV1 {
        let config = try await fetchImprovementConfig()
        return ImprovementFetchedRemoteConfigV1(config: config, rawBody: config.canonicalTestBody)
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        throw WebCDLSyncError.invalidResponse
    }
}

#if canImport(Security)
private final class RecordingConfigurationOIDCSessionStore: WebCDLSyncOIDCSessionStoring {
    private var session: WebCDLSyncOIDCTokenSession?
    private(set) var saveCount = 0
    private(set) var deleteCount = 0

    init(_ session: WebCDLSyncOIDCTokenSession?) {
        self.session = session
    }

    func loadSession() throws -> WebCDLSyncOIDCTokenSession? {
        session
    }

    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws {
        saveCount += 1
        self.session = session
    }

    func deleteSession() throws {
        deleteCount += 1
        session = nil
    }
}

private final class RecordingConfigurationTokenStore: WebCDLSyncSecureTokenStoring {
    private var token: String
    private(set) var saveCount = 0
    private(set) var deleteCount = 0

    init(_ token: String) {
        self.token = token
    }

    func loadToken() throws -> String {
        token
    }

    func saveToken(_ token: String) throws {
        saveCount += 1
        self.token = token
    }

    func deleteToken() throws {
        deleteCount += 1
        token = ""
    }
}

/// Any refresh would be a credential-mutating path; it is counted and fails as expired.
private final class RecordingConfigurationOIDCAuthenticator: WebCDLSyncOIDCAuthenticating {
    private(set) var refreshCallCount = 0

    func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge {
        throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
    }

    func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
        throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
    }

    func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession {
        refreshCallCount += 1
        throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
    }
}
#endif

/// Returns the given contexts in order (the last one repeats) and counts reads.
private final class ConfigurationContextSequence: @unchecked Sendable {
    private var contexts: [ImprovementConfigurationRefreshContext?]
    private(set) var readCount = 0

    init(_ contexts: [ImprovementConfigurationRefreshContext?]) {
        self.contexts = contexts
    }

    func next() -> ImprovementConfigurationRefreshContext? {
        readCount += 1
        guard contexts.count > 1 else { return contexts.first ?? nil }
        return contexts.removeFirst()
    }
}

/// Mirrors `GET /v1/improvement/config`: returns a decoded config or throws the client's
/// mapped status error (404 -> .syncDisabled, 401 -> .unauthorized, 403 -> .insufficientRole).
private final class StubConfigurationRemoteClient: ImprovementEventRemoteClient, ImprovementConfigurationRemoteClient {
    private let result: Result<ImprovementRemoteConfigV1, Error>
    private let rawBody: Data?
    private(set) var configCallCount = 0
    private(set) var uploadCallCount = 0

    /// `rawBody` overrides the canonical contract body derived from the decoded config.
    init(result: Result<ImprovementRemoteConfigV1, Error>, rawBody: String? = nil) {
        self.result = result
        self.rawBody = rawBody.map { Data($0.utf8) }
    }

    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        configCallCount += 1
        return try result.get()
    }

    func fetchImprovementConfigResponse() async throws -> ImprovementFetchedRemoteConfigV1 {
        let config = try await fetchImprovementConfig()
        return ImprovementFetchedRemoteConfigV1(config: config, rawBody: rawBody ?? config.canonicalTestBody)
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        uploadCallCount += 1
        throw WebCDLSyncError.invalidResponse
    }
}

/// Suspends `fetchImprovementConfig()` until the test resumes it, so a refresh can be cancelled
/// while the request is in flight.
private final class SuspendedConfigurationRemoteClient: ImprovementEventRemoteClient, ImprovementConfigurationRemoteClient,
    @unchecked Sendable {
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

    func fetchImprovementConfigResponse() async throws -> ImprovementFetchedRemoteConfigV1 {
        let config = try await fetchImprovementConfig()
        return ImprovementFetchedRemoteConfigV1(config: config, rawBody: config.canonicalTestBody)
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        throw WebCDLSyncError.invalidResponse
    }
}

private extension ImprovementRemoteConfigV1 {
    /// The exact contract body for this config (all ten top-level keys; `null` release id).
    var canonicalTestBody: Data {
        let object: [String: Any] = [
            "schemaVersion": schemaVersion,
            "configVersion": configVersion.rawValue,
            "source": source.rawValue,
            "activeReleaseId": activeReleaseId.map { $0 as Any } ?? NSNull(),
            "rollbackAvailable": rollbackAvailable,
            "layoutDensity": layoutDensity.rawValue,
            "defaultTab": defaultTab.rawValue,
            "defaultSort": defaultSort.rawValue,
            "optionalShortcuts": optionalShortcuts.map(\.rawValue),
            "workflowPresentation": workflowPresentation.rawValue
        ]
        // Force-try is test-only: the dictionary holds JSON-safe values only.
        return try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    }
}

private final class QueueConfigurationHTTPClient: WebCDLSyncHTTPClient {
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
