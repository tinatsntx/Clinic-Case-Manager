import XCTest
@testable import ClinicCaseManagerAgent

final class LabPatientLinkServiceTests: XCTestCase {
    func testResolveMatchesExistingPatientAndCanonicalizesDisplayKey() {
        let patient = Patient(firstName: "J", lastName: "JOFFRION", last4: "1980")

        let resolution = LabPatientLinkService.resolve(
            input: "joffrion, j1980",
            patients: [patient]
        )

        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(resolution?.canonicalPatientID, "JOFFRION, J1980")
        XCTAssertEqual(resolution?.matchedExistingPatient, true)
    }

    func testResolveCorrectsMisspelledLastNameWhenInitialAndLast4UniquelyMatch() {
        let patient = Patient(firstName: "J", lastName: "JOFFRION", last4: "1980")

        let resolution = LabPatientLinkService.resolve(
            input: "jofrion, j1980",
            patients: [patient]
        )

        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(resolution?.matchedExistingPatient, true)
    }

    func testResolveFallsBackToUniqueLastNameAndLast4WhenFirstInitialIsMisread() {
        let patient = Patient(firstName: "Riley", lastName: "SMITH", last4: "1234")

        let resolution = LabPatientLinkService.resolve(
            input: "SMITH, I1234",
            patients: [patient]
        )

        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(resolution?.canonicalPatientID, "SMITH, R1234")
        XCTAssertEqual(resolution?.matchedExistingPatient, true)
    }

    func testResolvePreservesPartialLast4HintWithoutCanonicalPatientID() {
        let resolution = LabPatientLinkService.resolve(
            input: "UNKNOWN, ?4443",
            patients: []
        )

        XCTAssertEqual(resolution?.patientRecordID, nil)
        XCTAssertEqual(resolution?.patientDisplayKey, "UNKNOWN, ?4443")
        XCTAssertNil(resolution?.canonicalPatientID)
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
        XCTAssertTrue(LabPatientLinkService.isPartialIdentifierResolution(resolution))
    }

    func testMatchesFallsBackToCanonicalPatientIdentityForOlderRows() {
        let patient = Patient(firstName: "J", lastName: "JOFFRION", last4: "1980")
        let row = LabWorkLog(
            doctorName: "Dr Lab",
            patientDisplayKey: "JOFFRION J 1980",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )

        XCTAssertTrue(LabPatientLinkService.matches(row, patient: patient))
    }
}
