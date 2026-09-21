import XCTest
@testable import ClinicCaseManagerAgent

final class CDLPatientIdentityReviewServiceTests: XCTestCase {
    func testAIReadableNameSurvivesMissingLastFourWithoutBorrowingOldDraftDigits() {
        let review = review(aiName(last4: nil), parsed: CDLParseResult(), current: "DIGITAL STL FILE, P1357")
        XCTAssertEqual(review.hint?.draftFieldValue, "MORGAN, E????")
        XCTAssertNotNil(CDLPatientIdentityReviewService.reviewWarning(for: review.hint!.draftFieldValue!, conflict: nil))
    }

    func testAINameCombinesWithConfirmedDoDIdentifier() {
        let parsed = CDLParseResult(patientLastName: "MORGAN", patientFirstName: "ELLIS", patientLast4: "2468")
        let result = review(aiName(last4: nil), parsed: parsed)
        XCTAssertEqual(result.hint?.draftFieldValue, "MORGAN, E2468")
    }

    func testAIAndOCRNameConflictIsNotSilentlyResolvedByConfidence() {
        let parsed = CDLFreeTextParser.parse(text: "Patient ****2468\nPatient Name: NOLAN,AVERY")
        let result = review(aiName(last4: "2468"), parsed: parsed)
        XCTAssertNil(result.hint)
        XCTAssertNotNil(result.warning)
    }

    func testAIDigitsCannotOverrideConfirmedDoDLastFour() {
        let parsed = CDLParseResult(patientLastName: "MORGAN", patientFirstName: "ELLIS", patientLast4: "2468")
        let result = review(aiName(last4: "1357"), parsed: parsed)
        XCTAssertEqual(result.hint?.draftFieldValue, "MORGAN, E2468")
        XCTAssertNil(result.warning)
    }

    func testConflictingDoDReadsNeedReview() {
        let parsed = CDLParseResult(
            patientLastName: "MORGAN",
            patientFirstName: "ELLIS",
            patientIdentifierConflict: true
        )
        let result = review(aiName(last4: "2468"), parsed: parsed)
        XCTAssertNil(result.hint)
        XCTAssertNotNil(result.warning)
    }

    func testAIEnclosuresNameAndLowConfidenceNameAreRejected() {
        var enclosures = aiName(last4: "2468")
        enclosures.patientIdentityHint = PatientIdentityHint(lastName: "DIGITAL STL FILE", firstInitial: "P", last4: "2468")
        XCTAssertNil(review(enclosures, parsed: CDLParseResult()).hint)
        var uncertain = aiName(last4: nil)
        uncertain.patientIdentityMetadata?.confidence = 0.50
        XCTAssertNil(review(uncertain, parsed: CDLParseResult()).hint)
    }

    func testLateAIResponsePreservesManualPatientCorrection() {
        let result = CDLPatientIdentityReviewService.review(
            aiName(last4: "2468"), parsed: CDLParseResult(),
            patientAtRequest: "", currentPatient: "NOLAN, A1357"
        )
        XCTAssertNil(result.hint)
        XCTAssertNil(result.warning)
    }

    func testFiveOtherAIFieldsCannotResolveMissingPatient() {
        let result = AIExtractionResult(
            values: [.doctor: "Avery Nolan", .product: "Zirconia Crown", .caseType: "Crown", .tooth: "04, 05", .shade: "A1"],
            metadata: [:], patientIdentityHint: nil, patientIdentityMetadata: nil, patientLast4Hint: nil
        )
        XCTAssertNil(review(result, parsed: CDLParseResult()).hint)
        XCTAssertNotNil(CDLPatientIdentityReviewService.reviewWarning(for: "", conflict: nil))
        XCTAssertNotNil(CDLPatientIdentityReviewService.reviewWarning(for: "MORGAN, E????", conflict: nil))
        XCTAssertNil(CDLPatientIdentityReviewService.reviewWarning(for: "MORGAN, E2468", conflict: nil))
    }

    func testLocalDraftRejectsProcedureTextEvenIfGivenByLegacyParser() {
        let parsed = CDLParseResult(patientLastName: "DIGITAL STL FILE", patientFirstName: "Photos")
        XCTAssertNil(CDLPatientIdentityReviewService.localHint(from: parsed))
    }

    func testAILastFourCannotFillIdentityWithoutConfirmedDoD() {
        let parsed = CDLParseResult(patientLastName: "MORGAN", patientFirstName: "ELLIS")
        let result = review(aiName(last4: "2468"), parsed: parsed)
        XCTAssertEqual(result.hint?.draftFieldValue, "MORGAN, E????")
        XCTAssertNotNil(CDLPatientIdentityReviewService.reviewWarning(for: result.hint?.draftFieldValue ?? "", conflict: nil))
    }

    func testLocalHintDoesNotBorrowDigitsFromLegacyCanonicalPatientID() {
        let parsed = CDLParseResult(
            patientId: "MORGAN, E2468",
            patientLastName: "MORGAN",
            patientFirstName: "ELLIS"
        )
        XCTAssertEqual(CDLPatientIdentityReviewService.localHint(from: parsed)?.draftFieldValue, "MORGAN, E????")
    }

    private func aiName(last4: String?) -> AIExtractionResult {
        AIExtractionResult(values: [:], metadata: [:],
            patientIdentityHint: PatientIdentityHint(lastName: "MORGAN", firstInitial: "E", last4: last4),
            patientIdentityMetadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.99), patientLast4Hint: last4)
    }

    private func review(_ result: AIExtractionResult, parsed: CDLParseResult, current: String = "") -> CDLPatientIdentityReviewService.Review {
        CDLPatientIdentityReviewService.review(result, parsed: parsed, patientAtRequest: current, currentPatient: current)
    }
}
