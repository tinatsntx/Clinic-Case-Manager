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

    func testCaseBackfillMatchesThenSuppressesRemovedClinicIdentity() throws {
        let container = try makeContainer()
        let context = container.mainContext
        let patient = Patient(firstName: "", lastName: "", last4: "1234")
        patient.clinicDisplayKey = "SYNTHETIC, J1234"
        let row = makeCase(patientId: "SYNTHETIC, J1234")
        context.insert(patient)
        context.insert(row)
        try context.save()

        XCTAssertTrue(PatientCaseLinker.matches(row, patient: patient))
        XCTAssertEqual(PatientCaseLinker.backfillPatientsFromCases(in: context), 1)
        XCTAssertEqual(try context.fetch(FetchDescriptor<Patient>()).map(\.id), [patient.id])
        XCTAssertEqual(patient.clinicDisplayKey, "SYNTHETIC, J1234")
        XCTAssertEqual(patient.firstName, "")

        try patient.deleteFromPhone(in: context, backendScope: "synthetic")
        try context.save()

        XCTAssertEqual(PatientCaseLinker.backfillPatientsFromCases(in: context), 0)
        XCTAssertNil(PatientCaseLinker.ensurePatientExists(for: row, in: context))
        XCTAssertTrue(try context.fetch(FetchDescriptor<Patient>()).isEmpty)
        XCTAssertEqual(try context.fetchCount(FetchDescriptor<CDLCaseLog>()), 1)
    }

    func testLast4OnlyEditKeepsClinicIdentityComponents() {
        for key in ["SYNTHETIC J 1234", "SYNTHETIC, J1234"] {
            let patient = Patient(firstName: "", lastName: "", last4: "1234")
            patient.clinicDisplayKey = key
            XCTAssertTrue(patient.updateDisplayIdentity(last4: "4321"))
            XCTAssertNil(patient.clinicDisplayKey)
            XCTAssertEqual(patient.displayLabel, "SYNTHETIC J 4321")
        }
        let unknown = Patient(firstName: "", lastName: "", last4: "1234")
        unknown.clinicDisplayKey = "Synthetic clinic alias"
        XCTAssertFalse(unknown.updateDisplayIdentity(last4: "4321"))
        XCTAssertEqual(unknown.displayLabel, "Synthetic clinic alias")
        XCTAssertEqual(unknown.last4, "1234")
    }

    func testFailedEditSaveRestoresExistingPatientFields() {
        struct SyntheticSaveFailure: Error {}
        let dob = Date(timeIntervalSince1970: 1_000)
        let timestamp = Date(timeIntervalSince1970: 2_000)
        let patient = Patient(firstName: "", lastName: "", last4: "1234", dateOfBirth: dob,
                              phone: "synthetic", email: "synthetic@example.test", insurance: "synthetic",
                              risk: .high, updatedAt: timestamp)
        patient.clinicDisplayKey = "SYNTHETIC J 1234"

        XCTAssertThrowsError(try patient.saveEdits(save: { throw SyntheticSaveFailure() }, apply: {
            _ = patient.updateDisplayIdentity(last4: "4321")
            patient.updatedAt = .now
            patient.riskLevel = .low
            patient.dateOfBirth = .distantPast
            patient.phone = nil
            patient.email = nil
            patient.insurance = nil
            return true
        }))

        XCTAssertEqual(patient.displayLabel, "SYNTHETIC J 1234")
        XCTAssertEqual(patient.firstName, "")
        XCTAssertEqual(patient.lastName, "")
        XCTAssertEqual(patient.last4, "1234")
        XCTAssertEqual(patient.riskLevel, .high)
        XCTAssertEqual(patient.updatedAt, timestamp)
        XCTAssertEqual(patient.dateOfBirth, dob)
        XCTAssertEqual(patient.phone, "synthetic")
        XCTAssertEqual(patient.email, "synthetic@example.test")
        XCTAssertEqual(patient.insurance, "synthetic")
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
            CDLCaseLog.self, CaseRecord.self, TaskItem.self, CaseNote.self, Appointment.self,
            LabWorkLog.self, DeviceRecordLocalDeletion.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }
}
