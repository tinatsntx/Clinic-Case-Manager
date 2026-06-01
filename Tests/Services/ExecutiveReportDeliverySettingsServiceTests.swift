import XCTest
@testable import ClinicCaseManagerAgent

final class ExecutiveReportDeliverySettingsServiceTests: XCTestCase {
    func testResolvedRecipientsIncludesDoctorToEmailsAndExtraExecutives() {
        let drA = DoctorContact(
            name: "Dr A",
            emailTo: "a@example.com, second-a@example.com",
            emailCC: "assistant-a@example.com"
        )
        let drB = DoctorContact(name: "Dr B", emailTo: "b@example.com")
        let noEmail = DoctorContact(name: "Dr No Email", emailTo: "")
        let extras = "glasgow@example.com, yolanda@example.com, lashonda@example.com"

        let recipients = ExecutiveReportDeliverySettingsService.resolvedRecipients(
            doctors: [drA, drB, noEmail],
            extraRecipientsText: extras
        )

        XCTAssertEqual(
            recipients,
            [
                "a@example.com",
                "second-a@example.com",
                "b@example.com",
                "glasgow@example.com",
                "yolanda@example.com",
                "lashonda@example.com"
            ]
        )
        XCTAssertFalse(recipients.contains("assistant-a@example.com"))
    }

    func testResolvedRecipientsDedupesCaseInsensitiveEmails() {
        let doctor = DoctorContact(name: "Dr A", emailTo: "A@EXAMPLE.COM")

        let recipients = ExecutiveReportDeliverySettingsService.resolvedRecipients(
            doctors: [doctor],
            extraRecipientsText: "a@example.com, executive@example.com, EXECUTIVE@example.com"
        )

        XCTAssertEqual(recipients, ["A@EXAMPLE.COM", "executive@example.com"])
    }

    func testInvalidEmailTokensReportsOnlyInvalidEntries() {
        let invalid = ExecutiveReportDeliverySettingsService.invalidEmailTokens(
            "valid@example.com, not-an-email, also.invalid@"
        )

        XCTAssertEqual(invalid, ["not-an-email", "also.invalid@"])
    }
}
