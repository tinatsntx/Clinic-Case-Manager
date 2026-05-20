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
