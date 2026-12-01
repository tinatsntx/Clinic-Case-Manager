import XCTest
@testable import ClinicCaseManagerAgent

final class ExecutiveReportDeliverySettingsServiceTests: XCTestCase {

    func testExcludesInactiveAndPendingRemovalButIncludesPausedAndExtraRecipients() {
        let departed = DoctorContact(name: "Dr Alix Sedge", emailTo: "departed@example.test")
        let pending = DoctorContact(name: "Dr Fern Anvil", emailTo: "pending@example.test")
        pending.clinicReviewReason = DoctorContact.removedByClinicReason
        let paused = DoctorContact(name: "Dr Cyan Flint", emailTo: "paused@example.test", sendDailyReport: false)
        let doctors = [departed, pending, paused]
        let entry = InactiveDoctorEntry(contactID: departed.id, identityKey: "ALIX SEDGE",
                                        displayName: departed.name, markedInactiveAt: .distantPast)
        let activity = DoctorActivityResolver(entries: [entry], contacts: doctors)
        XCTAssertEqual(ExecutiveReportDeliverySettingsService.resolvedRecipients(
            doctors: doctors, extraRecipientsText: "extra@example.test", isExcluded: activity.isInactive
        ), ["paused@example.test", "extra@example.test"])
    }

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
            extraRecipientsText: extras,
            isExcluded: { _ in false }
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
            extraRecipientsText: "a@example.com, executive@example.com, EXECUTIVE@example.com",
            isExcluded: { _ in false }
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
