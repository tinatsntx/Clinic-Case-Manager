import XCTest
@testable import ClinicCaseManagerAgent

final class AIExtractionServiceTests: XCTestCase {
    func testPhoneRequestPolicyHasOneBoundedAttempt() {
        XCTAssertEqual(AIProxyRequestPolicy.timeoutSeconds, 20)
        XCTAssertEqual(AIProxyRequestPolicy.maxAttempts, 1)
    }

    func testPhoneRequestPolicyOffersManualRetryOnlyForTransientFailures() {
        XCTAssertTrue(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.requestTimedOut))
        XCTAssertTrue(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.networkUnavailable))
        XCTAssertTrue(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.badStatus(503)))
        XCTAssertTrue(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.badStatusWithMessage(429, "Busy")))

        XCTAssertFalse(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.authenticationFailed))
        XCTAssertFalse(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.missingBearerToken))
        XCTAssertFalse(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.badStatus(401)))
        XCTAssertFalse(AIProxyRequestPolicy.recommendsManualRetry(for: AIProxyClientError.invalidResponse))
    }

    func testStoredTokenPolicyReloadsAfterAnInitiallyUnavailableKeychainRead() {
        var loadCount = 0
        let recovered = AIProxyStoredTokenPolicy.resolvedToken(currentToken: "") {
            loadCount += 1
            return "  saved-proxy-token  "
        }

        XCTAssertEqual(recovered, "saved-proxy-token")
        XCTAssertEqual(loadCount, 1)
    }

    func testStoredTokenPolicyKeepsAnAvailableInMemoryToken() {
        var loadCount = 0
        let recovered = AIProxyStoredTokenPolicy.resolvedToken(currentToken: " current-token ") {
            loadCount += 1
            return "stored-token"
        }

        XCTAssertEqual(recovered, "current-token")
        XCTAssertEqual(loadCount, 0)
    }

    func testPolicyAlwaysVerifiesPatientIdentityEvenWhenParserLooksComplete() {
        let fields = AIExtractionPolicy.requiredFields(
            patientIDNeedsFallback: false,
            doctorNeedsFallback: false,
            productNeedsFallback: false,
            caseTypeNeedsFallback: false,
            toothNeedsFallback: false,
            shadeNeedsFallback: false
        )

        XCTAssertEqual(fields, [.patientID])
    }

    func testPolicyKeepsMissingFieldsInStableRequestOrder() {
        let fields = AIExtractionPolicy.requiredFields(
            patientIDNeedsFallback: true,
            doctorNeedsFallback: true,
            productNeedsFallback: false,
            caseTypeNeedsFallback: true,
            toothNeedsFallback: false,
            shadeNeedsFallback: true
        )

        XCTAssertEqual(fields, [.patientID, .doctor, .caseType, .shade])
    }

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
