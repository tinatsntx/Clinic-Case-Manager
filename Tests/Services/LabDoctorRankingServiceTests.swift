import XCTest
@testable import ClinicCaseManagerAgent

final class LabDoctorRankingServiceTests: XCTestCase {
    func testRankedDoctorNamesPrioritizesDoctorsWithMostCombinedCases() {
        let doctorContacts = [
            DoctorContact(name: "Dr Alice Smith", emailTo: ""),
            DoctorContact(name: "Dr Bob Jones", emailTo: "")
        ]
        let labRows = [
            LabWorkLog(doctorName: "Dr Alice Smith", patientDisplayKey: "SMITH, J1234", taskTypeKeys: [LabWorkTaskType.customTray.rawValue]),
            LabWorkLog(doctorName: "Dr Alice Smith", patientDisplayKey: "BROWN, J4321", taskTypeKeys: [LabWorkTaskType.customTray.rawValue]),
            LabWorkLog(doctorName: "Dr Bob Jones", patientDisplayKey: "JONES, B5678", taskTypeKeys: [LabWorkTaskType.basePlate.rawValue])
        ]
        let cdlRows = [
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Alice Smith", patientId: "SMITH, J1234", caseType: "Crown"),
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Bob Jones", patientId: "JONES, B5678", caseType: "Bridge"),
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Alice Smith", patientId: "BROWN, J4321", caseType: "Repair")
        ]

        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: doctorContacts,
            labRows: labRows,
            cdlRows: cdlRows,
            presets: ["Dr Charlie Adams"]
        )

        XCTAssertEqual(Array(ranked.prefix(3)), ["Dr Alice Smith", "Dr Bob Jones", "Dr Charlie Adams"])
    }

    func testRankedDoctorNamesPrefersConfiguredContactDisplayName() {
        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: [DoctorContact(name: "Dr Alice Smith", emailTo: "alice@example.com")],
            labRows: [LabWorkLog(doctorName: "Alice Smith", patientDisplayKey: "SMITH, J1234", taskTypeKeys: [LabWorkTaskType.customTray.rawValue])],
            cdlRows: [],
            presets: []
        )

        XCTAssertEqual(ranked.first, "Dr Alice Smith")
    }
}
