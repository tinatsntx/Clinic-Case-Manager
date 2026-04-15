import XCTest
@testable import ClinicCaseManagerAgent

final class CaseCoveragePrintoutServiceTests: XCTestCase {
    func testBuildItemsSortsByResolvedPatientLastNameAndUsesMatchedPatientName() {
        let smith = Patient(firstName: "Jane", lastName: "Smith", last4: "1234")
        let adams = Patient(firstName: "Amy", lastName: "Adams", last4: "5678")

        let smithCase = CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 3)
        )
        let adamsCase = CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Dr Adams",
            patientId: "ADAMS, A5678",
            caseType: "Repair",
            completedAt: makeDate(year: 2026, month: 4, day: 4)
        )

        let items = CaseCoveragePrintoutService.buildItems(
            rows: [smithCase, adamsCase],
            patients: [smith, adams]
        )

        XCTAssertEqual(items.map(\.patientName), ["Adams, Amy", "Smith, Jane"])
        XCTAssertEqual(items.first?.locationStatus, "Completed")
        XCTAssertEqual(items.last?.locationStatus, "At CDL")
    }

    func testBuildItemsFallsBackToPatientIdentifierWhenNoPatientRecordMatches() {
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Solo",
            patientId: "UNKNOWN, Z9999",
            caseType: "Tray"
        )

        let items = CaseCoveragePrintoutService.buildItems(rows: [row], patients: [])

        XCTAssertEqual(items.count, 1)
        XCTAssertEqual(items[0].patientName, "UNKNOWN, Z9999")
        XCTAssertEqual(items[0].locationStatus, "In clinic")
    }

    private func makeDate(year: Int, month: Int, day: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day)) ?? Date()
    }
}
