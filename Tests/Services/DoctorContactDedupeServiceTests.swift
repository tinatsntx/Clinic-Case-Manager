import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorContactDedupeServiceTests: XCTestCase {
    func testSuggestionsFindLikelyDuplicateDoctorNames() {
        let a = DoctorContact(name: "Dr Phu Tran", emailTo: "a@example.com")
        let b = DoctorContact(name: "PHU TRAN", emailTo: "")
        let c = DoctorContact(name: "Karen Cao", emailTo: "")

        let suggestions = DoctorContactDedupeService.suggestions(from: [a, b, c])
        XCTAssertEqual(suggestions.count, 1)
        XCTAssertEqual(suggestions.first?.primary.name, "Dr Phu Tran")
        XCTAssertEqual(suggestions.first?.duplicate.name, "PHU TRAN")
    }

    func testMergeMovesLogsAndCombinesEmailLists() throws {
        let container = try ModelContainer(
            for: DoctorContact.self,
            DoctorDailyReportLog.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)

        let primary = DoctorContact(name: "Dr BV", emailTo: "a@example.com")
        let duplicate = DoctorContact(name: "BV", emailTo: "b@example.com", emailCC: "cc@example.com")
        context.insert(primary)
        context.insert(duplicate)
        context.insert(
            DoctorDailyReportLog(
                doctorID: duplicate.id,
                doctorName: duplicate.name,
                reportDate: .now,
                sentTo: duplicate.emailTo,
                status: "sent"
            )
        )
        try context.save()

        try DoctorContactDedupeService.merge(primary: primary, duplicate: duplicate, in: context)

        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 1)
        XCTAssertTrue(contacts[0].emailTo.contains("a@example.com"))
        XCTAssertTrue(contacts[0].emailTo.contains("b@example.com"))

        let logs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())
        XCTAssertEqual(logs.count, 1)
        XCTAssertEqual(logs[0].doctorID, primary.id)
        XCTAssertEqual(logs[0].doctorName, primary.name)
    }
}
