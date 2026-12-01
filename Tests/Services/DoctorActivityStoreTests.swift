import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorActivityStoreTests: XCTestCase {
    private let inactiveDate = Date(timeIntervalSince1970: 1_790_000_000)

    func testRoundTripKeepsSameIdentityGroupInactiveWithoutEditingContacts() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let first = DoctorContact(name: "Dr Quinn Ember", emailTo: "quinn@example.test")
            let second = DoctorContact(name: "QUINN EMBER DDS", emailTo: "second@example.test", sendDailyReport: false)
            let contacts = [first, second]
            let originalUpdate = first.updatedAt
            XCTAssertFalse(store.resolver(contacts: contacts).isInactive(first))

            store.setInactive(true, contact: first, contacts: contacts, at: inactiveDate)
            let reopened = DoctorActivityStore(defaults: defaults)
            XCTAssertEqual(reopened.entries, store.entries)
            XCTAssertTrue(reopened.resolver(contacts: contacts).isInactive(first))
            XCTAssertTrue(reopened.resolver(contacts: contacts).isInactive(second))
            XCTAssertEqual(first.updatedAt, originalUpdate)
            XCTAssertTrue(first.sendDailyReport)
            XCTAssertFalse(second.sendDailyReport)

            reopened.setInactive(false, contact: second, contacts: contacts)
            XCTAssertFalse(reopened.resolver(contacts: contacts).isInactive(first))
            XCTAssertFalse(reopened.resolver(contacts: contacts).isInactive(second))
            XCTAssertTrue(DoctorActivityStore(defaults: defaults).entries.isEmpty)
        }
    }

    func testLiveIDWinsOverStaleKeyFallbackAppliesToMissingAndOrphanedIDs() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let original = DoctorContact(name: "Dr Mara Cinder", emailTo: "")
            store.setInactive(true, contact: original, contacts: [original], at: inactiveDate)
            original.name = "Dr Mara Grove"
            let newID = DoctorContact(name: "Dr Mara Cinder", emailTo: "")
            let live = store.resolver(contacts: [original, newID])
            XCTAssertTrue(live.isInactive(original))
            XCTAssertFalse(live.isInactive(newID))
            XCTAssertTrue(store.resolver(contacts: [newID]).isInactive(newID))

            store.reconcile(contacts: [newID])
            XCTAssertEqual(try XCTUnwrap(store.entries.first).contactID, newID.id)
            store.retainDeletedContact(id: newID.id, name: newID.name, inactiveSince: inactiveDate)
            XCTAssertNil(try XCTUnwrap(store.entries.first).contactID)
            XCTAssertTrue(store.resolver(contacts: [newID]).isInactive(newID))
        }
    }

    func testRekeyAndRenamePreserveTimestampAndHistoricalAlias() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let first = DoctorContact(name: "Dr Ari Flint", emailTo: "")
            let linked = DoctorContact(name: "ARI FLINT DDS", emailTo: "")
            store.setInactive(true, contact: first, contacts: [first], at: inactiveDate)
            store.rekey(from: first.id, to: linked)
            XCTAssertEqual(store.entries.first?.contactID, linked.id)
            XCTAssertEqual(store.entries.first?.markedInactiveAt, inactiveDate)

            let oldName = linked.name
            linked.name = "Dr Ari Meadow"
            store.updateName(contact: linked, previousName: oldName, inactiveSince: inactiveDate,
                             providers: [oldName], contactNamesBefore: [oldName], contacts: [linked])
            let recreated = DoctorContact(name: oldName, emailTo: "")
            let activity = store.resolver(contacts: [linked, recreated])
            XCTAssertTrue(activity.isInactive(recreated))
            XCTAssertTrue(activity.isInactive(linked))
            XCTAssertTrue(store.entries.contains { $0.contactID == nil && $0.displayName == oldName })
        }
    }

    func testLocalEditorRenameKeepsEveryNewlyExposedInactiveProviderSpelling() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let container = try ModelContainer(for: CDLCaseLog.self, DoctorContact.self,
                                               configurations: ModelConfiguration(isStoredInMemoryOnly: true))
            let context = ModelContext(container)
            let clinicState = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-clinic")
            let clinic = ClinicSettingsCache(currentStore: { clinicState })
            let doctor = DoctorContact(name: "Dr Flora Quill", emailTo: "")
            let contacts = [doctor]
            let namesBefore = contacts.map(\.name)
            let original = DoctorContactEditorDraft(doctor)
            context.insert(doctor)
            for name in ["Quill", "Flora Q Quill", "Dr Cedar Vale"] {
                context.insert(CDLCaseLog(direction: "Outgoing", status: "completed", provider: name,
                                          patientId: "FICTIONAL, F7501", caseType: "Crown"))
            }
            try context.save()
            let providers = try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.provider)
            store.setInactive(true, contact: doctor, contacts: contacts, at: inactiveDate)

            var renamed = original
            renamed.name = "Dr Flora Moon"
            XCTAssertTrue(renamed.apply(to: doctor, opened: original).isEmpty)
            try context.save()
            XCTAssertTrue(store.updateName(
                contact: doctor, previousName: original.name, inactiveSince: inactiveDate,
                providers: providers, contactNamesBefore: namesBefore, contacts: contacts
            ))
            let aliases = store.entries.filter { $0.contactID == nil }
            XCTAssertEqual(Set(aliases.map(\.displayName)), ["Quill", "Flora Q Quill"])
            XCTAssertEqual(Set(aliases.map(\.markedInactiveAt)), [inactiveDate])
            XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, clinic: clinic), 3)
            let backfilled = try context.fetch(FetchDescriptor<DoctorContact>())
            let resolver = store.resolver(contacts: backfilled)
            XCTAssertEqual(Set(backfilled.filter(resolver.isInactive).map(\.name)),
                           ["Dr Flora Moon", "Quill", "Flora Q Quill"])
        }
    }

    func testRenamingInactiveContactDoesNotReactivateTheOtherMemberOfItsOldIdentityGroup() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let renamed = DoctorContact(name: "Dr Quinn Ember", emailTo: "")
            let other = DoctorContact(name: "QUINN EMBER DDS", emailTo: "")
            let contacts = [renamed, other]
            store.setInactive(true, contact: renamed, contacts: contacts, at: inactiveDate)
            let oldName = renamed.name
            renamed.name = "Dr Quinn Wren"
            store.updateName(contact: renamed, previousName: oldName, inactiveSince: inactiveDate,
                             providers: [], contactNamesBefore: [oldName, other.name], contacts: contacts)
            let activity = store.resolver(contacts: contacts)
            XCTAssertTrue(activity.isInactive(renamed))
            XCTAssertTrue(activity.isInactive(other))
        }
    }

    func testCorruptElementKeepsGoodEntriesAndBlocksOverwrites() throws {
        try withDefaults { defaults in
            let contact = DoctorContact(name: "Dr Jules Tern", emailTo: "")
            let entry = InactiveDoctorEntry(contactID: contact.id, identityKey: "JULES TERN",
                                            displayName: contact.name, markedInactiveAt: inactiveDate)
            let good = try JSONSerialization.jsonObject(with: JSONEncoder().encode(entry))
            let raw = try JSONSerialization.data(withJSONObject: [false, good, ["identityKey": "BROKEN"]])
            defaults.set(raw, forKey: DoctorActivityStore.defaultsKey)

            let store = DoctorActivityStore(defaults: defaults)
            XCTAssertTrue(store.hasLoadFailure)
            XCTAssertEqual(store.entries, [entry])
            XCTAssertTrue(store.resolver(contacts: [contact]).isInactive(contact))
            store.setInactive(false, contact: contact, contacts: [contact])
            store.replace([])
            XCTAssertEqual(defaults.data(forKey: DoctorActivityStore.defaultsKey), raw)
            XCTAssertEqual(store.entries, [entry])
        }
    }

    func testUnreadableBlobIsPreservedAndMissingBlobIsHealthy() throws {
        try withDefaults { defaults in
            XCTAssertFalse(DoctorActivityStore(defaults: defaults).hasLoadFailure)
            let raw = Data("unreadable synthetic content".utf8)
            defaults.set(raw, forKey: DoctorActivityStore.defaultsKey)
            let store = DoctorActivityStore(defaults: defaults)
            let contact = DoctorContact(name: "Dr Ash Vale", emailTo: "")
            XCTAssertTrue(store.hasLoadFailure)
            XCTAssertTrue(store.entries.isEmpty)
            store.setInactive(true, contact: contact, contacts: [contact])
            XCTAssertEqual(defaults.data(forKey: DoctorActivityStore.defaultsKey), raw)
        }
    }

    private func withDefaults(_ test: (UserDefaults) throws -> Void) throws {
        let suite = "DoctorActivityStoreTests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try test(defaults)
    }
}
