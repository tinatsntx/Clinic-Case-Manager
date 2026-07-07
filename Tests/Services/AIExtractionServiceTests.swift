import XCTest
@testable import ClinicCaseManagerAgent

final class AIExtractionServiceTests: XCTestCase {
    func testFieldSourceNormalizesServerValues() {
        XCTAssertEqual(AIExtractionFieldSource(serverValue: " parser "), .parser)
        XCTAssertEqual(AIExtractionFieldSource(serverValue: "AI"), .ai)
        XCTAssertEqual(AIExtractionFieldSource(serverValue: "vision"), .unknown)
        XCTAssertEqual(AIExtractionFieldSource(serverValue: nil), .unknown)
    }

    func testResultIsEmptyRequiresNoValuesAndNoPatientHint() {
        let empty = AIExtractionResult(
            values: [:],
            metadata: [:],
            patientIdentityHint: nil,
            patientIdentityMetadata: nil,
            patientLast4Hint: nil
        )
        XCTAssertTrue(empty.isEmpty)

        let withValue = AIExtractionResult(
            values: [.doctor: "Dr Test"],
            metadata: [:],
            patientIdentityHint: nil,
            patientIdentityMetadata: nil,
            patientLast4Hint: nil
        )
        XCTAssertFalse(withValue.isEmpty)

        let withPatientHint = AIExtractionResult(
            values: [:],
            metadata: [:],
            patientIdentityHint: PatientIdentityHint(lastName: "DOE", firstInitial: "J", last4: "1234"),
            patientIdentityMetadata: nil,
            patientLast4Hint: nil
        )
        XCTAssertFalse(withPatientHint.isEmpty)

        let withPatientLast4Hint = AIExtractionResult(
            values: [:],
            metadata: [:],
            patientIdentityHint: nil,
            patientIdentityMetadata: nil,
            patientLast4Hint: "1234"
        )
        XCTAssertFalse(withPatientLast4Hint.isEmpty)
    }
}
