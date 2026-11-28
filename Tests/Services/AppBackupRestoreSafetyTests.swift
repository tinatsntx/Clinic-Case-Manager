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

    @MainActor
    func testRestoreResetsCurrentContactProgressAndReclassifiesRestoredClinicDeletion() async throws {
        let suite = "AppBackupClinicRestore-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = WebCDLSyncStateStore(defaults: defaults, backendIdentifier: "https://example.test", accountIdentifier: "current")
        let other = WebCDLSyncStateStore(defaults: defaults, backendIdentifier: "https://example.test", accountIdentifier: "other")
        let progress = ClinicContactProgress(checkpoint: "old", didReadHistory: true)
        let settings = ClinicSettingsValues(turnaround: .init(defaultWorkdays: 11, caseTypeOverrides: [:]), labs: [], panColors: [:])
        try store.updateClinicState {
            $0.contacts = progress
            $0.settings = settings
        }
        try other.updateClinicState { $0.contacts = progress }
        store.setClinicCursor("unfinished-page")
        let generationBeforeRestore = store.clinicGeneration

        let container = try makeContainer()
        let context = container.mainContext
        let contact = DoctorContact(name: "Synthetic Archived Doctor", emailTo: "former@example.test")
        let id = contact.id
        context.insert(contact)
        try context.save()
        let auditDirectory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: auditDirectory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: auditDirectory) }
        let package = try AppBackupService.exportBackup(in: context, auditDirectory: auditDirectory)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        context.delete(contact)
        try context.save()

        var operations = AppBackupRestoreOperations.live
        operations.invalidateDeviceRecordBaselines = { try store.invalidateRestoredDeviceRecordBaselines(restoredIDs: $0) }
        try AppBackupService.restoreBackup(
            from: package, in: context, operations: operations, restoreLabSettings: false, auditDirectory: auditDirectory
        )

        XCTAssertNil(store.loadClinicState().contacts)
        XCTAssertNil(defaults.string(forKey: "\(store.clinicScope).cursor"))
        XCTAssertNotEqual(store.clinicGeneration, generationBeforeRestore)
        XCTAssertEqual(store.loadClinicState().settings, settings)
        XCTAssertEqual(other.loadClinicState().contacts, progress)
        XCTAssertNil(try context.fetch(FetchDescriptor<DoctorContact>()).first?.clinicAuthorityScope)

        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"),
            (200, #"{"doctorContacts":[],"tombstones":[],"hasMore":false,"nextCursor":"snapshot"}"#),
            (200, """
            {"doctorContacts":[],"tombstones":[{"stableId":"\(id.uuidString)","syncVersion":2,"deletedAt":"2026-01-01T00:00:00Z"}],"hasMore":false,"nextCursor":"history"}
            """),
            (200, #"{"doctorContacts":[],"tombstones":[],"hasMore":false,"nextCursor":"delta"}"#)
        ])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        await ClinicSettingsSyncService.refresh(client: client, store: store, in: context, at: .now)

        let restored = try XCTUnwrap(context.fetch(FetchDescriptor<DoctorContact>()).first)
        XCTAssertEqual(restored.id, id)
        XCTAssertTrue(restored.isPendingClinicRemoval)
        XCTAssertFalse(restored.dailyReportEnabled)
        XCTAssertEqual(store.loadClinicState().contacts?.checkpoint, "delta")
        XCTAssertEqual(store.loadClinicState().contacts?.didReadHistory, true)
        XCTAssertEqual(http.requests.dropFirst().map { $0.url?.query }, [nil, "since=0", "since=snapshot"])
    }

    func testBackupRoundTripsLongMultilineNotesAndDoctorNumberByteForByte() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let original = makeCase(number: "NOTES-TEST", photo: nil)
        let notes = "\r\nDoctor number: awaiting callback\r\nShip date: Friday\r\nEnclosures: upper model\r\n"
            + String(repeating: "  Inspect the fictional model. \t\r\n", count: 24)
        original.notes = notes
        original.doctorNumber = "DOC00987"
        context.insert(original)
        try context.save()

        let package = try AppBackupService.exportBackup(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        original.notes = "Edited after backup"
        original.doctorNumber = nil
        try context.save()

        _ = try AppBackupService.restoreBackup(from: package, in: context, restoreLabSettings: false)
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.notes.map { Array($0.utf8) }, Array(notes.utf8))
        XCTAssertEqual(rows.first?.doctorNumber, "DOC00987")
    }

    func testRestoreOfCompatibilityNotesRecoversDoctorNumberAndPreservesNoteText() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let original = makeCase(number: "OCR-TEST", photo: nil)
        let note = "\r\nDoctor number: awaiting callback\r\nCENTRAL DENTAL LABORATORY\r\n"
        original.notes = note
        original.doctorNumber = "DOC00987"
        context.insert(original)
        try context.save()
        let package = try AppBackupService.exportBackup(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }
        let metadataURL = AppBackupService.metadataURL(in: package)
        var payload = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: metadataURL)) as? [String: Any])
        var cases = try XCTUnwrap(payload["cdlCases"] as? [[String: Any]])
        cases[0].removeValue(forKey: "notesFormat")
        cases[0].removeValue(forKey: "notesText")
        cases[0].removeValue(forKey: "doctorNumber")
        payload["cdlCases"] = cases
        try JSONSerialization.data(withJSONObject: payload).write(to: metadataURL)

        _ = try AppBackupService.restoreBackup(from: package, in: context, restoreLabSettings: false)
        let restored = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(restored.notes.map { Array($0.utf8) }, Array(note.utf8))
        XCTAssertEqual(restored.doctorNumber, "DOC00987")
    }

    func testRestoreOfCurrentFormatKeepsUserDoctorNumberLineInNote() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let note = "Doctor number: DOC777\r\n\r\n  user-authored text \t"
        let original = makeCase(number: "NOTE-LINE-TEST", photo: nil)
        original.notes = note
        let docOnly = makeCase(number: "DOC-ONLY-TEST", photo: nil)
        docOnly.doctorNumber = "DOC00987"
        context.insert(original)
        context.insert(docOnly)
        try context.save()
        let package = try AppBackupService.exportBackup(in: context)
        defer { AppBackupService.cleanupPreparedBackup(at: package) }

        _ = try AppBackupService.restoreBackup(from: package, in: context, restoreLabSettings: false)
        let rows = try ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>())
        let restored = try XCTUnwrap(rows.first { $0.docCaseId == "NOTE-LINE-TEST" })
        XCTAssertEqual(restored.notes.map { Array($0.utf8) }, Array(note.utf8))
        XCTAssertNil(restored.doctorNumber)
        let restoredDocOnly = try XCTUnwrap(rows.first { $0.docCaseId == "DOC-ONLY-TEST" })
        XCTAssertNil(restoredDocOnly.notes)
        XCTAssertEqual(restoredDocOnly.doctorNumber, "DOC00987")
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
                           OperationalAsset.self, DeviceRecordLocalDeletion.self,
                           configurations: ModelConfiguration(isStoredInMemoryOnly: true))
    }
}
