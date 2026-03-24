import XCTest
@testable import ClinicCaseManagerAgent

final class CDLWalkoverBatchServiceTests: XCTestCase {
    func testMakeBatchCodeUsesWalkoverPrefixAndProvidedSuffix() {
        let handoffAt = Date(timeIntervalSince1970: 1_774_382_920) // 2026-03-24 10:42:00 UTC

        let code = CDLWalkoverBatchService.makeBatchCode(
            for: handoffAt,
            suffix: "ab12",
            timeZone: TimeZone(secondsFromGMT: 0)!
        )

        XCTAssertEqual(code, "W-20260324-1042-AB12")
    }

    func testProofSummaryIncludesRecipientAndBoxCount() {
        let handoffAt = Date(timeIntervalSince1970: 1_774_382_920)
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: handoffAt,
            requestedReturnDate: Date(timeIntervalSince1970: 1_774_986_520),
            deliveryMode: "walk-over",
            docCaseId: "CN870254-1",
            handoffBatchCode: "W-20260324-1042-AB12",
            handoffDeliveredAt: handoffAt,
            handoffDeliveredTo: "Susan",
            handoffBoxCount: 2,
            handoffNote: "Front desk receipt verified.",
            handoffProofAttachments: ["proof.jpg"]
        )

        let summary = CDLWalkoverBatchService.proofSummary(for: row)

        XCTAssertNotNil(summary)
        XCTAssertTrue(summary?.contains("Walkover batch W-20260324-1042-AB12") == true)
        XCTAssertTrue(summary?.contains("Susan") == true)
        XCTAssertTrue(summary?.contains("Boxes: 2") == true)
        XCTAssertTrue(summary?.contains("Front desk receipt verified.") == true)
    }

    func testWalkoverDeliveryMissingProofDetailsAddsReviewIssues() {
        let issues = CDLCaseQualityService.issues(
            direction: "Outgoing",
            label: "SMITH J 1234",
            patientId: "SMITH, J1234",
            provider: "Dr Smith",
            docCaseId: "CN870254-1",
            product: "Zirconia Crown",
            caseType: "Crown",
            requestedReturnDate: Date(timeIntervalSince1970: 1_774_986_520),
            sentToCdlAt: Date(timeIntervalSince1970: 1_774_382_920),
            receivedFromCdlAt: nil,
            deliveryMode: "walk-over",
            handoffBatchCode: nil,
            handoffDeliveredAt: nil,
            handoffDeliveredTo: nil,
            handoffProofAttachments: nil
        )

        XCTAssertTrue(issues.contains("Missing walkover batch ID"))
        XCTAssertTrue(issues.contains("Missing walkover handoff time"))
        XCTAssertTrue(issues.contains("Missing walkover recipient"))
        XCTAssertTrue(issues.contains("Missing walkover proof photo"))
    }
}
