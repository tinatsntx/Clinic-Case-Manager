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

    func testFormatsPanLabelFromCanonicalPatientId() {
        XCTAssertEqual(
            PatientIdentityFormatter.label(from: "DOE, J1234"),
            "DOE J 1234"
        )
    }
}
