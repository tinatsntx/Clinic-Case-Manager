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

    func testProofSummaryIncludesRecipientAndNote() {
        let handoffAt = Date(timeIntervalSince1970: 1_774_382_920)
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: handoffAt,
            deliveryMode: "walk-over",
            docCaseId: "CN870254-1",
            requestedReturnDate: Date(timeIntervalSince1970: 1_774_986_520),
            handoffBatchCode: "W-20260324-1042-AB12",
            handoffDeliveredAt: handoffAt,
            handoffDeliveredTo: "Susan",
            handoffNote: "Front desk receipt verified.",
            handoffProofAttachments: ["proof.jpg"]
        )

        let summary = CDLWalkoverBatchService.proofSummary(for: row)

        XCTAssertNotNil(summary)
        XCTAssertTrue(summary?.contains("Walkover batch W-20260324-1042-AB12") == true)
        XCTAssertTrue(summary?.contains("Susan") == true)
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

    func testSuggestedWalkoverDateDefaultsToNextBusinessMorning() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let createdAt = Date(timeIntervalSince1970: 1_774_400_000) // 2026-03-24 15:33:20 UTC

        let suggested = CDLWalkoverBatchService.suggestedWalkoverDate(from: createdAt, calendar: calendar)

        let components = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: suggested)
        XCTAssertEqual(components.year, 2026)
        XCTAssertEqual(components.month, 3)
        XCTAssertEqual(components.day, 25)
        XCTAssertEqual(components.hour, 9)
        XCTAssertEqual(components.minute, 0)
    }

    func testQueuedWalkoverDoesNotRequireProofYet() {
        let queueDate = Date(timeIntervalSince1970: 1_774_461_200)

        let issues = CDLCaseQualityService.issues(
            direction: "Outgoing",
            label: "SMITH J 1234",
            patientId: "SMITH, J1234",
            provider: "Dr Smith",
            docCaseId: "CN870254-1",
            product: "Zirconia Crown",
            caseType: "Crown",
            requestedReturnDate: Date(timeIntervalSince1970: 1_774_986_520),
            nextWalkoverDate: queueDate,
            sentToCdlAt: nil,
            receivedFromCdlAt: nil,
            deliveryMode: "walk-over",
            handoffBatchCode: nil,
            handoffDeliveredAt: nil,
            handoffDeliveredTo: nil,
            handoffProofAttachments: nil
        )

        XCTAssertFalse(issues.contains("Missing sent-to-CDL date"))
        XCTAssertFalse(issues.contains("Missing walkover batch ID"))
        XCTAssertFalse(issues.contains("Missing walkover handoff time"))
        XCTAssertFalse(issues.contains("Missing walkover recipient"))
        XCTAssertFalse(issues.contains("Missing walkover proof photo"))
    }

    func testQueuedWalkoverIsRecommendedForBatch() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            digitalCase: false,
            deliveryMode: "walk-over",
            docCaseId: "CN885746-1",
            nextWalkoverDate: Date(timeIntervalSince1970: 1_774_461_200)
        )

        XCTAssertTrue(CDLWalkoverBatchService.isRecommendedForBatch(row))
        XCTAssertTrue(CDLWalkoverBatchService.shouldShowInDefaultBatchList(row))
        XCTAssertTrue(CDLWalkoverBatchService.shouldPreselectForBatch(row))
    }

    func testProofGapWalkoverIsNotRecommendedForNextBatch() {
        let sentAt = Date(timeIntervalSince1970: 1_774_382_920)
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: sentAt,
            digitalCase: false,
            deliveryMode: "walk-over",
            docCaseId: "CN870254-1"
        )

        XCTAssertFalse(CDLWalkoverBatchService.isRecommendedForBatch(row))
        XCTAssertFalse(CDLWalkoverBatchService.shouldShowInDefaultBatchList(row))
        XCTAssertFalse(CDLWalkoverBatchService.shouldPreselectForBatch(row))
    }

    func testQueuedWalkoverOnlyShowsInDefaultListForMatchingHandoffDay() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let queueDate = Date(timeIntervalSince1970: 1_774_461_200) // 2026-03-25 08:00:00 UTC
        let sameDayHandoff = Date(timeIntervalSince1970: 1_774_468_400) // 2026-03-25 10:00:00 UTC
        let nextDayHandoff = Date(timeIntervalSince1970: 1_774_554_800) // 2026-03-26 10:00:00 UTC

        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            digitalCase: false,
            deliveryMode: "walk-over",
            docCaseId: "CN885746-1",
            nextWalkoverDate: queueDate
        )

        XCTAssertTrue(CDLWalkoverBatchService.shouldShowInDefaultBatchList(row, handoffAt: sameDayHandoff, calendar: calendar))
        XCTAssertTrue(CDLWalkoverBatchService.shouldPreselectForBatch(row, handoffAt: sameDayHandoff, calendar: calendar))
        XCTAssertFalse(CDLWalkoverBatchService.shouldShowInDefaultBatchList(row, handoffAt: nextDayHandoff, calendar: calendar))
        XCTAssertFalse(CDLWalkoverBatchService.shouldPreselectForBatch(row, handoffAt: nextDayHandoff, calendar: calendar))
        XCTAssertTrue(CDLWalkoverBatchService.isCarryoverQueuedWalkover(row, handoffAt: nextDayHandoff, calendar: calendar))
    }

    func testNonWalkoverCaseIsNotEligibleForWalkoverBatchSelection() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            digitalCase: true,
            deliveryMode: "digital",
            docCaseId: "CN885746-1"
        )

        XCTAssertFalse(CDLWalkoverBatchService.isEligibleForBatchSelection(row))
    }

    func testSentWalkoverWithStaleQueueDateIsNotTreatedAsQueued() {
        let sentAt = Date(timeIntervalSince1970: 1_774_468_400)
        let queueDate = Date(timeIntervalSince1970: 1_774_461_200)
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: sentAt,
            digitalCase: false,
            deliveryMode: "walk-over",
            docCaseId: "CN885746-1",
            nextWalkoverDate: queueDate
        )

        let issues = CDLCaseQualityService.issues(for: row)

        XCTAssertFalse(row.isQueuedForWalkover)
        XCTAssertTrue(issues.contains("Missing walkover batch ID"))
        XCTAssertTrue(issues.contains("Missing walkover handoff time"))
        XCTAssertTrue(issues.contains("Missing walkover recipient"))
        XCTAssertTrue(issues.contains("Missing walkover proof photo"))
    }
}
