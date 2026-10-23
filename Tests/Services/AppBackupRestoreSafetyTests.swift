import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class AppBackupRestoreSafetyTests: XCTestCase {
    private enum Failure: Error { case save }

    func testMissingPhotoPreservesExistingRecordsAndPhotos() throws {
        try checkFailure(mode: "missing")
    }

    func testPartialPhotoWritePreservesExistingRecordsAndPhotos() throws {
        try checkFailure(mode: "write")
    }

    func testSaveFailureRollsBackRecordsAndPreservesOriginalPhotos() throws {
        try checkFailure(mode: "save")
    }

    func testSuccessfulRestoreRemapsAllPhotoReferencesBeforeDeletingOriginal() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "OLD", photo: "shared.jpg"))
        try context.save()
        let package = try makePackage(includeImage: true)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        var files = ["shared.jpg": Data("original".utf8)]
        var saved = false
        let operations = AppBackupRestoreOperations(
            writeImage: { files[$1] = $0; return true },
            deleteImage: { name in
                XCTAssertTrue(saved, "Original deleted before the store committed")
                files.removeValue(forKey: name)
            },
            save: { context in
                XCTAssertEqual(files["shared.jpg"], Data("original".utf8))
                try context.save()
                saved = true
            }
        )
        let summary = try AppBackupService.restoreBackup(from: package, in: context, operations: operations, restoreLabSettings: false)
        let row = try XCTUnwrap(context.fetch(FetchDescriptor<CDLCaseLog>()).first)
        let filename = try XCTUnwrap(row.attachments?.first)
        XCTAssertEqual(row.docCaseId, "NEW")
        XCTAssertNotEqual(filename, "shared.jpg")
        XCTAssertEqual(row.handoffProofAttachments, [filename])
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).map(\.filename), [filename])
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).first?.photoKind, .received)
        XCTAssertEqual(try context.fetch(FetchDescriptor<LabWorkLog>()).first?.cardPhotoRelativePath, filename)
        XCTAssertEqual(files, [filename: Data("replacement".utf8)])
        XCTAssertEqual(summary.images, 1)
    }

    func testUnsavedEditsArePreservedWhenRestoreIsRejected() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "UNSAVED", photo: nil))
        let package = try makePackage(includeImage: true)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        XCTAssertThrowsError(try AppBackupService.restoreBackup(from: package, in: context, restoreLabSettings: false)) { error in
            guard case AppBackupError.unsavedChanges = error else {
                return XCTFail("Expected unsavedChanges, got \(error)")
            }
        }
        XCTAssertTrue(context.hasChanges)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.docCaseId, "UNSAVED")
    }

    func testRestoreReplacesRecordWithTheSamePersistentIdentity() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let original = makeCase(number: "BACKED-UP", photo: nil)
        let id = original.id
        context.insert(original)
        try context.save()
        let package = try AppBackupService.exportBackup(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        original.docCaseId = "EDITED-AFTER-BACKUP"
        try context.save()

        _ = try AppBackupService.restoreBackup(from: package, in: context, restoreLabSettings: false)

        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.id, id)
        XCTAssertEqual(rows.first?.docCaseId, "BACKED-UP")
    }

    func testExportRejectsMissingReferencedPhoto() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "OLD", photo: "missing-\(UUID().uuidString).jpg"))
        try context.save()
        XCTAssertThrowsError(try AppBackupService.exportBackup(in: context)) { error in
            guard case AppBackupError.exportImageUnavailable = error else {
                return XCTFail("Expected exportImageUnavailable, got \(error)")
            }
        }
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.docCaseId, "OLD")
    }

    func testExportRejectsEmptyReferencedPhoto() throws {
        let filename = "empty-backup-test-\(UUID().uuidString).jpg"
        let storage = ImageStorageService.shared
        let previousLocation = storage.storageLocation
        storage.storageLocation = .documents
        defer {
            storage.delete(filename: filename)
            storage.storageLocation = previousLocation
        }
        XCTAssertTrue(storage.write(data: Data(), filename: filename))
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "EMPTY", photo: filename))
        try context.save()
        XCTAssertThrowsError(try AppBackupService.exportBackup(in: context)) { error in
            guard case AppBackupError.exportImageUnavailable = error else {
                return XCTFail("Expected exportImageUnavailable, got \(error)")
            }
        }
    }

    private func checkFailure(mode: String) throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "OLD", photo: "shared.jpg"))
        try context.save()
        let package = try makePackage(includeImage: mode != "missing")
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        var files = ["shared.jpg": Data("original".utf8)]
        let operations = AppBackupRestoreOperations(
            writeImage: { files[$1] = $0; return mode != "write" },
            deleteImage: { files.removeValue(forKey: $0) },
            save: { _ in throw Failure.save }
        )
        XCTAssertThrowsError(try AppBackupService.restoreBackup(from: package, in: context, operations: operations, restoreLabSettings: false)) { error in
            switch (mode, error) {
            case ("missing", AppBackupError.imageUnavailable),
                 ("write", AppBackupError.imageWriteFailed),
                 ("save", Failure.save): break
            default: XCTFail("Unexpected error for \(mode): \(error)")
            }
        }
        XCTAssertEqual(files, ["shared.jpg": Data("original".utf8)])
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.docCaseId, "OLD")
        XCTAssertEqual(rows.first?.attachments, ["shared.jpg"])
        XCTAssertEqual(rows.first.map { CDLCasePhotoRecordService.records(for: $0).map(\.filename) }, ["shared.jpg"])
        XCTAssertFalse(context.hasChanges)
    }

    func testOversizedMetadataAndLegacyKeepExistingRecordsBeforeAnyWrite() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "ORIGINAL", photo: nil))
        try context.save()
        let package = try makePackage(includeImage: true)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadata = AppBackupService.metadataURL(in: package)
        let handle = try FileHandle(forWritingTo: metadata)
        try handle.truncate(atOffset: UInt64(BackupInputSafety.metadataBytes + 1))
        try handle.close()
        let legacy = package.appendingPathComponent("legacy.json")
        try FileManager.default.copyItem(at: metadata, to: legacy)
        let operations = AppBackupRestoreOperations(
            writeImage: { _, _ in XCTFail("Read limit must precede photo writes"); return false },
            deleteImage: { _ in XCTFail("Read limit must preserve originals") },
            save: { _ in XCTFail("Read limit must precede record changes") }
        )
        for source in [package, metadata, legacy] {
            XCTAssertThrowsError(try AppBackupService.restoreBackup(from: source, in: context, operations: operations)) {
                XCTAssertEqual($0 as? BackupInputError, .fileTooLarge(BackupInputSafety.metadataBytes))
            }
            XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.docCaseId, "ORIGINAL")
            XCTAssertFalse(context.hasChanges)
            XCTAssertTrue(FileManager.default.fileExists(atPath: source.path))
        }
    }

    func testOversizedLaterPhotoCleansStagedFilesAndKeepsOriginals() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "ORIGINAL", photo: "original.jpg"))
        try context.save()
        let package = try makePackage(includeImage: true)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadata = AppBackupService.metadataURL(in: package)
        var object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: metadata)) as? [String: Any])
        object["imageFilenames"] = ["aaa.jpg", "zzz.jpg"]
        try JSONSerialization.data(withJSONObject: object).write(to: metadata)
        try Data("first".utf8).write(to: package.appendingPathComponent("images/aaa.jpg"))
        let largePhoto = package.appendingPathComponent("images/zzz.jpg")
        try Data().write(to: largePhoto)
        let handle = try FileHandle(forWritingTo: largePhoto)
        try handle.truncate(atOffset: UInt64(BackupInputSafety.photoBytes + 1))
        try handle.close()
        var files = ["original.jpg": Data("original".utf8)]
        var writes = 0
        let operations = AppBackupRestoreOperations(
            writeImage: { files[$1] = $0; writes += 1; return true },
            deleteImage: { files.removeValue(forKey: $0) },
            save: { _ in XCTFail("Oversized photo must precede record mutation") }
        )
        XCTAssertThrowsError(try AppBackupService.restoreBackup(from: package, in: context, operations: operations)) {
            XCTAssertEqual($0 as? BackupInputError, .fileTooLarge(BackupInputSafety.photoBytes))
        }
        XCTAssertGreaterThan(writes, 0)
        XCTAssertEqual(files, ["original.jpg": Data("original".utf8)])
        XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.docCaseId, "ORIGINAL")
        XCTAssertFalse(context.hasChanges)
    }

    func testPackageSchemasAndLegacyMetadataNameRemainSupported() throws {
        for schema in 1...5 {
            let package = try makePackage(includeImage: true)
            defer { AppBackupService.cleanupPreparedBackup(at: package) }
            let metadata = AppBackupService.metadataURL(in: package)
            var object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: metadata)) as? [String: Any])
            object["schemaVersion"] = schema
            if schema == 1 {
                object["images"] = [["filename": "shared.jpg", "data": Data("replacement".utf8).base64EncodedString()]]
            }
            try JSONSerialization.data(withJSONObject: object).write(to: metadata)
            let context = ModelContext(try makeContainer())
            let operations = AppBackupRestoreOperations(writeImage: { _, _ in true }, deleteImage: { _ in }, save: { try $0.save() })
            let summary = try AppBackupService.restoreBackup(from: metadata, in: context, operations: operations, restoreLabSettings: false)
            XCTAssertEqual(summary.cdlCases, 1)
            XCTAssertEqual(summary.images, 1)
            XCTAssertEqual(try context.fetch(FetchDescriptor<CDLCaseLog>()).first?.docCaseId, "NEW")
        }
    }

    private func makePackage(includeImage: Bool) throws -> URL {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(number: "NEW", photo: nil))
        context.insert(LabWorkLog(doctorName: "Synthetic Doctor", patientDisplayKey: "SYNTHETIC, A9999", taskTypeKeys: [LabWorkTaskType.other.rawValue]))
        try context.save()
        let package = try AppBackupService.exportBackup(in: context)
        let metadataURL = AppBackupService.metadataURL(in: package)
        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: metadataURL)) as? [String: Any])
        var cases = try XCTUnwrap(payload["cdlCases"] as? [[String: Any]])
        cases[0]["attachments"] = ["shared.jpg"]
        cases[0]["handoffProofAttachments"] = ["shared.jpg"]
        // Include a record for the photo plus one whose file is not in the
        // backup; restore must rename the first and drop the second.
        let recordSource = makeCase(number: "RECORDS", photo: "shared.jpg")
        recordSource.attachments = ["shared.jpg", "not-backed-up.jpg"]
        CDLCasePhotoRecordService.appendRecord(
            filename: "not-backed-up.jpg",
            kind: .outgoing,
            recordedAt: Date(timeIntervalSince1970: 1_790_000_000),
            to: recordSource
        )
        cases[0]["photoRecords"] = recordSource.photoRecords ?? []
        payload["cdlCases"] = cases
        var labRows = try XCTUnwrap(payload["labWorkLogs"] as? [[String: Any]])
        labRows[0]["cardPhotoRelativePath"] = "shared.jpg"
        payload["labWorkLogs"] = labRows
        // Also exercise references omitted from an incomplete image manifest.
        payload["imageFilenames"] = []
        try JSONSerialization.data(withJSONObject: payload).write(to: metadataURL)
        if includeImage {
            try Data("replacement".utf8).write(to: package.appendingPathComponent("images/shared.jpg"))
        }
        return package
    }

    private func makeCase(number: String, photo: String?) -> CDLCaseLog {
        let row = CDLCaseLog(date: .now, direction: "Outgoing", status: "at-CDL",
                             provider: "Synthetic Doctor", patientId: "SYNTHETIC, A9999",
                             caseType: "Crown", priority: "routine", docCaseId: number,
                             attachments: photo.map { [$0] })
        if let photo {
            CDLCasePhotoRecordService.appendRecord(
                filename: photo,
                kind: .received,
                recordedAt: Date(timeIntervalSince1970: 1_790_000_000),
                to: row
            )
        }
        return row
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(for: Patient.self, CaseRecord.self, TaskItem.self,
                           CaseNote.self, Appointment.self, CDLCaseLog.self,
                           LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
                           OperationalAsset.self,
                           configurations: ModelConfiguration(isStoredInMemoryOnly: true))
    }
}
