import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

/// Account scoping of the improvement configuration. Synthetic identities, URLs and claims only.
final class ImprovementConfigurationIdentityTests: XCTestCase {
    private var directoryURL: URL!

    private static let releaseA = "6F1C2B3A-0000-4000-8000-0000000000A1"
    private static let identityA = ImprovementConfigurationIdentity(hash: String(repeating: "a", count: 64))
    private static let identityB = ImprovementConfigurationIdentity(hash: String(repeating: "b", count: 64))
    private static let backend = "https://sync.example.test"

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementConfigurationIdentityTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        directoryURL = nil
    }

    // MARK: Store scoping

    func testSameIdentityKeepsConfigurationAcrossReload() throws {
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)

        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.labels().configuration, "2026.11.23-r1 (release)")
        let reloaded = try makeStore(box)
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloaded.previous, .bundledDefault)
        XCTAssertEqual(reloaded.lastTransition, .applied)
        XCTAssertNotEqual(reloaded.lastCheck?.result, .identityChanged)
    }

    func testSwitchingToAnotherIdentityResetsToBundledAndLeavesEventsFileUntouched() throws {
        let eventsBytes = Data(#"{"synthetic":"events-file"}"#.utf8)
        try eventsBytes.write(to: eventsURL)
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        // Mid-session apply: the stamp stays the launch version; a relaunch under A stamps the new one.
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")
        let relaunchedA = try makeStore(box)
        XCTAssertEqual(relaunchedA.eventConfigurationVersion.rawValue, "2026.11.23-r1")

        box.reading = .identity(Self.identityB)

        // Label read, active read and event stamp all see the reset.
        let labels = store.labels()
        XCTAssertEqual(labels.configuration, "local-foundation-v1 (bundled)")
        XCTAssertEqual(labels.rollback, "No previous configuration")
        XCTAssertEqual(labels.lastCheck, "Web sync account changed; using bundled default")
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)
        XCTAssertNil(store.lastTransition)
        XCTAssertNil(store.appliedAt)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)
        XCTAssertNil(store.lastCheck?.rejection)
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")
        // The session that launched on A's configuration stops stamping it after the switch.
        XCTAssertEqual(relaunchedA.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(relaunchedA.sessionEffective, .bundledDefault)

        // Persisted: a relaunch under either identity starts from the bundled default.
        let reloadedB = try makeStore(box)
        XCTAssertEqual(reloadedB.active, .bundledDefault)
        XCTAssertEqual(reloadedB.lastCheck?.result, .identityChanged)
        box.reading = .identity(Self.identityA)
        let reloadedA = try makeStore(box)
        XCTAssertEqual(reloadedA.active, .bundledDefault)
        XCTAssertNil(reloadedA.previous)

        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testDisconnectResetsToBundledOnLoad() throws {
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)

        box.reading = .signedOut
        let relaunched = try makeStore(box)

        XCTAssertEqual(relaunched.active, .bundledDefault)
        XCTAssertNil(relaunched.previous)
        XCTAssertEqual(relaunched.lastCheck?.result, .identityChanged)
        XCTAssertEqual(relaunched.eventConfigurationVersion.rawValue, "local-foundation-v1")
        // The in-process store sees the same state.
        XCTAssertEqual(store.active, .bundledDefault)
    }

    func testRollbackHistoryFromAnotherIdentityIsNotRestorable() throws {
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        XCTAssertEqual(store.resetToBundledDefault(), .rolledBack)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")

        box.reading = .identity(Self.identityB)

        XCTAssertEqual(store.rollbackToPrevious(), .noPrevious)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)
        XCTAssertEqual(store.labels().rollback, "No previous configuration")
    }

    func testUnavailableIdentityNeverResetsAndRefusesApply() throws {
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        let bytesBefore = try Data(contentsOf: configURL)

        box.reading = .unavailable

        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try makeStore(box).active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2")), .identityChanged)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)

        // Once the identity is readable again and unchanged, the configuration is still there.
        box.reading = .identity(Self.identityA)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
    }

    func testRollbackAndResetRefuseAndWriteNothingWhileIdentityUnavailable() throws {
        // Bugbot (#163): rollback and reset must follow the same "unreadable identity neither
        // resets nor applies" rule as apply.
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1"), now: appliedAt), .applied)
        let bytesBefore = try Data(contentsOf: configURL)

        box.reading = .unavailable

        let later = Date(timeIntervalSince1970: 1_900_000_500)
        XCTAssertEqual(store.rollbackToPrevious(now: later), .identityUnavailable)
        XCTAssertEqual(store.resetToBundledDefault(now: later), .identityUnavailable)
        let relaunched = try makeStore(box)
        XCTAssertEqual(relaunched.rollbackToPrevious(now: later), .identityUnavailable)
        XCTAssertEqual(relaunched.resetToBundledDefault(now: later), .identityUnavailable)
        let relaunchedAgain = try makeStore(box)
        for (label, candidate) in [("in memory", store), ("relaunched", relaunched), ("relaunched again", relaunchedAgain)] {
            XCTAssertEqual(candidate.active.configVersion.rawValue, "2026.11.23-r1", label)
            XCTAssertEqual(candidate.previous, .bundledDefault, label)
            XCTAssertEqual(candidate.lastTransition, .applied, label)
            XCTAssertEqual(candidate.appliedAt, appliedAt, label)
        }
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)

        // Once A is readable again, both work.
        box.reading = .identity(Self.identityA)
        XCTAssertEqual(store.resetToBundledDefault(now: later), .rolledBack)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.rollbackToPrevious(now: later), .rolledBack)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        let afterReturn = try makeStore(box)
        XCTAssertEqual(afterReturn.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(afterReturn.lastTransition, .rolledBack)
        XCTAssertEqual(afterReturn.appliedAt, later)
    }

    func testUnavailableIdentityAtInitRunsBundledForThatSessionAndKeepsTheFile() throws {
        // Astra P2 (4d15467c): ownership of an identity-bound configuration cannot be verified
        // while the identity is unreadable at launch, so that session does not run it.
        let box = IdentityBox(.identity(Self.identityA))
        XCTAssertEqual(try makeStore(box).apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        let bytesBefore = try Data(contentsOf: configURL)

        box.reading = .unavailable
        let session = try makeStore(box)

        XCTAssertEqual(session.sessionEffective, .bundledDefault)
        XCTAssertEqual(session.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(recordLabTaskStarted(store: session)?.configurationVersion.rawValue, "local-foundation-v1")
        // Not a reset: the stored configuration and the file are unchanged.
        XCTAssertEqual(session.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)

        // A becomes readable later in the same session: this instance stays on the bundled default.
        box.reading = .identity(Self.identityA)
        XCTAssertEqual(session.sessionEffective, .bundledDefault)
        XCTAssertEqual(session.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(session.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertNotEqual(session.lastCheck?.result, .identityChanged)
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)

        // The next launch with A readable runs the saved configuration as before.
        let relaunched = try makeStore(box)
        XCTAssertEqual(relaunched.sessionEffective.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(relaunched.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)
    }

    func testIdentityChangeMidSessionStampsBundledOnEventsRecordedAfterIt() throws {
        // Codex P2 (#163) account-scoping exception: a session that launched on A's configuration
        // stamps the bundled default once A is no longer the owner, never A's version.
        let identityA = Self.identityA
        let identityB = Self.identityB
        let switches: [(String, (IdentityBox, ImprovementConfigurationStore) -> Void)] = [
            ("switch to B", { box, _ in box.reading = .identity(identityB) }),
            ("signed out", { box, _ in box.reading = .signedOut }),
            ("invalidated while A is current", { _, store in
                XCTAssertTrue(store.invalidateConfiguration(ownedBy: identityA))
            })
        ]
        for (label, performSwitch) in switches {
            try? FileManager.default.removeItem(at: configURL)
            let box = IdentityBox(.identity(identityA))
            XCTAssertEqual(try makeStore(box).apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied, label)
            let session = try makeStore(box)
            XCTAssertEqual(session.sessionEffective.configVersion.rawValue, "2026.11.23-r1", label)
            XCTAssertEqual(recordLabTaskStarted(store: session)?.configurationVersion.rawValue, "2026.11.23-r1", label)

            performSwitch(box, session)

            XCTAssertEqual(session.sessionEffective, .bundledDefault, label)
            XCTAssertEqual(session.eventConfigurationVersion.rawValue, "local-foundation-v1", label)
            XCTAssertEqual(recordLabTaskStarted(store: session)?.configurationVersion.rawValue, "local-foundation-v1", label)
            // A returning later in the same session does not bring A's version back.
            box.reading = .identity(identityA)
            XCTAssertEqual(session.eventConfigurationVersion.rawValue, "local-foundation-v1", label)
            XCTAssertEqual(try makeStore(box).eventConfigurationVersion.rawValue, "local-foundation-v1", label)
        }
    }

    func testApplyWithMismatchedExpectedIdentityChangesNothing() throws {
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)

        XCTAssertEqual(
            store.apply(remote: try releaseRemote(version: "2026.11.23-r1"), expectedIdentity: Self.identityB),
            .identityChanged
        )
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.lastCheck)
        XCTAssertFalse(FileManager.default.fileExists(atPath: configURL.path))

        box.reading = .signedOut
        XCTAssertEqual(
            store.apply(remote: try releaseRemote(version: "2026.11.23-r1"), expectedIdentity: Self.identityA),
            .identityChanged
        )
        XCTAssertFalse(FileManager.default.fileExists(atPath: configURL.path))

        box.reading = .identity(Self.identityA)
        XCTAssertEqual(
            store.apply(remote: try releaseRemote(version: "2026.11.23-r1"), expectedIdentity: Self.identityA),
            .applied
        )
    }

    func testFileWithoutIdentityHashResetsWhenSignedOutOrSignedIn() throws {
        // Shape written by 54a17a5a, before account scoping existed: no identityHash key.
        let legacy = #"{"schemaVersion":"ccm.improvementConfigurationState.v1","active":{"configVersion":"2026.11.23-r1","source":"release","activeReleaseId":"6F1C2B3A-0000-4000-8000-0000000000A1","layoutDensity":"comfortable","defaultTab":"tasks","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"},"previous":{"configVersion":"local-foundation-v1","source":"bundled","layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"},"appliedAt":"2026-11-23T17:00:00Z","lastTransition":"applied","lastCheck":{"at":"2026-11-23T17:00:00Z","result":"applied"}}"#
        let eventsBytes = Data(#"{"synthetic":"events-file"}"#.utf8)
        try eventsBytes.write(to: eventsURL)

        // A store that is not account-scoped (tests, in-memory fallback) keeps it.
        try Data(legacy.utf8).write(to: configURL)
        let unscoped = try ImprovementConfigurationStore(fileURL: configURL)
        XCTAssertEqual(unscoped.active.configVersion.rawValue, "2026.11.23-r1")

        // Upgrade while signed out: no account owns it, so it resets and history is cleared.
        let signedOut = IdentityBox(.signedOut)
        let afterUpgrade = try makeStore(signedOut)
        XCTAssertEqual(afterUpgrade.active, .bundledDefault)
        XCTAssertNil(afterUpgrade.previous)
        XCTAssertNil(afterUpgrade.lastTransition)
        XCTAssertNil(afterUpgrade.appliedAt)
        XCTAssertEqual(afterUpgrade.rollbackToPrevious(), .noPrevious)
        XCTAssertEqual(afterUpgrade.lastCheck?.result, .identityChanged)
        XCTAssertEqual(afterUpgrade.eventConfigurationVersion.rawValue, "local-foundation-v1")
        let reloaded = try makeStore(signedOut)
        XCTAssertEqual(reloaded.active, .bundledDefault)
        XCTAssertNil(reloaded.previous)
        XCTAssertEqual(reloaded.lastCheck?.result, .identityChanged)
        XCTAssertEqual(reloaded.labels().lastCheck, "Web sync account changed; using bundled default")
        // A signed-out store cannot apply anything.
        XCTAssertEqual(reloaded.apply(remote: try releaseRemote(version: "2026.11.24-r2")), .identityChanged)
        XCTAssertEqual(reloaded.active, .bundledDefault)

        // Upgrade while signed in: the missing digest never matches, so it resets as well.
        try Data(legacy.utf8).write(to: configURL)
        let scoped = try makeStore(IdentityBox(.identity(Self.identityA)))
        XCTAssertEqual(scoped.active, .bundledDefault)
        XCTAssertNil(scoped.previous)
        XCTAssertEqual(scoped.lastCheck?.result, .identityChanged)

        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testFailedResetWriteStaysPendingAndIsPersistedOnceStorageRecovers() throws {
        let eventsBytes = Data(#"{"synthetic":"events-file"}"#.utf8)
        try eventsBytes.write(to: eventsURL)
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        let aBytes = try Data(contentsOf: configURL)

        // Make the directory unwritable while preserving A's file: park the directory and put a
        // plain file at its path.
        let parkedURL = directoryURL.deletingLastPathComponent()
            .appendingPathComponent("\(directoryURL.lastPathComponent)-parked", isDirectory: true)
        try FileManager.default.moveItem(at: directoryURL, to: parkedURL)
        defer { try? FileManager.default.removeItem(at: parkedURL) }
        try Data("blocked-parent".utf8).write(to: directoryURL)

        // B is observed; the reset cannot be written but is in effect in memory.
        box.reading = .identity(Self.identityB)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)
        // Mutations report the storage failure instead of pretending the reset was saved.
        XCTAssertEqual(store.rollbackToPrevious(), .persistenceFailed)
        XCTAssertEqual(store.resetToBundledDefault(), .persistenceFailed)
        XCTAssertEqual(
            store.apply(remote: try releaseRemote(version: "2026.11.24-r2"), expectedIdentity: Self.identityB),
            .persistenceFailed
        )
        // A returns while storage is still failing: A's old content is not shown again.
        box.reading = .identity(Self.identityA)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)

        // Storage recovers with A's file still present and A current: the next read writes the
        // pending reset even though A's digest matches the old file.
        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.moveItem(at: parkedURL, to: directoryURL)
        XCTAssertEqual(try Data(contentsOf: configURL), aBytes)
        XCTAssertEqual(store.labels().configuration, "local-foundation-v1 (bundled)")
        XCTAssertNotEqual(try Data(contentsOf: configURL), aBytes)

        let reopened = try makeStore(box)
        XCTAssertEqual(reopened.active, .bundledDefault)
        XCTAssertNil(reopened.previous)
        XCTAssertNil(reopened.appliedAt)
        XCTAssertNil(reopened.lastTransition)
        XCTAssertEqual(reopened.lastCheck?.result, .identityChanged)
        XCTAssertEqual(reopened.rollbackToPrevious(), .noPrevious)
        XCTAssertEqual(store.rollbackToPrevious(), .noPrevious)
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testDiscardReconciliationReportsFailedResetWriteAndKeepsRetrying() throws {
        let eventsBytes = Data(#"{"synthetic":"events-file"}"#.utf8)
        try eventsBytes.write(to: eventsURL)
        let box = IdentityBox(.identity(Self.identityA))
        let store = try makeStore(box)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        let aBytes = try Data(contentsOf: configURL)

        let parkedURL = directoryURL.deletingLastPathComponent()
            .appendingPathComponent("\(directoryURL.lastPathComponent)-parked", isDirectory: true)
        try FileManager.default.moveItem(at: directoryURL, to: parkedURL)
        defer { try? FileManager.default.removeItem(at: parkedURL) }
        try Data("blocked-parent".utf8).write(to: directoryURL)

        // Observed switch away from A; the reset cannot be written, so both discard paths report it.
        box.reading = .identity(Self.identityB)
        XCTAssertFalse(store.invalidateConfiguration(ownedBy: Self.identityA))
        box.reading = .identity(Self.identityA)
        XCTAssertFalse(store.reconcileWithCurrentIdentity())
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)

        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.moveItem(at: parkedURL, to: directoryURL)
        XCTAssertEqual(try Data(contentsOf: configURL), aBytes)
        // The retained reset is written on the next reconciliation, which then reports success.
        XCTAssertTrue(store.reconcileWithCurrentIdentity())
        XCTAssertNotEqual(try Data(contentsOf: configURL), aBytes)
        XCTAssertTrue(store.invalidateConfiguration(ownedBy: Self.identityA))

        let reopened = try makeStore(box)
        XCTAssertEqual(reopened.active, .bundledDefault)
        XCTAssertNil(reopened.previous)
        XCTAssertEqual(reopened.lastCheck?.result, .identityChanged)
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testInvalidationDuringUnreadableFileIsAppliedWhenTheFileLoadsUnderTheOriginalIdentity() throws {
        let eventsBytes = Data(#"{"synthetic":"events-file"}"#.utf8)
        try eventsBytes.write(to: eventsURL)
        let box = IdentityBox(.identity(Self.identityA))
        XCTAssertEqual(try makeStore(box).apply(remote: try releaseRemote(version: "2026.11.23-r1")), .applied)
        let aBytes = try Data(contentsOf: configURL)

        // A's file is temporarily unreadable (a directory stands at its path) when the store starts.
        let parkedFileURL = directoryURL.appendingPathComponent("parked-config.json")
        try FileManager.default.moveItem(at: configURL, to: parkedFileURL)
        try FileManager.default.createDirectory(at: configURL, withIntermediateDirectories: true)
        let store = try makeStore(box)

        // A switch away from A is observed while the retry still fails.
        box.reading = .identity(Self.identityB)
        XCTAssertFalse(store.invalidateConfiguration(ownedBy: Self.identityA))
        XCTAssertEqual(store.active, .bundledDefault)

        // A is current again and the file becomes readable with A's old content and digest.
        box.reading = .identity(Self.identityA)
        try FileManager.default.removeItem(at: configURL)
        try FileManager.default.moveItem(at: parkedFileURL, to: configURL)
        XCTAssertEqual(try Data(contentsOf: configURL), aBytes)

        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertNil(store.previous)
        XCTAssertNil(store.appliedAt)
        XCTAssertNil(store.lastTransition)
        XCTAssertEqual(store.lastCheck?.result, .identityChanged)
        XCTAssertEqual(store.rollbackToPrevious(), .noPrevious)
        XCTAssertNotEqual(try Data(contentsOf: configURL), aBytes)

        let reopened = try makeStore(box)
        XCTAssertEqual(reopened.active, .bundledDefault)
        XCTAssertNil(reopened.previous)
        XCTAssertEqual(reopened.lastCheck?.result, .identityChanged)
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testInvalidationDuringUnreadableFileKeepsAnotherIdentitysLoadedConfiguration() throws {
        let box = IdentityBox(.identity(Self.identityB))
        XCTAssertEqual(try makeStore(box).apply(remote: try releaseRemote(version: "2026.11.24-r2")), .applied)

        let parkedFileURL = directoryURL.appendingPathComponent("parked-config.json")
        try FileManager.default.moveItem(at: configURL, to: parkedFileURL)
        try FileManager.default.createDirectory(at: configURL, withIntermediateDirectories: true)
        let store = try makeStore(box)
        XCTAssertFalse(store.invalidateConfiguration(ownedBy: Self.identityA))

        try FileManager.default.removeItem(at: configURL)
        try FileManager.default.moveItem(at: parkedFileURL, to: configURL)

        // The file belongs to B, which is current; A's invalidation does not touch it.
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(store.previous, .bundledDefault)
        XCTAssertTrue(store.invalidateConfiguration(ownedBy: Self.identityA))
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.24-r2")
    }

    // MARK: Identity builder

    func testIdentityIsStableAndScopedToBackendAccountAndSubject() throws {
        let tokenA = Self.jwt(#"{"oid":"synthetic-oid-a","sub":"synthetic-sub-a","tid":"synthetic-tenant-1"}"#)
        let base = reading(token: tokenA)
        guard case let .identity(identity) = base else { return XCTFail("Expected identity") }
        XCTAssertEqual(identity.hash.count, 64)
        XCTAssertTrue(identity.hash.allSatisfy { "0123456789abcdef".contains($0) })
        XCTAssertFalse(identity.hash.contains("synthetic"))

        XCTAssertEqual(reading(token: tokenA), base)
        // Normalized backend URL: case, trailing slash, query and fragment do not matter.
        XCTAssertEqual(reading(backend: "  HTTPS://Sync.Example.TEST/?q=1#frag ", token: tokenA), base)
        // A refreshed token for the same subject keeps the identity.
        let refreshed = Self.jwt(#"{"oid":"synthetic-oid-a","tid":"synthetic-tenant-1","exp":1900000999}"#)
        XCTAssertEqual(reading(token: refreshed), base)

        let different: [ImprovementConfigurationIdentityReading] = [
            reading(backend: "https://other-sync.example.test", token: tokenA),
            reading(account: "synthetic-account-2", token: tokenA),
            reading(token: Self.jwt(#"{"oid":"synthetic-oid-b","tid":"synthetic-tenant-1"}"#)),
            reading(token: Self.jwt(#"{"oid":"synthetic-oid-a","tid":"synthetic-tenant-2"}"#)),
            reading(token: Self.jwt(#"{"oid":"synthetic-oid-a"}"#)),
            reading(token: Self.jwt(#"{"sub":"synthetic-oid-a","tid":"synthetic-tenant-1"}"#)),
            reading(token: "opaque-token")
        ]
        for other in different {
            guard case .identity = other else { return XCTFail("Expected identity: \(other)") }
            XCTAssertNotEqual(other, base)
        }
        XCTAssertEqual(Set(different.compactMap { reading -> String? in
            if case let .identity(identity) = reading { return identity.hash }
            return nil
        }).count, different.count)
    }

    func testIdentityIsSignedOutWithoutSavedBackendOrToken() {
        let token = Self.jwt(#"{"oid":"synthetic-oid-a"}"#)
        XCTAssertEqual(reading(backend: nil, token: token), .signedOut)
        XCTAssertEqual(reading(backend: "   ", token: token), .signedOut)
        XCTAssertEqual(reading(token: nil), .signedOut)
        XCTAssertEqual(reading(token: "  "), .signedOut)
    }

    func testIdentityHasherIsInjectable() {
        var material: [String] = []
        let result = ImprovementConfigurationIdentityBuilder.reading(
            savedBackendURL: Self.backend,
            savedAccountIdentifier: "synthetic-account-1",
            accessToken: Self.jwt(#"{"sub":"synthetic-sub-a"}"#),
            hasher: { data in
                material.append(String(decoding: data, as: UTF8.self))
                return "injected-digest"
            }
        )
        XCTAssertEqual(result, .identity(ImprovementConfigurationIdentity(hash: "injected-digest")))
        XCTAssertEqual(material.count, 1)
        XCTAssertTrue(material[0].hasPrefix("+\(ImprovementConfigurationIdentityBuilder.domain.utf8.count):"))
        XCTAssertTrue(material[0].contains("+3:sub|+15:synthetic-sub-a|-"))
    }

    func testDecodeOIDCSubjectPrefersOidThenSubAndReadsTenant() {
        XCTAssertEqual(
            ImprovementConfigurationIdentityBuilder.decodeOIDCSubject(
                fromAccessToken: Self.jwt(#"{"oid":"synthetic-oid-a","sub":"synthetic-sub-a","tid":"synthetic-tenant-1"}"#)
            ),
            ImprovementConfigurationOIDCSubject(kind: .objectId, value: "synthetic-oid-a", tenant: "synthetic-tenant-1")
        )
        XCTAssertEqual(
            ImprovementConfigurationIdentityBuilder.decodeOIDCSubject(
                fromAccessToken: Self.jwt(#"{"sub":"synthetic-sub-a"}"#)
            ),
            ImprovementConfigurationOIDCSubject(kind: .subject, value: "synthetic-sub-a", tenant: nil)
        )
        // Empty or non-string oid falls back to sub.
        XCTAssertEqual(
            ImprovementConfigurationIdentityBuilder.decodeOIDCSubject(
                fromAccessToken: Self.jwt(#"{"oid":"  ","sub":"synthetic-sub-a","tid":7}"#)
            ),
            ImprovementConfigurationOIDCSubject(kind: .subject, value: "synthetic-sub-a", tenant: nil)
        )
    }

    func testDecodeOIDCSubjectHandlesBase64URLAlphabet() throws {
        // Six '~' / '?' characters guarantee '+' and '/' in standard base64, i.e. '-' and '_'
        // in the base64url payload segment.
        let token = Self.jwt(#"{"oid":"~~~~~~??????"}"#)
        let payload = String(token.split(separator: ".")[1])
        XCTAssertTrue(payload.contains("-"))
        XCTAssertTrue(payload.contains("_"))
        XCTAssertFalse(payload.contains("="))
        XCTAssertEqual(
            ImprovementConfigurationIdentityBuilder.decodeOIDCSubject(fromAccessToken: token)?.value,
            "~~~~~~??????"
        )
    }

    func testDecodeOIDCSubjectReturnsNilForMalformedTokens() {
        let payload = Self.base64URL(#"{"oid":"synthetic-oid-a"}"#)
        let malformed = [
            "",
            "opaque-token",
            "header.\(payload)",
            "header.\(payload).sig.extra.parts",
            "header..sig",
            "header.%%%%.sig",
            "header.\(Self.base64URL("not json")).sig",
            "header.\(Self.base64URL("[1,2]")).sig",
            "header.\(Self.base64URL(#"{"name":"synthetic"}"#)).sig",
            "header.\(Self.base64URL(#"{"oid":"","sub":""}"#)).sig",
            "header.a.sig"
        ]
        for token in malformed {
            XCTAssertNil(ImprovementConfigurationIdentityBuilder.decodeOIDCSubject(fromAccessToken: token), token)
        }
    }

    // MARK: SHA-256

    func testPortableSHA256MatchesKnownVectorsAndDefaultHasher() {
        let vectors: [(String, String)] = [
            ("", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"),
            ("abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
            (
                "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
                "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
            )
        ]
        for (input, expected) in vectors {
            XCTAssertEqual(PortableSHA256.hexDigest(of: Data(input.utf8)), expected, input)
            XCTAssertEqual(ImprovementConfigurationIdentityBuilder.sha256Hex(Data(input.utf8)), expected, input)
        }
        // Lengths around the 55/56/64-byte padding boundaries agree with the default hasher.
        for length in [55, 56, 63, 64, 65, 119, 120, 128] {
            let data = Data(repeating: 0x61, count: length)
            XCTAssertEqual(PortableSHA256.hexDigest(of: data), ImprovementConfigurationIdentityBuilder.sha256Hex(data), "\(length)")
        }
    }

    // MARK: Helpers

    private var configURL: URL { directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName) }
    private var eventsURL: URL { directoryURL.appendingPathComponent("improvement-events-v1.json") }

    private func makeStore(_ box: IdentityBox) throws -> ImprovementConfigurationStore {
        try ImprovementConfigurationStore(fileURL: configURL, identityProvider: { box.reading })
    }

    /// Records one event through the production instrumentation boundary with `store` injected.
    private func recordLabTaskStarted(store: ImprovementConfigurationStore) -> ImprovementEventEnvelopeV1? {
        let recorder = CapturingImprovementEventRecorder()
        ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted, configurationStore: store, recorder: recorder)
        return recorder.events.first
    }

    private func reading(
        backend: String? = ImprovementConfigurationIdentityTests.backend,
        account: String? = "synthetic-account-1",
        token: String?
    ) -> ImprovementConfigurationIdentityReading {
        ImprovementConfigurationIdentityBuilder.reading(
            savedBackendURL: backend,
            savedAccountIdentifier: account,
            accessToken: token
        )
    }

    private func releaseRemote(version: String) throws -> ImprovementRemoteConfigV1 {
        ImprovementRemoteConfigV1(
            schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
            configVersion: try ImprovementVersionToken(version),
            source: .release,
            activeReleaseId: Self.releaseA,
            rollbackAvailable: true,
            layoutDensity: .compact,
            defaultTab: .tasks,
            defaultSort: .dueDateAscending,
            optionalShortcuts: [.newCase],
            workflowPresentation: .guided
        )
    }

    private static func base64URL(_ json: String) -> String {
        Data(json.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// Unsigned synthetic JWS compact token; the signature segment is never checked locally.
    private static func jwt(_ payload: String) -> String {
        "\(base64URL(#"{"alg":"none","typ":"JWT"}"#)).\(base64URL(payload)).synthetic-signature"
    }
}

private final class IdentityBox: @unchecked Sendable {
    var reading: ImprovementConfigurationIdentityReading

    init(_ reading: ImprovementConfigurationIdentityReading) {
        self.reading = reading
    }
}
