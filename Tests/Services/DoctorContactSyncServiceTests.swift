import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorContactSyncServiceTests: XCTestCase {

    func testHistoryCountsOnlyNamesRecreatedByRemovingTheContact() {
        let existing = DoctorContact(name: "Dr Flora Quill", emailTo: "")
        let unrelatedName = "Dr Jorian Lark"
        let providers = ["Quill", "Dr Flora Quill DDS", "FLORA QUILL", unrelatedName, "UNKNOWN"]
        let history = DoctorContactSyncService.historyRecreatedByRemoving(existing, providers: providers, contacts: [existing])
        XCTAssertEqual(history.map(\.name).count, 2)
        XCTAssertEqual(history.map(\.caseCount).sorted(), [1, 2])

        let withoutSuppressedSpelling = DoctorContactSyncService.historyRecreatedByRemoving(
            existing, providers: providers, contacts: [existing], excluding: ["QUILL"]
        )
        XCTAssertEqual(withoutSuppressedSpelling.map(\.caseCount), [2])

        let twin = DoctorContact(name: "FLORA QUILL DMD", emailTo: "")
        XCTAssertTrue(DoctorContactSyncService.historyRecreatedByRemoving(
            existing, providers: providers, contacts: [existing, twin]
        ).isEmpty)
        XCTAssertTrue(DoctorContactSyncService.historyRecreatedByRemoving(
            existing, providers: [unrelatedName], contacts: [existing]
        ).isEmpty)
    }

    func testKeptInactiveContactStopsBackfillAndDeletedIdentityCatchesLaterHistory() throws {
        let container = try ModelContainer(for: CDLCaseLog.self, LabWorkLog.self, DoctorContact.self,
                                           configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        let suite = "DoctorContactSyncServiceTests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let activity = DoctorActivityStore(defaults: defaults)
        let inactive = DoctorContact(name: "Dr Flora Quill", emailTo: "")
        let noHistory = DoctorContact(name: "Dr Jorian Lark", emailTo: "")
        let id = noHistory.id
        let name = noHistory.name
        context.insert(inactive)
        context.insert(noHistory)
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Quill",
                                  patientId: "TEST, F0001", caseType: "Crown"))
        try context.save()
        activity.setInactive(true, contact: inactive, contacts: [inactive, noHistory])
        let mutation = try activity.captureContactMutation(contacts: [inactive, noHistory], in: context)
        context.delete(noHistory)
        try context.save()
        activity.preserveContactMutation(mutation, contacts: [inactive], deletedContactID: id)
        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, activityStore: activity), 0)

        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: name,
                                  patientId: "TEST, F0002", caseType: "Crown"))
        try context.save()
        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, activityStore: activity), 1)
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        let recreated = try XCTUnwrap(contacts.first { $0.name == name })
        XCTAssertNotEqual(recreated.id, id)
        XCTAssertTrue(activity.resolver(contacts: contacts).isInactive(recreated))
    }

    func testAuthorityStopsBackfillEvenWhereProviderWouldBeCandidate() throws {
        let container = try ModelContainer(for: CDLCaseLog.self, DoctorContact.self,
                                           configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        let suite = "DoctorContactSyncAuthorityTests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let saved = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-authority")
        try saved.updateClinicState { $0.contactFeedEnabled = true }
        let clinic = ClinicSettingsCache(currentStore: { saved })
        context.insert(CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr Lumen Fable",
                                  patientId: "TEST, F0001", caseType: "Crown"))
        try context.save()
        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, clinic: clinic), 0)
        XCTAssertTrue(try context.fetch(FetchDescriptor<DoctorContact>()).isEmpty)
    }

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
