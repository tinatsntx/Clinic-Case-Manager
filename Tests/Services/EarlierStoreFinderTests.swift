import CoreData
import Foundation
import SQLite3
import SwiftData
import SwiftUI
import UIKit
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
        XCTAssertEqual(group.historyAccess, .available)
        let counts = try XCTUnwrap(group.counts)
        XCTAssertGreaterThan(try XCTUnwrap(group.fileSize), 0)
        XCTAssertEqual(group.modifiedAt, before[""]?.modifiedAt)
        XCTAssertEqual(counts.doctorContacts, 2)
        XCTAssertEqual(counts.contactsWithEmail, 1)
        XCTAssertEqual(counts.models.count, StoreRecoveryService.modelTypes.count)
        XCTAssertEqual(counts.models.first { $0.id == "CDLCaseLog" }?.count, 1)
        XCTAssertEqual(result.stores.first { $0.location == .setAside }?.counts?.doctorContacts, 0)
        let unreadable = try XCTUnwrap(result.stores.first { $0.location == .appContainer })
        XCTAssertEqual(unreadable.historyAccess, .unavailable)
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
    func testStoreMissingAnEntityNeedsUpgradeForHistoryButCanRecoverContacts() async throws {
        let manager = FileManager.default
        let root = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let documents = root.appendingPathComponent("Documents", isDirectory: true)
        try manager.createDirectory(at: documents, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: root) }
        let sourceURL = documents.resolvingSymlinksInPath().appendingPathComponent("earlier.store")
        let liveURL = documents.appendingPathComponent("live.store")
        let olderSchema = Schema(StoreRecoveryService.modelTypes.filter {
            ObjectIdentifier($0) != ObjectIdentifier(OperationalAsset.self)
        })
        let source = try makeStore(at: sourceURL, schema: olderSchema)
        source.mainContext.insert(DoctorContact(name: "Synthetic Upgrade", emailTo: "upgrade@example.test"))
        try source.mainContext.save()
        let before = try snapshotStoreMembers(at: sourceURL)
        let live = try makeStore(at: liveURL, schema: StoreRecoveryService.schema)
        let inspection = EarlierStoreFinder.find(home: root, profileStatus: .noGroups, appGroups: [],
                                                 liveStoreURL: liveURL, historySchema: live.schema)
        let store = try XCTUnwrap(inspection.stores.first)
        XCTAssertEqual(store.historyAccess, .needsUpgrade)
        XCTAssertEqual(store.counts?.doctorContacts, 1)
        XCTAssertNil(store.failure)
        let reader = EarlierStoreFinder.historyReader(for: store, live: live, liveStoreURL: liveURL)
        do {
            _ = try await reader.read(.notes)
            XCTFail("Opening the pristine store read-only should require migration")
        } catch {
            XCTAssertEqual((error as? EarlierStoreFinder.Failure)?.category, .open)
        }
        await reader.close()
        let result = try EarlierStoreFinder.recoverContacts(from: store, into: live, liveStoreURL: liveURL) { true }
        XCTAssertEqual(result.added, 1)
        XCTAssertEqual(try ModelContext(live).fetch(FetchDescriptor<DoctorContact>()).map(\.emailTo), ["upgrade@example.test"])
        XCTAssertEqual(try snapshotStoreMembers(at: sourceURL), before)
        withExtendedLifetime(source) {}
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
    func testHistoryUsesOpenLabStatusAndExcludesArchivedJobs() async throws {
        var expectedOpen = Set<UUID>()
        var allJobs = 0
        try await withHistoryVisit { earlier, _ in
            for status in LabWorkStatus.allCases {
                for archived in [false, true] {
                    let job = LabWorkLog(
                        doctorName: "Synthetic doctor", patientDisplayKey: "SYNTHETIC, S0001",
                        taskTypeKeys: [], statusKey: status.rawValue, isArchived: archived
                    )
                    earlier.insert(job)
                    if [.received, .inProgress, .onHold, .sentOut].contains(status) && !archived {
                        expectedOpen.insert(job.id)
                    }
                    allJobs += 1
                }
            }
        } check: { visit in
            let unfinished = try await visit.page(.unfinished)
            XCTAssertEqual(unfinished.unfinishedCount, expectedOpen.count)
            XCTAssertEqual(Set(unfinished.rows.map(\.id)), expectedOpen)
            let all = try await visit.page(.lab)
            XCTAssertEqual(all.rows.count, allJobs)
        }
    }

    @MainActor
    func testHistoryResolvesEarlierPatientsAndSearchesAllLabPages() async throws {
        let patientID = UUID()
        let firstJobID = UUID()
        let secondJobID = UUID()
        let stamp = Date(timeIntervalSince1970: 100)
        try await withHistoryVisit { earlier, live in
            earlier.insert(Patient(id: patientID, firstName: "Fictional", lastName: "Earlier", last4: "0001"))
            live.insert(Patient(id: patientID, firstName: "Fictional", lastName: "Current", last4: "0001"))
            for index in 0..<100 {
                earlier.insert(LabWorkLog(
                    receivedAt: stamp.addingTimeInterval(Double(index)), doctorName: "Other doctor",
                    patientDisplayKey: "OTHER, O0002", taskTypeKeys: []
                ))
            }
            for (id, time) in [(firstJobID, 2.0), (secondJobID, 1.0)] {
                earlier.insert(LabWorkLog(
                    id: id, receivedAt: stamp.addingTimeInterval(-time), doctorName: "Synthetic doctor",
                    patientDisplayKey: "HISTORIC, H0003", patientRecordID: patientID, taskTypeKeys: [],
                    linkedCDLCaseNumber: "SYN-001"
                ))
            }
            earlier.insert(Appointment(patientID: patientID, startsAt: stamp, location: "Room A", purpose: "Trial fitting"))
            earlier.insert(CaseNote(patientID: patientID, text: "Synthetic note", createdAt: stamp))
            earlier.insert(CaseRecord(patientID: patientID, title: "Synthetic case", status: .closed, openedAt: stamp, closedAt: stamp))
            earlier.insert(Appointment(startsAt: stamp.addingTimeInterval(-1)))
            earlier.insert(CaseNote(patientID: UUID(), text: "Unlinked synthetic note", createdAt: stamp.addingTimeInterval(-1)))
        } check: { visit in
            for query in ["synthetic doctor", "historic", "SYN-001", "Fictional Earlier"] {
                let jobs = try await visit.page(.lab, search: query)
                XCTAssertEqual(jobs.rows.map(\.id), [secondJobID, firstJobID])
                XCTAssertEqual(jobs.rows.first?.title, "HISTORIC, H0003")
            }
            let noMatch = try await visit.page(.lab, search: "Fictional Current")
            XCTAssertTrue(noMatch.rows.isEmpty)
            let appointments = try await visit.page(.appointments)
            XCTAssertEqual(appointments.rows.map(\.title), ["Fictional Earlier", "No patient recorded"])
            XCTAssertEqual(appointments.rows.first?.fields.first { $0.label == "Location" }?.value, "Room A")
            let notes = try await visit.page(.notes)
            XCTAssertEqual(notes.rows.map(\.title), ["Fictional Earlier", "Patient missing from earlier data"])
            XCTAssertEqual(notes.rows.first?.fields.first { $0.label == "Note" }?.value, "Synthetic note")
            let cases = try await visit.page(.cases)
            XCTAssertEqual(cases.rows.first?.title, "Synthetic case")
            XCTAssertEqual(cases.rows.first?.fields.first { $0.label == "Patient" }?.value, "Fictional Earlier")
            XCTAssertEqual(cases.rows.first?.fields.first { $0.label == "Status" }?.value, "closed")
        }
    }

    @MainActor
    func testHistoryComparesAllFourUUIDKeyPathsAcrossFetchBatches() async throws {
        let stamp = Date(timeIntervalSince1970: 100)
        let shared = (0...EarlierHistoryReader.pageSize).map { _ in UUID() }
        try await withHistoryVisit { earlier, live in
            for (context, isEarlier) in [(earlier, true), (live, false)] {
                let ordered = isEarlier ? shared : Array(shared.reversed())
                for id in ordered + [UUID()] {
                    let different = id == shared.last && !isEarlier
                    context.insert(Patient(
                        id: id, firstName: "Synthetic", lastName: "Patient", phone: different ? "555-0101" : nil,
                        createdAt: stamp, updatedAt: stamp
                    ))
                    context.insert(TaskItem(id: id, title: "Synthetic task", dueDate: different ? stamp : nil, createdAt: stamp, updatedAt: stamp))
                    context.insert(CDLCaseLog(
                        id: id, date: stamp, direction: "Outgoing", status: "at-CDL", provider: "Synthetic",
                        patientId: "SYNTHETIC, S0001", caseType: "Crown", photoRecords: different ? ["synthetic-photo"] : nil,
                        createdAt: stamp, updatedAt: stamp
                    ))
                    context.insert(OperationalAsset(
                        id: id, createdAt: stamp, updatedAt: stamp, name: "Synthetic asset", category: .other,
                        repeatedIssueCount: different ? 1 : 0
                    ))
                }
            }
        } check: { visit in
            let comparison = try await visit.page(.comparison)
            XCTAssertTrue(comparison.rows.isEmpty)
            XCTAssertEqual(comparison.comparisons, ["Patients", "Tasks", "CDL cases", "Operational assets"].map {
                EarlierHistoryComparison(id: $0, earlierOnly: 1, currentOnly: 1, shared: shared.count, sharedButDifferent: 1)
            })
        }
    }

    @MainActor
    func testHistoryPages1566ReportsWithTiedDatesAndReturnsOnlyRecipientCounts() async throws {
        let stamp = Date(timeIntervalSince1970: 100)
        let doctorID = UUID()
        var expected: [(id: UUID, day: Int)] = []
        try await withHistoryVisit { earlier, live in
            for index in 0..<1566 {
                let day = index / 43
                let reportDate = stamp.addingTimeInterval(Double(day) * 86400)
                let row = DoctorDailyReportLog(
                    doctorID: doctorID, doctorName: "Synthetic doctor", reportDate: reportDate, sentAt: reportDate,
                    sentTo: "a@example.test, ; B@example.test; a@example.test", status: "failed",
                    errorMessage: "Mailbox for Fictional Recipient (555-0102) rejected <a@example.test>"
                )
                expected.append((row.id, day))
                earlier.insert(row)
            }
            live.insert(DoctorDailyReportLog(
                doctorID: doctorID, doctorName: "Synthetic doctor", reportDate: stamp, sentTo: "", status: "sent"
            ))
        } check: { visit in
            var ids: [UUID] = []
            var offset = 0
            repeat {
                let page = try await visit.page(.reports, offset: offset)
                XCTAssertLessThanOrEqual(page.rows.count, EarlierHistoryReader.pageSize)
                let row = try XCTUnwrap(page.rows.first)
                XCTAssertEqual(row.fields.first { $0.label == "Recipients" }?.value, "2")
                XCTAssertEqual(row.fields.first { $0.label == "Error" }?.value, "Send failed")
                XCTAssertFalse(row.fields.contains {
                    $0.value.contains("@") || $0.value.contains("Fictional Recipient") || $0.value.contains("555-0102")
                })
                ids.append(contentsOf: page.rows.map(\.id))
                guard let next = page.nextOffset else { break }
                XCTAssertEqual(next, offset + EarlierHistoryReader.pageSize)
                guard next > offset else { return XCTFail("Paging did not advance") }
                offset = next
            } while ids.count <= expected.count
            let sorted = expected.sorted { $0.day == $1.day ? $0.id < $1.id : $0.day > $1.day }
            XCTAssertEqual(ids, sorted.map { $0.id })
        }
    }

    @MainActor
    func testLeavingActiveSceneDropsIdleVisitAndRequiresEngineeringAccessToReopen() async throws {
        let patientID = UUID()
        try await withHistoryVisit { earlier, _ in
            earlier.insert(Patient(id: patientID, firstName: "Fictional", lastName: "Earlier", last4: "0001"))
            earlier.insert(LabWorkLog(
                doctorName: "Synthetic doctor", patientDisplayKey: "EARLIER, F0001",
                patientRecordID: patientID, taskTypeKeys: []
            ))
        } check: { visit in
            let original = try historyCopyNames()
            var visitDirectories = Set<String>()
            for phase in [ScenePhase.inactive, .background] {
                weak var reader: EarlierHistoryReader?
                await visit.update(.active) {
                    let fresh = visit.makeReader()
                    reader = fresh
                    return fresh
                }?.value
                let row = try XCTUnwrap(visit.model.page?.rows.first)
                XCTAssertEqual(row.fields.first { $0.label == "Patient name" }?.value, "Fictional Earlier")
                XCTAssertNotNil(reader)
                let opened = try historyCopyNames()
                let added = opened.subtracting(original)
                XCTAssertEqual(added.count, 1)
                XCTAssertTrue(visitDirectories.isDisjoint(with: added))
                visitDirectories.formUnion(added)
                XCTAssertEqual(try historyCopies.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
                // Check phone data may rescan while this visit owns the history copy.
                _ = EarlierStoreFinder.find(
                    home: visit.sourceURL.deletingLastPathComponent().deletingLastPathComponent(),
                    profileStatus: .noGroups, appGroups: [], liveStoreURL: visit.liveURL
                )
                _ = try await visit.page(.lab, search: "Fictional Earlier")
                XCTAssertEqual(try historyCopyNames(), opened)

                let closing = visit.update(phase)
                XCTAssertNil(visit.model.page)
                XCTAssertNil(visit.model.request)
                XCTAssertNil(visit.model.errorMessage)
                await closing?.value
                XCTAssertNil(reader, "The patient cache must be released with its reader")
                XCTAssertEqual(try historyCopyNames(), original)
                XCTAssertNil(visit.update(.active, showsEngineering: false))
                XCTAssertNil(visit.model.page)
                XCTAssertEqual(try historyCopyNames(), original)
            }
        }
    }

    @MainActor
    func testLockedForegroundAndCancelledAuthenticationNeverReopenHistory() async throws {
        try await withHistoryVisit { earlier, _ in
            earlier.insert(CaseNote(text: "Synthetic locked note"))
        } check: { visit in
            let original = try historyCopyNames()
            var lock = AppLockState()
            lock.transition(to: .active)
            lock.completeAuthentication(succeeded: true)
            let request = EarlierHistoryRequest(section: .notes)
            await visit.update(.active, isUnlocked: lock.isUnlocked, request: request)?.value
            XCTAssertEqual(visit.model.page?.rows.count, 1)
            XCTAssertEqual(try historyCopyNames().subtracting(original).count, 1)
            lock.transition(to: .background)
            await visit.update(.background, isUnlocked: lock.isUnlocked)?.value
            lock.transition(to: .active)
            XCTAssertTrue(lock.takeAutomaticAttempt())
            @MainActor func assertLocked() throws {
                XCTAssertNil(visit.update(.active, isUnlocked: lock.isUnlocked, request: request) {
                    XCTFail("A locked scene must not construct a reader")
                    return visit.makeReader()
                })
                XCTAssertNil(visit.model.request)
                XCTAssertNil(visit.model.page)
                XCTAssertEqual(try historyCopyNames(), original)
            }
            try assertLocked()
            lock.completeAuthentication(succeeded: false)
            try assertLocked()
            XCTAssertFalse(lock.takeAutomaticAttempt())
        }
    }

    private actor DelayedHistoryReader: EarlierHistoryReading {
        let started: XCTestExpectation
        private var released = false
        private var continuation: CheckedContinuation<Void, Never>?

        init(started: XCTestExpectation) { self.started = started }

        func read(_ section: EarlierHistorySection, search: String, offset: Int) async -> EarlierHistoryPage {
            if !released {
                await withCheckedContinuation {
                    continuation = $0
                    started.fulfill()
                }
            }
            return EarlierHistoryPage(unfinishedCount: 99)
        }

        func succeed() {
            released = true
            continuation?.resume()
            continuation = nil
        }

        func close() {}
    }

    @MainActor
    func testLateSuccessFromPriorVisitCannotReplaceCurrentPageForSameRequest() async throws {
        try await withHistoryVisit { _, _ in } check: { visit in
            let started = XCTestExpectation(description: "First visit is reading")
            let delayed = DelayedHistoryReader(started: started)
            let oldLoad = try XCTUnwrap(visit.model.updateVisit(EarlierHistoryRequest()) { delayed })
            let waited = await XCTWaiter.fulfillment(of: [started], timeout: 10)
            XCTAssertEqual(waited, .completed)
            await visit.model.endVisit()?.value
            await visit.update(.active)?.value
            XCTAssertEqual(visit.model.page?.unfinishedCount, 0)
            await delayed.succeed()
            await oldLoad.value
            XCTAssertEqual(visit.model.page?.unfinishedCount, 0)
            XCTAssertNil(visit.model.errorMessage)
        }
    }

    @MainActor
    func testBackgroundCancelsAnInFlightHistoryReadAndDeletesItsCopy() async throws {
        let identifier = UIBackgroundTaskIdentifier(rawValue: 12)
        var expire: EarlierHistoryCleanupTime.Expiration?
        var ended: [UIBackgroundTaskIdentifier] = []
        let model = EarlierPhoneHistoryModel {
            EarlierHistoryCleanupTime(begin: { handler in
                expire = handler
                return identifier
            }, end: { ended.append($0) })
        }
        try await withHistoryVisit(model: model) { earlier, _ in
            earlier.insert(Patient(firstName: "Fictional", lastName: "Earlier"))
        } check: { visit in
            let source = visit.sourceURL
            let liveURL = visit.liveURL
            let copies = source.deletingLastPathComponent().appendingPathComponent("TestHistoryCopies")
            let copied = XCTestExpectation(description: "Reader has copied the store and has not opened it yet")
            let resume = DispatchSemaphore(value: 0)
            weak var reader: EarlierHistoryReader?
            let load = try XCTUnwrap(visit.update(.active) {
                let fresh = EarlierHistoryReader(live: visit.live) {
                    let copy = try EarlierStoreFinder.protectedCopy(of: source, excluding: liveURL, in: copies)
                    copied.fulfill()
                    guard resume.wait(timeout: .now() + 15) == .success else { throw CocoaError(.userCancelled) }
                    return copy
                }
                reader = fresh
                return fresh
            })
            let waited = await XCTWaiter.fulfillment(of: [copied], timeout: 10)
            XCTAssertEqual(waited, .completed)
            XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: copies.path).count, 1)
            let closing = visit.update(.background)
            XCTAssertTrue(load.isCancelled)
            XCTAssertNil(visit.model.request)
            XCTAssertTrue(ended.isEmpty)
            let expiration = try XCTUnwrap(expire)
            expiration()
            XCTAssertEqual(ended, [identifier])
            resume.signal()
            await load.value
            await closing?.value
            XCTAssertNil(reader)
            XCTAssertNil(visit.model.page)
            XCTAssertNil(visit.model.errorMessage)
            XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: copies.path), [])
            XCTAssertEqual(ended, [identifier], "Finishing after expiration must not end the assertion twice")
            await visit.update(.active)?.value
            await visit.update(.inactive)?.value
            XCTAssertEqual(ended, [identifier, identifier], "A normal close must end its own assertion")
        }
    }

    @MainActor
    func testForegroundSweepRetriesLeftoverDirectoryAndKeepsAnotherWindowsOpenCopy() async throws {
        try await withHistoryVisit { earlier, _ in
            earlier.insert(CaseNote(text: "Synthetic multiwindow note"))
        } check: { visit in
            let original = try historyCopyNames()
            _ = try await visit.page(.notes)
            let open = try historyCopyNames()
            XCTAssertEqual(open.subtracting(original).count, 1)
            let leftover = historyCopies.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: leftover, withIntermediateDirectories: false)
            try Data("synthetic".utf8).write(to: leftover.appendingPathComponent("synthetic.store"))
            EarlierStoreFinder.sweepUnusedHistoryCopies()
            XCTAssertFalse(FileManager.default.fileExists(atPath: leftover.path))
            XCTAssertEqual(try historyCopyNames(), open)
            let page = try await visit.page(.notes)
            XCTAssertEqual(page.rows.count, 1)
        }
    }

    @MainActor
    func testCancellationBetweenMainFileAndWALRemovesPartialCopy() async throws {
        try await withBuild656AppGroupStore { visit, _ in
            let manager = FileManager.default
            let destination = visit.sourceURL.deletingLastPathComponent().appendingPathComponent("PartialCopies")
            var cancelledBetweenMembers = false
            XCTAssertThrowsError(try EarlierStoreFinder.protectedCopy(of: visit.sourceURL, excluding: visit.liveURL, in: destination) {
                guard manager.fileExists(atPath: destination.path),
                      let child = try manager.contentsOfDirectory(at: destination, includingPropertiesForKeys: nil).first
                else { return }
                let copiedNames = try manager.contentsOfDirectory(atPath: child.path)
                guard copiedNames == [visit.sourceURL.lastPathComponent] else { return }
                cancelledBetweenMembers = true
                throw CancellationError()
            }) {
                XCTAssertTrue($0 is CancellationError)
            }
            XCTAssertTrue(cancelledBetweenMembers)
            XCTAssertEqual(try manager.contentsOfDirectory(atPath: destination.path), [])
        }
    }

    @MainActor
    func testBuild656AppGroupHistoryReadsWALOnlyRowAndPreservesEverySourceMember() async throws {
        try await withBuild656AppGroupStore { visit, note in
            let page = try await visit.page(.notes)
            XCTAssertEqual(page.rows.map(\.id), [note.id])
            XCTAssertEqual(page.rows.first?.fields.first { $0.label == "Note" }?.value, note.text)
        }
    }

    @MainActor
    private func withBuild656AppGroupStore(check: @MainActor (HistoryVisit, CaseNote) async throws -> Void) async throws {
        let manager = FileManager.default
        let root = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let home = root.appendingPathComponent("Home", isDirectory: true)
        let groupID = "group.synthetic.build656"
        let group = root.appendingPathComponent(groupID, isDirectory: true)
        let support = group.appendingPathComponent("Library/Application Support", isDirectory: true)
        try manager.createDirectory(at: support, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: root) }
        let sourceURL = support.resolvingSymlinksInPath().appendingPathComponent("default.store")
        let liveURL = home.appendingPathComponent("Library/Application Support/default.store")
        try manager.createDirectory(at: liveURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        let live = try makeStore(at: liveURL, schema: StoreRecoveryService.schema)
        // Build 656 used SwiftData's default configuration. Override only its destination for this fixture.
        let schema = Schema([
            Patient.self, CaseRecord.self, TaskItem.self, CaseNote.self, Appointment.self, CDLCaseLog.self,
            LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self, OperationalAsset.self, DeviceRecordLocalDeletion.self
        ])
        let source = try ModelContainer(for: schema, configurations: [ModelConfiguration(schema: schema, url: sourceURL)])
        XCTAssertEqual(try source.mainContext.fetchCount(FetchDescriptor<CaseNote>()), 0)
        var connection: OpaquePointer?
        let opened = sqlite3_open_v2(sourceURL.path, &connection, SQLITE_OPEN_READWRITE, nil)
        defer { sqlite3_close(connection) }
        guard opened == SQLITE_OK, let db = connection else { return XCTFail("Cannot pin the fixture WAL: \(opened)") }
        // Checkpoint the empty schema, then hold that read snapshot across SwiftData's save.
        guard sqlite3_exec(db, "SELECT count(*) FROM sqlite_master", nil, nil, nil) == SQLITE_OK,
              sqlite3_wal_checkpoint_v2(db, "main", SQLITE_CHECKPOINT_TRUNCATE, nil, nil) == SQLITE_OK,
              sqlite3_exec(db, "BEGIN; SELECT count(*) FROM sqlite_master", nil, nil, nil) == SQLITE_OK
        else { return XCTFail("Could not establish the pre-save SQLite snapshot") }
        let mainBeforeSave = try Data(contentsOf: sourceURL)
        let note = CaseNote(text: "Synthetic build 656 WAL-only note")
        source.mainContext.insert(note)
        try source.mainContext.save()
        let before = try snapshotStoreMembers(at: sourceURL)
        XCTAssertEqual(Set(before.keys), ["", "-wal", "-shm"])
        XCTAssertEqual(before[""]?.bytes, mainBeforeSave, "The new note must still be absent from the main file")
        XCTAssertGreaterThan(try XCTUnwrap(before["-wal"]).bytes.count, 32)

        let result = EarlierStoreFinder.find(
            home: home, profileStatus: .groups([groupID]), appGroups: [.init(id: groupID, directory: group)], liveStoreURL: liveURL
        )
        XCTAssertEqual(result.stores.count, 1)
        let store = try XCTUnwrap(result.stores.first)
        XCTAssertEqual(store.location, .appGroup)
        XCTAssertEqual(store.groupID, groupID)
        XCTAssertNil(store.failure)
        XCTAssertEqual(store.historyAccess, .available)
        XCTAssertEqual(store.counts?.models.first { $0.id == "CaseNote" }?.count, 1)
        XCTAssertEqual(try snapshotStoreMembers(at: sourceURL), before)
        let visit = HistoryVisit(store: store, live: live, liveURL: liveURL, sourceURL: sourceURL, model: .init())
        do {
            try await check(visit, note)
        } catch {
            await visit.model.endVisit()?.value
            throw error
        }
        await visit.model.endVisit()?.value
        XCTAssertEqual(try snapshotStoreMembers(at: sourceURL), before)
        withExtendedLifetime(source) {}
    }

    @MainActor
    func testSnapshotsEveryHistoryCopyMemberBeforeOpenAndAfterClose() async throws {
        try await withBuild656AppGroupStore { visit, _ in
            let sourceBefore = try snapshotStoreMembers(at: visit.sourceURL)
            XCTAssertEqual(Set(sourceBefore.keys), ["", "-wal", "-shm"])
            // Retain the temporary copy just past reader.close() so SQLite's final sidecar changes are observable.
            @MainActor func inspectCopy() async throws -> URL {
                let copy = try EarlierStoreFinder.protectedCopy(of: visit.sourceURL, excluding: visit.liveURL, in: historyCopies)
                let beforeOpen = try snapshotStoreMembers(at: copy.url)
                XCTAssertEqual(beforeOpen.mapValues(\.bytes), sourceBefore.mapValues(\.bytes))
                let reader = EarlierHistoryReader(live: visit.live) { copy }
                let page = try await reader.read(.notes)
                XCTAssertEqual(page.rows.count, 1)
                await reader.close()
                let afterClose = try snapshotStoreMembers(at: copy.url)
                for suffix in ["", "-wal"] {
                    let original = try XCTUnwrap(beforeOpen[suffix])
                    let closed = try XCTUnwrap(afterClose[suffix])
                    XCTAssertEqual(closed.bytes, original.bytes, "Read-only history changed the copied main file or WAL")
                }
                // SQLite may rebuild its temporary shared-memory index.
                let changes = ["", "-wal", "-shm"].map { suffix in
                    let name = suffix.isEmpty ? "main" : suffix
                    let before = beforeOpen[suffix].map { "\($0.bytes.count) bytes" } ?? "absent"
                    let after = afterClose[suffix].map { "\($0.bytes.count) bytes" } ?? "absent"
                    return "\(name): \(before) -> \(after), changed: \(beforeOpen[suffix] != afterClose[suffix])"
                }
                let attachment = XCTAttachment(string: changes.joined(separator: "\n"))
                attachment.name = "Temporary SQLite members across read-only open and close"
                attachment.lifetime = .keepAlways
                add(attachment)
                return copy.url.deletingLastPathComponent()
            }
            let directory = try await inspectCopy()
            XCTAssertFalse(FileManager.default.fileExists(atPath: directory.path))
            XCTAssertEqual(try snapshotStoreMembers(at: visit.sourceURL), sourceBefore)
        }
    }

    @MainActor
    private struct HistoryVisit {
        let store: EarlierStoreFinder.Inspection
        let live: ModelContainer
        let liveURL: URL
        let sourceURL: URL
        let model: EarlierPhoneHistoryModel

        func makeReader() -> EarlierHistoryReader {
            EarlierStoreFinder.historyReader(for: store, live: live, liveStoreURL: liveURL)
        }

        func update(
            _ phase: ScenePhase, isUnlocked: Bool = true, showsEngineering: Bool = true, request: EarlierHistoryRequest = .init(),
            makeReader: (@MainActor () -> EarlierHistoryReader)? = nil
        ) -> Task<Void, Never>? {
            model.updateVisit(request.visible(in: phase, isUnlocked: isUnlocked, showsEngineering: showsEngineering)) {
                makeReader?() ?? self.makeReader()
            }
        }

        func page(_ section: EarlierHistorySection, search: String = "", offset: Int = 0) async throws -> EarlierHistoryPage {
            await update(.active, request: .init(section: section, search: search, offset: offset))?.value
            XCTAssertNil(model.errorMessage)
            return try XCTUnwrap(model.page)
        }
    }

    @MainActor
    private func withHistoryVisit(
        model: EarlierPhoneHistoryModel? = nil,
        seed: @MainActor (ModelContext, ModelContext) throws -> Void,
        check: @MainActor (HistoryVisit) async throws -> Void
    ) async throws {
        let manager = FileManager.default
        let root = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let documents = root.appendingPathComponent("Documents", isDirectory: true)
        try manager.createDirectory(at: documents, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: root) }
        let sourceURL = documents.resolvingSymlinksInPath().appendingPathComponent("synthetic.store")
        let liveURL = documents.appendingPathComponent("current.store")
        let source = try makeStore(at: sourceURL, schema: StoreRecoveryService.schema)
        let live = try makeStore(at: liveURL, schema: StoreRecoveryService.schema)
        try seed(source.mainContext, live.mainContext)
        try source.mainContext.save()
        try live.mainContext.save()
        let sourceBefore = try snapshotStoreMembers(at: sourceURL)
        let countsBefore = try EarlierStoreFinder.countRecords(in: ModelContext(live)).models

        let stores = EarlierStoreFinder.find(home: root, profileStatus: .noGroups, appGroups: [], liveStoreURL: liveURL).stores
        XCTAssertEqual(stores.count, 1)
        let visit = HistoryVisit(store: try XCTUnwrap(stores.first), live: live, liveURL: liveURL, sourceURL: sourceURL,
                                 model: model ?? EarlierPhoneHistoryModel())
        let originalCopies = try historyCopyNames()
        do {
            try await check(visit)
        } catch {
            await visit.model.endVisit()?.value
            throw error
        }
        await visit.model.endVisit()?.value
        XCTAssertNil(visit.model.page)
        XCTAssertEqual(try historyCopyNames(), originalCopies)
        XCTAssertEqual(try snapshotStoreMembers(at: sourceURL), sourceBefore)
        let countsAfter = try EarlierStoreFinder.countRecords(in: ModelContext(live)).models
        XCTAssertEqual(countsAfter.count, StoreRecoveryService.modelTypes.count)
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: countsBefore.map { ($0.id, $0.count) }),
                       Dictionary(uniqueKeysWithValues: countsAfter.map { ($0.id, $0.count) }))
        withExtendedLifetime((source, live)) {}
    }

    private var historyCopies: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("EarlierHistoryCopies", isDirectory: true)
    }

    private func historyCopyNames() throws -> Set<String> {
        guard FileManager.default.fileExists(atPath: historyCopies.path) else { return [] }
        return Set(try FileManager.default.contentsOfDirectory(atPath: historyCopies.path))
    }

    @MainActor
    func testLaunchSweepClearsAnInterruptedHistoryVisit() throws {
        let manager = FileManager.default
        let abandoned = manager.temporaryDirectory.appendingPathComponent("EarlierHistoryCopies", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(at: abandoned, withIntermediateDirectories: true)
        try Data("synthetic".utf8).write(to: abandoned.appendingPathComponent("synthetic.store"))
        EarlierStoreFinder.sweepTemporaryCopies()
        XCTAssertFalse(manager.fileExists(atPath: abandoned.path))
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
