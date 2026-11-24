import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class ImprovementConfigurationStoreTests: XCTestCase {
    private var directoryURL: URL!
    private var defaults: UserDefaults!
    private var defaultsSuiteName: String!

    // Synthetic release identifiers only.
    private static let releaseA = "6F1C2B3A-0000-4000-8000-0000000000A1"
    private static let releaseB = "6F1C2B3A-0000-4000-8000-0000000000B2"

    override func setUpWithError() throws {
        directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementConfigurationStoreTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        defaultsSuiteName = "ImprovementConfigurationStoreTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directoryURL)
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        defaults = nil
        defaultsSuiteName = nil
        directoryURL = nil
    }

    // MARK: Fresh install / bundled default

    func testFreshInstallUsesBundledDefaultWithNoPreviousAndHonestLabels() throws {
        let store = try makeStore()

        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.active.configVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(store.active.source, .bundled)
        XCTAssertNil(store.previous)
        XCTAssertNil(store.appliedAt)
        XCTAssertNil(store.lastCheck)
        XCTAssertNil(store.lastTransition)
        XCTAssertFalse(store.didRecoverFromUnreadableFile)
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(
            store.labels(),
            ImprovementConfigurationLabels(
                configuration: "local-foundation-v1 (bundled)",
                parser: "parser-v1",
                model: "None (presentation-only configuration)",
                rollback: "No previous configuration",
                lastCheck: "Never checked"
            )
        )
        XCTAssertEqual(ImprovementParserVersion.current, "parser-v1")
        XCTAssertFalse(FileManager.default.fileExists(atPath: configURL.path), "A fresh install must not create a file")
    }

    func testBundledDefaultMatchesServerBuiltinPresentationValues() throws {
        let bundled = ImprovementConfigurationSnapshot.bundledDefault
        let serverBuiltin = try ImprovementConfigurationValidator.validate(try builtinRemote()).get()

        XCTAssertEqual(bundled.layoutDensity, .comfortable)
        XCTAssertEqual(bundled.defaultTab, .overview)
        XCTAssertEqual(bundled.defaultSort, .updatedDescending)
        XCTAssertEqual(bundled.optionalShortcuts, [])
        XCTAssertEqual(bundled.workflowPresentation, .standard)
        XCTAssertNil(bundled.activeReleaseId)
        XCTAssertEqual(bundled.launchDestination, .home)

        XCTAssertEqual(serverBuiltin.source, .serverBuiltin)
        XCTAssertEqual(serverBuiltin.layoutDensity, bundled.layoutDensity)
        XCTAssertEqual(serverBuiltin.defaultTab, bundled.defaultTab)
        XCTAssertEqual(serverBuiltin.defaultSort, bundled.defaultSort)
        XCTAssertEqual(serverBuiltin.optionalShortcuts, bundled.optionalShortcuts)
        XCTAssertEqual(serverBuiltin.workflowPresentation, bundled.workflowPresentation)
        XCTAssertTrue(bundled.isInternallyValid)
    }

    // MARK: Apply

    func testApplyValidReleasePersistsAndReloadsWithBundledAsPrevious() throws {
        let store = try makeStore()
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)

        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA, defaultTab: .cases), now: appliedAt), .applied)
        XCTAssertTrue(FileManager.default.fileExists(atPath: configURL.path))

        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloaded.active.source, .release)
        XCTAssertEqual(reloaded.active.activeReleaseId, Self.releaseA)
        XCTAssertEqual(reloaded.active.defaultTab, .cases)
        XCTAssertEqual(reloaded.active.launchDestination, .cases)
        XCTAssertEqual(reloaded.previous, .bundledDefault)
        XCTAssertEqual(reloaded.appliedAt, appliedAt)
        XCTAssertEqual(reloaded.lastTransition, .applied)
        XCTAssertFalse(reloaded.didRecoverFromUnreadableFile)
        XCTAssertEqual(reloaded.labels().configuration, "2026.11.23-r1 (release)")
        XCTAssertEqual(reloaded.labels().rollback, "Previous: local-foundation-v1 available")
    }

    func testApplySecondConfigMovesFirstToPreviousAndSameVersionIsNoOp() throws {
        let store = try makeStore()
        let first = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)
        let second = try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB, layoutDensity: .compact)
        let secondAppliedAt = Date(timeIntervalSince1970: 1_900_000_100)

        XCTAssertEqual(store.apply(remote: first, now: Date(timeIntervalSince1970: 1_900_000_000)), .applied)
        XCTAssertEqual(store.apply(remote: second, now: secondAppliedAt), .applied)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")

        let bytesBefore = try Data(contentsOf: configURL)
        XCTAssertEqual(store.apply(remote: second, now: Date(timeIntervalSince1970: 1_900_000_200)), .unchanged)
        XCTAssertEqual(store.appliedAt, secondAppliedAt)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)

        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(reloaded.previous?.configVersion.rawValue, "2026.11.23-r1")
    }

    func testSameActiveVersionIsUnchangedEvenWithDifferentReleaseIdOrContent() throws {
        let store = try makeStore()
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA), now: appliedAt), .applied)
        let bytesBefore = try Data(contentsOf: configURL)

        let newReleaseId = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseB)
        XCTAssertEqual(store.apply(remote: newReleaseId), .unchanged)
        let newContent = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseB, layoutDensity: .compact)
        XCTAssertEqual(store.apply(remote: newContent), .unchanged)

        XCTAssertEqual(store.active.activeReleaseId, Self.releaseA, "No-op keeps the stored snapshot")
        XCTAssertEqual(store.active.layoutDensity, .comfortable)
        XCTAssertEqual(store.previous, .bundledDefault)
        XCTAssertEqual(store.appliedAt, appliedAt)
        XCTAssertNil(store.lastCheck, "A no-op apply records nothing")
        XCTAssertEqual(try Data(contentsOf: configURL), bytesBefore)
    }

    func testReturningToPreviousVersionComparesPresentationNotReleaseIdentity() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied)
        let rejectedAt = Date(timeIntervalSince1970: 1_900_000_300)

        // Same previous version, different presentation: rejected and recorded, nothing else moves.
        let conflicting = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA, layoutDensity: .compact)
        XCTAssertEqual(store.apply(remote: conflicting, now: rejectedAt), .rejected(.versionReusedWithDifferentContent))
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(
            try makeStore().lastCheck,
            ImprovementConfigurationCheckRecord(at: rejectedAt, result: .rejected, rejection: .versionReusedWithDifferentContent)
        )

        // Same previous version and presentation under a new release UUID: a valid return.
        let sameContentNewRelease = try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseB)
        XCTAssertEqual(store.apply(remote: sameContentNewRelease), .applied)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.active.activeReleaseId, Self.releaseB)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.24-r2")
    }

    func testRejectsInvalidConfigsAndKeepsCurrent() throws {
        let store = try makeStore()
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA), now: appliedAt), .applied)
        let activeBefore = store.active
        let previousBefore = store.previous

        let cases: [(String, ImprovementRemoteConfigV1, ImprovementConfigurationRejection)] = [
            ("wrong schemaVersion", try releaseRemote(version: "2026.12.01-r3", releaseId: Self.releaseB, schemaVersion: "2.0.0"), .schemaVersionMismatch),
            ("release with nil id", try releaseRemote(version: "2026.12.01-r3", releaseId: nil), .releaseIdentityInvalid),
            ("release with non-UUID id", try releaseRemote(version: "2026.12.01-r3", releaseId: "release-three"), .releaseIdentityInvalid),
            ("builtin with release id", try builtinRemote(version: "builtin.v2", releaseId: Self.releaseB), .releaseIdentityInvalid),
            ("five shortcuts", try releaseRemote(version: "2026.12.01-r3", releaseId: Self.releaseB, shortcuts: [.newCase, .scanPacket, .reviewQueue, .syncStatus, .newCase]), .tooManyShortcuts),
            ("duplicate shortcuts", try releaseRemote(version: "2026.12.01-r3", releaseId: Self.releaseB, shortcuts: [.newCase, .newCase]), .duplicateShortcuts),
            ("underscore version", try releaseRemote(version: "release_3", releaseId: Self.releaseB), .invalidVersionToken),
            ("version without digit", try releaseRemote(version: "release-three", releaseId: Self.releaseB), .invalidVersionToken),
            ("reserved bundled version", try releaseRemote(version: "local-foundation-v1", releaseId: Self.releaseB), .reservedVersion),
            ("reserved bundled version, other case", try releaseRemote(version: "LOCAL-FOUNDATION-V1", releaseId: Self.releaseB), .reservedVersion),
            ("builtin opening Tasks", try builtinRemote(defaultTab: .tasks), .builtinMismatch),
            ("builtin opening Cases", try builtinRemote(defaultTab: .cases), .builtinMismatch),
            ("builtin compact", try builtinRemote(layoutDensity: .compact), .builtinMismatch),
            ("builtin other sort", try builtinRemote(defaultSort: .priorityDescending), .builtinMismatch),
            ("builtin with shortcuts", try builtinRemote(shortcuts: [.newCase]), .builtinMismatch),
            ("builtin guided", try builtinRemote(workflowPresentation: .guided), .builtinMismatch),
            ("builtin rollback available", try builtinRemote(rollbackAvailable: true), .builtinMismatch),
            ("builtin other version", try builtinRemote(version: "builtin.v2"), .builtinMismatch),
            ("release reusing builtin.v1 opening Tasks", try canonicalReleaseRemote(version: "builtin.v1", releaseId: Self.releaseB, defaultTab: .tasks), .builtinMismatch),
            ("digitless version other than web.local", try releaseRemote(version: "web.locals", releaseId: Self.releaseB), .invalidVersionToken),
            ("web.local in other case", try releaseRemote(version: "WEB.LOCAL", releaseId: Self.releaseB), .invalidVersionToken),
            ("web-local", try releaseRemote(version: "web-local", releaseId: Self.releaseB), .invalidVersionToken)
        ]

        for (index, item) in cases.enumerated() {
            let (name, remote, expected) = item
            let rejectedAt = Date(timeIntervalSince1970: 1_900_001_000 + TimeInterval(index))
            XCTAssertEqual(store.apply(remote: remote, now: rejectedAt), .rejected(expected), name)
            XCTAssertEqual(store.active, activeBefore, name)
            XCTAssertEqual(store.previous, previousBefore, name)
            XCTAssertEqual(store.appliedAt, appliedAt, name)
            XCTAssertEqual(store.lastTransition, .applied, name)

            // The rejection itself is persisted by the store, not only by the refresh wrapper.
            let reloaded = try makeStore()
            XCTAssertEqual(reloaded.active, activeBefore, name)
            XCTAssertEqual(reloaded.previous, previousBefore, name)
            XCTAssertEqual(reloaded.appliedAt, appliedAt, name)
            XCTAssertEqual(reloaded.lastTransition, .applied, name)
            XCTAssertEqual(
                reloaded.lastCheck,
                ImprovementConfigurationCheckRecord(at: rejectedAt, result: .rejected, rejection: expected),
                name
            )
            XCTAssertEqual(reloaded.labels().lastCheck, "Rejected: \(expected.userDescription)", name)
        }
        XCTAssertEqual(try makeStore().active.launchDestination, .home)
    }

    func testOnlyExactServerBuiltinIsAcceptedAndPersisted() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try builtinRemote()), .applied)
        let reloaded = try makeStore()
        XCTAssertFalse(reloaded.didRecoverFromUnreadableFile)
        XCTAssertEqual(reloaded.active.source, .serverBuiltin)
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "builtin.v1")
        XCTAssertTrue(reloaded.active.matchesServerBuiltin)
        XCTAssertEqual(reloaded.active.launchDestination, .home)

        // A persisted "builtin" whose tab was altered on disk is refused on load.
        let tampered = #"{"schemaVersion":"ccm.improvementConfigurationState.v1","active":{"configVersion":"builtin.v1","source":"server_builtin","layoutDensity":"comfortable","defaultTab":"tasks","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}}"#
        try Data(tampered.utf8).write(to: configURL)
        let afterTamper = try makeStore()
        XCTAssertTrue(afterTamper.didRecoverFromUnreadableFile)
        XCTAssertEqual(afterTamper.active, .bundledDefault)
        XCTAssertEqual(afterTamper.active.launchDestination, .home)

        // A persisted builtin with a non-builtin version is refused too.
        let otherVersion = tampered
            .replacingOccurrences(of: #""defaultTab":"tasks""#, with: #""defaultTab":"overview""#)
            .replacingOccurrences(of: #""configVersion":"builtin.v1""#, with: #""configVersion":"builtin.v9""#)
        try Data(otherVersion.utf8).write(to: configURL)
        XCTAssertEqual(try makeStore().active, .bundledDefault)

        // A persisted release that reuses builtin.v1 with non-canonical presentation is refused too.
        let releaseCollision = #"{"schemaVersion":"ccm.improvementConfigurationState.v1","active":{"configVersion":"builtin.v1","source":"release","activeReleaseId":"6F1C2B3A-0000-4000-8000-0000000000A1","layoutDensity":"comfortable","defaultTab":"tasks","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}}"#
        try Data(releaseCollision.utf8).write(to: configURL)
        let afterCollision = try makeStore()
        XCTAssertTrue(afterCollision.didRecoverFromUnreadableFile)
        XCTAssertEqual(afterCollision.active, .bundledDefault)
    }

    func testReleaseReusingBuiltinVersionMustCarryCanonicalPresentation() throws {
        // Fresh store: a release claiming builtin.v1 but opening Tasks is refused, so a later
        // genuine builtin is applied rather than reported as already current.
        let store = try makeStore()
        let conflicting = try canonicalReleaseRemote(version: "builtin.v1", releaseId: Self.releaseA, defaultTab: .tasks)
        XCTAssertEqual(store.apply(remote: conflicting), .rejected(.builtinMismatch))
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.lastCheck?.rejection, .builtinMismatch)

        XCTAssertEqual(store.apply(remote: try builtinRemote()), .applied)
        XCTAssertEqual(store.active.source, .serverBuiltin)
        XCTAssertEqual(store.active.launchDestination, .home)

        // A canonical-presentation release under builtin.v1 while the genuine builtin is active is
        // the same version: unchanged, and the stored builtin snapshot is kept.
        XCTAssertEqual(store.apply(remote: try canonicalReleaseRemote(version: "builtin.v1", releaseId: Self.releaseA)), .unchanged)
        XCTAssertEqual(store.active.source, .serverBuiltin)
    }

    func testReturningToPreviousVersionIgnoresSourceWhenPresentationMatches() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try builtinRemote()), .applied)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.previous?.source, .serverBuiltin)

        // Previous is builtin.v1 (server builtin). The same version and identical presentation now
        // arriving as a release is a valid return, not version reuse.
        let sameAsBuiltin = try canonicalReleaseRemote(version: "builtin.v1", releaseId: Self.releaseB)
        XCTAssertEqual(store.apply(remote: sameAsBuiltin), .applied)
        XCTAssertEqual(store.active.configVersion.rawValue, "builtin.v1")
        XCTAssertEqual(store.active.source, .release)
        XCTAssertEqual(store.active.activeReleaseId, Self.releaseB)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")

        let reloaded = try makeStore()
        XCTAssertFalse(reloaded.didRecoverFromUnreadableFile)
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "builtin.v1")
        XCTAssertEqual(reloaded.active.source, .release)
        XCTAssertTrue(reloaded.active.hasSamePresentation(as: .bundledDefault))
        XCTAssertEqual(reloaded.apply(remote: try builtinRemote()), .unchanged)
    }

    func testWebLocalVersionTokenMatchesBackendException() throws {
        XCTAssertTrue(ImprovementConfigurationValidator.isServerGradeVersionToken("web.local"))
        for digitless in ["web.locals", "WEB.LOCAL", "web-local", "web", "local"] {
            XCTAssertFalse(ImprovementConfigurationValidator.isServerGradeVersionToken(digitless), digitless)
        }

        let store = try makeStore()
        let appliedAt = Date(timeIntervalSince1970: 1_900_000_000)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "web.local", releaseId: Self.releaseA, defaultTab: .cases), now: appliedAt), .applied)

        let reloaded = try makeStore()
        XCTAssertFalse(reloaded.didRecoverFromUnreadableFile)
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "web.local")
        XCTAssertEqual(reloaded.active.source, .release)
        XCTAssertEqual(reloaded.active.launchDestination, .cases)
        XCTAssertEqual(reloaded.previous, .bundledDefault)
        XCTAssertEqual(reloaded.appliedAt, appliedAt)
        XCTAssertEqual(reloaded.eventConfigurationVersion.rawValue, "web.local")
        XCTAssertEqual(reloaded.labels().configuration, "web.local (release)")
    }

    func testDecodeAndValidateRejectsUnknownEnumBadTokenAndOversizedPayload() throws {
        XCTAssertEqual(
            try ImprovementConfigurationValidator.decodeAndValidate(Data(Self.builtinJSON.utf8)).get().configVersion.rawValue,
            "builtin.v1"
        )

        let malformed = [
            Self.builtinJSON.replacingOccurrences(of: #""layoutDensity":"comfortable""#, with: #""layoutDensity":"huge""#),
            Self.builtinJSON.replacingOccurrences(of: #""source":"builtin""#, with: #""source":"beta""#),
            Self.builtinJSON.replacingOccurrences(of: #""configVersion":"builtin.v1""#, with: #""configVersion":"has space""#),
            Self.builtinJSON.replacingOccurrences(of: #""activeReleaseId":null"#, with: #""activeReleaseId":5"#),
            "not-json",
            "[]"
        ]
        for json in malformed {
            XCTAssertNotEqual(json, Self.builtinJSON)
            XCTAssertEqual(rejection(of: ImprovementConfigurationValidator.decodeAndValidate(Data(json.utf8))), .malformedResponse, json)
        }

        // A missing required presentation field is now caught by the exact key-set check
        // (previously reported as a decode failure).
        let missingPresentation = Self.builtinJSON.replacingOccurrences(of: #","workflowPresentation":"standard""#, with: "")
        XCTAssertNotEqual(missingPresentation, Self.builtinJSON)
        XCTAssertEqual(
            rejection(of: ImprovementConfigurationValidator.decodeAndValidate(Data(missingPresentation.utf8))),
            .unexpectedKeySet
        )

        let oversized = Self.builtinJSON + String(repeating: " ", count: ImprovementConfigurationValidator.maximumResponseBytes)
        XCTAssertEqual(rejection(of: ImprovementConfigurationValidator.decodeAndValidate(Data(oversized.utf8))), .oversizedResponse)
    }

    func testDecodeAndValidateRequiresExactTopLevelKeys() throws {
        XCTAssertNil(ImprovementConfigurationValidator.topLevelKeyRejection(in: Data(Self.builtinJSON.utf8)))

        let missingReleaseId = Self.builtinJSON.replacingOccurrences(of: #""activeReleaseId":null,"#, with: "")
        let extraKey = Self.builtinJSON.replacingOccurrences(
            of: #""workflowPresentation":"standard"}"#,
            with: #""workflowPresentation":"standard","signature":"x"}"#
        )
        let both = missingReleaseId.replacingOccurrences(
            of: #""workflowPresentation":"standard"}"#,
            with: #""workflowPresentation":"standard","signature":"x"}"#
        )
        for json in [missingReleaseId, extraKey, both] {
            XCTAssertNotEqual(json, Self.builtinJSON)
            XCTAssertEqual(ImprovementConfigurationValidator.topLevelKeyRejection(in: Data(json.utf8)), .unexpectedKeySet, json)
            XCTAssertEqual(rejection(of: ImprovementConfigurationValidator.decodeAndValidate(Data(json.utf8))), .unexpectedKeySet, json)
            if case .success = ImprovementConfigurationValidator.decodeRemote(Data(json.utf8)) {
                XCTFail("decodeRemote accepted \(json)")
            }
        }

        // A release with a UUID string passes the key check.
        let release = Self.builtinJSON
            .replacingOccurrences(of: #""activeReleaseId":null"#, with: #""activeReleaseId":"\#(Self.releaseA)""#)
            .replacingOccurrences(of: #""source":"builtin""#, with: #""source":"release""#)
            .replacingOccurrences(of: #""configVersion":"builtin.v1""#, with: #""configVersion":"2026.11.23-r1""#)
        XCTAssertNil(ImprovementConfigurationValidator.topLevelKeyRejection(in: Data(release.utf8)))
        XCTAssertEqual(
            try ImprovementConfigurationValidator.decodeAndValidate(Data(release.utf8)).get().activeReleaseId,
            Self.releaseA
        )
    }

    func testApplyKeepsOldStateWhenPersistenceFails() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)

        try FileManager.default.removeItem(at: directoryURL)
        try Data("blocked-parent".utf8).write(to: directoryURL)

        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .persistenceFailed)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.previous, .bundledDefault)
        XCTAssertEqual(store.rollbackToPrevious(), .persistenceFailed)
        XCTAssertEqual(store.resetToBundledDefault(), .persistenceFailed)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        // The session launched on the bundled default; the mid-session apply takes effect next launch.
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")

        try FileManager.default.removeItem(at: directoryURL)
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied)
        XCTAssertEqual(try makeStore().active.configVersion.rawValue, "2026.11.24-r2")
    }

    func testUnreadableConfigFileIsNeverOverwrittenAndIsRetried() throws {
        // A directory at the file path makes the read fail while the path exists, standing in for
        // a protected file that cannot be read yet.
        try FileManager.default.createDirectory(at: configURL, withIntermediateDirectories: true)
        let store = try makeStore()

        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .persistenceFailed)
        var isDirectory: ObjCBool = false
        XCTAssertTrue(FileManager.default.fileExists(atPath: configURL.path, isDirectory: &isDirectory))
        XCTAssertTrue(isDirectory.boolValue, "The unreadable path must not be replaced")

        // A rejection while the path stays unreadable is kept in memory across repeated reads
        // (each read retries the load) and is still not written over the unreadable path.
        let rejectedAt = Date(timeIntervalSince1970: 1_900_000_700)
        XCTAssertEqual(
            store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: nil), now: rejectedAt),
            .rejected(.releaseIdentityInvalid)
        )
        let expectedRecord = ImprovementConfigurationCheckRecord(at: rejectedAt, result: .rejected, rejection: .releaseIdentityInvalid)
        XCTAssertEqual(store.lastCheck, expectedRecord)
        XCTAssertEqual(store.lastCheck, expectedRecord, "A second read must not erase the in-memory record")
        XCTAssertEqual(store.labels().lastCheck, "Rejected: \(ImprovementConfigurationRejection.releaseIdentityInvalid.userDescription)")
        XCTAssertEqual(store.labels().lastCheck, "Rejected: \(ImprovementConfigurationRejection.releaseIdentityInvalid.userDescription)")
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertTrue(FileManager.default.fileExists(atPath: configURL.path, isDirectory: &isDirectory))
        XCTAssertTrue(isDirectory.boolValue, "Recording a rejection must not replace the unreadable path")

        try FileManager.default.removeItem(at: configURL)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(try makeStore().active.configVersion.rawValue, "2026.11.23-r1")
    }

    func testFileUnreadableAtLaunchKeepsBundledStampForTheSessionAfterRetryLoads() throws {
        XCTAssertEqual(try makeStore().apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        let storedBytes = try Data(contentsOf: configURL)

        // The saved file cannot be read when this session's store starts (a directory stands in).
        let parkedURL = directoryURL.appendingPathComponent("parked-config.json")
        try FileManager.default.moveItem(at: configURL, to: parkedURL)
        try FileManager.default.createDirectory(at: configURL, withIntermediateDirectories: true)
        let store = try makeStore()
        XCTAssertEqual(store.sessionEffective, .bundledDefault)
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")

        // The retry loads the stored configuration, but the session already runs the bundled default.
        try FileManager.default.removeItem(at: configURL)
        try FileManager.default.moveItem(at: parkedURL, to: configURL)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.sessionEffective, .bundledDefault)
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(try Data(contentsOf: configURL), storedBytes, "The retry must not rewrite the file")

        // The next launch runs, and stamps, the stored configuration.
        let relaunched = try makeStore()
        XCTAssertEqual(relaunched.sessionEffective.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(relaunched.eventConfigurationVersion.rawValue, "2026.11.23-r1")
    }

    // MARK: Rollback

    func testRollbackToPreviousPersistsAcrossReloadAndReportsStatus() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.24-r2", releaseId: Self.releaseB)), .applied)

        XCTAssertEqual(store.rollbackToPrevious(now: Date(timeIntervalSince1970: 1_900_000_500)), .rolledBack)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(store.labels().rollback, "Rolled back to 2026.11.23-r1 from 2026.11.24-r2")
        // Stamp stays the launch (session-effective) version until relaunch.
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")

        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(reloaded.previous?.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(reloaded.lastTransition, .rolledBack)
        XCTAssertEqual(reloaded.appliedAt, Date(timeIntervalSince1970: 1_900_000_500))
        XCTAssertEqual(reloaded.labels().rollback, "Rolled back to 2026.11.23-r1 from 2026.11.24-r2")

        XCTAssertEqual(reloaded.rollbackToPrevious(), .rolledBack)
        XCTAssertEqual(reloaded.active.configVersion.rawValue, "2026.11.24-r2")
        XCTAssertEqual(reloaded.labels().rollback, "Rolled back to 2026.11.24-r2 from 2026.11.23-r1")
        XCTAssertEqual(reloaded.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try makeStore().active.configVersion.rawValue, "2026.11.24-r2")
    }

    func testRollbackWithNoPreviousIsNoOpWithClearStatus() throws {
        let store = try makeStore()

        XCTAssertEqual(store.rollbackToPrevious(), .noPrevious)
        XCTAssertEqual(store.resetToBundledDefault(), .alreadyBundledDefault)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.labels().rollback, "No previous configuration")
        XCTAssertFalse(FileManager.default.fileExists(atPath: configURL.path))
    }

    func testResetToBundledDefaultPersistsAcrossReload() throws {
        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)

        XCTAssertEqual(store.resetToBundledDefault(), .rolledBack)
        XCTAssertEqual(store.active, .bundledDefault)
        XCTAssertEqual(store.previous?.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.labels().configuration, "local-foundation-v1 (bundled)")
        XCTAssertEqual(store.labels().rollback, "Using bundled default (previous: 2026.11.23-r1 available)")

        let reloaded = try makeStore()
        XCTAssertEqual(reloaded.active, .bundledDefault)
        XCTAssertEqual(reloaded.lastTransition, .resetToBundled)
        XCTAssertEqual(reloaded.labels().rollback, "Using bundled default (previous: 2026.11.23-r1 available)")
        XCTAssertEqual(reloaded.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(reloaded.resetToBundledDefault(), .alreadyBundledDefault)

        XCTAssertEqual(reloaded.rollbackToPrevious(), .rolledBack)
        XCTAssertEqual(try makeStore().active.configVersion.rawValue, "2026.11.23-r1")
    }

    // MARK: Corruption and events-file isolation

    func testCorruptConfigFileFallsBackToBundledAndLeavesEventsFileByteIdentical() throws {
        try Data(Self.eventsFixtureJSON(now: Date()).utf8).write(to: eventsURL)
        let eventsBytes = try Data(contentsOf: eventsURL)

        let corruptVariants = [
            "not-json",
            #"{"schemaVersion":"ccm.improvementConfigurationState.v9","active":{}}"#,
            #"{"schemaVersion":"ccm.improvementConfigurationState.v1","active":{"configVersion":"2026.11.23-r1","source":"release","layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}}"#
        ]
        for corrupt in corruptVariants {
            try Data(corrupt.utf8).write(to: configURL)

            let store = try makeStore()
            XCTAssertEqual(store.active, .bundledDefault, corrupt)
            XCTAssertNil(store.previous, corrupt)
            XCTAssertTrue(store.didRecoverFromUnreadableFile, corrupt)
            XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1", corrupt)
            XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes, corrupt)
            XCTAssertEqual(try Data(contentsOf: configURL), Data(corrupt.utf8), "Recovery must not delete or rewrite on its own")

            XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied, corrupt)
            XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes, corrupt)
            XCTAssertEqual(store.rollbackToPrevious(), .rolledBack, corrupt)
            XCTAssertEqual(store.resetToBundledDefault(), .alreadyBundledDefault, corrupt)
            XCTAssertTrue(store.recordCheck(.applied))
            XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes, corrupt)

            let reloaded = try makeStore()
            XCTAssertFalse(reloaded.didRecoverFromUnreadableFile, corrupt)
            XCTAssertEqual(reloaded.active, .bundledDefault, corrupt)
            XCTAssertEqual(reloaded.previous?.configVersion.rawValue, "2026.11.23-r1", corrupt)
        }

        let outbox = try ImprovementEventOutbox(fileURL: eventsURL, defaults: defaults)
        XCTAssertEqual(outbox.status().queuedEventCount, 2)
        XCTAssertEqual(outbox.status().recoveredCorruptionCount, 0)
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)
    }

    func testExistingEventsFixtureLoadsUnchangedBesideConfigFile() throws {
        try Data(Self.eventsFixtureJSON(now: Date()).utf8).write(to: eventsURL)
        let eventsBytes = try Data(contentsOf: eventsURL)

        let store = try makeStore()
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertTrue(store.recordCheck(.applied))
        XCTAssertTrue(FileManager.default.fileExists(atPath: configURL.path))
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes)

        let outbox = try ImprovementEventOutbox(fileURL: eventsURL, defaults: defaults)
        let status = outbox.status()
        XCTAssertEqual(status.queuedEventCount, 2)
        XCTAssertEqual(status.activeBatchEventCount, 1)
        XCTAssertEqual(status.droppedEventCount, 2)
        XCTAssertEqual(status.recoveredCorruptionCount, 0)
        XCTAssertEqual(try Data(contentsOf: eventsURL), eventsBytes, "Loading must not rewrite the queued events file")

        let reservation = try XCTUnwrap(outbox.dequeueBatch())
        XCTAssertEqual(reservation.reservationId, UUID(uuidString: Self.fixtureReservationID))
        XCTAssertEqual(reservation.batch.events.map(\.configurationVersion.rawValue), ["local-foundation-v1"])
        XCTAssertEqual(
            try outbox.acknowledge(reservationId: UUID(uuidString: Self.fixtureAcknowledgedID)!, eventIDs: []),
            .alreadyAcknowledged
        )
        XCTAssertEqual(try makeStore().active.configVersion.rawValue, "2026.11.23-r1")
    }

    // MARK: Event stamping and launch mapping

    func testEventConfigurationVersionIsSessionEffectiveUntilRelaunchAndFallsBack() throws {
        // Codex P2 (#163): a mid-session apply, rollback or reset changes the stored configuration
        // only; the stamp stays the version the session launched with until a new store loads it.
        let store = try makeStore()
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(store.apply(remote: try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA)), .applied)
        XCTAssertEqual(store.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(store.sessionEffective, .bundledDefault)
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")

        let second = try makeStore()
        XCTAssertEqual(second.sessionEffective, second.active)
        XCTAssertEqual(second.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(second.apply(remote: try builtinRemote()), .applied)
        XCTAssertEqual(second.eventConfigurationVersion.rawValue, "2026.11.23-r1")

        let third = try makeStore()
        XCTAssertEqual(third.eventConfigurationVersion.rawValue, "builtin.v1")
        XCTAssertEqual(third.rollbackToPrevious(), .rolledBack)
        XCTAssertEqual(third.active.configVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(third.eventConfigurationVersion.rawValue, "builtin.v1")

        let fourth = try makeStore()
        XCTAssertEqual(fourth.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(fourth.resetToBundledDefault(), .rolledBack)
        XCTAssertEqual(fourth.eventConfigurationVersion.rawValue, "2026.11.23-r1")
        XCTAssertEqual(try makeStore().eventConfigurationVersion.rawValue, "local-foundation-v1")

        // A store whose storage cannot be written still provides the bundled stamp.
        let blockedParent = directoryURL.appendingPathComponent("blocked")
        try Data("file".utf8).write(to: blockedParent)
        let unavailable = try ImprovementConfigurationStore(fileURL: blockedParent.appendingPathComponent(ImprovementConfigurationStore.fileName))
        XCTAssertEqual(unavailable.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertEqual(unavailable.apply(remote: try builtinRemote()), .persistenceFailed)
        XCTAssertEqual(unavailable.eventConfigurationVersion.rawValue, "local-foundation-v1")
        XCTAssertFalse(unavailable.recordCheck(.networkUnavailable))
        XCTAssertEqual(unavailable.lastCheck?.result, .networkUnavailable)

        // The shared provider is total.
        XCTAssertNoThrow(try ImprovementVersionToken(ImprovementConfigurationStore.activeEventConfigurationVersion().rawValue))
    }

    func testLaunchDestinationMapping() throws {
        let expectations: [(ImprovementRemoteConfigV1.DefaultTab, ImprovementLaunchDestination)] = [
            (.overview, .home),
            (.cases, .cases),
            (.tasks, .tasks),
            (.caseproof, .home)
        ]
        for (tab, destination) in expectations {
            let snapshot = try ImprovementConfigurationValidator.validate(
                try releaseRemote(version: "2026.11.23-r1", releaseId: Self.releaseA, defaultTab: tab)
            ).get()
            XCTAssertEqual(snapshot.launchDestination, destination, tab.rawValue)
        }
    }

    // MARK: Helpers

    private var configURL: URL { directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName) }
    private var eventsURL: URL { directoryURL.appendingPathComponent("improvement-events-v1.json") }

    private func makeStore() throws -> ImprovementConfigurationStore {
        try ImprovementConfigurationStore(fileURL: configURL)
    }

    private func rejection(
        of result: Result<ImprovementConfigurationSnapshot, ImprovementConfigurationRejection>
    ) -> ImprovementConfigurationRejection? {
        if case let .failure(rejection) = result { return rejection }
        return nil
    }

    private func releaseRemote(
        version: String,
        releaseId: String?,
        schemaVersion: String = ImprovementRemoteConfigV1.schemaVersion,
        layoutDensity: ImprovementRemoteConfigV1.LayoutDensity = .comfortable,
        defaultTab: ImprovementRemoteConfigV1.DefaultTab = .overview,
        shortcuts: [ImprovementRemoteConfigV1.Shortcut] = [.newCase]
    ) throws -> ImprovementRemoteConfigV1 {
        ImprovementRemoteConfigV1(
            schemaVersion: schemaVersion,
            configVersion: try ImprovementVersionToken(version),
            source: .release,
            activeReleaseId: releaseId,
            rollbackAvailable: true,
            layoutDensity: layoutDensity,
            defaultTab: defaultTab,
            defaultSort: .dueDateAscending,
            optionalShortcuts: shortcuts,
            workflowPresentation: .guided
        )
    }

    /// A release whose presentation defaults to the server builtin tuple.
    private func canonicalReleaseRemote(
        version: String,
        releaseId: String?,
        defaultTab: ImprovementRemoteConfigV1.DefaultTab = .overview
    ) throws -> ImprovementRemoteConfigV1 {
        ImprovementRemoteConfigV1(
            schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
            configVersion: try ImprovementVersionToken(version),
            source: .release,
            activeReleaseId: releaseId,
            rollbackAvailable: true,
            layoutDensity: .comfortable,
            defaultTab: defaultTab,
            defaultSort: .updatedDescending,
            optionalShortcuts: [],
            workflowPresentation: .standard
        )
    }

    /// Defaults equal the server builtin (sync-backend improvementContracts.ts); each parameter
    /// mutates one field of that tuple.
    private func builtinRemote(
        version: String = "builtin.v1",
        releaseId: String? = nil,
        rollbackAvailable: Bool = false,
        layoutDensity: ImprovementRemoteConfigV1.LayoutDensity = .comfortable,
        defaultTab: ImprovementRemoteConfigV1.DefaultTab = .overview,
        defaultSort: ImprovementRemoteConfigV1.DefaultSort = .updatedDescending,
        shortcuts: [ImprovementRemoteConfigV1.Shortcut] = [],
        workflowPresentation: ImprovementRemoteConfigV1.WorkflowPresentation = .standard
    ) throws -> ImprovementRemoteConfigV1 {
        ImprovementRemoteConfigV1(
            schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
            configVersion: try ImprovementVersionToken(version),
            source: .builtin,
            activeReleaseId: releaseId,
            rollbackAvailable: rollbackAvailable,
            layoutDensity: layoutDensity,
            defaultTab: defaultTab,
            defaultSort: defaultSort,
            optionalShortcuts: shortcuts,
            workflowPresentation: workflowPresentation
        )
    }

    private static let builtinJSON = #"{"schemaVersion":"1.0.0","configVersion":"builtin.v1","source":"builtin","activeReleaseId":null,"rollbackAvailable":false,"layoutDensity":"comfortable","defaultTab":"overview","defaultSort":"updated_desc","optionalShortcuts":[],"workflowPresentation":"standard"}"#

    private static let fixtureReservationID = "3D2C1B0A-5E4F-4A6B-8C7D-0000000000E1"
    private static let fixtureAcknowledgedID = "3D2C1B0A-5E4F-4A6B-8C7D-0000000000E2"

    /// Synthetic queue in the exact shape of today's on-disk `improvement-events-v1.json`
    /// (`ImprovementEventOutbox.PersistedState`, sorted keys, ISO-8601 dates). Timestamps are
    /// relative to now so the 90-day retention prune does not rewrite the file.
    static func eventsFixtureJSON(now: Date) -> String {
        let formatter = ISO8601DateFormatter()
        let first = formatter.string(from: now.addingTimeInterval(-3_600))
        let second = formatter.string(from: now.addingTimeInterval(-60))
        let parserEvent: String = [
            #"{"appSurface":"iphone","appVersion":"1.4.0","buildVersion":"212","#,
            #""configurationVersion":"local-foundation-v1","count":2,"#,
            #""eventId":"8C1E4F7A-1B2C-4D3E-8F90-0A1B2C3D4E01","eventType":"parser_missed_field","#,
            #""occurredAt":""#, first, #"","#,
            #""outcomeCode":"partial","parserVersion":"parser-v1","schemaVersion":"ccm.improvementEvent.v1","#,
            #""stage":"parse","workflow":"case_import","workflowRunId":"8C1E4F7A-1B2C-4D3E-8F90-0A1B2C3D4E02"}"#
        ].joined()
        let syncEvent: String = [
            #"{"appSurface":"iphone","appVersion":"1.4.0","buildVersion":"212","#,
            #""configurationVersion":"local-foundation-v1","durationBucket":"under_1s","#,
            #""eventId":"8C1E4F7A-1B2C-4D3E-8F90-0A1B2C3D4E03","eventType":"sync_succeeded","#,
            #""occurredAt":""#, second, #"","#,
            #""outcomeCode":"success","schemaVersion":"ccm.improvementEvent.v1","#,
            #""stage":"transport","workflow":"sync","workflowRunId":"8C1E4F7A-1B2C-4D3E-8F90-0A1B2C3D4E04"}"#
        ].joined()
        return [
            #"{"acknowledgedReservationIDs":[""#, fixtureAcknowledgedID, #""],"#,
            #""activeReservation":{"batch":{"events":["#, parserEvent,
            #"],"schemaVersion":"ccm.improvementEventBatch.v1"},"#,
            #""reservationId":""#, fixtureReservationID, #""},"#,
            #""droppedEventCount":2,"events":["#, parserEvent, ",", syncEvent,
            #"],"recoveredCorruptionCount":0}"#
        ].joined()
    }
}
