import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class StoreRecoveryServiceTests: XCTestCase {
    private enum InjectedFailure: Error { case save }

    @MainActor
    func testExplicitURLMatchesSwiftDataDefaultForAppSchema() {
        let implicit = ModelConfiguration(schema: StoreRecoveryService.schema)
        XCTAssertEqual(StoreRecoveryService.defaultStoreURL, implicit.url)
    }

    @MainActor
    func testCorruptStoreAndCompanionsAreQuarantinedAndFreshStoreOpens() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        defer { defaults.removePersistentDomain(forName: stateStore.clinicScope) }
        let service = StoreRecoveryService(storeURL: directory.appendingPathComponent("default.store"), syncStateStore: stateStore)
        let corrupt = try failOpen(service)
        let names = ["default.store-wal", "default.store-shm", "default.store-journal", "default.store-extra"]
        for name in names {
            try Data(name.utf8).write(to: directory.appendingPathComponent(name))
        }
        let support = directory.appendingPathComponent(".default.store_SUPPORT", isDirectory: true)
        try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        try Data("external attachment".utf8).write(to: support.appendingPathComponent("attachment"))
        let unrelated = ["photo.jpg", "cdl_case_audit_log.json", "lab_work_audit_log.json", "another.store"]
        for name in unrelated {
            try Data(name.utf8).write(to: directory.appendingPathComponent(name))
        }

        try service.quarantineAndOpenFresh()
        try service.quarantineAndOpenFresh()
        let sets = try quarantines(in: directory)
        XCTAssertEqual(sets.count, 1)
        let quarantine = try XCTUnwrap(sets.first)
        XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent("default.store")), corrupt)
        for name in names {
            XCTAssertEqual(try Data(contentsOf: quarantine.appendingPathComponent(name)), Data(name.utf8))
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
        XCTAssertEqual(Set(note.keys), ["supportCode", "createdAt", "status"])
        XCTAssertEqual(note["status"] as? String, "awaitingRestore")

        XCTAssertThrowsError(try service.attemptOpen())
        let reopened = StoreRecoveryService(storeURL: service.storeURL, syncStateStore: stateStore)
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
    func testRotationKeepsNewestThreeQuarantines() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        defer { defaults.removePersistentDomain(forName: stateStore.clinicScope) }
        var codes: [String] = []
        for index in 1...5 {
            let cycleDirectory = directory.appendingPathComponent("store-\(index)", isDirectory: true)
            try FileManager.default.createDirectory(at: cycleDirectory, withIntermediateDirectories: true)
            let service = StoreRecoveryService(
                storeURL: cycleDirectory.appendingPathComponent("default.store"),
                now: { Date(timeIntervalSince1970: 1_790_000_000 + Double(index)) },
                syncStateStore: stateStore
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
            XCTAssertEqual(sets.count, min(3, index))
            for set in sets {
                try FileManager.default.moveItem(
                    at: set, to: quarantineRoot(in: directory).appendingPathComponent(set.lastPathComponent)
                )
            }
        }
        let kept = try quarantines(in: directory)
        XCTAssertEqual(try kept.map { try XCTUnwrap(readNote(in: $0)["supportCode"] as? String) }, Array(codes.suffix(3).reversed()))
        XCTAssertTrue(kept.allSatisfy { FileManager.default.fileExists(atPath: $0.appendingPathComponent("default.store").path) })
    }

    @MainActor
    func testInterruptedQuarantineResumesBeforeOpeningReplacement() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        defer { defaults.removePersistentDomain(forName: stateStore.clinicScope) }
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

        let service = StoreRecoveryService(storeURL: directory.appendingPathComponent("default.store"), syncStateStore: stateStore)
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
    func testRepeatedReplacementOpenFailurePreservesOriginalQuarantine() throws {
        let directory = try makeDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let (defaults, stateStore) = try makeStateStore()
        defer { defaults.removePersistentDomain(forName: stateStore.clinicScope) }
        let pending = quarantineRoot(in: directory).appendingPathComponent("2026-11-28T12:00:00.000Z-fixture", isDirectory: true)
        try FileManager.default.createDirectory(at: pending, withIntermediateDirectories: true)
        let code = "STORE-00000001"
        let note: [String: Any] = ["supportCode": code, "createdAt": 0, "status": "awaitingRestore"]
        try JSONSerialization.data(withJSONObject: note).write(to: pending.appendingPathComponent("quarantine.json"))
        let originalStore = Data("original store copy".utf8)
        let preservedStore = pending.appendingPathComponent("default.store")
        try originalStore.write(to: preservedStore)

        let service = StoreRecoveryService(storeURL: directory.appendingPathComponent("default.store"), syncStateStore: stateStore)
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
            let (defaults, stateStore) = try makeStateStore()
            defer { defaults.removePersistentDomain(forName: stateStore.clinicScope) }
            let service = StoreRecoveryService(
                storeURL: location.appendingPathComponent("default.store"), syncStateStore: stateStore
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
                let restarted = StoreRecoveryService(storeURL: service.storeURL, syncStateStore: stateStore)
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
        defer { defaults.removePersistentDomain(forName: current.clinicScope) }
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

        let service = StoreRecoveryService(storeURL: directory.appendingPathComponent("default.store"), syncStateStore: current)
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
