import CoreData
import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class EarlierStoreFinderTests: XCTestCase {
    func testMobileprovisionParserDistinguishesGroupDeclarationsAndInvalidProfiles() throws {
        let xml = try PropertyListSerialization.data(
            fromPropertyList: [
                "Entitlements": [
                    "com.apple.security.application-groups": [
                        "group.synthetic.zeta", "group.synthetic.alpha", "group.synthetic.*",
                        "*", "", "group.synthetic.alpha"
                    ]
                ]
            ],
            format: .xml,
            options: 0
        )
        var profile = Data([0x30, 0xff, 0x00, 0xa7])
        profile.append(xml)
        profile.append(contentsOf: [0x00, 0xff, 0x30])

        XCTAssertEqual(
            EarlierStoreFinder.profileStatus(in: profile),
            .groups(["*", "group.synthetic.*", "group.synthetic.alpha", "group.synthetic.zeta"])
        )
        XCTAssertEqual(EarlierStoreFinder.profileStatus(in: Data("<?xml incomplete".utf8)), .unparseable)
        XCTAssertEqual(EarlierStoreFinder.profileStatus(in: Data("<?xml invalid</plist>".utf8)), .unparseable)
        let noGroups = try PropertyListSerialization.data(fromPropertyList: ["Entitlements": [:]], format: .xml, options: 0)
        XCTAssertEqual(EarlierStoreFinder.profileStatus(in: noGroups), .noGroups)
    }

    @MainActor
    func testFindReadsCopiedStoreAndCompanionsWithoutChangingSource() throws {
        let fileManager = FileManager.default
        let root = fileManager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let home = root.appendingPathComponent("Home", isDirectory: true)
        let appGroup = root.appendingPathComponent("Group", isDirectory: true)
        let support = appGroup.appendingPathComponent("Library/Application Support", isDirectory: true)
        let quarantine = home.appendingPathComponent("Library/Application Support/StoreQuarantine/SyntheticSet", isDirectory: true)
        let documents = home.appendingPathComponent("Documents", isDirectory: true)
        try fileManager.createDirectory(at: support, withIntermediateDirectories: true)
        defer { try? fileManager.removeItem(at: root) }
        try fileManager.createDirectory(at: quarantine, withIntermediateDirectories: true)
        try fileManager.createDirectory(at: documents, withIntermediateDirectories: true)

        let earlier = support.appendingPathComponent("default.store")
        let saved = quarantine.appendingPathComponent("set-aside.store")
        let live = documents.appendingPathComponent("live.store")
        let invalid = documents.appendingPathComponent("invalid.store")
        let liveAlias = documents.appendingPathComponent("alias.store")
        try Data("Invalid synthetic store".utf8).write(to: invalid)
        try fileManager.createSymbolicLink(at: liveAlias, withDestinationURL: live)

        let schema = StoreRecoveryService.schema
        let source = try makeStore(at: earlier, schema: schema)
        let setAside = try makeStore(at: saved, schema: schema)
        let current = try makeStore(at: live, schema: schema)
        let alpha = DoctorContact(name: "Dr Synthetic Alpha", emailTo: "alpha@example.test")
        source.mainContext.insert(alpha)
        source.mainContext.insert(DoctorContact(name: "Dr Synthetic Beta", emailTo: "  "))
        source.mainContext.insert(CDLCaseLog(
            direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic Alpha",
            patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: "CN990012-01"
        ))
        try source.mainContext.save()

        let before = try snapshotStoreMembers(at: earlier)
        let copies = fileManager.temporaryDirectory.appendingPathComponent("EarlierStoreCopies", isDirectory: true)
        let stale = copies.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try fileManager.createDirectory(at: stale, withIntermediateDirectories: true)
        let result = EarlierStoreFinder.find(
            home: home, profileStatus: .groups(["group.synthetic.alpha", "group.synthetic.beta"]),
            appGroups: [.init(id: "group.synthetic.alpha", directory: appGroup), .init(id: "group.synthetic.beta", directory: nil)],
            liveStoreURL: liveAlias
        )
        XCTAssertFalse(fileManager.fileExists(atPath: stale.path))
        XCTAssertEqual(result.profileStatus, .groups(["group.synthetic.alpha", "group.synthetic.beta"]))
        XCTAssertEqual(result.appGroups.map(\.isReachable), [true, false])
        XCTAssertFalse(result.searchIncomplete)
        XCTAssertEqual(result.stores.count, 3)

        let group = try XCTUnwrap(result.stores.first { $0.location == .appGroup })
        XCTAssertEqual(group.groupID, "group.synthetic.alpha")
        let counts = try XCTUnwrap(group.counts)
        XCTAssertGreaterThan(try XCTUnwrap(group.fileSize), 0)
        XCTAssertEqual(group.modifiedAt, before[""]?.modifiedAt)
        XCTAssertEqual(counts.doctorContacts, 2)
        XCTAssertEqual(counts.contactsWithEmail, 1)
        XCTAssertEqual(counts.models.count, StoreRecoveryService.modelTypes.count)
        XCTAssertEqual(counts.models.first { $0.id == "CDLCaseLog" }?.count, 1)
        XCTAssertEqual(result.stores.first { $0.location == .setAside }?.counts?.doctorContacts, 0)
        let unreadable = try XCTUnwrap(result.stores.first { $0.location == .appContainer })
        XCTAssertNil(unreadable.counts)
        let failure = try XCTUnwrap(unreadable.failure)
        XCTAssertEqual(failure.category, .source)
        XCTAssertFalse(failure.domain.isEmpty)
        XCTAssertFalse(failure.message.contains(invalid.lastPathComponent))
        XCTAssertFalse(failure.message.contains(documents.path))

        XCTAssertThrowsError(try EarlierStoreFinder.recoverContacts(from: group, into: current, liveStoreURL: live) { false }) {
            XCTAssertEqual(($0 as? EarlierStoreFinder.Failure)?.category, .recoveryUnavailable)
        }
        XCTAssertEqual(try current.mainContext.fetchCount(FetchDescriptor<DoctorContact>()), 0)
        try fileManager.createDirectory(at: stale, withIntermediateDirectories: true)
        let restored = try EarlierStoreFinder.recoverContacts(from: group, into: current, liveStoreURL: live) { true }
        XCTAssertFalse(fileManager.fileExists(atPath: stale.path))
        XCTAssertEqual(restored, .init(added: 2))
        let readback = ModelContext(current)
        XCTAssertEqual(try readback.fetchCount(FetchDescriptor<DoctorContact>()), 2)
        XCTAssertEqual(try readback.fetchCount(FetchDescriptor<CDLCaseLog>()), 0)
        XCTAssertEqual(try snapshotStoreMembers(at: earlier), before)
        withExtendedLifetime((source, setAside, current)) {}
    }

    @MainActor
    func testContactMergePreservesCurrentValuesAndIsIdempotent() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let context = container.mainContext
        let existing = DoctorContact(
            name: "  DR. SYNTHETIC ALPHA ", emailTo: " ", emailCC: "keep@example.test",
            phone: "555-0101", sendDailyReport: false, preferredTimezone: "America/New_York",
            updatedAt: Date(timeIntervalSince1970: 1)
        )
        existing.clinicAuthorityVersion = 4
        let sameID = DoctorContact(
            name: "Dr Synthetic Renamed", emailTo: "keep-id@example.test",
            sendDailyReport: false, preferredTimezone: "America/New_York"
        )
        context.insert(existing)
        context.insert(sameID)
        try context.save()

        let alpha = DoctorContact(
            name: "Dr Synthetic Alpha", emailTo: "alpha@example.test", emailCC: "former@example.test",
            phone: "555-0102", sendDailyReport: true, preferredTimezone: "America/Chicago"
        )
        alpha.practice = "Synthetic Dental"
        let renamed = DoctorContact(id: sameID.id, name: "Dr Synthetic Former Name", emailTo: "old-id@example.test", phone: "555-0103")
        let beta = DoctorContact(
            name: "Dr Synthetic Beta", emailTo: "beta@example.test", emailCC: "copy@example.test",
            phone: "555-0104", sendDailyReport: false, preferredTimezone: nil
        )
        beta.practice = "Synthetic Dental Two"
        beta.linkedLocalPanColor = "Blue"
        let earlier = [alpha, renamed, beta]
        XCTAssertEqual(try EarlierDoctorContactRecovery.merge(earlier, into: container, hasContactAuthority: false, isClinicManaged: { _ in false }), .init(added: 1, filled: 2))
        XCTAssertEqual(try EarlierDoctorContactRecovery.merge(earlier, into: container, hasContactAuthority: false, isClinicManaged: { _ in false }), .init(unchanged: 3))

        let readback = ModelContext(container)
        defer { withExtendedLifetime(readback) {} }
        let contacts = try readback.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 3)
        let merged = try XCTUnwrap(contacts.first { $0.id == existing.id })
        XCTAssertEqual(merged.name, existing.name)
        XCTAssertEqual(merged.emailTo, alpha.emailTo)
        XCTAssertEqual(merged.emailCC, "keep@example.test")
        XCTAssertEqual(merged.phone, "555-0101")
        XCTAssertEqual(merged.practice, alpha.practice)
        XCTAssertGreaterThan(merged.updatedAt, Date(timeIntervalSince1970: 1))
        XCTAssertFalse(merged.sendDailyReport)
        XCTAssertEqual(merged.preferredTimezone, "America/New_York")
        XCTAssertEqual(merged.clinicAuthorityVersion, 4)
        let matchedByID = try XCTUnwrap(contacts.first { $0.id == sameID.id })
        XCTAssertEqual(matchedByID.name, sameID.name)
        XCTAssertEqual(matchedByID.emailTo, "keep-id@example.test")
        XCTAssertEqual(matchedByID.phone, "555-0103")
        XCTAssertFalse(matchedByID.sendDailyReport)
        XCTAssertEqual(matchedByID.preferredTimezone, "America/New_York")

        let added = try XCTUnwrap(contacts.first { $0.id == beta.id })
        XCTAssertEqual(added.name, beta.name)
        XCTAssertEqual(added.emailTo, beta.emailTo)
        XCTAssertEqual(added.emailCC, beta.emailCC)
        XCTAssertEqual(added.phone, beta.phone)
        XCTAssertEqual(added.practice, beta.practice)
        XCTAssertEqual(added.sendDailyReport, beta.sendDailyReport)
        XCTAssertNil(added.preferredTimezone)
        XCTAssertEqual(added.linkedLocalPanColor, beta.linkedLocalPanColor)
        XCTAssertNil(added.clinicAuthorityScope)
        XCTAssertNil(added.clinicAuthorityVersion)
        XCTAssertNil(added.clinicAuthorityFingerprint)
        XCTAssertNil(added.clinicAuthorityName)
        XCTAssertNil(added.clinicAuthorityValues)
        XCTAssertNil(added.clinicReviewReason)
        XCTAssertNil(added.clinicKeptOnPhoneScope)
    }

    @MainActor
    func testOpenFailureReportsUnderlyingCodesWithoutErrorDescriptions() {
        let detailed = NSError(domain: "SyntheticValidation", code: 17, userInfo: [
            NSLocalizedDescriptionKey: "Synthetic Name"
        ])
        let deeper = NSError(domain: "SyntheticStorage", code: 42)
        let underlying = NSError(domain: "SyntheticDatabase", code: 9, userInfo: [NSUnderlyingErrorKey: deeper])
        let top = NSError(domain: "SyntheticSwiftData", code: 1, userInfo: [
            NSUnderlyingErrorKey: underlying,
            NSDetailedErrorsKey: [detailed],
            NSFilePathErrorKey: "/synthetic/private.store"
        ])

        let failure = EarlierStoreFinder.Failure(.open, error: top)
        XCTAssertTrue(failure.message.contains("SyntheticSwiftData 1"))
        XCTAssertTrue(failure.message.contains("SyntheticDatabase 9"))
        XCTAssertTrue(failure.message.contains("SyntheticStorage 42"))
        XCTAssertTrue(failure.message.contains("SyntheticValidation 17"))
        XCTAssertFalse(failure.message.contains("Synthetic Name"))
        XCTAssertFalse(failure.message.contains("private.store"))
    }

    @MainActor
    func testContactRecoveryKeepsDefaultTimezoneWhenEarlierTimezoneIsBlank() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let placeholder = DoctorContact(name: "Dr Synthetic Alpha", emailTo: "")
        container.mainContext.insert(placeholder)
        try container.mainContext.save()
        let earlier = DoctorContact(
            id: placeholder.id, name: placeholder.name, emailTo: "alpha@example.test", preferredTimezone: " "
        )

        let result = try EarlierDoctorContactRecovery.merge(
            [earlier], into: container, hasContactAuthority: false, isClinicManaged: { _ in false }
        )
        XCTAssertEqual(result, .init(filled: 1))
        let readback = ModelContext(container)
        let restored = try XCTUnwrap(readback.fetch(FetchDescriptor<DoctorContact>()).first)
        XCTAssertEqual(restored.emailTo, earlier.emailTo)
        XCTAssertEqual(restored.preferredTimezone, "America/Chicago")
    }

    @MainActor
    func testRecoveryFillsTitleVariantPlaceholderAndRestoresDailyReportOptOut() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let placeholder = DoctorContact(
            name: "Dr. Synthetic Alpha", emailTo: "", sendDailyReport: true, preferredTimezone: "America/Chicago"
        )
        let earlier = DoctorContact(
            name: "Synthetic Alpha DDS", emailTo: "alpha@example.test", sendDailyReport: false,
            preferredTimezone: "America/Denver"
        )
        container.mainContext.insert(placeholder)
        try container.mainContext.save()

        let result = try EarlierDoctorContactRecovery.merge(
            [earlier], into: container, hasContactAuthority: false
        ) { _ in false }
        XCTAssertEqual(result, .init(filled: 1))
        let readback = ModelContext(container)
        let contacts = try readback.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 1)
        let restored = try XCTUnwrap(contacts.first)
        XCTAssertEqual(restored.id, placeholder.id)
        XCTAssertEqual(restored.name, placeholder.name)
        XCTAssertEqual(restored.emailTo, earlier.emailTo)
        XCTAssertFalse(restored.sendDailyReport)
        XCTAssertEqual(restored.preferredTimezone, "America/Denver")
    }

    @MainActor
    func testRecoveryRefusesWhenNameAndIdentityPointToDifferentContacts() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let nameMatch = DoctorContact(name: "D.R. Synthetic Alpha", emailTo: "")
        let identityMatch = DoctorContact(name: "Synthetic Alpha DDS", emailTo: "")
        container.mainContext.insert(nameMatch)
        container.mainContext.insert(identityMatch)
        try container.mainContext.save()

        let earlier = DoctorContact(name: "Dr. Synthetic Alpha", emailTo: "alpha@example.test")
        let result = try EarlierDoctorContactRecovery.merge(
            [earlier], into: container, hasContactAuthority: false
        ) { _ in false }
        XCTAssertEqual(result, .init(skippedAmbiguous: 1))
        let readback = ModelContext(container)
        XCTAssertEqual(try readback.fetch(FetchDescriptor<DoctorContact>()).map(\.emailTo), ["", ""])
    }

    @MainActor
    func testRecoveryLeavesAmbiguousNameMatchesAlone() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let first = DoctorContact(name: "Dr Synthetic Alpha", emailTo: "")
        let second = DoctorContact(name: " dr synthetic alpha ", emailTo: "")
        container.mainContext.insert(first)
        container.mainContext.insert(second)
        try container.mainContext.save()

        let earlier = DoctorContact(name: "Dr Synthetic Alpha", emailTo: "alpha@example.test")
        XCTAssertEqual(try EarlierDoctorContactRecovery.merge([earlier], into: container, hasContactAuthority: false, isClinicManaged: { _ in false }), .init(skippedAmbiguous: 1))
        let readback = ModelContext(container)
        defer { withExtendedLifetime(readback) {} }
        let contacts = try readback.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 2)
        XCTAssertTrue(contacts.allSatisfy { $0.emailTo.isEmpty })
    }

    @MainActor
    func testRecoverySkipsEarlierClinicAndRemovalRecordsAndCopiesPhoneOnlyContacts() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let managed = DoctorContact(name: "Dr Synthetic Managed", emailTo: "managed@example.test")
        managed.clinicAuthorityScope = "synthetic"
        let removed = DoctorContact(name: "Dr Synthetic Removed", emailTo: "removed@example.test")
        removed.clinicReviewReason = DoctorContact.removedByClinicReason
        let kept = DoctorContact(name: "Dr Synthetic Kept", emailTo: "kept@example.test")
        kept.clinicKeptOnPhoneScope = "synthetic"
        kept.clinicReviewReason = "Synthetic review"
        let flagged = DoctorContact(name: "Dr Synthetic Flagged", emailTo: "flagged@example.test")
        flagged.clinicReviewReason = "Synthetic review"
        let result = try EarlierDoctorContactRecovery.merge(
            [managed, removed, kept, flagged], into: container, hasContactAuthority: false
        ) { _ in false }
        XCTAssertEqual(result, .init(added: 2, skippedClinicManaged: 2))
        let readback = ModelContext(container)
        let contacts = try readback.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(Set(contacts.map(\.id)), Set([kept.id, flagged.id]))
        XCTAssertTrue(contacts.allSatisfy { $0.clinicKeptOnPhoneScope == nil && $0.clinicReviewReason == nil })
    }

    @MainActor
    func testRecoveryProtectsCurrentClinicContactsAndMissingRecordsUnderAuthority() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let managed = DoctorContact(name: "Dr. Synthetic Managed", emailTo: "")
        managed.clinicAuthorityScope = "previous-scope"
        managed.clinicAuthorityName = "Dr Synthetic Alias"
        let removed = DoctorContact(name: "Dr Synthetic Pending", emailTo: "")
        removed.clinicReviewReason = DoctorContact.removedByClinicReason
        let protectedByCache = DoctorContact(name: "Dr Synthetic Protected", emailTo: "")
        let protectedByName = DoctorContact(name: "D.R. Synthetic Alias", emailTo: "")
        let protectedByIdentity = DoctorContact(name: "Synthetic Alias DDS", emailTo: "")
        let flagged = DoctorContact(name: "Dr Synthetic Flagged", emailTo: "")
        flagged.clinicReviewReason = "Synthetic review"
        for doctor in [managed, removed, protectedByCache, protectedByName, protectedByIdentity, flagged] {
            container.mainContext.insert(doctor)
        }
        try container.mainContext.save()

        let earlier = [
            DoctorContact(name: "Dr Synthetic Managed", emailTo: "managed@example.test"),
            DoctorContact(id: protectedByName.id, name: "Dr Synthetic Former 1", emailTo: "alias@example.test"),
            DoctorContact(id: protectedByIdentity.id, name: "Dr Synthetic Former 2", emailTo: "alias-dds@example.test"),
            DoctorContact(id: flagged.id, name: "Dr Synthetic Flagged", emailTo: "flagged@example.test"),
            DoctorContact(id: removed.id, name: "Dr Synthetic Pending", emailTo: "pending@example.test"),
            DoctorContact(id: protectedByCache.id, name: "Dr Synthetic Protected", emailTo: "protected@example.test"),
            DoctorContact(name: "Dr Synthetic Missing", emailTo: "missing@example.test")
        ]
        let protectedID = protectedByCache.id
        let result = try EarlierDoctorContactRecovery.merge(earlier, into: container, hasContactAuthority: true) {
            $0.id == protectedID
        }
        XCTAssertEqual(result, .init(skippedClinicManaged: 6, notRestoredClinicManagesContacts: 1))
        let context = ModelContext(container)
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.count, 6)
        XCTAssertTrue(contacts.allSatisfy { $0.emailTo.isEmpty })
    }

    @MainActor
    func testRecoverySkipsDuplicateEarlierNamesWithAndWithoutCurrentMatches() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        container.mainContext.insert(DoctorContact(name: "Dr Synthetic Alpha", emailTo: ""))
        try container.mainContext.save()

        let earlier = ["Dr. Synthetic Alpha", "Dr Synthetic Alpha", "Dr. Synthetic Beta", "Dr Synthetic Beta"].map {
            DoctorContact(name: $0, emailTo: "synthetic@example.test")
        }
        let result = try EarlierDoctorContactRecovery.merge(earlier, into: container, hasContactAuthority: false) { _ in false }
        XCTAssertEqual(result, .init(skippedAmbiguous: 4))
        let context = ModelContext(container)
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.map(\.emailTo), [""])
    }

    @MainActor
    func testRecoveryReservesCurrentIDBeforeEarlierSortedNameMatch() throws {
        let container = try StoreRecoveryService.makeMemoryContainer()
        let currentID = try XCTUnwrap(UUID(uuidString: "00000000-0000-0000-0000-000000000002"))
        let nameOnlyID = try XCTUnwrap(UUID(uuidString: "00000000-0000-0000-0000-000000000001"))
        container.mainContext.insert(DoctorContact(id: currentID, name: "Dr Synthetic Current", emailTo: ""))
        try container.mainContext.save()

        let earlier = [
            DoctorContact(id: nameOnlyID, name: "Dr. Synthetic Current", emailTo: "wrong@example.test"),
            DoctorContact(id: currentID, name: "Dr Synthetic Former", emailTo: "same-id@example.test")
        ]
        let result = try EarlierDoctorContactRecovery.merge(earlier, into: container, hasContactAuthority: false) { _ in false }
        XCTAssertEqual(result, .init(filled: 1, skippedAmbiguous: 1))
        let context = ModelContext(container)
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(contacts.map(\.emailTo), ["same-id@example.test"])
    }

    @MainActor
    private func makeStore(at url: URL, schema: Schema) throws -> ModelContainer {
        try ModelContainer(for: schema, configurations: [ModelConfiguration(schema: schema, url: url, cloudKitDatabase: .none)])
    }

    private struct StoreMember: Equatable {
        let bytes: Data
        let modifiedAt: Date
    }

    private func snapshotStoreMembers(at store: URL) throws -> [String: StoreMember] {
        var snapshot: [String: StoreMember] = [:]
        for suffix in ["", "-wal", "-shm"] {
            let url = URL(fileURLWithPath: store.path + suffix)
            guard FileManager.default.fileExists(atPath: url.path) else { continue }
            let date = try XCTUnwrap(url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate)
            snapshot[suffix] = StoreMember(bytes: try Data(contentsOf: url), modifiedAt: date)
        }
        return snapshot
    }
}
