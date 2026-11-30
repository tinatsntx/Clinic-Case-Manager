import CoreData
import Foundation
import SQLite3
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class StoreRecoveryServiceTests: XCTestCase {
    private enum InjectedFailure: Error { case open, save }
    private struct OpaqueOpenFailure: Error {}
    private struct SQLiteFixtureFailure: Error { let result: Int32 }
    private static let sqlitePageSize = 512

    @MainActor
    func testExplicitURLMatchesSwiftDataDefaultForAppSchema() {
        let implicit = ModelConfiguration(schema: StoreRecoveryService.schema)
        XCTAssertEqual(StoreRecoveryService.defaultStoreURL, implicit.url)
    }

    @MainActor
    func testRetainedCleanupRechecksConfirmationAndPreservesActiveSetsAndPhotos() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, store) = try makeStateStore()
        let url = directory.appendingPathComponent("default.store")
        let recovery = makeService(storeURL: url, stateStore: store)
        let root = quarantineRoot(in: directory)
        func fixture(_ name: String, _ status: String, photos: [String] = []) throws -> URL {
            let set = root.appendingPathComponent(name, isDirectory: true)
            try FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
            let note: [String: Any] = ["supportCode": "STORE-SYNTHETIC", "createdAt": 1,
                                       "status": status, "protectedPhotoFilenames": photos]
            try JSONSerialization.data(withJSONObject: note).write(to: set.appendingPathComponent("quarantine.json"))
            try Data(repeating: 1, count: 32).write(to: set.appendingPathComponent("default.store"))
            return set
        }
        _ = try fixture("restored", "restored")
        _ = try fixture("abandoned", "abandoned")
        let external = try fixture("external", "abandoned")
        var externalNote = try readNote(in: external)
        externalNote["externalPhotoFolderUnverified"] = true
        try JSONSerialization.data(withJSONObject: externalNote).write(to: external.appendingPathComponent("quarantine.json"))
        _ = try fixture("awaiting", "awaitingRestore", photos: ["shared.jpg"])
        let protected = try fixture("contains-photo", "abandoned")
        let photo = protected.appendingPathComponent("shared.jpg")
        try Data([9]).write(to: photo)
        let legacy = try fixture("legacy", "restored")
        var legacyNote = try readNote(in: legacy)
        legacyNote.removeValue(forKey: "protectedPhotoFilenames")
        try JSONSerialization.data(withJSONObject: legacyNote).write(to: legacy.appendingPathComponent("quarantine.json"))
        let confirmation = try recovery.retainedSets()
        XCTAssertEqual(confirmation.count, 6)
        XCTAssertGreaterThan(confirmation.bytes, 4 * 32)
        XCTAssertEqual(confirmation.restoredCount, 1)
        XCTAssertEqual(confirmation.abandonedCount, 1)
        _ = try fixture("restored", "moving")
        XCTAssertThrowsError(try recovery.deleteRetainedSets(confirmed: confirmation))
        let updated = try recovery.retainedSets()
        XCTAssertEqual(updated.count, 6)
        XCTAssertEqual(updated.keptCount, 5)
        try recovery.deleteRetainedSets(confirmed: updated)
        XCTAssertEqual(Set(try quarantines(in: directory).map(\.lastPathComponent)), ["restored", "awaiting", "contains-photo", "external", "legacy"])
        XCTAssertEqual(try Data(contentsOf: photo), Data([9]))
        XCTAssertEqual(try readNote(in: external)["externalPhotoFolderUnverified"] as? Bool, true)
        XCTAssertThrowsError(try StoreRecoveryService.protectedPhotoFilenames(for: url))
    }

    @MainActor
    func testRetainedCleanupKeepsSetContainingSymlinkedLiveStoreOrCompanion() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let recovery = makeService(storeURL: storeURL, stateStore: stateStore)
        try writeRetainedNote(in: directory, protectedPhotos: [])
        let set = try XCTUnwrap(quarantines(in: directory).first)
        let target = set.appendingPathComponent("saved.sqlite")
        let payload = Data("fictional live record".utf8)
        try payload.write(to: target)
        let eligible = try recovery.retainedSets()
        XCTAssertEqual(eligible.abandonedCount, 1)

        for suffix in ["", "-wal", "-shm"] {
            let liveFile = URL(fileURLWithPath: storeURL.path + suffix)
            XCTAssertThrowsError(try recovery.deleteRetainedSets(confirmed: eligible) {
                try FileManager.default.createSymbolicLink(at: liveFile, withDestinationURL: target)
            }) { error in
                guard case StoreRecoveryError.retainedSetsChanged = error else { return XCTFail("Unexpected error: \(error)") }
            }
            let protected = try recovery.retainedSets()
            XCTAssertEqual(protected.keptCount, 1, suffix)
            try recovery.deleteRetainedSets(confirmed: protected)
            XCTAssertEqual(try Data(contentsOf: liveFile), payload, suffix)
            try FileManager.default.removeItem(at: liveFile)
        }
    }

    @MainActor
    func testRetainedCleanupKeepsNestedLinkToLiveDirectoryOrAnotherSet() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let recovery = makeService(storeURL: storeURL, stateStore: stateStore)
        try writeRetainedNote(in: directory, protectedPhotos: [])
        let set = try XCTUnwrap(quarantines(in: directory).first)
        let nested = set.appendingPathComponent("nested", isDirectory: true)
        let sibling = quarantineRoot(in: directory).appendingPathComponent("older-set-copy", isDirectory: true)
        let link = nested.appendingPathComponent("link")
        try FileManager.default.createDirectory(at: nested, withIntermediateDirectories: false)
        try FileManager.default.createDirectory(at: sibling, withIntermediateDirectories: false)
        let payload = Data("fictional database".utf8)
        try payload.write(to: storeURL)
        let eligible = try recovery.retainedSets()
        XCTAssertEqual(eligible.abandonedCount, 1)
        for target in [storeURL, directory, sibling] {
            XCTAssertThrowsError(try recovery.deleteRetainedSets(confirmed: eligible) {
                try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
            }) { error in
                guard case StoreRecoveryError.retainedSetsChanged = error else { return XCTFail("Unexpected error: \(error)") }
            }
            let inventory = try recovery.retainedSets()
            XCTAssertEqual(inventory.keptCount, 2)
            try recovery.deleteRetainedSets(confirmed: inventory)
            XCTAssertEqual(try Data(contentsOf: storeURL), payload)
            XCTAssertNoThrow(try FileManager.default.destinationOfSymbolicLink(atPath: link.path))
            try FileManager.default.removeItem(at: link)
        }
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: set.appendingPathComponent("quarantine.json"))
        XCTAssertEqual(try recovery.retainedSets().abandonedCount, 1)
    }

    @MainActor
    func testRetainedCleanupRejectsQuarantineRootReplacedByLinkAfterRescan() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let recovery = makeService(storeURL: directory.appendingPathComponent("default.store"), stateStore: stateStore)
        try writeRetainedNote(in: directory, protectedPhotos: [])
        let root = quarantineRoot(in: directory)
        let outside = directory.appendingPathComponent("outside-quarantine", isDirectory: true)
        let confirmed = try recovery.retainedSets()
        XCTAssertEqual(confirmed.abandonedCount, 1)
        XCTAssertThrowsError(try recovery.deleteRetainedSets(confirmed: confirmed) {
            // Move the original set with the root so even the child inode still matches.
            try FileManager.default.moveItem(at: root, to: outside)
            try FileManager.default.createSymbolicLink(at: root, withDestinationURL: outside)
        }) { error in
            guard case StoreRecoveryError.retainedSetsChanged = error else { return XCTFail("Unexpected error: \(error)") }
        }
        XCTAssertEqual(try readNote(in: outside.appendingPathComponent("older-set"))["status"] as? String, "abandoned")
    }

    @MainActor
    func testRetainedCleanupRejectsReplacementWithIdenticalContentsAfterRescan() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let recovery = makeService(storeURL: directory.appendingPathComponent("default.store"), stateStore: stateStore)
        try writeRetainedNote(in: directory, protectedPhotos: [])
        let set = try XCTUnwrap(quarantines(in: directory).first)
        let parked = directory.appendingPathComponent("original-set")
        let confirmed = try recovery.retainedSets()
        XCTAssertEqual(confirmed.abandonedCount, 1)
        XCTAssertThrowsError(try recovery.deleteRetainedSets(confirmed: confirmed) {
            try FileManager.default.moveItem(at: set, to: parked)
            try FileManager.default.copyItem(at: parked, to: set)
        }) { error in
            guard case StoreRecoveryError.retainedSetsChanged = error else { return XCTFail("Unexpected error: \(error)") }
        }
        XCTAssertEqual(try readNote(in: set)["status"] as? String, "abandoned")
    }

    @MainActor
    func testSuccessfulRetryReturnsOriginalStoreWithoutQuarantine() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let patientID = try seedStore(at: storeURL, stateStore: stateStore)
        var previousState = WebCDLSyncState.empty
        previousState.lastPullCursor = "existing-cursor"
        try stateStore.save(previousState)

        var opens = 0
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            opens += 1
            if opens == 1 { throw InjectedFailure.open }
            return try ModelContainer(for: schema, configurations: [configuration])
        }
        XCTAssertThrowsError(try service.attemptOpen())

        guard case let .storeOpenedOnRetry(container) = try service.quarantineAndOpenFresh() else {
            return XCTFail("Expected the original store to reopen")
        }
        XCTAssertEqual(opens, 2)
        XCTAssertEqual(try container.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
        XCTAssertTrue(try quarantines(in: directory).isEmpty)
        XCTAssertNil(service.supportCode)
        XCTAssertEqual(stateStore.load().lastPullCursor, "existing-cursor")
        XCTAssertThrowsError(try service.quarantineAndOpenFresh()) { error in
            guard case StoreRecoveryError.storeOpenHasNotFailed = error else {
                return XCTFail("Expected the failure flag to clear, got \(error)")
            }
        }
    }

    @MainActor
    func testUnavailableProtectedDataRefusesQuarantine() throws {
        try assertRefusesQuarantine(
            after: InjectedFailure.open,
            protectedDataAvailable: false,
            message: "Unlock your iPhone and try again."
        )
    }

    @MainActor
    func testLowCapacityRefusesQuarantine() throws {
        try assertRefusesQuarantine(
            after: InjectedFailure.open,
            freeBytes: 64 * 1024 * 1024 - 1,
            message: "Free up at least 64 MiB of iPhone storage and try again."
        )
    }

    @MainActor
    func testUnavailableCapacityRefusesQuarantine() throws {
        try assertRefusesQuarantine(
            after: InjectedFailure.open,
            freeBytes: nil,
            message: "Available iPhone storage could not be checked. Try again."
        )
    }

    @MainActor
    func testWrappedTransientErrorsRefuseQuarantine() throws {
        let sqliteErrors = [SQLITE_BUSY, SQLITE_LOCKED, SQLITE_FULL, SQLITE_CANTOPEN, SQLITE_IOERR, SQLITE_IOERR | (1 << 8)]
            .map { NSError(domain: NSSQLiteErrorDomain, code: Int($0)) }
        let cocoaErrors = [
            CocoaError.fileWriteOutOfSpace.rawValue, CocoaError.fileReadNoPermission.rawValue,
            NSPersistentStoreCoordinatorLockingError, NSPersistentStoreTimeoutError
        ].map { NSError(domain: NSCocoaErrorDomain, code: $0) }
        let coreDataSQLiteError = NSError(
            domain: NSCocoaErrorDomain, code: NSPersistentStoreOpenError, userInfo: [NSSQLiteErrorDomain: Int(SQLITE_FULL)]
        )
        let migrationError = NSError(domain: NSCocoaErrorDomain, code: NSMigrationMissingMappingModelError)
        for underlying in sqliteErrors + cocoaErrors + [coreDataSQLiteError, migrationError] {
            let coreData = NSError(
                domain: NSCocoaErrorDomain, code: NSPersistentStoreOpenError, userInfo: [NSUnderlyingErrorKey: underlying]
            )
            let wrapper = NSError(domain: "SyntheticStoreError", code: 1, userInfo: [NSUnderlyingErrorKey: coreData])
            try assertRefusesQuarantine(
                after: wrapper,
                message: "The records on this phone are temporarily unavailable. Try again."
            )
        }
    }

    @MainActor
    func testOpaqueSwiftErrorLeavesHealthySQLiteStoreInPlace() throws {
        try assertHealthySQLiteStoreRefusesQuarantine(after: OpaqueOpenFailure())
    }

    @MainActor
    func testSQLiteQuickCheckOKOverridesCorruptionInOpenError() throws {
        let sqliteError = NSError(domain: NSSQLiteErrorDomain, code: Int(SQLITE_CORRUPT))
        let openError = NSError(
            domain: NSCocoaErrorDomain, code: NSPersistentStoreOpenError, userInfo: [NSUnderlyingErrorKey: sqliteError]
        )
        try assertHealthySQLiteStoreRefusesQuarantine(after: openError)
    }

    @MainActor
    func testHeaderProbePreservesAnInProcessSQLiteLock() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        try writeSQLiteStore(at: storeURL)
        let original = try Data(contentsOf: storeURL)
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { _, _ in
            throw OpaqueOpenFailure()
        }

        try withWritableSQLite(at: storeURL) { connection in
            try executeSQLite("BEGIN EXCLUSIVE", on: connection)
            try withWritableSQLite(at: storeURL) { contender in
                let read = "SELECT label FROM fixture"
                XCTAssertEqual(sqlite3_exec(contender, read, nil, nil, nil), SQLITE_BUSY)
                XCTAssertThrowsError(try service.attemptOpen())
                XCTAssertEqual(service.staffQuarantineRefusal(), "The records on this phone could not be checked. Try again.")
                assertRetryable(try service.quarantineAndOpenFresh(), message: "The records on this phone could not be checked. Try again.")
                XCTAssertEqual(sqlite3_exec(contender, read, nil, nil, nil), SQLITE_BUSY)
                try executeSQLite("ROLLBACK", on: connection)
                try executeSQLite(read, on: contender)
            }
        }
        XCTAssertEqual(try Data(contentsOf: storeURL), original)
        XCTAssertTrue(try quarantines(in: directory).isEmpty)
    }

    @MainActor
    func testCommittedWALPageOneOverridesDamagedMainHeader() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let store = try writeUncheckpointedStore(at: storeURL, damageInWAL: false)
        var damagedHeader = store.main
        damagedHeader.replaceSubrange(0..<16, with: Data(repeating: 0x5a, count: 16))
        try damagedHeader.write(to: storeURL)
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { _, _ in
            throw OpaqueOpenFailure()
        }

        XCTAssertThrowsError(try service.attemptOpen())
        let healthyRefusal = "Your records are intact but the app could not open them. Try again, or update the app."
        XCTAssertEqual(service.staffQuarantineRefusal(), healthyRefusal)
        assertRetryable(try service.quarantineAndOpenFresh(), message: healthyRefusal)
        XCTAssertTrue(try quarantines(in: directory).isEmpty)
        XCTAssertEqual(try Data(contentsOf: storeURL), damagedHeader)
        XCTAssertEqual(try Data(contentsOf: store.walURL), store.wal)
    }

    @MainActor
    func testQuickCheckQuarantinesCorruptionCommittedOnlyInWAL() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let store = try writeUncheckpointedStore(at: storeURL, damageInWAL: true)
        XCTAssertEqual(Data(store.main.prefix(16)), Data("SQLite format 3\0".utf8))
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            if FileManager.default.fileExists(atPath: storeURL.path) { throw OpaqueOpenFailure() }
            return try ModelContainer(for: schema, configurations: [configuration])
        }

        XCTAssertThrowsError(try service.attemptOpen())
        XCTAssertNil(service.staffQuarantineRefusal())
        guard case .freshStoreAwaitingRestore = try service.quarantineAndOpenFresh() else {
            return XCTFail("Expected corruption in the live WAL to allow quarantine")
        }
        let quarantine = try XCTUnwrap(quarantines(in: directory).first)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(storeURL.lastPathComponent)), store.main)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(store.walURL.lastPathComponent)), store.wal)
    }

    @MainActor
    func testZeroAndTenByteStoresPreserveWALUntilSetAside() throws {
        for size in [0, 10] {
            let directory = try makeDirectory()
            defer { try? FileManager.default.removeItem(at: directory) }
            let (_, stateStore) = try makeStateStore()
            let storeURL = directory.appendingPathComponent("default.store")
            let store = try writeUncheckpointedStore(at: storeURL, damageInWAL: false)
            let truncated = Data(store.main.prefix(size))
            try truncated.write(to: storeURL)
            var opens = 0
            let service = makeService(storeURL: storeURL, stateStore: stateStore) { _, _ in
                opens += 1
                XCTAssertFalse(FileManager.default.fileExists(atPath: storeURL.path))
                XCTAssertFalse(FileManager.default.fileExists(atPath: store.walURL.path))
                return try StoreRecoveryService.makeMemoryContainer()
            }

            XCTAssertThrowsError(try service.attemptOpen())
            XCTAssertNil(service.staffQuarantineRefusal())
            XCTAssertEqual(opens, 0)
            XCTAssertEqual(try Data(contentsOf: store.walURL), store.wal)
            guard case .freshStoreAwaitingRestore = try service.quarantineAndOpenFresh() else {
                return XCTFail("Expected a truncated store to be set aside")
            }
            XCTAssertEqual(opens, 1)
            let quarantine = try XCTUnwrap(quarantines(in: directory).first)
            XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(storeURL.lastPathComponent)), truncated)
            XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(store.walURL.lastPathComponent)), store.wal)
        }
    }

    @MainActor
    func testQuickCheckQuarantinesSQLiteStoreWithDamagedSecondPage() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        try writeSQLiteStore(at: storeURL)
        do {
            let file = try FileHandle(forWritingTo: storeURL)
            defer { try? file.close() }
            // Point page two's first freeblock into its own B-tree header.
            try file.seek(toOffset: UInt64(Self.sqlitePageSize + 1))
            try file.write(contentsOf: Data([0x00, 0x01]))
        }
        let damaged = try Data(contentsOf: storeURL)
        XCTAssertEqual(Data(damaged.prefix(16)), Data("SQLite format 3\0".utf8))
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            if FileManager.default.fileExists(atPath: storeURL.path) { throw OpaqueOpenFailure() }
            return try ModelContainer(for: schema, configurations: [configuration])
        }

        XCTAssertThrowsError(try service.attemptOpen())
        guard case .freshStoreAwaitingRestore = try service.quarantineAndOpenFresh() else {
            return XCTFail("Expected the damaged store to be quarantined")
        }
        let quarantine = try XCTUnwrap(quarantines(in: directory).first)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(storeURL.lastPathComponent)), damaged)
    }

    @MainActor
    func testSupportQuarantineKeepsHealthyStoreAfterFailedRetry() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        try writeSQLiteStore(at: storeURL)
        let original = try Data(contentsOf: storeURL)
        let companion = directory.appendingPathComponent("default.store.metadata")
        let companionData = Data("synthetic companion".utf8)
        try companionData.write(to: companion)
        var opens = 0
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            opens += 1
            if FileManager.default.fileExists(atPath: storeURL.path) { throw OpaqueOpenFailure() }
            return try ModelContainer(for: schema, configurations: [configuration])
        }

        XCTAssertThrowsError(try service.quarantineAnywayForSupport()) { error in
            guard case StoreRecoveryError.storeOpenHasNotFailed = error else {
                return XCTFail("Expected a previous open failure to be required, got \(error)")
            }
        }
        XCTAssertEqual(opens, 0)
        XCTAssertThrowsError(try service.attemptOpen())
        guard case .freshStoreAwaitingRestore = try service.quarantineAnywayForSupport() else {
            return XCTFail("Expected a replacement after the supported move")
        }
        XCTAssertEqual(opens, 3)
        let quarantine = try XCTUnwrap(quarantines(in: directory).first)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(storeURL.lastPathComponent)), original)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(companion.lastPathComponent)), companionData)
        XCTAssertEqual(try readNote(in: quarantine)["status"] as? String, "awaitingRestore")
    }

    @MainActor
    func testCorruptStoreAndCompanionsAreQuarantinedAndFreshStoreOpens() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            if FileManager.default.fileExists(atPath: storeURL.path) { throw OpaqueOpenFailure() }
            return try ModelContainer(for: schema, configurations: [configuration])
        }
        let corrupt = try failOpen(service)
        let names = ["default.store-wal", "default.store-shm", "default.store.metadata"]
        for name in names {
            try (name == "default.store-wal" ? Data() : Data(name.utf8)).write(to: directory.appendingPathComponent(name))
        }
        let support = directory.appendingPathComponent(".default.store_SUPPORT", isDirectory: true)
        try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        try Data("external attachment".utf8).write(to: support.appendingPathComponent("attachment"))
        let unrelated = ["photo.jpg", "cdl_case_audit_log.json", "lab_work_audit_log.json", "another.store"]
        for name in unrelated {
            try Data(name.utf8).write(to: directory.appendingPathComponent(name))
        }

        guard case .freshStoreAwaitingRestore = try service.quarantineAndOpenFresh() else {
            return XCTFail("Expected a fresh store to wait for restore")
        }
        try service.quarantineAndOpenFresh()
        let sets = try quarantines(in: directory)
        XCTAssertEqual(sets.count, 1)
        let quarantine = try XCTUnwrap(sets.first)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent("default.store")), corrupt)
        for name in names {
            XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(name)), name == "default.store-wal" ? Data() : Data(name.utf8))
        }
        XCTAssertEqual(
            try Data(contentsOf: quarantine.appendingPathComponent(".default.store_SUPPORT/attachment")),
            Data("external attachment".utf8)
        )
        XCTAssertFalse(FileManager.default.fileExists(atPath: support.path))
        for name in unrelated {
            XCTAssertEqual(try Data(contentsOf: directory.appendingPathComponent(name)), Data(name.utf8))
        }
        let note = try readNote(in: quarantine)
        XCTAssertEqual(note["supportCode"] as? String, try XCTUnwrap(service.supportCode))
        XCTAssertEqual(Set(note.keys), ["supportCode", "createdAt", "status", "protectedPhotoFilenames"])
        // The default test inventory has no managed photos, so nothing extra is protected.
        XCTAssertEqual(note["protectedPhotoFilenames"] as? [String], [])
        XCTAssertEqual(note["status"] as? String, "awaitingRestore")

        XCTAssertThrowsError(try service.attemptOpen())
        let reopened = makeService(storeURL: service.storeURL, stateStore: stateStore)
        XCTAssertThrowsError(try reopened.attemptOpen()) { error in
            guard case StoreRecoveryError.freshStoreAwaitingRestore = error else {
                return XCTFail("Expected the replacement to stay unpublished, got \(error)")
            }
        }
        XCTAssertEqual(reopened.supportCode, service.supportCode)
        try reopened.quarantineAndOpenFresh()
        XCTAssertEqual(try quarantines(in: directory).count, 1)
    }

    @MainActor
    func testCleanupKeepsPhotosFromSetAsideStoreAfterRestoringOlderBackup() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        let photos = makePhotoStorage(in: directory, defaults: defaults)
        let storeURL = directory.appendingPathComponent("default.store")
        let olderPatient = UUID()
        let backup = try writeFixture(version: 2, patientID: olderPatient, in: directory)
        let currentPhotos: Set<String> = ["case-photo.jpg", "handoff-proof.jpg", "lab-card.jpg"]
        let earlierPhoto = "earlier-recovery.jpg"
        let orphan = "unreferenced.jpg"
        let photoData = Data("fictional photo".utf8)
        for filename in currentPhotos.union([earlierPhoto, orphan]) {
            XCTAssertTrue(photos.write(data: photoData, filename: filename))
        }
        try writeRetainedNote(in: directory, protectedPhotos: [earlierPhoto])

        try seedPhotoReferences(at: storeURL, stateStore: stateStore)
        let recovery = makeService(
            storeURL: storeURL, stateStore: stateStore, managedPhotoInventory: photos.managedPhotoInventory
        ) { schema, configuration in
            if FileManager.default.fileExists(atPath: storeURL.path) { throw InjectedFailure.open }
            return try ModelContainer(for: schema, configurations: [configuration])
        }
        XCTAssertThrowsError(try recovery.attemptOpen())
        try recovery.quarantineAnywayForSupport()
        let sets = try quarantines(in: directory)
        let newest = try XCTUnwrap(sets.first { $0.lastPathComponent != "older-set" })
        let note = try readNote(in: newest)
        XCTAssertEqual(Set(try XCTUnwrap(note["protectedPhotoFilenames"] as? [String])), currentPhotos)

        let operations = AppBackupRestoreOperations(
            writeImage: { photos.write(data: $0, filename: $1) },
            deleteImage: { photos.delete(filename: $0) },
            save: { try $0.save() }
        )
        let (restored, _) = try recovery.restoreIntoFresh(from: backup, operations: operations, restoreLabSettings: false)
        XCTAssertEqual(try restored.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [olderPatient])
        XCTAssertTrue(try restored.mainContext.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertTrue(try restored.mainContext.fetch(FetchDescriptor<LabWorkLog>()).isEmpty)

        let completed = quarantineRoot(in: directory).appendingPathComponent("completed", isDirectory: true)
        try FileManager.default.createDirectory(at: completed, withIntermediateDirectories: true)
        let emptyNote: [String: Any] = ["status": "restored", "supportCode": "STORE-SYNTHETIC",
                                        "createdAt": 1, "protectedPhotoFilenames": []]
        try JSONSerialization.data(withJSONObject: emptyNote).write(to: completed.appendingPathComponent("quarantine.json"))
        let inventory = try recovery.retainedSets()
        XCTAssertEqual(inventory.restoredCount, 1)
        XCTAssertEqual(inventory.keptCount, 2)
        try recovery.deleteRetainedSets(confirmed: inventory)
        XCTAssertFalse(FileManager.default.fileExists(atPath: completed.path))

        try photos.cleanupUnreferencedFiles(referencedFilenames: [], storeURL: storeURL)
        for filename in currentPhotos.union([earlierPhoto]) {
            XCTAssertEqual(photos.readData(filename: filename), photoData)
        }
        XCTAssertNil(photos.readData(filename: orphan))
    }

    @MainActor
    func testUnreadableStoreProtectsEveryPhotoPresentAtSetAside() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        let photos = makePhotoStorage(in: directory, defaults: defaults)
        let storeURL = directory.appendingPathComponent("default.store")
        let recovery = makeService(
            storeURL: storeURL, stateStore: stateStore, managedPhotoInventory: photos.managedPhotoInventory
        )
        let photoData = Data("fictional photo".utf8)
        XCTAssertTrue(photos.write(data: photoData, filename: "document-photo.JPG"))
        photos.storageLocation = .caches
        XCTAssertTrue(photos.write(data: photoData, filename: "cached-photo.png"))
        let external = directory.appendingPathComponent("Files", isDirectory: true)
        let legacyExternal = external.appendingPathComponent("Clinic Case Manager Photos", isDirectory: true)
        try FileManager.default.createDirectory(at: legacyExternal, withIntermediateDirectories: true)
        try photos.setExternalStorageFolder(url: external)
        try photoData.write(to: external.appendingPathComponent("cloud-photo.jpg"))
        let unnormalizedPhoto = external.appendingPathComponent(" unnormalized-photo.jpg")
        try photoData.write(to: unnormalizedPhoto)
        try photoData.write(to: legacyExternal.appendingPathComponent("legacy-cloud-photo.jpg"))

        _ = try failOpen(recovery)
        try recovery.quarantineAndOpenFresh()
        let saved = try XCTUnwrap(quarantines(in: directory).first)
        let note = try readNote(in: saved)
        XCTAssertNil(note["externalPhotoFolderUnverified"])
        let protected = try XCTUnwrap(note["protectedPhotoFilenames"] as? [String])
        XCTAssertEqual(Set(protected), [
            "document-photo.JPG", "cached-photo.png", "cloud-photo.jpg", "legacy-cloud-photo.jpg", " unnormalized-photo.jpg"
        ])

        XCTAssertTrue(photos.write(data: photoData, filename: "later-orphan.jpg"))
        XCTAssertEqual(try photos.cleanupUnreferencedFiles(referencedFilenames: [], storeURL: storeURL), 1)
        for filename in protected where filename != unnormalizedPhoto.lastPathComponent {
            XCTAssertEqual(photos.readData(filename: filename), photoData)
        }
        XCTAssertEqual(try Data(contentsOf: unnormalizedPhoto), photoData)
        XCTAssertNil(photos.readData(filename: "later-orphan.jpg"))
    }

    @MainActor
    func testUnavailableFilesFolderRequiresAdminConfirmationAndPausesCleanup() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        let photos = makePhotoStorage(in: directory, defaults: defaults)
        defaults.set(Data("invalid fictional bookmark".utf8), forKey: "CasePhotoExternalFolderBookmark")
        let storeURL = directory.appendingPathComponent("default.store")
        let recovery = makeService(
            storeURL: storeURL, stateStore: stateStore, managedPhotoInventory: photos.managedPhotoInventory
        )
        let photoData = Data("fictional photo".utf8)
        XCTAssertTrue(photos.write(data: photoData, filename: "document-photo.jpg"))
        photos.storageLocation = .caches
        XCTAssertTrue(photos.write(data: photoData, filename: "cached-photo.png"))
        let original = try failOpen(recovery)

        let refusal = "The photo folder in Files is not available. Ask an admin to continue recovery."
        XCTAssertEqual(recovery.staffQuarantineRefusal(), refusal)
        XCTAssertThrowsError(try recovery.quarantineAndOpenFresh()) { error in
            XCTAssertEqual(error.localizedDescription, refusal)
        }
        XCTAssertThrowsError(try recovery.quarantineAnywayForSupport()) { error in
            guard case StoreRecoveryError.externalPhotoFolderUnavailable = error else {
                return XCTFail("Expected the extra confirmation, got \(error)")
            }
        }
        XCTAssertTrue(try quarantines(in: directory).isEmpty)
        XCTAssertEqual(try Data(contentsOf: storeURL), original)

        guard case .freshStoreAwaitingRestore = try recovery.quarantineAnywayForSupport(
            allowUnverifiedExternalPhotoFolder: true
        ) else { return XCTFail("Expected a fresh store for restore") }
        XCTAssertTrue(recovery.canRestore)
        let saved = try XCTUnwrap(quarantines(in: directory).first)
        let note = try readNote(in: saved)
        XCTAssertEqual(note["externalPhotoFolderUnverified"] as? Bool, true)
        XCTAssertEqual(Set(try XCTUnwrap(note["protectedPhotoFilenames"] as? [String])), [
            "document-photo.jpg", "cached-photo.png"
        ])
        XCTAssertEqual(try Data(contentsOf: saved.appendingPathComponent("default.store")), original)

        // A later unflagged set and an available Files folder do not lift the pause.
        try writeRetainedNote(in: directory, protectedPhotos: [], createdAt: Date().timeIntervalSinceReferenceDate + 60)
        let external = directory.appendingPathComponent("Files", isDirectory: true)
        try FileManager.default.createDirectory(at: external, withIntermediateDirectories: true)
        try photos.setExternalStorageFolder(url: external)
        let externalOrphan = external.appendingPathComponent("files-orphan.jpg")
        try photoData.write(to: externalOrphan)
        photos.storageLocation = .documents
        XCTAssertTrue(photos.write(data: photoData, filename: "local-orphan.jpg"))

        XCTAssertThrowsError(try photos.cleanupUnreferencedFiles(referencedFilenames: [], storeURL: storeURL)) { error in
            XCTAssertEqual(
                error.localizedDescription,
                "Photo cleanup is paused because records set aside earlier may use photos in a Files folder that could not be checked."
            )
        }
        for filename in ["document-photo.jpg", "cached-photo.png", "local-orphan.jpg"] {
            XCTAssertEqual(photos.readData(filename: filename), photoData)
        }
        XCTAssertEqual(try Data(contentsOf: externalOrphan), photoData)
    }

    @MainActor
    func testUnavailableFilesFolderRequiresAdminConfirmationToResumeLegacyMove() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        let photos = makePhotoStorage(in: directory, defaults: defaults)
        let external = directory.appendingPathComponent("Files", isDirectory: true)
        try FileManager.default.createDirectory(at: external, withIntermediateDirectories: true)
        try photos.setExternalStorageFolder(url: external)
        try FileManager.default.removeItem(at: external)
        photos.storageLocation = .caches
        XCTAssertTrue(photos.write(data: Data("fictional photo".utf8), filename: "local-photo.jpg"))

        let pending = quarantineRoot(in: directory).appendingPathComponent("interrupted", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let note: [String: Any] = ["supportCode": "STORE-00000001", "createdAt": 0, "status": "moving"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let original = Data("already moved store".utf8)
        let wal = Data("not yet moved WAL".utf8)
        try original.write(to: pending.appendingPathComponent("default.store"))
        let walURL = directory.appendingPathComponent("default.store-wal")
        try wal.write(to: walURL)
        let recovery = makeService(
            storeURL: directory.appendingPathComponent("default.store"),
            stateStore: stateStore, managedPhotoInventory: photos.managedPhotoInventory
        )

        XCTAssertThrowsError(try recovery.attemptOpen())
        let refusal = "The photo folder in Files is not available. Ask an admin to continue recovery."
        XCTAssertEqual(recovery.staffQuarantineRefusal(), refusal)
        XCTAssertThrowsError(try recovery.quarantineAndOpenFresh()) { error in
            XCTAssertEqual(error.localizedDescription, refusal)
        }
        XCTAssertThrowsError(try recovery.quarantineAnywayForSupport()) { error in
            guard case StoreRecoveryError.externalPhotoFolderUnavailable = error else {
                return XCTFail("Expected the extra confirmation, got \(error)")
            }
        }
        XCTAssertEqual(try Data(contentsOf: walURL), wal)
        XCTAssertNil(try readNote(in: pending)["externalPhotoFolderUnverified"])

        guard case .freshStoreAwaitingRestore = try recovery.quarantineAnywayForSupport(
            allowUnverifiedExternalPhotoFolder: true
        ) else { return XCTFail("Expected the interrupted move to finish") }
        let updated = try readNote(in: pending)
        XCTAssertEqual(updated["status"] as? String, "awaitingRestore")
        XCTAssertEqual(updated["externalPhotoFolderUnverified"] as? Bool, true)
        XCTAssertEqual(updated["protectedPhotoFilenames"] as? [String], ["local-photo.jpg"])
        XCTAssertEqual(try Data(contentsOf: pending.appendingPathComponent("default.store")), original)
        XCTAssertEqual(try Data(contentsOf: pending.appendingPathComponent("default.store-wal")), wal)
        XCTAssertEqual(try quarantines(in: directory).count, 1)
    }

    @MainActor
    func testLegacyQuarantineNoteDoesNotProtectExtraPhotosOrPauseCleanup() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, _) = try makeStateStore()
        let photos = makePhotoStorage(in: directory, defaults: defaults)
        let storeURL = directory.appendingPathComponent("default.store")
        try writeRetainedNote(in: directory, protectedPhotos: nil)
        let photoData = Data("fictional photo".utf8)
        XCTAssertTrue(photos.write(data: photoData, filename: "legacy-orphan.jpg"))
        XCTAssertTrue(photos.write(data: photoData, filename: "live-photo.jpg"))

        XCTAssertEqual(try photos.cleanupUnreferencedFiles(referencedFilenames: ["live-photo.jpg"], storeURL: storeURL), 1)
        XCTAssertNil(photos.readData(filename: "legacy-orphan.jpg"))
        XCTAssertEqual(photos.readData(filename: "live-photo.jpg"), photoData)
    }

    @MainActor
    func testLaterRecoveriesPreserveEverySetAsideStore() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let abandoned = quarantineRoot(in: directory).appendingPathComponent("abandoned", isDirectory: true)
        try FileManager.default.createDirectory(at: abandoned, withIntermediateDirectories: true)
        let note: [String: Any] = ["supportCode": "STORE-00000001", "createdAt": 0, "status": "abandoned"]
        try JSONSerialization.data(withJSONObject: note).write(to: abandoned.appendingPathComponent("quarantine.json"))
        let detachedWAL = abandoned.appendingPathComponent("default.store-wal")
        let detachedData = Data("synthetic detached WAL".utf8)
        try detachedData.write(to: detachedWAL)
        var codes: [String] = []
        for index in 1...5 {
            let cycleDirectory = directory.appendingPathComponent("store-\(index)", isDirectory: true)
            try FileManager.default.createDirectory(at: cycleDirectory, withIntermediateDirectories: true)
            let service = makeService(
                storeURL: cycleDirectory.appendingPathComponent("default.store"),
                stateStore: stateStore,
                now: { Date(timeIntervalSince1970: 1_790_000_000 + Double(index)) }
            )
            _ = try failOpen(service)
            let priorSets = try quarantines(in: directory)
            let root = quarantineRoot(in: cycleDirectory)
            try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
            for prior in priorSets {
                try FileManager.default.moveItem(at: prior, to: root.appendingPathComponent(prior.lastPathComponent))
            }
            try service.quarantineAndOpenFresh()
            let fixture = try writeFixture(version: 2, patientID: UUID(), in: cycleDirectory)
            let operations = AppBackupRestoreOperations(writeImage: { _, _ in true }, deleteImage: { _ in }, save: { try $0.save() })
            try service.restoreIntoFresh(from: fixture, operations: operations, restoreLabSettings: false)
            codes.append(try XCTUnwrap(service.supportCode))
            let sets = try quarantines(in: cycleDirectory)
            XCTAssertEqual(sets.count, index + 1)
            for set in sets {
                try FileManager.default.moveItem(
                    at: set, to: quarantineRoot(in: directory).appendingPathComponent(set.lastPathComponent)
                )
            }
        }
        XCTAssertEqual(try Data(contentsOf: detachedWAL), detachedData)
        let kept = try quarantines(in: directory).filter { $0.lastPathComponent != abandoned.lastPathComponent }
        XCTAssertEqual(try kept.map { try XCTUnwrap(readNote(in: $0)["supportCode"] as? String) }, Array(codes.reversed()))
        XCTAssertTrue(kept.allSatisfy { FileManager.default.fileExists(atPath: $0.appendingPathComponent("default.store").path) })
    }

    @MainActor
    func testInterruptedQuarantineResumesBeforeOpeningReplacement() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let root = quarantineRoot(in: directory)
        let pending = root.appendingPathComponent("2026-11-28T12:00:00.000Z-fixture", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let code = "STORE-00000001"
        let note: [String: Any] = ["supportCode": code, "createdAt": 0, "status": "moving"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let originalStore = Data("already moved store".utf8)
        let originalWAL = Data("not yet moved WAL".utf8)
        try originalStore.write(to: pending.appendingPathComponent("default.store"))
        try originalWAL.write(to: directory.appendingPathComponent("default.store-wal"))

        let service = makeService(storeURL: directory.appendingPathComponent("default.store"), stateStore: stateStore)
        XCTAssertThrowsError(try service.attemptOpen()) { error in
            guard case StoreRecoveryError.quarantineIncomplete = error else {
                return XCTFail("Expected interrupted quarantine, got \(error)")
            }
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: service.storeURL.path))
        XCTAssertEqual(service.supportCode, code)
        try service.quarantineAndOpenFresh()
        XCTAssertEqual(try Data(contentsOf: pending.appendingPathComponent("default.store")), originalStore)
        XCTAssertEqual(try Data(contentsOf: pending.appendingPathComponent("default.store-wal")), originalWAL)
        XCTAssertTrue(FileManager.default.fileExists(atPath: service.storeURL.path))
        XCTAssertEqual(try quarantines(in: directory).map(\.lastPathComponent), [pending.lastPathComponent])
    }

    @MainActor
    func testOnlySupportCanFinishInterruptedMoveWithNoSavedDatabase() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let pending = quarantineRoot(in: directory).appendingPathComponent("interrupted", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let note: [String: Any] = ["supportCode": "STORE-00000001", "createdAt": 0, "status": "moving"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let walURL = directory.appendingPathComponent("default.store-wal")
        let wal = Data("synthetic WAL".utf8)
        try wal.write(to: walURL)
        let storeURL = directory.appendingPathComponent("default.store")
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { schema, configuration in
            XCTAssertFalse(FileManager.default.fileExists(atPath: walURL.path))
            XCTAssertEqual(try Data(contentsOf: pending.appendingPathComponent(walURL.lastPathComponent)), wal)
            return try ModelContainer(for: schema, configurations: [configuration])
        }

        XCTAssertThrowsError(try service.attemptOpen())
        XCTAssertThrowsError(try service.retryOpen())
        XCTAssertNotNil(service.staffQuarantineRefusal())
        assertRetryable(try service.quarantineAndOpenFresh(), message: "The records on this phone could not be checked. Try again.")
        XCTAssertEqual(try Data(contentsOf: walURL), wal)
        XCTAssertEqual(try readNote(in: pending)["status"] as? String, "moving")

        guard case .freshStoreAwaitingRestore = try service.quarantineAnywayForSupport() else {
            return XCTFail("Expected support to finish moving the detached files")
        }
        XCTAssertTrue(service.canRestore)
        XCTAssertEqual(try readNote(in: pending)["status"] as? String, "awaitingRestore")
        XCTAssertEqual(try quarantines(in: directory).map(\.lastPathComponent), [pending.lastPathComponent])
    }

    @MainActor
    func testRetryReopensOriginalAfterInterruptedMoveAndKeepsDetachedFiles() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let patientID = try seedStore(at: storeURL, stateStore: stateStore)
        let pending = quarantineRoot(in: directory).appendingPathComponent("interrupted", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let note: [String: Any] = ["supportCode": "STORE-00000001", "createdAt": 0, "status": "moving"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let detachedWAL = pending.appendingPathComponent("default.store-wal")
        let detachedData = Data("synthetic detached WAL".utf8)
        try detachedData.write(to: detachedWAL)

        let service = makeService(storeURL: storeURL, stateStore: stateStore)
        XCTAssertThrowsError(try service.attemptOpen())
        XCTAssertNotNil(service.staffQuarantineRefusal())
        let container = try service.retryOpen()
        XCTAssertEqual(try container.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
        XCTAssertEqual(try readNote(in: pending)["status"] as? String, "abandoned")
        XCTAssertEqual(try Data(contentsOf: detachedWAL), detachedData)
        XCTAssertFalse(FileManager.default.fileExists(atPath: pending.appendingPathComponent("default.store").path))
        XCTAssertEqual(try quarantines(in: directory).count, 1)

        let restarted = makeService(storeURL: storeURL, stateStore: stateStore)
        let reopened = try restarted.attemptOpen()
        XCTAssertEqual(try reopened.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
        XCTAssertNil(restarted.supportCode)
    }

    @MainActor
    func testRepeatedReplacementOpenFailurePreservesOriginalQuarantine() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let pending = quarantineRoot(in: directory).appendingPathComponent("2026-11-28T12:00:00.000Z-fixture", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let code = "STORE-00000001"
        let note: [String: Any] = ["supportCode": code, "createdAt": 0, "status": "awaitingRestore"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let originalStore = Data("original store copy".utf8)
        let preservedStore = pending.appendingPathComponent("default.store")
        try originalStore.write(to: preservedStore)

        let service = makeService(storeURL: directory.appendingPathComponent("default.store"), stateStore: stateStore)
        _ = try failOpen(service)
        for _ in 0..<5 {
            XCTAssertThrowsError(try service.quarantineAndOpenFresh())
        }
        XCTAssertEqual(service.supportCode, code)
        XCTAssertEqual(try Data(contentsOf: preservedStore), originalStore)
        XCTAssertEqual(try quarantines(in: directory).map(\.lastPathComponent), [pending.lastPathComponent])
    }

    @MainActor
    func testEncryptedAndPlaintextRecoveryRollbackAndRetry() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let patientID = UUID()
        for version in 2...BackupEncryption.version {
            let location = directory.appendingPathComponent("version-\(version)", isDirectory: true)
            try FileManager.default.createDirectory(at: location, withIntermediateDirectories: true)
            let (_, stateStore) = try makeStateStore()
            let service = makeService(
                storeURL: location.appendingPathComponent("default.store"), stateStore: stateStore
            )
            var deviceRecords = WebCDLDeviceRecordSyncState()
            let patientKey = patientID.uuidString.lowercased()
            deviceRecords[.patient, patientKey] = .init(
                serverSyncVersion: 7, localDeletionBaseSyncVersion: 7
            )
            try stateStore.deviceRecordStore.save(deviceRecords)
            _ = try failOpen(service)
            try service.quarantineAndOpenFresh()
            XCTAssertEqual(try stateStore.deviceRecordStore.load()[.patient, patientKey]?.localDeletionBaseSyncVersion, 7)
            let backup = try writeFixture(version: version, patientID: patientID, in: location)
            let passphrase = version == BackupEncryption.version ? BackupTestFixture.passphrase : nil
            let original = ["synthetic.jpg": Data("existing photo".utf8)]
            var photos = original
            var writes = 0
            var shouldFailSave = true
            let operations = AppBackupRestoreOperations(
                writeImage: { photos[$1] = $0; writes += 1; return true },
                deleteImage: { photos.removeValue(forKey: $0) },
                save: { context in
                    XCTAssertEqual(try context.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
                    if shouldFailSave { throw InjectedFailure.save }
                    try context.save()
                }
            )

            if passphrase != nil {
                XCTAssertThrowsError(try service.restoreIntoFresh(
                    from: backup, passphrase: "Fictional incorrect phrase", workFactor: BackupTestFixture.workFactor,
                    operations: operations, restoreLabSettings: false
                ))
                XCTAssertEqual(writes, 0)
            } else {
                let photo = backup.appendingPathComponent("images/synthetic.jpg")
                try FileManager.default.removeItem(at: photo)
                XCTAssertThrowsError(try service.restoreIntoFresh(
                    from: backup, operations: operations, restoreLabSettings: false
                ))
                XCTAssertEqual(writes, 0)
                try Data("backed up photo".utf8).write(to: photo)
            }

            XCTAssertThrowsError(try service.restoreIntoFresh(
                from: backup, passphrase: passphrase, workFactor: BackupTestFixture.workFactor,
                operations: operations, restoreLabSettings: false
            )) { error in
                guard case InjectedFailure.save = error else { return XCTFail("Expected save failure, got \(error)") }
            }
            XCTAssertEqual(photos, original)
            XCTAssertEqual(writes, 1)

            shouldFailSave = false
            let restored = try service.restoreIntoFresh(
                from: backup, passphrase: passphrase, workFactor: BackupTestFixture.workFactor,
                operations: operations, restoreLabSettings: false
            )
            XCTAssertEqual(restored.summary.patients, 1)
            XCTAssertEqual(restored.summary.images, 1)
            let restoredEntry = try stateStore.deviceRecordStore.load()[.patient, patientKey]
            XCTAssertEqual(restoredEntry?.wasRestored, true)
            XCTAssertNil(restoredEntry?.localDeletionBaseSyncVersion)
            XCTAssertEqual(try restored.container.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
            XCTAssertEqual(photos["synthetic.jpg"], original["synthetic.jpg"])
            XCTAssertEqual(photos.count, 2)
            XCTAssertTrue(photos.values.contains(Data("backed up photo".utf8)))
            if version == BackupEncryption.version {
                let quarantine = try XCTUnwrap(quarantines(in: location).first)
                var pending = try readNote(in: quarantine)
                pending["status"] = "awaitingRestore"
                try JSONSerialization.data(withJSONObject: pending).write(to: quarantine.appendingPathComponent("quarantine.json"))
                let restarted = makeService(storeURL: service.storeURL, stateStore: stateStore)
                let persisted = try restarted.attemptOpen()
                XCTAssertEqual(try persisted.mainContext.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
                XCTAssertEqual(try readNote(in: quarantine)["status"] as? String, "restored")
                XCTAssertThrowsError(try restarted.restoreIntoFresh(from: backup))
            }
            XCTAssertThrowsError(try service.restoreIntoFresh(from: backup))
        }
    }

    @MainActor
    func testQuarantineInvalidatesCaseAndDeviceRecordStateAcrossStoredAccounts() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, current) = try makeStateStore()
        let other = WebCDLSyncStateStore(
            defaults: defaults, backendIdentifier: "https://other.example.test", accountIdentifier: "another"
        )
        let id = UUID()
        let key = id.uuidString.lowercased()
        for account in [current, other] {
            var old = WebCDLSyncState.empty
            old.lastPullCursor = "stale"
            old.feedEpoch = "old-epoch"
            old.perCaseServerSyncVersion[key] = 12
            old.changeLedger[key] = .init(stableId: id, pendingOperation: .archive)
            try account.save(old)
            var records = WebCDLDeviceRecordSyncState()
            records[.patient, key] = .init(acceptedBaseline: .init(syncVersion: 5, fingerprint: "old"))
            try account.deviceRecordStore.save(records)
            account.setClinicCursor("stale-contact-cursor")
        }

        let service = makeService(storeURL: directory.appendingPathComponent("default.store"), stateStore: current)
        _ = try failOpen(service)
        try service.quarantineAndOpenFresh()
        for account in [current, other] {
            let cases = account.load()
            XCTAssertTrue(cases.rebaselinePending)
            XCTAssertNil(cases.lastPullCursor)
            XCTAssertNil(cases.feedEpoch)
            XCTAssertTrue(cases.perCaseServerSyncVersion.isEmpty)
            XCTAssertTrue(cases.changeLedger.isEmpty)
            XCTAssertNil(defaults.string(forKey: "\(account.clinicScope).cursor"))

            let records = try account.deviceRecordStore.load()
            let entry = try XCTUnwrap(records[.patient, key])
            XCTAssertEqual(entry.wasRestored, true)
            XCTAssertEqual(entry.serverSyncVersion, 5)
            XCTAssertNil(entry.acceptedBaseline)
            XCTAssertNil(records.pushBase(for: .patient, stableId: key, fingerprint: "older backup data"))
        }
    }

    private func writeFixture(version: Int, patientID: UUID, in directory: URL) throws -> URL {
        let encrypted = version == BackupEncryption.version
        let package = directory.appendingPathComponent(encrypted ? "test.ccmbackup7" : "test.ccmbackup", isDirectory: true)
        try FileManager.default.createDirectory(at: package, withIntermediateDirectories: true)
        let metadata = Data("""
        {
          "schemaVersion": \(encrypted ? 6 : version),
          "exportedAt": "2026-11-27T12:00:00Z",
          "patients": [{
            "id": "\(patientID)",
            "firstName": "Fictional",
            "lastName": "Recovery",
            "last4": "0001",
            "dateOfBirth": "2000-01-01T12:00:00Z",
            "risk": "low",
            "createdAt": "2026-11-27T12:00:00Z",
            "updatedAt": "2026-11-27T12:00:00Z"
          }],
          "caseRecords": [], "tasks": [], "notes": [], "appointments": [], "cdlCases": [],
          "imageFilenames": ["synthetic.jpg"]
        }
        """.utf8)
        let photo = Data("backed up photo".utf8)
        if encrypted {
            let encryption = try BackupEncryption.forExport(
                passphrase: BackupTestFixture.passphrase, workFactor: BackupTestFixture.workFactor
            )
            let metadataEntry = BackupEncryption.metadataEntry
            let attachment = BackupEncryption.attachmentEntry(0)
            try encryption.headerData.write(to: package.appendingPathComponent(BackupEncryption.headerFilename))
            try encryption.seal(metadata, entry: metadataEntry, path: "metadata.json")
                .write(to: package.appendingPathComponent(metadataEntry))
            try encryption.seal(photo, entry: attachment, path: "images/synthetic.jpg")
                .write(to: package.appendingPathComponent(attachment))
        } else {
            let images = package.appendingPathComponent("images", isDirectory: true)
            try FileManager.default.createDirectory(at: images, withIntermediateDirectories: true)
            try photo.write(to: images.appendingPathComponent("synthetic.jpg"))
            try metadata.write(to: AppBackupService.metadataURL(in: package))
        }
        return package
    }

    @MainActor
    private func assertRefusesQuarantine(
        after openError: Error,
        protectedDataAvailable: Bool = true,
        freeBytes: Int64? = 64 * 1024 * 1024,
        message: String,
        file: StaticString = #filePath,
        line: UInt = #line
    ) throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        let walURL = directory.appendingPathComponent("default.store-wal")
        let original = Data("synthetic database".utf8)
        let wal = Data("synthetic WAL".utf8)
        try original.write(to: storeURL)
        try wal.write(to: walURL)
        var opens = 0
        let service = StoreRecoveryService(
            storeURL: storeURL,
            syncStateStore: stateStore,
            isProtectedDataAvailable: { protectedDataAvailable },
            availableCapacity: { _ in freeBytes },
            openContainer: { _, _ in
                opens += 1
                throw openError
            }
        )
        XCTAssertThrowsError(try service.attemptOpen(), file: file, line: line)
        assertRetryable(try service.quarantineAndOpenFresh(), message: message, file: file, line: line)
        assertRetryable(try service.quarantineAnywayForSupport(), message: message, file: file, line: line)
        XCTAssertEqual(opens, 3, file: file, line: line)
        XCTAssertEqual(try Data(contentsOf: storeURL), original, file: file, line: line)
        XCTAssertEqual(try Data(contentsOf: walURL), wal, file: file, line: line)
        XCTAssertTrue(try quarantines(in: directory).isEmpty, file: file, line: line)
    }

    @MainActor
    private func assertHealthySQLiteStoreRefusesQuarantine(after openError: Error) throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (_, stateStore) = try makeStateStore()
        let storeURL = directory.appendingPathComponent("default.store")
        try writeSQLiteStore(at: storeURL)
        let original = try Data(contentsOf: storeURL)
        var opens = 0
        let service = makeService(storeURL: storeURL, stateStore: stateStore) { _, _ in
            opens += 1
            throw openError
        }

        XCTAssertThrowsError(try service.attemptOpen())
        assertRetryable(
            try service.quarantineAndOpenFresh(),
            message: "Your records are intact but the app could not open them. Try again, or update the app."
        )
        XCTAssertEqual(opens, 2)
        XCTAssertEqual(try Data(contentsOf: storeURL), original)
        XCTAssertTrue(try quarantines(in: directory).isEmpty)
    }

    @MainActor
    private func assertRetryable(
        _ recover: @autoclosure () throws -> StoreRecoveryOutcome,
        message: String,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        XCTAssertThrowsError(try recover(), file: file, line: line) { error in
            guard case StoreRecoveryError.retryable = error else {
                return XCTFail("Expected a retryable refusal, got \(error)", file: file, line: line)
            }
            XCTAssertEqual(error.localizedDescription, message, file: file, line: line)
        }
    }

    private func writeSQLiteStore(at url: URL) throws {
        try withWritableSQLite(at: url) { connection in
            try executeSQLite("""
                PRAGMA page_size = \(Self.sqlitePageSize);
                PRAGMA journal_mode = DELETE;
                CREATE TABLE fixture (label TEXT);
                INSERT INTO fixture VALUES ('Fictional recovery record');
                """, on: connection)
        }
    }

    private func writeUncheckpointedStore(
        at url: URL, damageInWAL: Bool
    ) throws -> (main: Data, walURL: URL, wal: Data) {
        let source = url.deletingLastPathComponent().appendingPathComponent("source.sqlite")
        let sourceWAL = URL(fileURLWithPath: source.path + "-wal")
        let walURL = URL(fileURLWithPath: url.path + "-wal")
        var main = Data()
        var wal = Data()
        try withWritableSQLite(at: source) { connection in
            try executeSQLite("""
                PRAGMA page_size = \(Self.sqlitePageSize);
                PRAGMA journal_mode = WAL;
                PRAGMA wal_autocheckpoint = 0;
                CREATE TABLE fixture (label TEXT);
                INSERT INTO fixture VALUES ('Fictional WAL-only record');
                """, on: connection)
            main = try Data(contentsOf: source)
            XCTAssertEqual(main.count, Self.sqlitePageSize)
            wal = try Data(contentsOf: sourceWAL)
            XCTAssertGreaterThan(wal.count, 32)
            if damageInWAL {
                // iOS builds SQLite in defensive mode, so writable_schema edits fail. Damage the
                // table's page inside its committed WAL frame instead; the main file is unchanged.
                try corruptFixtureTablePageInWAL(&wal)
            }
        }
        try main.write(to: url)
        try wal.write(to: walURL)
        return (main, walURL, wal)
    }

    /// Overstates the cell count of the fixture table's b-tree leaf page (page 2) inside its WAL
    /// frame, then recomputes every frame checksum as the WAL format specifies
    /// (https://www.sqlite.org/fileformat2.html#walformat), so SQLite still accepts the frames and
    /// `PRAGMA quick_check` reports the damage. A wrong checksum would make SQLite ignore the
    /// frames, the table would vanish, quick_check would pass and the test would fail loudly.
    private func corruptFixtureTablePageInWAL(_ wal: inout Data) throws {
        var bytes = [UInt8](wal)
        func bigEndian32(_ offset: Int) -> UInt32 {
            (UInt32(bytes[offset]) << 24) | (UInt32(bytes[offset + 1]) << 16) |
                (UInt32(bytes[offset + 2]) << 8) | UInt32(bytes[offset + 3])
        }
        func writeBigEndian32(_ value: UInt32, at offset: Int) {
            bytes[offset] = UInt8(truncatingIfNeeded: value >> 24)
            bytes[offset + 1] = UInt8(truncatingIfNeeded: value >> 16)
            bytes[offset + 2] = UInt8(truncatingIfNeeded: value >> 8)
            bytes[offset + 3] = UInt8(truncatingIfNeeded: value)
        }
        let magic = bigEndian32(0)
        guard magic == 0x377f0682 || magic == 0x377f0683 else { throw SQLiteFixtureFailure(result: -1) }
        let checksumsAreBigEndian = magic == 0x377f0683
        let pageSize = Int(bigEndian32(8))
        let frameSize = 24 + pageSize
        let frameCount = (bytes.count - 32) / frameSize
        guard frameCount > 0 else { throw SQLiteFixtureFailure(result: -2) }
        guard let target = (0..<frameCount).last(where: { bigEndian32(32 + $0 * frameSize) == 2 }) else {
            throw SQLiteFixtureFailure(result: -3)
        }
        let page = 32 + target * frameSize + 24
        guard bytes[page] == 0x0d else { throw SQLiteFixtureFailure(result: -4) } // table b-tree leaf
        bytes[page + 3] = 0
        bytes[page + 4] = 200 // claim 200 cells on a page that holds one

        var s0 = bigEndian32(24)
        var s1 = bigEndian32(28)
        for frame in 0..<frameCount {
            let start = 32 + frame * frameSize
            let input = Array(bytes[start..<(start + 8)]) + Array(bytes[(start + 24)..<(start + frameSize)])
            var index = 0
            while index < input.count {
                func word(_ at: Int) -> UInt32 {
                    let b0 = UInt32(input[at]), b1 = UInt32(input[at + 1])
                    let b2 = UInt32(input[at + 2]), b3 = UInt32(input[at + 3])
                    return checksumsAreBigEndian
                        ? (b0 << 24) | (b1 << 16) | (b2 << 8) | b3
                        : (b3 << 24) | (b2 << 16) | (b1 << 8) | b0
                }
                s0 = s0 &+ word(index) &+ s1
                s1 = s1 &+ word(index + 4) &+ s0
                index += 8
            }
            writeBigEndian32(s0, at: start + 16)
            writeBigEndian32(s1, at: start + 20)
        }
        wal = Data(bytes)
    }

    private func withWritableSQLite(at url: URL, _ work: (OpaquePointer) throws -> Void) throws {
        var connection: OpaquePointer?
        let result = sqlite3_open_v2(url.path, &connection, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, nil)
        defer { if let connection { sqlite3_close_v2(connection) } }
        guard result == SQLITE_OK, let connection else { throw SQLiteFixtureFailure(result: result) }
        try work(connection)
    }

    private func executeSQLite(_ sql: String, on connection: OpaquePointer) throws {
        let result = sqlite3_exec(connection, sql, nil, nil, nil)
        guard result == SQLITE_OK else { throw SQLiteFixtureFailure(result: result) }
    }

    @MainActor
    private func seedStore(at url: URL, stateStore: WebCDLSyncStateStore) throws -> UUID {
        let service = makeService(storeURL: url, stateStore: stateStore)
        let container = try service.attemptOpen()
        let patient = Patient(firstName: "Fictional", lastName: "Recovery")
        container.mainContext.insert(patient)
        try container.mainContext.save()
        return patient.id
    }

    @MainActor
    private func seedPhotoReferences(at storeURL: URL, stateStore: WebCDLSyncStateStore) throws {
        let container = try makeService(storeURL: storeURL, stateStore: stateStore).attemptOpen()
        container.mainContext.insert(CDLCaseLog(
            direction: "Incoming", status: "Received", provider: "Fictional Provider", patientId: "RECOVERY F 0001",
            caseType: "Crown", attachments: ["case-photo.jpg"], handoffProofAttachments: ["handoff-proof.jpg"]
        ))
        container.mainContext.insert(LabWorkLog(
            doctorName: "Fictional Provider", patientDisplayKey: "RECOVERY F 0001", taskTypeKeys: [],
            cardPhotoRelativePath: "lab-card.jpg"
        ))
        try container.mainContext.save()
    }

    private func makePhotoStorage(in directory: URL, defaults: UserDefaults) -> ImageStorageService {
        ImageStorageService(
            defaults: defaults,
            documentsDirectory: directory.appendingPathComponent("Documents", isDirectory: true),
            cachesDirectory: directory.appendingPathComponent("Caches", isDirectory: true)
        )
    }

    private func writeRetainedNote(
        in directory: URL, protectedPhotos: [String]?, createdAt: TimeInterval = 0
    ) throws {
        let older = quarantineRoot(in: directory).appendingPathComponent("older-set", isDirectory: true)
        try FileManager.default.createDirectory(at: older, withIntermediateDirectories: true)
        var note: [String: Any] = ["supportCode": "STORE-00000001", "createdAt": createdAt, "status": "abandoned"]
        if let protectedPhotos { note["protectedPhotoFilenames"] = protectedPhotos }
        try JSONSerialization.data(withJSONObject: note).write(to: older.appendingPathComponent("quarantine.json"))
    }

    @MainActor
    private func makeService(
        storeURL: URL,
        stateStore: WebCDLSyncStateStore,
        now: @escaping () -> Date = Date.init,
        managedPhotoInventory: @escaping () throws -> ManagedPhotoInventory = { ManagedPhotoInventory() },
        openContainer: (@MainActor (Schema, ModelConfiguration) throws -> ModelContainer)? = nil
    ) -> StoreRecoveryService {
        StoreRecoveryService(
            storeURL: storeURL,
            now: now,
            syncStateStore: stateStore,
            managedPhotoInventory: managedPhotoInventory,
            isProtectedDataAvailable: { true },
            availableCapacity: { _ in 64 * 1024 * 1024 },
            openContainer: openContainer
        )
    }

    @MainActor
    private func failOpen(_ service: StoreRecoveryService) throws -> Data {
        let data = Data(repeating: 0x5a, count: 4096)
        try data.write(to: service.storeURL)
        XCTAssertThrowsError(try service.attemptOpen())
        return data
    }

    private func makeDirectory() throws -> URL {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: quarantineRoot(in: directory), withIntermediateDirectories: true)
        return directory
    }

    private func makeStateStore() throws -> (UserDefaults, WebCDLSyncStateStore) {
        let suite = "StoreRecoveryTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        addTeardownBlock { () throws -> Void in
            UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
        }
        return (defaults, WebCDLSyncStateStore(defaults: defaults, key: suite))
    }

    private func quarantineRoot(in directory: URL) -> URL {
        directory.appendingPathComponent("StoreQuarantine", isDirectory: true)
    }

    private func quarantines(in directory: URL) throws -> [URL] {
        try FileManager.default.contentsOfDirectory(at: quarantineRoot(in: directory), includingPropertiesForKeys: nil)
            .sorted { $0.lastPathComponent > $1.lastPathComponent }
    }

    private func readNote(in directory: URL) throws -> [String: Any] {
        let data = try Data(contentsOf: directory.appendingPathComponent("quarantine.json"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }
}
