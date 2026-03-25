import XCTest
@testable import ClinicCaseManagerAgent

final class CaseStatusPrintoutPDFServiceTests: XCTestCase {
    func testLocationStatusLabelUsesQueuedWalkoverForQueuedPhysicalCase() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            deliveryMode: "walk-over",
            nextWalkoverDate: Date(timeIntervalSince1970: 1_774_461_200)
        )

        XCTAssertEqual(CaseStatusPrintoutPDFService.locationStatusLabel(for: row), "Queued walkover")
    }

    func testLocationStatusLabelUsesAtCDLForSentOutgoingCase() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: Date(timeIntervalSince1970: 1_774_382_920)
        )

        XCTAssertEqual(CaseStatusPrintoutPDFService.locationStatusLabel(for: row), "At CDL")
    }

    func testLocationStatusLabelUsesReceivedWhenCaseHasReturnDate() {
        let row = CDLCaseLog(
            direction: "Incoming",
            status: "rework",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: Date(timeIntervalSince1970: 1_774_382_920),
            receivedFromCdlAt: Date(timeIntervalSince1970: 1_774_555_720)
        )

        XCTAssertEqual(CaseStatusPrintoutPDFService.locationStatusLabel(for: row), "Received")
    }

    func testLocationStatusLabelUsesCompletedForClosedCase() {
        let completedAt = Date(timeIntervalSince1970: 1_774_555_720)
        let row = CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: Date(timeIntervalSince1970: 1_774_382_920),
            receivedFromCdlAt: completedAt,
            completedAt: completedAt
        )

        XCTAssertEqual(CaseStatusPrintoutPDFService.locationStatusLabel(for: row), "Completed")
    }
}
