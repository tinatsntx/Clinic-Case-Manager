import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorActivityStoreTests: XCTestCase {
    func testNewCaseBadgeUsesCreationTimeAndUnambiguousRoutingAcrossAllContacts() {
        let inactive = DoctorContact(name: "Dr Elara Wren", emailTo: "")
        let active = DoctorContact(name: "Dr Niko Wren", emailTo: "")
        let markedAt = Date(timeIntervalSince1970: 1_000)
        let key = DoctorActivityResolver.identityKey(inactive.name)
        let entry = InactiveDoctorEntry(
            contactID: inactive.id, identityKey: key, displayName: inactive.name, markedInactiveAt: markedAt
        )
        let resolver = DoctorActivityResolver(entries: [entry], contacts: [inactive, active])

        func row(_ provider: String, createdOffset: TimeInterval) -> CDLCaseLog {
            CDLCaseLog(
                date: markedAt.addingTimeInterval(-createdOffset),
                direction: "Outgoing", status: "completed", provider: provider,
                patientId: "FICTIONAL, F1234", caseType: "Crown",
                createdAt: markedAt.addingTimeInterval(createdOffset)
            )
        }

        let withoutNewCase = [
            row(inactive.name, createdOffset: -1),
            row(inactive.name, createdOffset: 0),
            row("Wren", createdOffset: 1),
            row(active.name, createdOffset: 1)
        ]
        XCTAssertTrue(resolver.contactKeysWithNewCases(in: withoutNewCase).isEmpty)
        XCTAssertEqual(resolver.contactKeysWithNewCases(in: [row(inactive.name, createdOffset: 1)]), [key])
        XCTAssertEqual(
            resolver.contactKeysWithNewCases(in: withoutNewCase + [
                row("E Wren", createdOffset: 1),
                row("E Wren", createdOffset: -2)
            ]),
            [key]
        )
    }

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
            store.preserveContactMutation(
                .init(before: .init([newID]), providerNames: []), contacts: [], deletedContactID: newID.id
            )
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
            store.preserveContactMutation(
                .init(before: .init([first]), providerNames: []), contacts: [linked], rekeys: [first.id: linked.id]
            )
            XCTAssertEqual(store.entries.first?.contactID, linked.id)
            XCTAssertEqual(store.entries.first?.markedInactiveAt, inactiveDate)

            let oldName = linked.name
            let mutation = DoctorActivityStore.ContactMutation(before: .init([linked]), providerNames: [oldName])
            linked.name = "Dr Ari Meadow"
            store.preserveContactMutation(mutation, contacts: [linked])
            let recreated = DoctorContact(name: oldName, emailTo: "")
            let activity = store.resolver(contacts: [linked, recreated])
            XCTAssertTrue(activity.isInactive(recreated))
            XCTAssertTrue(activity.isInactive(linked))
            XCTAssertTrue(store.entries.contains { $0.contactID == nil && $0.displayName == oldName })
        }
    }

    func testReplayingTheSameRekeyDoesNotStackEntries() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let first = DoctorContact(name: "Dr Ari Flint", emailTo: "")
            let linked = DoctorContact(name: "ARI FLINT DDS", emailTo: "")
            store.setInactive(true, contact: first, contacts: [first], at: inactiveDate)
            let mutation = DoctorActivityStore.ContactMutation(before: .init([first]), providerNames: [])
            store.preserveContactMutation(mutation, contacts: [linked], rekeys: [first.id: linked.id])
            store.preserveContactMutation(mutation, contacts: [linked], rekeys: [first.id: linked.id])
            XCTAssertEqual(store.entries.count, 1)
            XCTAssertEqual(store.entries.first?.contactID, linked.id)
            XCTAssertEqual(store.entries.first?.markedInactiveAt, inactiveDate)
        }
    }

    func testCoalescedKeepsEarliestDateAndDistinctEntries() {
        let id = UUID()
        let later = inactiveDate.addingTimeInterval(3_600)
        let entries = [
            InactiveDoctorEntry(contactID: id, identityKey: "ARI FLINT", displayName: "Dr Ari Flint", markedInactiveAt: later),
            InactiveDoctorEntry(contactID: id, identityKey: "ARI FLINT", displayName: "Dr Ari Flint", markedInactiveAt: inactiveDate),
            InactiveDoctorEntry(contactID: nil, identityKey: "ARI FLINT", displayName: "Dr Ari Flint", markedInactiveAt: later),
        ]
        let result = DoctorActivityStore.coalesced(entries)
        XCTAssertEqual(result.count, 2)
        XCTAssertEqual(result.first { $0.contactID == id }?.markedInactiveAt, inactiveDate)
    }

    func testLocalEditorRenameKeepsEveryNewlyExposedInactiveProviderSpelling() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let container = try ModelContainer(for: CDLCaseLog.self, LabWorkLog.self, DoctorContact.self,
                                               configurations: ModelConfiguration(isStoredInMemoryOnly: true))
            let context = ModelContext(container)
            let clinicState = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-clinic")
            let clinic = ClinicSettingsCache(currentStore: { clinicState })
            let doctor = DoctorContact(name: "Dr Flora Quill", emailTo: "")
            let contacts = [doctor]
            let original = DoctorContactEditorDraft(doctor)
            context.insert(doctor)
            for name in ["Quill", "Flora Q Quill", "Dr Cedar Vale"] {
                context.insert(CDLCaseLog(direction: "Outgoing", status: "completed", provider: name,
                                          patientId: "FICTIONAL, F7501", caseType: "Crown"))
            }
            try context.save()
            store.setInactive(true, contact: doctor, contacts: contacts, at: inactiveDate)

            let mutation = try store.captureContactMutation(contacts: contacts, in: context)
            var renamed = original
            renamed.name = "Dr Flora Moon"
            XCTAssertTrue(renamed.apply(to: doctor, opened: original).isEmpty)
            try context.save()
            XCTAssertTrue(store.preserveContactMutation(mutation, contacts: contacts))
            let aliases = store.entries.filter { $0.contactID == nil }
            XCTAssertEqual(Set(aliases.map(\.displayName)), ["Quill", "Flora Q Quill"])
            XCTAssertEqual(Set(aliases.map(\.markedInactiveAt)), [inactiveDate])
            let reopened = DoctorActivityStore(defaults: defaults)
            XCTAssertEqual(DoctorContactSyncService.backfillFromCases(in: context, clinic: clinic, activityStore: reopened), 1)
            let backfilled = try context.fetch(FetchDescriptor<DoctorContact>())
            let resolver = reopened.resolver(contacts: backfilled)
            XCTAssertEqual(Set(backfilled.map(\.name)), ["Dr Flora Moon", "Dr Cedar Vale"])
            XCTAssertTrue(resolver.isInactive(providerName: "Quill"))
            XCTAssertTrue(resolver.isInactive(providerName: "Flora Q Quill"))
        }
    }

    func testRenamingInactiveContactDoesNotReactivateTheOtherMemberOfItsOldIdentityGroup() throws {
        try withDefaults { defaults in
            let store = DoctorActivityStore(defaults: defaults)
            let renamed = DoctorContact(name: "Dr Quinn Ember", emailTo: "")
            let other = DoctorContact(name: "QUINN EMBER DDS", emailTo: "")
            let contacts = [renamed, other]
            store.setInactive(true, contact: renamed, contacts: contacts, at: inactiveDate)
            let mutation = DoctorActivityStore.ContactMutation(before: .init(contacts), providerNames: [])
            renamed.name = "Dr Quinn Wren"
            store.preserveContactMutation(mutation, contacts: contacts)
            let activity = store.resolver(contacts: contacts)
            XCTAssertTrue(activity.isInactive(renamed))
            XCTAssertTrue(activity.isInactive(other))
        }
    }

    func testPreservedEntriesKeepInactiveHistoryAcrossContactSets() {
        let inactive = DoctorContact(name: "Dr Ari Flint", emailTo: "")
        let similar = DoctorContact(name: "Dr Ari F Flint", emailTo: "")
        let tied = DoctorContact(name: "Dr Cora Flint", emailTo: "")
        let renamed = DoctorContact(id: inactive.id, name: "Dr Ari Meadow", emailTo: "")
        let replacement = DoctorContact(name: "Flint", emailTo: "")
        let entry = InactiveDoctorEntry(contactID: inactive.id, identityKey: "ARI FLINT",
                                        displayName: inactive.name, markedInactiveAt: inactiveDate)
        let providers = ["Dr Ari Flint", "ARI FLINT DDS", "Flint", "Dr Cora Flint", "Dr Rowan Pine"]
        let scenarios: [(label: String, before: [DoctorContact], after: [DoctorContact], aliases: Set<String>)] = [
            ("rename with active fuzzy route", [inactive, similar], [renamed, similar], ["ARI FLINT"]),
            ("rename with no old route", [inactive], [renamed], ["ARI FLINT", "FLINT"]),
            ("new tie", [inactive], [inactive, tied], ["FLINT"]),
            ("new exact route", [inactive], [inactive, replacement], ["FLINT"]),
            ("same routes", [inactive], [inactive], []),
        ]

        for scenario in scenarios {
            let before = DoctorActivityResolver(entries: [entry], contacts: scenario.before)
            let after = DoctorActivityResolver.ContactSnapshot(scenario.after)
            let updated = DoctorActivityResolver.preservedEntries(
                before: before, after: after, entries: [entry], providerNames: providers
            )
            let aliases = updated.filter { $0.contactID == nil }
            XCTAssertEqual(Set(aliases.map(\.identityKey)), scenario.aliases, scenario.label)
            XCTAssertEqual(aliases.count, scenario.aliases.count, scenario.label)
            XCTAssertTrue(aliases.allSatisfy { $0.markedInactiveAt == inactiveDate && $0.blocksBackfill == true }, scenario.label)
            let resolved = DoctorActivityResolver(entries: updated, snapshot: after)
            for provider in providers where before.isInactive(providerName: provider) {
                XCTAssertEqual(resolved.markedInactiveAt(forProvider: provider), inactiveDate, "\(scenario.label): \(provider)")
            }
            XCTAssertFalse(resolved.isInactive(providerName: "Dr Rowan Pine"), scenario.label)
            XCTAssertEqual(
                DoctorActivityResolver.preservedEntries(before: before, after: after, entries: updated, providerNames: providers),
                updated, scenario.label
            )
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
            let container = try ModelContainer(
                for: DoctorContact.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true)
            )
            XCTAssertThrowsError(try store.captureContactMutation(contacts: [contact], in: ModelContext(container))) { error in
                XCTAssertTrue(error is DoctorActivityStore.ContactMutationError)
            }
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
