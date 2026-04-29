import XCTest
@testable import ClinicCaseManagerAgent

final class PatientIdentityFormatterTests: XCTestCase {
    func testRecoversMaskedInitialFromFallbackHint() {
        let fallback = PatientIdentityHint(lastName: "DOE", firstInitial: "J", last4: nil)
        XCTAssertEqual(
            PatientIdentityFormatter.canonicalPatientID(from: "DOE, ****1234", fallback: fallback),
            "DOE, J1234"
        )
    }

    func testBuildsDraftFieldValueWithMaskedLast4WhenOnlyNameHintExists() {
        let hint = PatientIdentityFormatter.hint(fromPatientID: "DOE, J????", patientFirstName: "John")
        XCTAssertEqual(hint?.draftFieldValue, "DOE, J????")
    }

    func testBuildsDraftFieldValueFromVisiblePatientNameWithoutLast4() {
        let hint = PatientIdentityFormatter.hint(fromPatientName: "Doe, John")
        XCTAssertEqual(hint?.draftFieldValue, "DOE, J????")
    }

    func testBuildsCanonicalReadyHintFromVisiblePatientNameAndLast4() {
        let hint = PatientIdentityFormatter.hint(fromPatientName: "Doe, John", last4: "1234")
        XCTAssertEqual(hint?.draftFieldValue, "DOE, J1234")
    }

    func testBuildsDraftPatientIdFromPartialLast4Hint() {
        XCTAssertEqual(
            PatientIdentityFormatter.draftPatientID(from: "UNKNOWN, ?1234"),
            "UNKNOWN, ?1234"
        )
    }

    func testMergesFallbackInitialIntoDraftPatientId() {
        let fallback = PatientIdentityHint(lastName: "DOE", firstInitial: "J", last4: nil)
        XCTAssertEqual(
            PatientIdentityFormatter.draftPatientID(from: "DOE, ****1234", fallback: fallback),
            "DOE, J1234"
        )
    }

    func testFormatsPanLabelFromCanonicalPatientId() {
        XCTAssertEqual(
            PatientIdentityFormatter.label(from: "DOE, J1234"),
            "DOE J 1234"
        )
    }
}
