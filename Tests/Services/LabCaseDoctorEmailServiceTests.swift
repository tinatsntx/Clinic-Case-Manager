import XCTest
@testable import ClinicCaseManagerAgent

final class LabCaseDoctorEmailServiceTests: XCTestCase {
    private func row(doctor: String = "Sample Alpha") -> LabWorkLog {
        LabWorkLog(completedAt: Date(timeIntervalSince1970: 1_790_000_000), doctorName: doctor, patientDisplayKey: "SYNTHETIC S 0000", taskTypeKeys: ["customTray"], statusKey: LabWorkStatus.completed.rawValue, instructionNote: "PRIVATE NOTE MUST BE OMITTED", completedByTech: "Synthetic Tech", cardPhotoRelativePath: "private-photo.jpg")
    }

    func testRecipientResolutionUsesExactKeyBeforeFuzzy() {
        let exact = DoctorContact(name: "Sample Alpha", emailTo: "exact@example.test", sendDailyReport: false)
        let fuzzy = DoctorContact(name: "Dr Synthetic Alpha", emailTo: "fuzzy@example.test")
        guard case let .ready(contact, to, _) = LabCaseDoctorEmailService.recipientResolution(for: row(), contacts: [fuzzy, exact]) else { return XCTFail("Expected exact recipient") }
        XCTAssertEqual(contact.id, exact.id)
        XCTAssertEqual(to, ["exact@example.test"])
    }

    func testRecipientResolutionFuzzyMatchesShortLabDoctorName() {
        let contact = DoctorContact(name: "Dr Sample Alpha", emailTo: "alpha@example.test", sendDailyReport: false)
        guard case let .ready(chosen, _, _) = LabCaseDoctorEmailService.recipientResolution(for: row(doctor: "Alpha"), contacts: [contact]) else { return XCTFail("Expected fuzzy recipient") }
        XCTAssertEqual(chosen.id, contact.id)
    }

    func testRecipientResolutionPrefersContactWithEmailAmongSameKeyDuplicates() {
        let blank = DoctorContact(name: "Sample Alpha", emailTo: "invalid", updatedAt: .distantFuture)
        let emailed = DoctorContact(name: "Dr Sample Alpha", emailTo: "alpha@example.test", emailCC: "copy@example.test")
        guard case let .ready(chosen, _, cc) = LabCaseDoctorEmailService.recipientResolution(for: row(), contacts: [blank, emailed]) else { return XCTFail("Expected emailed duplicate") }
        XCTAssertEqual(chosen.id, emailed.id)
        XCTAssertEqual(cc, ["copy@example.test"])
    }

    func testRecipientResolutionIsAmbiguousAcrossDifferentDoctors() {
        let contacts = [DoctorContact(name: "Dr Sample Alpha", emailTo: "one@example.test"), DoctorContact(name: "Dr Synthetic Alpha", emailTo: "two@example.test")]
        guard case let .ambiguous(matches) = LabCaseDoctorEmailService.recipientResolution(for: row(doctor: "Alpha"), contacts: contacts) else { return XCTFail("Expected ambiguous surname") }
        XCTAssertEqual(matches.count, 2)
    }

    func testRecipientResolutionReportsNoContact() {
        guard case .noContact = LabCaseDoctorEmailService.recipientResolution(for: row(), contacts: []) else { return XCTFail("Expected missing contact") }
    }

    func testRecipientResolutionReportsNoEmail() {
        let contact = DoctorContact(name: "Sample Alpha", emailTo: "")
        guard case .noEmail = LabCaseDoctorEmailService.recipientResolution(for: row(), contacts: [contact]) else { return XCTFail("Expected missing email") }
    }

    func testDraftIncludesPatientTasksCompletionAndLinkedCase() {
        let row = row()
        row.linkedCDLCaseNumber = "SYNTHETIC-0000"
        let draft = LabCaseDoctorEmailService.draft(for: row, to: ["alpha@example.test"], cc: [], taskLabel: { _ in "Custom tray" }, technicianName: "Synthetic Sender", timeZone: TimeZone(identifier: "America/Chicago")!, now: Date(timeIntervalSince1970: 0))
        XCTAssertTrue(draft.body.contains("Patient: SYNTHETIC S 0000"))
        XCTAssertTrue(draft.body.contains("Work: Custom tray"))
        XCTAssertTrue(draft.body.contains("Completed: Sep 21, 2026 at 9:13 AM CDT by Synthetic Tech"))
        XCTAssertTrue(draft.body.contains("Linked CDL case: SYNTHETIC-0000"))
        XCTAssertTrue(draft.body.hasSuffix("Synthetic Sender"))
        XCTAssertFalse(draft.body.contains("PRIVATE NOTE"))
        XCTAssertFalse(draft.body.contains("private-photo"))
    }

    func testDraftOmitsLinkedCaseWhenAbsent() {
        let draft = LabCaseDoctorEmailService.draft(for: row(), to: [], cc: [], taskLabel: { $0 }, technicianName: "Synthetic Tech")
        XCTAssertFalse(draft.body.contains("Linked CDL case:"))
    }

    func testDraftSubjectIsInternalLabCaseReady() {
        XCTAssertEqual(LabCaseDoctorEmailService.draft(for: row(), to: [], cc: [], taskLabel: { $0 }, technicianName: "Synthetic Tech").subject, "Internal lab case ready")
    }

    func testNotifiedMarkerMatchesOnlyCurrentCompletion() {
        let row = row()
        XCTAssertFalse(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row))
        LabCaseDoctorEmailService.markNotified(row, recipients: ["alpha@example.test"])
        XCTAssertTrue(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row))
        row.updateStatus(.inProgress, actorName: "Synthetic Tech", timestamp: Date(timeIntervalSince1970: 1_790_000_100))
        XCTAssertFalse(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row))
        row.updateStatus(.completed, actorName: "Synthetic Tech", timestamp: Date(timeIntervalSince1970: 1_790_000_200))
        XCTAssertFalse(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row))
        LabCaseDoctorEmailService.markNotified(row, recipients: ["alpha@example.test"])
        XCTAssertTrue(LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row))
    }
}
