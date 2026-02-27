import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorDailyReportDispatchIntegrationTests: XCTestCase {
    func testBuildSendableSnapshotsReturnsOnlyEligibleDoctorsWithCases() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800)

        let drA = DoctorContact(name: "Dr A", emailTo: "a@example.com")
        let drB = DoctorContact(name: "Dr B", emailTo: "b@example.com")
        let drDisabled = DoctorContact(name: "Dr C", emailTo: "c@example.com", sendDailyReport: false)

        let sentLogForA = DoctorDailyReportLog(
            doctorID: drA.id,
            doctorName: drA.name,
            reportDate: reportDate,
            sentTo: drA.emailTo,
            status: "sent"
        )

        let cases = [
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr A", patientId: "REDACTED", caseType: "Crown", docCaseId: "CN-A-1"),
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr B", patientId: "REDACTED", caseType: "Bridge", docCaseId: "CN-B-1")
        ]

        let withoutOverride = DoctorDailyReportService.buildSendableSnapshots(
            doctors: [drA, drB, drDisabled],
            cases: cases,
            logs: [sentLogForA],
            reportDate: reportDate,
            resendOverride: false
        )

        XCTAssertEqual(withoutOverride.map { $0.doctor.name }, ["Dr B"])

        let withOverride = DoctorDailyReportService.buildSendableSnapshots(
            doctors: [drA, drB, drDisabled],
            cases: cases,
            logs: [sentLogForA],
            reportDate: reportDate,
            resendOverride: true
        )

        XCTAssertEqual(Set(withOverride.map { $0.doctor.name }), Set(["Dr A", "Dr B"]))
    }
}
