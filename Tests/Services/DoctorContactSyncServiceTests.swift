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

    func testBackfillSkipsSpellingsReportsRouteToExistingDoctorButAddsNewProviders() throws {
        let container = try ModelContainer(
            for: Patient.self,
            CaseRecord.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            LabWorkLog.self,
            DoctorContact.self,
            DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)

        context.insert(DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Tran", patientId: "SYNTHETIC, S0001", caseType: "Crown"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Phu T Tran", patientId: "SYNTHETIC, S0002", caseType: "Bridge"))
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic Beta", patientId: "SYNTHETIC, S0003", caseType: "Denture"))
        try context.save()

        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context), 1)

        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(Set(contacts.map(\.name)), ["Dr Phu Tran", "Dr Synthetic Beta"])
        let added = try XCTUnwrap(contacts.first { $0.name == "Dr Synthetic Beta" })
        XCTAssertEqual(added.emailTo, "")
        XCTAssertTrue(added.sendDailyReport)
        XCTAssertEqual(contacts.first { $0.name == "Dr Phu Tran" }?.emailTo, "tran@example.com")

        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context), 0)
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
