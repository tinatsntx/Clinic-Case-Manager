import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorContactSyncServiceTests: XCTestCase {
    func testBackfillCreatesContactsFromProvidersAndDeduplicates() throws {
        let container = try ModelContainer(
            for: CDLCaseLog.self,
            DoctorContact.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)

        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr. BV, DDS", patientId: "REDACTED", caseType: "Crown"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "  BV DMD  ", patientId: "REDACTED", caseType: "Bridge"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Karen Cao", patientId: "REDACTED", caseType: "Denture"))
        try context.save()

        let created = DoctorContactSyncService.backfillFromCases(in: context)
        XCTAssertEqual(created, 2)

        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 2)
        XCTAssertTrue(contacts.contains(where: { $0.name == "Dr. BV, DDS" }))
        XCTAssertTrue(contacts.contains(where: { $0.name == "Karen Cao" }))
    }

    func testBackfillSkipsPlaceholderProviders() throws {
        let container = try ModelContainer(
            for: CDLCaseLog.self,
            DoctorContact.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)

        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "UNKNOWN", patientId: "REDACTED", caseType: "Crown"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Provider", patientId: "REDACTED", caseType: "Bridge"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "-", patientId: "REDACTED", caseType: "Denture"))
        try context.save()

        let created = DoctorContactSyncService.backfillFromCases(in: context)
        XCTAssertEqual(created, 0)
    }
}
