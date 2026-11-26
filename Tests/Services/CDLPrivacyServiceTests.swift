import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLPrivacyServiceTests: XCTestCase {
    private let longNote = "  I called the dental laboratory to confirm the ship date.\r\n\r\n"
        + "Ship date is still pending, and enclosures will go out with the fictional model.\r\n"
        + String(repeating: "Inspect the fictional model and review the charting notes. ", count: 24)
        + "\r\n\t "
    private let multilineNote = "  Start\n\n1\n2\n3\n4\n5\n6\n7\n8\n9\nEnd  \n"

    private let formLikeNote = "  I called the dental laboratory.\r\nShip date: Friday\r\nEnclosures: upper model\r\n\t"
    private let dumpNotes = [
        "  DENTAL LABORATORY PRESCRIPTION FORM\r\nPatient's Name (Last, First): EXAMPLE, A2468",
        """
        U.S. Department of Veterans Affairs
        CENTRAL DENTAL LABORATORY
        Doctor Avery Example
        Patient ******2468
        Patient's Name (Last, First) SYNTHETIC, RAY
        Dental Eligibility IV
        """,
        """
        RX Workticket
        Patient's Name (Last, SYNTHETIC, JOHN 2468 First)
        Doctor: Dr Example
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN001234-1
        """
    ]

    func testMigrateLegacyNoteNeverClearsNoteText() {
        for note in dumpNotes + [formLikeNote] {
            let row = makeCase(notes: note)
            XCTAssertEqual(CDLPrivacyService.migrateLegacyNote(on: row), .unchanged)
            XCTAssertEqual(row.notes.map { Array($0.utf8) }, Array(note.utf8))
            XCTAssertNil(row.doctorNumber)
        }
    }

    @MainActor
    func testMigrationOnMaintainedStoreMovesDoctorNumberAndKeepsEveryNote() throws {
        let suiteName = "CDLPrivacyServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        defaults.set(Date.now, forKey: "RootViewStartupMaintenanceLastRunAt")
        let container = try makeContainer()
        let context = ModelContext(container)
        let notes = [longNote, multilineNote, formLikeNote, "Doctor number: awaiting callback"] + dumpNotes
        let preserved = notes.map { makeCase(notes: $0) }
        let relocated = makeCase(notes: longNote + "\nDoctor number: DOC00987")
        for row in preserved + [relocated] { context.insert(row) }
        try context.save()

        XCTAssertTrue(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: defaults))
        XCTAssertTrue(defaults.bool(forKey: CDLPrivacyService.noteMigrationDoneKey))
        let savedRows = try ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>())
        for (row, note) in zip(preserved, notes) {
            let saved = try XCTUnwrap(savedRows.first { $0.id == row.id })
            XCTAssertEqual(saved.notes.map { Array($0.utf8) }, Array(note.utf8))
            XCTAssertNil(saved.doctorNumber)
        }
        let saved = try XCTUnwrap(savedRows.first { $0.id == relocated.id })
        XCTAssertEqual(saved.notes.map { Array($0.utf8) }, Array(longNote.utf8))
        XCTAssertEqual(saved.doctorNumber, "DOC00987")
        XCTAssertEqual(saved.updatedAt, relocated.updatedAt)
    }

    @MainActor
    func testMigrationRunsOnceAndIgnoresLaterMachineShapedLines() throws {
        let suiteName = "CDLPrivacyServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let container = try makeContainer()
        XCTAssertTrue(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: defaults))
        let newNote = "Doctor number: DOC777"
        let context = ModelContext(container)
        context.insert(makeCase(notes: newNote))
        try context.save()

        XCTAssertTrue(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: defaults))
        let saved = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(saved.notes, newNote)
        XCTAssertNil(saved.doctorNumber)
    }

    func testMigrationSkipsRowsThatAlreadyHaveDoctorNumber() {
        let note = "  History \r\nDoctor number: DOC00123"
        let row = makeCase(notes: note)
        row.doctorNumber = "DOC00987"
        XCTAssertEqual(CDLPrivacyService.migrateLegacyNote(on: row), .unchanged)
        XCTAssertEqual(row.notes.map { Array($0.utf8) }, Array(note.utf8))
        XCTAssertEqual(row.doctorNumber, "DOC00987")
    }

    @MainActor
    func testMigrationClosesGateAfterThreeFailedSavesAndPreservesLaterEdits() throws {
        enum Failure: Error { case save }
        let suiteName = "CDLPrivacyServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let container = try makeContainer()
        let context = ModelContext(container)
        let dump = dumpNotes[0]
        let legacyNote = dump + "\nDoctor number: DOC00987"
        let row = makeCase(notes: legacyNote)
        context.insert(row)
        try context.save()
        var attemptContexts: [ModelContext] = []

        XCTAssertFalse(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: defaults) { attemptContext in
            attemptContexts.append(attemptContext)
            throw Failure.save
        })
        XCTAssertEqual(attemptContexts.count, 3)
        XCTAssertEqual(Set(attemptContexts.map { ObjectIdentifier($0) }).count, 3)
        XCTAssertTrue(defaults.bool(forKey: CDLPrivacyService.noteMigrationDoneKey))

        let afterFailure = ModelContext(container)
        let original = try XCTUnwrap(afterFailure.fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(original.notes.map { Array($0.utf8) }, Array(legacyNote.utf8))
        XCTAssertNil(original.doctorNumber)

        let newNote = "Doctor number: DOC777"
        original.notes = newNote
        try afterFailure.save()

        let relaunchDefaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        XCTAssertTrue(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: relaunchDefaults) { _ in
            XCTFail("A later bootstrap must skip the migration.")
            throw Failure.save
        })
        let preserved = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(preserved.notes.map { Array($0.utf8) }, Array(newNote.utf8))
        XCTAssertNil(preserved.doctorNumber)
    }

    @MainActor
    func testMigrationSucceedsOnSecondSaveWithinOneBootstrap() throws {
        enum Failure: Error { case save }
        let suiteName = "CDLPrivacyServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase(notes: formLikeNote + "\nDoctor number: DOC00987")
        context.insert(row)
        try context.save()

        var saveAttempts = 0
        XCTAssertTrue(CDLPrivacyService.migrateCaseNotesIfNeeded(in: container, defaults: defaults) { attemptContext in
            saveAttempts += 1
            if saveAttempts == 1 { throw Failure.save }
            try attemptContext.save()
        })
        XCTAssertEqual(saveAttempts, 2)
        XCTAssertTrue(defaults.bool(forKey: CDLPrivacyService.noteMigrationDoneKey))
        let migrated = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(migrated.notes.map { Array($0.utf8) }, Array(formLikeNote.utf8))
        XCTAssertEqual(migrated.doctorNumber, "DOC00987")
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(for: CDLCaseLog.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
    }

    private func makeCase(notes: String) -> CDLCaseLog {
        CDLCaseLog(direction: "Outgoing", status: "intake", provider: "Synthetic Doctor",
                   patientId: "SAMPLE, A2468", caseType: "Crown", notes: notes)
    }
}
