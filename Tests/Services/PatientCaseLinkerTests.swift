import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class PatientCaseLinkerTests: XCTestCase {
    func testComponentsExtractsCaseTextWhenAvailable() throws {
        let row = makeCase(
            patientId: "WRONG, W9999",
            label: "WRONG W 9999",
            rxInstructionsRaw: """
            Patient's Name (Last, Joffrion, John)
            DOD ID: 1980
            """
        )

        let components = try XCTUnwrap(PatientCaseLinker.components(from: row))

        XCTAssertEqual(components.lastName, "JOFFRION")
        XCTAssertEqual(components.firstInitial, "J")
        XCTAssertEqual(components.last4, "1980")
    }

    func testComponentsExtractsCanonicalPatientID() throws {
        let row = makeCase(patientId: "Doe, J1234")

        let components = try XCTUnwrap(PatientCaseLinker.components(from: row))

        XCTAssertEqual(components.lastName, "DOE")
        XCTAssertEqual(components.firstInitial, "J")
        XCTAssertEqual(components.last4, "1234")
    }

    func testComponentsExtractsPanLabel() throws {
        let row = makeCase(patientId: "", label: "DOE J 1234")

        let components = try XCTUnwrap(PatientCaseLinker.components(from: row))

        XCTAssertEqual(components.lastName, "DOE")
        XCTAssertEqual(components.firstInitial, "J")
        XCTAssertEqual(components.last4, "1234")
    }

    func testComponentsRejectsPlaceholderLabel() {
        let row = makeCase(patientId: "", label: "LAST F 1234")

        XCTAssertNil(PatientCaseLinker.components(from: row))
    }

    func testBackfillCreatesOnePatientForDuplicateCaseIdentity() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        context.insert(makeCase(patientId: "DOE, J1234"))
        context.insert(makeCase(patientId: "DOE, J1234"))
        try context.save()

        let touched = PatientCaseLinker.backfillPatientsFromCases(in: context)
        let patients = try context.fetch(FetchDescriptor<Patient>())

        XCTAssertEqual(touched, 2)
        XCTAssertEqual(patients.count, 1)
        XCTAssertEqual(patients.first?.displayLabel, "DOE J 1234")
    }

    func testConflictingInitialDoesNotLinkOrChangeExistingPatient() throws {
        let context = ModelContext(try makeContainer())
        let savedAt = Date(timeIntervalSince1970: 1_700_000_000)
        let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011", updatedAt: savedAt)
        let row = makeCase(patientId: "SYNTHETIC, M9011")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, in: context))
        XCTAssertFalse(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertTrue(row.needsReview)
        XCTAssertEqual(row.patientId, "SYNTHETIC, M9011")
        XCTAssertEqual(patient.firstName, "SyntheticJane")
        XCTAssertEqual(patient.lastName, "SYNTHETIC")
        XCTAssertEqual(patient.last4, "9011")
        XCTAssertEqual(patient.updatedAt, savedAt)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    func testUnknownInitialCannotLinkEvenWithAFirstNameHint() throws {
        let context = ModelContext(try makeContainer())
        let patient = Patient(firstName: "X", lastName: "SYNTHETIC", last4: "9011")
        context.insert(patient)
        let row = makeCase(patientId: "SYNTHETIC 9011")
        context.insert(row)
        try context.save()

        XCTAssertFalse(try XCTUnwrap(PatientCaseLinker.components(from: row)).hasKnownInitial)
        XCTAssertFalse(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "X", in: context))
        XCTAssertEqual(patient.firstName, "X")
        XCTAssertTrue(row.needsReview)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    func testUnknownCaseTextInitialDoesNotCreatePatient() throws {
        let context = ModelContext(try makeContainer())
        let row = makeCase(rxInstructionsRaw: "Patient's Name (Last, SYNTHETIC)\nDOD ID: 9011")
        context.insert(row)
        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, in: context))
        XCTAssertTrue(row.needsReview)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 0)
    }

    func testConflictingFirstNameHintRequiresReviewWithoutChangingPatient() throws {
        let context = ModelContext(try makeContainer())
        let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011")
        let row = makeCase(patientId: "SYNTHETIC, S9011")
        context.insert(patient)
        context.insert(row)
        try context.save()
        let savedAt = patient.updatedAt

        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "DifferentInitial", in: context))
        XCTAssertFalse(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertEqual(patient.firstName, "SyntheticJane")
        XCTAssertEqual(patient.updatedAt, savedAt)
        XCTAssertTrue(row.needsReview)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    func testMatchingKnownInitialStillLinksAndPreservesFullName() throws {
        let context = ModelContext(try makeContainer())
        let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011")
        context.insert(patient)
        let row = makeCase(patientId: "SYNTHETIC, S9011")
        XCTAssertEqual(PatientCaseLinker.ensurePatientExists(for: row, in: context)?.id, patient.id)
        XCTAssertEqual(patient.firstName, "SyntheticJane")
        XCTAssertFalse(row.needsReview)
        XCTAssertTrue(PatientCaseLinker.matches(row, patient: patient))
    }

    func testDifferentFullFirstNameHintRequiresReviewWithoutChangingPatient() throws {
        let context = ModelContext(try makeContainer())
        let savedAt = Date(timeIntervalSince1970: 1_700_000_000)
        let patient = Patient(firstName: "Jane", lastName: "SYNTHETIC", last4: "9011", updatedAt: savedAt)
        let row = makeCase(patientId: "SYNTHETIC, J9011")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "Janet", in: context))
        XCTAssertEqual(patient.firstName, "Jane")
        XCTAssertEqual(patient.lastName, "SYNTHETIC")
        XCTAssertEqual(patient.last4, "9011")
        XCTAssertEqual(patient.updatedAt, savedAt)
        XCTAssertTrue(row.needsReview)
        XCTAssertTrue(PatientCaseLinker.identityReviewRequired(for: row))
        XCTAssertEqual(row.notes, PatientCaseLinker.identityReviewNote)
        XCTAssertFalse(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    func testBareInitialIsFilledFromMatchingFirstNameHint() throws {
        let context = ModelContext(try makeContainer())
        let savedAt = Date(timeIntervalSince1970: 1_700_000_000)
        let patient = Patient(firstName: "J", lastName: "SYNTHETIC", last4: "9011", updatedAt: savedAt)
        let row = makeCase(patientId: "SYNTHETIC, J9011")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertEqual(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "Janet", in: context)?.id, patient.id)
        XCTAssertEqual(patient.firstName, "Janet")
        XCTAssertNotEqual(patient.updatedAt, savedAt)
        XCTAssertFalse(row.needsReview)
        XCTAssertFalse(PatientCaseLinker.identityReviewRequired(for: row))
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    func testSameFirstNameHintLinksWithoutRewritingStoredName() throws {
        let context = ModelContext(try makeContainer())
        let savedAt = Date(timeIntervalSince1970: 1_700_000_000)
        let patient = Patient(firstName: "Jane", lastName: "SYNTHETIC", last4: "9011", updatedAt: savedAt)
        let row = makeCase(patientId: "SYNTHETIC, J9011")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertEqual(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: " JANE ", in: context)?.id, patient.id)
        XCTAssertEqual(patient.firstName, "Jane")
        XCTAssertEqual(patient.updatedAt, savedAt)
        XCTAssertFalse(row.needsReview)
    }

    func testUnrelatedQualityIssueDoesNotHideMatchingPatientLink() throws {
        let context = ModelContext(try makeContainer())
        let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011")
        context.insert(patient)
        let row = makeCase(patientId: "SYNTHETIC, S9011")
        CDLCaseQualityService.applyReviewFlag(to: row)

        XCTAssertTrue(row.needsReview)
        XCTAssertFalse(PatientCaseLinker.identityReviewRequired(for: row))
        XCTAssertTrue(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertEqual(PatientCaseLinker.ensurePatientExists(for: row, in: context)?.id, patient.id)
    }

    func testRejectedHintSurvivesReloadQualityMaintenanceAndBackfill() throws {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("PatientIdentityReview-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let storeURL = directory.appendingPathComponent("synthetic.store")
        let savedAt = Date(timeIntervalSince1970: 1_700_000_000)

        try autoreleasepool {
            let container = try ModelContainer(for: Patient.self, CDLCaseLog.self,
                                               configurations: ModelConfiguration(url: storeURL))
            let context = ModelContext(container)
            let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011", updatedAt: savedAt)
            let row = makeCase(patientId: "SYNTHETIC, S9011")
            row.docCaseId = "CN9011"
            row.requestedReturnDate = savedAt
            row.sentToCdlAt = savedAt
            context.insert(patient)
            context.insert(row)
            XCTAssertTrue(CDLCaseQualityService.issues(for: row).isEmpty)
            XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "DifferentInitial", in: context))
            XCTAssertEqual(row.notes, PatientCaseLinker.identityReviewNote)
            try context.save()
        }

        let container = try ModelContainer(for: Patient.self, CDLCaseLog.self,
                                           configurations: ModelConfiguration(url: storeURL))
        let context = ModelContext(container)
        let row = try XCTUnwrap(context.fetch(FetchDescriptor<CDLCaseLog>()).first)
        let patient = try XCTUnwrap(context.fetch(FetchDescriptor<Patient>()).first)
        CDLCaseQualityService.applyReviewFlag(to: row)
        XCTAssertEqual(PatientCaseLinker.backfillPatientsFromCases(in: context), 0)
        XCTAssertTrue(row.needsReview)
        XCTAssertFalse(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, in: context))
        XCTAssertEqual(patient.firstName, "SyntheticJane")
        XCTAssertEqual(patient.updatedAt, savedAt)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)

        // Only an explicit edit removing the review note permits linking again.
        row.notes = nil
        CDLCaseQualityService.applyReviewFlag(to: row)
        XCTAssertFalse(row.needsReview)
        XCTAssertTrue(PatientCaseLinker.matches(row, patient: patient))
    }

    func testPrivacyCleanupPreservesIdentityReviewWithoutRejectedName() throws {
        let context = ModelContext(try makeContainer())
        let row = makeCase(patientId: "SYNTHETIC, S9011", notes: String(repeating: "synthetic OCR text ", count: 40))
        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: "DifferentInitial", in: context))
        XCTAssertTrue(CDLPrivacyService.sanitizeCaseStorage(row))
        XCTAssertEqual(row.notes, PatientCaseLinker.identityReviewNote)
        CDLCaseQualityService.applyReviewFlag(to: row)
        XCTAssertTrue(row.needsReview)
        XCTAssertTrue(PatientCaseLinker.identityReviewRequired(for: row))
    }

    func testBackfillDoesNotMigrateStoredConflictingRecords() throws {
        let context = ModelContext(try makeContainer())
        let patient = Patient(firstName: "SyntheticJane", lastName: "SYNTHETIC", last4: "9011")
        let row = makeCase(patientId: "SYNTHETIC, M9011")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertEqual(PatientCaseLinker.backfillPatientsFromCases(in: context), 0)
        XCTAssertEqual(patient.firstName, "SyntheticJane")
        XCTAssertFalse(row.needsReview)
        XCTAssertFalse(context.hasChanges)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<Patient>()), 1)
    }

    private func makeCase(
        patientId: String = "",
        label: String? = nil,
        rxInstructionsRaw: String? = nil,
        chartingNotesRaw: String? = nil,
        notes: String? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Test",
            patientId: patientId,
            caseType: "Denture",
            notes: notes,
            label: label,
            rxInstructionsRaw: rxInstructionsRaw,
            chartingNotesRaw: chartingNotesRaw
        )
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self,
            CDLCaseLog.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }
}
