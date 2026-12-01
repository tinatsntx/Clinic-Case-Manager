import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorContactDedupeServiceTests: XCTestCase {

    func testStraysKeepInactiveContactsInRoutingButExcludeInactiveCandidatesAndTargets() {
        let inactive = DoctorContact(name: "Dr Zuri Bramble", emailTo: "inactive@example.test")
        let active = DoctorContact(name: "Dr Kian Bramble", emailTo: "active@example.test")
        let ambiguous = DoctorContact(name: "Bramble", emailTo: "")
        let inactiveTarget = DoctorContact(name: "Zuri Z Bramble", emailTo: "")
        let inactiveStray = DoctorContact(name: "Kian K Bramble", emailTo: "")
        let tieContacts = [inactive, active, ambiguous]
        let entries = [inactive, inactiveStray].map {
            InactiveDoctorEntry(contactID: $0.id, identityKey: DoctorActivityResolver.identityKey($0.name),
                                displayName: $0.name, markedInactiveAt: .distantPast)
        }
        XCTAssertTrue(DoctorContactDedupeService.strayContacts(
            in: tieContacts, activity: .init(entries: entries, contacts: tieContacts)
        ).isEmpty)
        let contacts = [inactive, active, inactiveTarget, inactiveStray]
        XCTAssertTrue(DoctorContactDedupeService.strayContacts(
            in: contacts, activity: .init(entries: entries, contacts: contacts)
        ).isEmpty)
    }

    func testMergingInactiveLantarnPreservesSurnameHistoryAndStopsBackfill() throws {
        let container = try makeReportContainer()
        let context = ModelContext(container)
        let suite = "DoctorDedupeActivityTests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = DoctorActivityStore(defaults: defaults)
        let primary = DoctorContact(name: "Dr Jules Lantern", emailTo: "primary@example.test")
        let duplicate = DoctorContact(name: "Dr Jules Lantarn", emailTo: "")
        let duplicateID = duplicate.id
        let contacts = [primary, duplicate]
        for doctor in contacts { context.insert(doctor) }
        let sentAt = Date()
        let row = CDLCaseLog(date: sentAt, direction: "Outgoing", status: "at-CDL", provider: "Lantarn",
                             patientId: "FICTIONAL, F7309", caseType: "Crown", sentToCdlAt: sentAt)
        context.insert(row)
        try context.save()

        store.setInactive(true, contact: duplicate, contacts: contacts, at: .distantPast)
        XCTAssertTrue(DoctorContactDedupeService.suggestions(from: contacts, activity: store.resolver(contacts: contacts)).isEmpty)
        store.setInactive(true, contact: primary, contacts: contacts)
        XCTAssertFalse(DoctorContactDedupeService.suggestions(from: contacts, activity: store.resolver(contacts: contacts)).isEmpty)
        XCTAssertTrue(store.resolver(contacts: contacts).isInactive(providerName: "Lantarn"))

        try DoctorContactDedupeService.merge(primary: primary, duplicate: duplicate, in: context, activityStore: store)
        XCTAssertEqual(try context.fetch(FetchDescriptor<DoctorContact>()).map(\.id), [primary.id])
        XCTAssertFalse(store.entries.contains { $0.contactID == duplicateID })
        XCTAssertEqual(store.resolver(contacts: [primary]).markedInactiveAt(for: primary), .distantPast)
        let activity = store.resolver(contacts: [primary])
        XCTAssertEqual(activity.markedInactiveAt(forProvider: "Lantarn"), .distantPast)
        XCTAssertEqual(store.entries.first(where: { $0.identityKey == "LANTARN" })?.blocksBackfill, true)
        let clinicState = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-clinic")
        let clinic = ClinicSettingsCache(currentStore: { clinicState })
        XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, clinic: clinic, activityStore: store), 0)
        let interval = ExecutiveReportPeriod.month.interval(anchorDate: sentAt)
        let workload = OperationalReportingService.buildProviderRows(cdlRows: [row], labRows: [], interval: interval) {
            activity.isHidden(providerName: $0, periodStart: interval.start)
        }
        XCTAssertTrue(workload.visible.isEmpty)
        XCTAssertEqual(workload.hidden.map(\.doctorName), ["Lantarn"])
    }

    func testSuggestionsFindLikelyDuplicateDoctorNames() {
        let a = DoctorContact(name: "Dr Phu Tran", emailTo: "a@example.com")
        let b = DoctorContact(name: "PHU TRAN", emailTo: "")
        let c = DoctorContact(name: "Karen Cao", emailTo: "")

        let suggestions = DoctorContactDedupeService.suggestions(from: [a, b, c], activity: .init(entries: [], contacts: []))
        XCTAssertEqual(suggestions.count, 1)
        XCTAssertEqual(suggestions.first?.primary.name, "Dr Phu Tran")
        XCTAssertEqual(suggestions.first?.duplicate.name, "PHU TRAN")
    }

    func testStrayContactIsAnEmailLessSpellingOfAnEmailedDoctor() {
        let doctor = DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com")
        let stray = DoctorContact(name: "Tran", emailTo: "")
        let unrelated = DoctorContact(name: "Karen Cao", emailTo: "")

        let strays = DoctorContactDedupeService.strayContacts(in: [doctor, stray, unrelated], activity: .init(entries: [], contacts: []))

        XCTAssertEqual(strays.map(\.stray.name), ["Tran"])
        XCTAssertEqual(strays.first?.doctor.name, "Dr Phu Tran")
        XCTAssertEqual(DoctorContactDedupeService.suggestions(from: [doctor, stray, unrelated], activity: .init(entries: [], contacts: [])).first?.duplicate.name, "Tran")
    }

    func testDistinctDoctorsAndAmbiguousSpellingsAreNotStray() {
        let tran = DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com")
        let otherTran = DoctorContact(name: "Dr Anh Tran", emailTo: "")
        XCTAssertTrue(DoctorContactDedupeService.strayContacts(in: [tran, otherTran], activity: .init(entries: [], contacts: [])).isEmpty)

        let jane = DoctorContact(name: "Dr Jane Smith", emailTo: "jane@example.com")
        let john = DoctorContact(name: "Dr John Smith", emailTo: "john@example.com")
        let smith = DoctorContact(name: "Smith", emailTo: "")
        XCTAssertTrue(DoctorContactDedupeService.strayContacts(in: [jane, john, smith], activity: .init(entries: [], contacts: [])).isEmpty)
    }

    func testMergingStrayContactsReturnsTheirCasesToTheCombinedReport() throws {
        let container = try makeReportContainer()
        let context = ModelContext(container)
        let doctor = DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com")
        context.insert(doctor)
        context.insert(DoctorContact(name: "Tran", emailTo: ""))
        context.insert(DoctorContact(name: "P Tran", emailTo: ""))
        let reportDate = Date(timeIntervalSince1970: 1_790_690_400)
        context.insert(
            CDLCaseLog(
                direction: "Outgoing",
                status: "at-CDL",
                provider: "Tran",
                patientId: "SYNTHETIC, S0001",
                caseType: "Crown",
                sentToCdlAt: reportDate.addingTimeInterval(-86_400),
                docCaseId: "CN-STRAY-1"
            )
        )
        try context.save()

        func combinedCaseNumbers() throws -> [String] {
            let report = DoctorDailyReportService.buildConsolidatedReport(
                doctors: try context.fetch(FetchDescriptor<DoctorContact>()),
                cases: try context.fetch(FetchDescriptor<CDLCaseLog>()),
                logs: [],
                reportDate: reportDate,
                resendOverride: false,
                isInactive: { _ in false },
                isInactiveProvider: { _ in false }
            )
            return report?.snapshots.flatMap { $0.atCDL.map(\.caseNumber) } ?? []
        }
        XCTAssertEqual(try combinedCaseNumbers(), [])

        // "Tran" ties "P Tran" and "Dr Phu Tran" until "P Tran" is merged.
        XCTAssertEqual(try DoctorContactDedupeService.mergeStrayContacts(in: context), 2)

        XCTAssertEqual(try context.fetch(FetchDescriptor<DoctorContact>()).map(\.name), ["Dr Phu Tran"])
        XCTAssertEqual(try combinedCaseNumbers(), ["CN-STRAY-1"])
    }

    func testMergingStrayContactsKeepsTheDoctorsDailyReportChoice() throws {
        let container = try makeReportContainer()
        let context = ModelContext(container)
        let doctor = DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com", sendDailyReport: false)
        context.insert(doctor)
        context.insert(DoctorContact(name: "Tran", emailTo: "", sendDailyReport: true))
        try context.save()

        XCTAssertEqual(try DoctorContactDedupeService.mergeStrayContacts(in: context), 1)

        XCTAssertFalse(doctor.sendDailyReport)
        XCTAssertEqual(try DoctorContactDedupeService.mergeStrayContacts(in: context), 0)
    }

    private func makeReportContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self, CaseRecord.self, TaskItem.self,
            CaseNote.self, Appointment.self, CDLCaseLog.self,
            LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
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
