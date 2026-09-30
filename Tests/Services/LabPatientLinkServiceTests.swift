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

    func testResolveDoesNotSilentlyReplaceVisibleSurnameFromInitialAndLastFour() {
        let patient = Patient(firstName: "J", lastName: "JOFFRION", last4: "1980")

        let resolution = LabPatientLinkService.resolve(
            input: "jofrion, j1980",
            patients: [patient]
        )

        XCTAssertNil(resolution?.patientRecordID)
        XCTAssertEqual(resolution?.canonicalPatientID, "JOFRION, J1980")
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
    }

    func testResolveDoesNotSilentlyReplaceConflictingFirstInitial() {
        let patient = Patient(firstName: "Riley", lastName: "SMITH", last4: "1234")

        let resolution = LabPatientLinkService.resolve(
            input: "SMITH, I1234",
            patients: [patient]
        )

        XCTAssertNil(resolution?.patientRecordID)
        XCTAssertEqual(resolution?.canonicalPatientID, "SMITH, I1234")
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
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


extension LabPatientLinkServiceTests {
    func testNameOnlyDraftRoundTripsToUnlinkedDisplayKey() throws {
        let patient = Patient(firstName: "Sam", lastName: "Synthetic", last4: "0000")
        let draft = try XCTUnwrap(LabPatientLinkService.resolve(input: "SYNTHETIC, S????", patients: [patient]))
        XCTAssertEqual(draft.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(draft.patientRecordID)
        XCTAssertNil(draft.canonicalPatientID)
        XCTAssertFalse(draft.matchedExistingPatient)
        XCTAssertEqual(LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: [patient])?.patientRecordID, patient.id)
    }
}
