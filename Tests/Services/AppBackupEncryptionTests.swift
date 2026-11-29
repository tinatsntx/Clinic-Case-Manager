import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class AppBackupEncryptionTests: XCTestCase {
    func testProductionExportRecordsFullWorkFactor() throws {
        let context = try makeContext()
        let auditDirectory = try makeDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: auditDirectory) }
        let package = try AppBackupService.exportBackup(
            in: context, passphrase: BackupTestFixture.passphrase, auditDirectory: auditDirectory
        )
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let bytes = try Data(contentsOf: package.appendingPathComponent(BackupEncryption.headerFilename))
        let header = try JSONDecoder().decode(BackupEncryption.Header.self, from: bytes)
        XCTAssertEqual(header.version, 7)
        XCTAssertEqual(header.kdf, "PBKDF2-HMAC-SHA256")
        XCTAssertEqual(header.iterations, 600_000)
        XCTAssertEqual(header.salt.count, 16)
        XCTAssertEqual(package.pathExtension, "ccmbackup7")

        let clock = ContinuousClock()
        let started = clock.now
        _ = try BackupEncryption.forRestore(
            headerData: bytes, passphrase: BackupTestFixture.passphrase, workFactor: .production
        )
        let derivation = XCTAttachment(string: "Production PBKDF2 duration: \(clock.now - started)")
        derivation.lifetime = .keepAlways
        add(derivation)
    }

    func testDecomposedAndPrecomposedPassphrasesDeriveTheSameKey() throws {
        let precomposed = "Cl\u{00ED}nica-Ros\u{00E9}-fictional"
        let decomposed = "Cli\u{0301}nica-Rose\u{0301}-fictional"
        XCTAssertNotEqual(Array(precomposed.utf8), Array(decomposed.utf8))
        let exporter = try BackupEncryption.forExport(passphrase: precomposed, workFactor: BackupTestFixture.workFactor)
        let sealed = try exporter.seal(Data("synthetic".utf8), entry: BackupEncryption.metadataEntry, path: "metadata.json")
        let restorer = try BackupEncryption.forRestore(
            headerData: exporter.headerData, passphrase: decomposed, workFactor: BackupTestFixture.workFactor
        )
        XCTAssertEqual(
            try restorer.open(sealed, entry: BackupEncryption.metadataEntry, path: "metadata.json"),
            Data("synthetic".utf8)
        )
    }

    func testEncryptedRoundTripAndRejectionBeforeAnyRestoreWrites() throws {
        let auditDirectory = try makeDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: auditDirectory) }
        let source = try makeContext()
        let marker = "FICTIONAL-PRIVATE-MARKER-\(UUID().uuidString)"
        let filenames = ["a-\(marker).jpg", "b-\(marker).jpg"]
        let images = [Data("first \(marker)".utf8), Data("second \(marker)".utf8)]
        let storage = ImageStorageService.shared
        defer { filenames.forEach { storage.delete(filename: $0) } }
        for (name, image) in zip(filenames, images) {
            XCTAssertTrue(storage.write(data: image, filename: name))
        }
        let backedUp = makeCase("BACKED-UP")
        backedUp.attachments = filenames
        backedUp.notes = marker
        source.insert(backedUp)
        try source.save()
        let package = try BackupTestFixture.export(in: source, auditDirectory: auditDirectory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }

        let metadata = BackupEncryption.metadataEntry
        let first = BackupEncryption.attachmentEntry(0)
        let second = BackupEncryption.attachmentEntry(1)
        let entries = try FileManager.default.contentsOfDirectory(atPath: package.path)
        XCTAssertEqual(Set(entries), [BackupEncryption.headerFilename, metadata, first, second])
        for entry in entries {
            let bytes = try Data(contentsOf: package.appendingPathComponent(entry))
            for secret in [marker, BackupTestFixture.passphrase] {
                let raw = Data(secret.utf8)
                XCTAssertNil(bytes.range(of: raw))
                XCTAssertNil(bytes.range(of: Data(raw.base64EncodedString().utf8)))
                XCTAssertFalse(entry.contains(secret))
            }
        }

        let destination = try makeContext()
        let original = makeCase("EXISTING")
        original.attachments = ["existing.jpg"]
        destination.insert(original)
        try destination.save()
        let oldFiles = ["existing.jpg": Data("existing synthetic photo".utf8)]
        var files = oldFiles
        var writes = 0
        var saves = 0
        var baselineInvalidations = 0
        let operations = AppBackupRestoreOperations(
            writeImage: { writes += 1; files[$1] = $0; return true },
            deleteImage: { files.removeValue(forKey: $0) },
            save: { saves += 1; try $0.save() },
            invalidateDeviceRecordBaselines: { _ in baselineInvalidations += 1 }
        )

        func reject(passphrase: String = BackupTestFixture.passphrase) throws {
            XCTAssertThrowsError(try BackupTestFixture.restore(
                from: package, in: destination, passphrase: passphrase, operations: operations,
                restoreLabSettings: false, auditDirectory: auditDirectory
            )) { error in
                guard case AppBackupError.encryptedBackupUnreadable = error else {
                    return XCTFail("Expected encryptedBackupUnreadable, got \(error)")
                }
            }
            XCTAssertEqual(try destination.fetch(FetchDescriptor<CDLCaseLog>()).map(\.docCaseId), ["EXISTING"])
            XCTAssertFalse(destination.hasChanges)
            XCTAssertEqual(files, oldFiles)
            XCTAssertEqual(writes, 0)
            XCTAssertEqual(saves, 0)
            XCTAssertEqual(baselineInvalidations, 0)
        }

        try reject(passphrase: "Fictional wrong passphrase")
        for entry in [metadata, first] {
            let url = package.appendingPathComponent(entry)
            let authentic = try Data(contentsOf: url)
            var tampered = authentic
            tampered[12] ^= 1 // First ciphertext byte after the nonce.
            try tampered.write(to: url, options: .atomic)
            try reject()
            try authentic.write(to: url, options: .atomic)
        }

        let firstURL = package.appendingPathComponent(first)
        let secondURL = package.appendingPathComponent(second)
        let firstSealed = try Data(contentsOf: firstURL)
        let secondSealed = try Data(contentsOf: secondURL)
        XCTAssertNotEqual(firstSealed.prefix(12), secondSealed.prefix(12))
        try secondSealed.write(to: firstURL, options: .atomic)
        try firstSealed.write(to: secondURL, options: .atomic)
        try reject()
        try firstSealed.write(to: firstURL, options: .atomic)
        try secondSealed.write(to: secondURL, options: .atomic)

        let renamed = package.appendingPathComponent("renamed.sealed")
        try FileManager.default.moveItem(at: firstURL, to: renamed)
        try reject()
        try FileManager.default.moveItem(at: renamed, to: firstURL)

        let extraSealed = package.appendingPathComponent("extra.sealed")
        try firstSealed.write(to: extraSealed, options: .atomic)
        try reject()
        try FileManager.default.removeItem(at: extraSealed)

        // Finder, Files providers and network shares add metadata files; they must not block a restore.
        for name in [".DS_Store", "._\(first)", "desktop.ini"] {
            try Data("synthetic os metadata".utf8).write(to: package.appendingPathComponent(name))
        }

        let summary = try BackupTestFixture.restore(
            from: package, in: destination, operations: operations, restoreLabSettings: false, auditDirectory: auditDirectory
        )
        XCTAssertEqual(summary.images, 2)
        XCTAssertEqual(writes, 2)
        XCTAssertEqual(saves, 1)
        let restored = try XCTUnwrap(destination.fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(restored.docCaseId, "BACKED-UP")
        XCTAssertEqual(restored.notes, marker)
        XCTAssertEqual(restored.attachments?.compactMap { files[$0] }, images)
        XCTAssertNil(files["existing.jpg"])
    }

    @MainActor
    func testLegacyFieldsAreBlankInExportAndScrubbedOnceWithoutChangingProjection() throws {
        let directory = try makeDirectory()
        defer { AppBackupService.cleanupPreparedBackup(at: directory) }
        let context = try makeContext()
        let patient = Patient(firstName: "F", lastName: "Fictional", last4: "1234")
        let sentinel = Date(timeIntervalSince1970: 0)
        func putLegacyFieldsBack() {
            patient.phone = "555-0101"
            patient.email = "fictional@example.test"
            patient.insurance = "Fictional cover"
            patient.dateOfBirth = Date(timeIntervalSince1970: 1_000_000_000)
        }
        putLegacyFieldsBack()
        context.insert(patient)
        try context.save()
        let formatter = ISO8601DateFormatter()
        let fingerprint = try XCTUnwrap(WebCDLDeviceRecordPushService.projection(of: patient, formatter: formatter)
            .projectionFingerprint())
        let updatedAt = patient.updatedAt

        let package = try BackupTestFixture.export(in: context, auditDirectory: directory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadata = try BackupTestFixture.metadata(in: package)
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: metadata) as? [String: Any])
        let patients = try XCTUnwrap(payload["patients"] as? [[String: Any]])
        let record = try XCTUnwrap(patients.first)
        XCTAssertNil(record["phone"])
        XCTAssertNil(record["email"])
        XCTAssertNil(record["insurance"])
        XCTAssertEqual(record["dateOfBirth"] as? String, formatter.string(from: sentinel))
        XCTAssertNotNil(patient.phone)

        let suite = "FictionalPatientScrub-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set(true, forKey: "Seed.didScrubPatientsPII.v1")
        // The field scrub also runs when ordinary startup maintenance is throttled.
        defaults.set(Date.now, forKey: FirstRunSetupGate.startupMaintenanceKey)
        RootView.runStartupMaintenanceIfDue(in: context, defaults: defaults)
        XCTAssertTrue(defaults.bool(forKey: "Seed.didScrubPatientsPII.v2"))
        XCTAssertNil(patient.phone)
        XCTAssertNil(patient.email)
        XCTAssertNil(patient.insurance)
        XCTAssertEqual(patient.dateOfBirth, sentinel)
        XCTAssertEqual(patient.updatedAt, updatedAt)
        XCTAssertEqual(WebCDLDeviceRecordPushService.projection(of: patient, formatter: formatter)
            .projectionFingerprint(), fingerprint)

        putLegacyFieldsBack()
        try context.save()
        Seed.scrubLegacyPatientFieldsIfNeeded(in: context, defaults: defaults)
        XCTAssertEqual(patient.phone, "555-0101")
        XCTAssertEqual(patient.email, "fictional@example.test")
        XCTAssertEqual(patient.insurance, "Fictional cover")
        XCTAssertNotEqual(patient.dateOfBirth, sentinel)
    }

    private func makeContext() throws -> ModelContext {
        let container = try ModelContainer(for: Patient.self, CaseRecord.self, TaskItem.self,
            CaseNote.self, Appointment.self, CDLCaseLog.self, LabWorkLog.self, DoctorContact.self,
            DoctorDailyReportLog.self, OperationalAsset.self, DeviceRecordLocalDeletion.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        return ModelContext(container)
    }

    private func makeCase(_ number: String) -> CDLCaseLog {
        CDLCaseLog(date: .now, direction: "Outgoing", status: "at-CDL", provider: "Fictional Doctor",
                   patientId: "FICTIONAL, F9999", caseType: "Crown", priority: "routine", docCaseId: number)
    }

    private func makeDirectory() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: false)
        return url
    }
}
