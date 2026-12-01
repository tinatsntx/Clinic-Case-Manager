import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class ClinicSettingsSyncServiceTests: XCTestCase {
    private let alpha = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    private let beta = UUID(uuidString: "00000000-0000-4000-8000-000000000002")!
    private let gamma = UUID(uuidString: "00000000-0000-4000-8000-000000000003")!
    private let time = "2026-01-01T00:00:00Z"

    func testSettingsApplyAndNetworkFailureThen404RestoresLocalRules() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let rules = CDLTurnaroundPolicyService(defaults: fixture.defaults, clinicSettings: clinic)
        rules.globalOverdueWorkdays = 19
        rules.setCaseTypeOverride(caseType: "Night Guard", workdays: 32)
        rules.saveSettings()

        let settings = """
        {"sections":[
          {"section":"turnaround_rules","value":{"defaultWorkdays":999,"caseTypeOverrides":{"night guard":71,"sp cial":72,"unspecified":73}}},
          {"section":"labs","value":["cdl","Synthetic Lab"]},
          {"section":"pan_colors","value":{"\(alpha.uuidString.lowercased())":"Metal Pearl"}}
        ]}
        """
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settings), (404, "{}"), (404, "{}"), (404, "{}")
        ])
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "other"), 90)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "NightGuard"), 71)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Spécial"), 72)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "!!!"), 73)
        rules.setCaseTypeOverride(caseType: "Night Guard", workdays: 1)
        rules.clearCaseTypeOverride(caseType: "Night Guard")
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 71)
        XCTAssertEqual(clinic.state.settings?.offeredLabs, ["CDL", "Synthetic Lab"])
        let contact = DoctorContact(id: alpha, name: "Renamed Alpha", emailTo: "")
        XCTAssertEqual(LabSettingsService.shared.panColor(for: contact, clinic: clinic), "Metal Pearl")

        http.transportError = URLError(.notConnectedToInternet)
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 71)
        http.transportError = nil
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertNil(clinic.state.settings)
        XCTAssertNil(clinic.state.contacts)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "other"), 19)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 32)
        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts"
        ])
        XCTAssertTrue(http.requests.allSatisfy {
            $0.httpMethod == "GET" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer synthetic-token"
        })
    }

    func testPanColorsKeepDistinctContactIDsAndServerRemovalClearsLinkedFallback() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let first = DoctorContact(id: alpha, name: "Synthetic Same Name", emailTo: "")
        first.clinicAuthorityScope = clinic.scope
        first.linkedLocalPanColor = "Red"
        let second = DoctorContact(id: beta, name: "Synthetic Same Name", emailTo: "")
        second.clinicAuthorityScope = clinic.scope
        let lab = LabSettingsService.shared
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settingsJSON(colors: "{}")), (404, "{}"),
            (200, settingsJSON(colors: #"{"\#(alpha.uuidString)":"Blue Pearl","\#(beta.uuidString)":"Green Pearl"}"#)), (404, "{}"),
            (200, settingsJSON(colors: #"{"\#(beta.uuidString)":"Green Pearl"}"#)), (404, "{}")
        ])
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(lab.panColor(for: first, clinic: clinic), "Red")

        await fixture.refresh(http)
        clinic.reload()
        let mappings = lab.effectivePanColors(for: [first, second], clinic: clinic)
        XCTAssertEqual(Set(LabSettingsService.panColorOptions(from: mappings)).intersection(["Blue Pearl", "Green Pearl"]), ["Blue Pearl", "Green Pearl"])

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertNil(lab.panColor(for: first, clinic: clinic))
        XCTAssertEqual(lab.panColor(for: second, clinic: clinic), "Green Pearl")
    }

    func testClinicOnlyRefreshRespectsCadence() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let http = FakeWebCDLSyncHTTPClient(responses: [(404, "{}"), (404, "{}"), (404, "{}"), (404, "{}")])
        var date = Date(timeIntervalSince1970: 100)
        let runner = WebCDLSyncManualActionRunner(
            isEnabled: true,
            backendURLString: WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: "synthetic-token",
            isPaused: false,
            completeSnapshotSyncApproved: true,
            deviceRecordPushEnabled: { false },
            sourceDeviceId: "iphone-synthetic",
            clientFactory: WebCDLSyncManualClientFactory(httpClient: http),
            stateStoreFactory: { _, _ in fixture.store },
            now: { date }
        )
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        date = date.addingTimeInterval(59)
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        XCTAssertEqual(http.requests.count, 2)
        date = date.addingTimeInterval(1)
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts"
        ])
    }

    func testSnapshotPagesAndSuccessiveDeltasConverge() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a1 = item(alpha, name: "Synthetic Alpha", version: 1)
        let a2 = item(alpha, name: "Synthetic Alpha Updated", version: 2)
        let b1 = item(beta, name: "Synthetic Beta", version: 1)
        let b3 = item(beta, name: "Synthetic Beta Restored", version: 3)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("s-page", items: [a1], hasMore: true), page("snapshot", items: [b1]),
            page("d-page", items: [a2], hasMore: true), page("delta-1", tombstones: [tombstone(beta, 2)]),
            (404, "{}"), page("delta-2", items: [b3], tombstones: [tombstone(alpha, 3)])
        ])
        await fixture.refresh(http)
        let contactsAfterFirstDelta = try fixture.contacts()
        XCTAssertEqual(contactsAfterFirstDelta.map(\.name), ["Synthetic Alpha Updated"])
        XCTAssertEqual(contactsAfterFirstDelta.first?.practice, "Synthetic Practice")
        XCTAssertEqual(contactsAfterFirstDelta.first?.emailCC, "one@example.test,two@example.test")
        XCTAssertEqual(contactsAfterFirstDelta.first?.sendDailyReport, true)
        XCTAssertEqual(contactsAfterFirstDelta.first?.preferredTimezone, "America/Chicago")
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "delta-1")

        await fixture.refresh(http)
        XCTAssertEqual(try fixture.contacts().map(\.name), ["Synthetic Beta Restored"])
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "delta-2")
        XCTAssertEqual(queries(http), [nil, "cursor=s-page", "since=snapshot", "cursor=d-page", "since=delta-1"])
    }

    func testCursorResetRestartsSnapshotSupportsLowerVersionsAndHoldsEditedContacts() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a3 = item(alpha, name: "Synthetic Alpha", version: 3)
        let b3 = item(beta, name: "Synthetic Beta", version: 3)
        let g3 = item(gamma, name: "Synthetic Gamma", version: 3)
        let a1 = item(alpha, name: "Synthetic Alpha Restored", version: 1)
        let c1 = item(gamma, name: "Synthetic Gamma Restored", version: 1)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("initial", items: [a3, b3, g3]), page("old"),
            (404, "{}"), page("stale-page", hasMore: true), (410, #"{"error":"cursor_reset"}"#),
            page("restored", items: [a1, c1]), page("new")
        ])
        await fixture.refresh(http)
        for doctor in try fixture.contacts() where doctor.id != alpha {
            doctor.emailTo = "local-edits@example.test"
        }
        try fixture.context.save()

        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        XCTAssertEqual(contacts.first { $0.id == alpha }?.name, "Synthetic Alpha Restored")
        XCTAssertEqual(contacts.first { $0.id == alpha }?.clinicAuthorityVersion, 1)
        XCTAssertEqual(contacts.first { $0.id == beta }?.emailTo, "local-edits@example.test")
        XCTAssertEqual(contacts.first { $0.id == beta }?.clinicReviewReason, DoctorContact.removedByClinicReason)
        XCTAssertEqual(contacts.first { $0.id == gamma }?.emailTo, "local-edits@example.test")
        XCTAssertEqual(contacts.first { $0.id == gamma }?.clinicReviewReason, "Local changes need review")
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "new")
        XCTAssertEqual(queries(http), [nil, "since=initial", "since=old", "cursor=stale-page", nil, "since=restored"])
    }

    func testPhoneOnlyLinksUniqueNamesAndPreservesReportHistory() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let unique = DoctorContact(name: "Synthetic-Alpha", emailTo: "local@example.test")
        let localOnly = DoctorContact(name: "Synthetic Local", emailTo: "")
        let ambiguous = DoctorContact(name: "Synthetic Beta", emailTo: "")
        let fallback = DoctorContact(name: "李", emailTo: "")
        for doctor in [unique, localOnly, ambiguous, fallback] { fixture.context.insert(doctor) }
        let log = DoctorDailyReportLog(
            doctorID: unique.id, doctorName: unique.name, reportDate: Date(), sentTo: "local@example.test", status: "sent"
        )
        fixture.context.insert(log)
        let otherBeta = UUID(uuidString: "00000000-0000-4000-8000-000000000004")!
        let rows = [
            item(alpha, name: "Synthetic Alpha", version: 1), item(beta, name: "Synthetic Beta", version: 1),
            item(gamma, name: "王", version: 1), item(otherBeta, name: "Synthetic-Beta", version: 1)
        ]
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: rows), page("history", items: rows), page("delta")
        ])
        let uniqueID = unique.id
        let activity = DoctorActivityStore.shared
        let originalActivity = activity.entries
        defer { activity.replace(originalActivity) }
        activity.replace([])
        activity.setInactive(true, contact: unique, contacts: [unique], at: .distantPast)
        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        XCTAssertFalse(contacts.contains { $0.id == uniqueID })
        XCTAssertEqual(log.doctorID, alpha)
        XCTAssertEqual(activity.entries.map(\.contactID), [alpha])
        XCTAssertEqual(activity.entries.first?.identityKey, "SYNTHETIC ALPHA")
        XCTAssertTrue(activity.resolver(contacts: contacts).isInactive(try XCTUnwrap(contacts.first { $0.id == alpha })))
        XCTAssertEqual(contacts.first { $0.id == alpha }?.emailTo, "local@example.test")
        XCTAssertNotNil(contacts.first { $0.id == alpha }?.clinicReviewReason)
        XCTAssertEqual(contacts.first { $0.id == ambiguous.id }?.clinicReviewReason, "Possible clinic contact match needs review")
        XCTAssertEqual(contacts.first { $0.id == fallback.id }?.clinicReviewReason, "Possible clinic contact match needs review")
        XCTAssertNil(contacts.first { $0.id == localOnly.id }?.clinicReviewReason)
        XCTAssertTrue(contacts.contains { $0.id == localOnly.id })
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])
    }

    func testRestoredPhoneOnlyContactsStayAtBaseZeroAfterClinicAbsence() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        fixture.context.insert(DoctorContact(id: alpha, name: "Synthetic Zero", emailTo: ""))
        fixture.context.insert(DoctorContact(id: beta, name: "Synthetic Unknown", emailTo: ""))
        fixture.context.insert(DoctorContact(id: gamma, name: "Synthetic Previously Synced", emailTo: ""))
        try fixture.context.save()

        let sidecar = fixture.store.deviceRecordStore
        var prior = WebCDLDeviceRecordSyncState()
        prior[.doctorContact, alpha.uuidString] = .init(serverSyncVersion: 0)
        prior[.doctorContact, beta.uuidString] = .init(needsFullPull: .unknownBaseVersion)
        prior[.doctorContact, gamma.uuidString] = .init(serverSyncVersion: 3)
        try sidecar.save(prior)
        try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: [:])

        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot"), page("history"), page("delta")
        ])
        await fixture.refresh(http)

        let state = try sidecar.load()
        for id in [alpha, beta] {
            let entry = try XCTUnwrap(state[.doctorContact, id.uuidString])
            XCTAssertNil(entry.wasRestored)
            XCTAssertNil(entry.needsReview)
            XCTAssertEqual(state.pushBase(for: .doctorContact, stableId: id.uuidString, fingerprint: "synthetic"), 0)
        }
        let known = try XCTUnwrap(state[.doctorContact, gamma.uuidString]?.needsReview)
        XCTAssertEqual(known.clientBaseSyncVersion, 3)
        XCTAssertEqual(known.conflictingFields, ["deletedAt"])
        XCTAssertEqual(try fixture.contacts().count, 3)
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])
    }

    func testUpgradedPhoneReadsHistoryOnceBeforeLinking() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let legacy = DoctorContact(id: beta, name: "Synthetic Alpha", emailTo: "old@example.test")
        fixture.context.insert(legacy)
        let server = item(alpha, name: "Synthetic Alpha", version: 1)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]),
            page("history", items: [server], tombstones: [tombstone(beta, 2), tombstone(gamma, 2)]),
            page("delta"), (404, "{}"), page("next")
        ])
        await fixture.refresh(http)
        await fixture.refresh(http)
        XCTAssertEqual(legacy.clinicAuthorityScope, fixture.store.clinicScope)
        XCTAssertEqual(legacy.clinicReviewReason, DoctorContact.removedByClinicReason)
        XCTAssertEqual(legacy.emailTo, "old@example.test")
        XCTAssertEqual(try fixture.contacts().count, 2)
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot", "since=delta"])
    }

    func testMatchingLegacyPushAdoptsClinicFieldsAndFullCCList() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let legacy = DoctorContact(id: alpha, name: " Synthetic Alpha ", emailTo: "clinic@example.test", emailCC: "one@example.test", phone: "555-0101")
        fixture.context.insert(legacy)
        let server = item(alpha, name: "Synthetic Alpha", version: 1, email: "clinic@example.test")
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]), page("history", items: [server]), page("delta")
        ])

        await fixture.refresh(http)

        XCTAssertNil(legacy.clinicReviewReason)
        XCTAssertEqual(legacy.name, "Synthetic Alpha")
        XCTAssertEqual(legacy.practice, "Synthetic Practice")
        XCTAssertEqual(legacy.phone, "555-0101")
        XCTAssertEqual(legacy.emailCC, "one@example.test,two@example.test")
        XCTAssertNotNil(legacy.clinicAuthorityFingerprint)
        XCTAssertEqual(legacy.clinicAuthorityVersion, 1)
    }

    func testUsingClinicValuesOfflineRenamesContactAndKeepsInactiveSurnameHistory() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let activity = DoctorActivityStore.shared
        let originalActivity = activity.entries
        defer { activity.replace(originalActivity) }
        activity.replace([])
        let inactiveSince = Date(timeIntervalSince1970: 1_790_000_000)
        let legacy = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "legacy@example.test", emailCC: "one@example.test")
        fixture.context.insert(legacy)
        fixture.context.insert(CDLCaseLog(direction: "Outgoing", status: "completed", provider: "Alpha",
                                          patientId: "TEST, F0001", caseType: "Crown"))
        activity.setInactive(true, contact: legacy, contacts: [legacy], at: inactiveSince)
        let server = item(alpha, name: "Synthetic Alpha", version: 1)
        let updated = item(alpha, name: "Synthetic Birch", version: 2)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]), page("history", items: [server]),
            page("delta", items: [updated])
        ])
        await fixture.refresh(http)

        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let offlineContext = ModelContext(fixture.container)
        let held = try XCTUnwrap(offlineContext.fetch(FetchDescriptor<DoctorContact>()).first)
        let fingerprint = try XCTUnwrap(held.clinicAuthorityFingerprint)
        XCTAssertEqual(held.emailTo, "legacy@example.test")
        XCTAssertEqual(held.clinicReviewReason, "Local changes need review")
        XCTAssertTrue(clinic.canUseClinicValues(held))

        let sidecar = fixture.store.deviceRecordStore
        let entry = try XCTUnwrap(sidecar.load()[.doctorContact, alpha.uuidString])
        XCTAssertEqual(entry.serverSyncVersion, 2)
        XCTAssertNil(entry.acceptedBaseline)
        XCTAssertEqual(entry.needsReview?.conflictingFields, ["doctorDisplayName", "emailCC", "emailTo"])
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])

        try ClinicSettingsSyncService.resolveContactReview(.useClinicValues, for: held, clinic: clinic, in: offlineContext)

        XCTAssertEqual(held.name, "Synthetic Birch")
        XCTAssertEqual(held.emailTo, "")
        let surname = try XCTUnwrap(activity.entries.first { $0.contactID == nil && $0.displayName == "Alpha" })
        XCTAssertEqual(surname.markedInactiveAt, inactiveSince)
        XCTAssertTrue(activity.resolver(contacts: [held]).isInactive(held))
        XCTAssertEqual(held.practice, "Synthetic Practice")
        XCTAssertEqual(held.clinicAuthorityVersion, 2)
        XCTAssertEqual(held.clinicAuthorityFingerprint, fingerprint)
        XCTAssertNil(held.clinicReviewReason)
        XCTAssertFalse(clinic.canUseClinicValues(held))
        let resolved = try XCTUnwrap(sidecar.load()[.doctorContact, alpha.uuidString])
        XCTAssertNil(resolved.needsReview)
        XCTAssertEqual(resolved.acceptedBaseline?.syncVersion, 2)
    }

    func testUseClinicValuesPreservesOmittedFieldsAfterRestoredOrPreSidecarAdoption() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let restored = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "phone@example.test", phone: "555-0101")
        let preSidecar = DoctorContact(id: beta, name: "Synthetic Beta", emailTo: "phone@example.test", phone: "555-0102")
        for contact in [restored, preSidecar] {
            contact.practice = "Synthetic Phone Practice"
            fixture.context.insert(contact)
        }
        try fixture.context.save()
        let store = fixture.store.deviceRecordStore
        var state = WebCDLDeviceRecordSyncState()
        state[.doctorContact, alpha.uuidString] = .init(
            serverSyncVersion: 1,
            acceptedBaseline: .init(syncVersion: 1, fingerprint: "synthetic"),
            submission: .init(fingerprint: "synthetic", updatedAt: restored.updatedAt)
        )
        try store.save(state)
        try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: [.doctorContact: [alpha]])
        let restoredState = try XCTUnwrap(store.load()[.doctorContact, alpha.uuidString])
        XCTAssertEqual(restoredState.serverSyncVersion, 1)
        XCTAssertNil(restoredState.acceptedBaseline)
        XCTAssertNil(restoredState.submission)
        XCTAssertNil(try store.load()[.doctorContact, beta.uuidString])

        let incoming = [restored, preSidecar].map {
            item($0.id, name: $0.name, version: 2, email: "clinic@example.test", emailCCJSON: "[]", practiceJSON: "null")
        }
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: incoming), page("history", items: incoming), page("delta")
        ])
        await fixture.refresh(http)

        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        for (contact, phone) in [(restored, "555-0101"), (preSidecar, "555-0102")] {
            XCTAssertTrue(clinic.canUseClinicValues(contact))
            try ClinicSettingsSyncService.resolveContactReview(.useClinicValues, for: contact, clinic: clinic, in: fixture.context)
            XCTAssertEqual(contact.emailTo, "clinic@example.test")
            XCTAssertEqual(contact.phone, phone)
            XCTAssertEqual(contact.practice, "Synthetic Phone Practice")
            XCTAssertNil(contact.clinicReviewReason)
            XCTAssertNil(try store.load()[.doctorContact, contact.id.uuidString]?.needsReview)
        }
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])
    }

    func testHeldContactConvergesOnEmptyDeltaAfterLocalValuesMatch() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let legacy = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "legacy@example.test", emailCC: "one@example.test")
        fixture.context.insert(legacy)
        let server = item(alpha, name: "Synthetic Alpha", version: 1)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]), page("history", items: [server]), page("delta"),
            (404, "{}"), page("next")
        ])
        await fixture.refresh(http)
        XCTAssertNotNil(legacy.clinicReviewReason)
        legacy.emailTo = ""
        legacy.emailCC = "one@example.test,two@example.test"
        legacy.practice = "Synthetic Practice"
        try fixture.context.save()

        await fixture.refresh(http)

        XCTAssertNil(legacy.clinicReviewReason)
        XCTAssertEqual(legacy.clinicAuthorityVersion, 1)
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot", "since=delta"])
    }

    func testContactFullPullUsesExistingFeedAnd404PreservesHold() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let sidecar = fixture.store.deviceRecordStore
        let server = item(alpha, name: "Synthetic Alpha", version: 3)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]), page("delta"),
            (404, "{}"), (404, "{}"),
            (404, "{}"), page("snapshot-after-hold", items: [server]), page("delta-after-hold")
        ])
        await fixture.refresh(http)
        var state = try sidecar.load()
        var entry = try XCTUnwrap(state[.doctorContact, alpha.uuidString])
        XCTAssertEqual(entry.acceptedBaseline?.syncVersion, 3)
        entry.needsFullPull = .unconfirmedBatch
        state[.doctorContact, alpha.uuidString] = entry
        try sidecar.save(state)

        await fixture.refresh(http)
        XCTAssertEqual(try sidecar.load(), state)

        await fixture.refresh(http)
        XCTAssertNil(try sidecar.load()[.doctorContact, alpha.uuidString]?.needsFullPull)
        XCTAssertEqual(try sidecar.load()[.doctorContact, alpha.uuidString]?.acceptedBaseline?.syncVersion, 3)
        XCTAssertEqual(queries(http), [nil, "since=snapshot", nil, nil, "since=snapshot-after-hold"])
    }

    func testLaterContactEditReturningToBaselineSurvivesLostReplyAndNextDelta() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "original@example.test", preferredTimezone: "America/Chicago")
        fixture.context.insert(local)
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let original = try XCTUnwrap(WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
            .projectionFingerprint())
        local.emailTo = "submitted@example.test"
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        let submitted = try XCTUnwrap(WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
            .projectionFingerprint())
        let submittedAt = local.updatedAt
        var state = WebCDLDeviceRecordSyncState()
        let sidecar = fixture.store.deviceRecordStore
        state[.doctorContact, alpha.uuidString] = .init(
            serverSyncVersion: 1, acceptedBaseline: .init(syncVersion: 1, fingerprint: original),
            needsFullPull: .unconfirmedBatch, submission: .init(fingerprint: submitted, updatedAt: submittedAt)
        )
        try sidecar.save(state)
        local.emailTo = "original@example.test"
        local.updatedAt = submittedAt.addingTimeInterval(-1)
        try fixture.context.save()
        let clinic = item(alpha, name: "Synthetic Alpha", version: 2, email: "submitted@example.test", emailCCJSON: "[]")
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [clinic]), page("history", items: [clinic]), page("delta"),
            (404, "{}"), page("next")
        ])
        await fixture.refresh(http)
        await fixture.refresh(http)

        XCTAssertEqual(local.emailTo, "original@example.test")
        XCTAssertNotNil(local.clinicReviewReason)
        let held = try XCTUnwrap(sidecar.load()[.doctorContact, alpha.uuidString])
        XCTAssertEqual(held.serverSyncVersion, 2)
        XCTAssertEqual(held.needsReview?.conflictingFields, ["emailTo"])
        XCTAssertTrue(held.preserveLocalEdit == true)
        XCTAssertNil(held.submission)
    }

    func testProtectedContactSettlesOnEmptyDeltaOnlyAfterMatchingReviewedRevision() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = item(alpha, name: "Synthetic Alpha", version: 1, email: "clinic@example.test")
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("initial", items: [clinic]), page("seeded"),
            (404, "{}"), page("same-projection"), (404, "{}"), page("settled")
        ])
        await fixture.refresh(http)
        let local = try XCTUnwrap(fixture.contacts().first)
        local.clinicReviewReason = "Local changes need review"
        let store = fixture.store.deviceRecordStore
        try DeviceRecordEditorMerge.recordReview(["emailTo"], for: local, type: .doctorContact, in: store)
        local.updatedAt = local.updatedAt.addingTimeInterval(-5)
        try fixture.context.save()

        await fixture.refresh(http)
        XCTAssertNotNil(local.clinicReviewReason)
        XCTAssertTrue(try store.load()[.doctorContact, alpha.uuidString]?.preserveLocalEdit == true)

        let editedAt = local.updatedAt
        await fixture.refresh(http)
        XCTAssertNil(local.clinicReviewReason)
        XCTAssertEqual(local.updatedAt, editedAt)
        let entry = try XCTUnwrap(store.load()[.doctorContact, alpha.uuidString])
        XCTAssertNil(entry.preserveLocalEdit)
        XCTAssertNil(entry.needsReview)
        XCTAssertNil(entry.reviewedLocalUpdatedAt)
        XCTAssertEqual(entry.acceptedBaseline?.syncVersion, 1)
        XCTAssertEqual(queries(http), [nil, "since=initial", "since=seeded", "since=same-projection"])
    }

    func testContactEditDuringPullSurvivesBackwardClockAndSettlesOnMatchingLiveRow() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = item(alpha, name: "Synthetic Alpha", version: 1, email: "first@example.test")
        await fixture.refresh(FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("initial", items: [clinic]), page("seeded")
        ]))
        let local = try XCTUnwrap(fixture.contacts().first)
        let changed = item(alpha, name: "Synthetic Alpha", version: 2, email: "second@example.test")
        let duringPull = EditContactOnRequestHTTPClient(responses: [
            (404, "{}"), page("changed", items: [changed])
        ]) {
            local.updatedAt = local.updatedAt.addingTimeInterval(-1)
        }
        await fixture.refresh(duringPull)

        XCTAssertEqual(local.emailTo, "first@example.test")
        let entry = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.doctorContact, alpha.uuidString])
        XCTAssertTrue(entry.preserveLocalEdit == true)
        XCTAssertEqual(entry.reviewedLocalUpdatedAt, local.updatedAt)
        let matching = item(alpha, name: "Synthetic Alpha", version: 3, email: "first@example.test")
        let matched = FakeWebCDLSyncHTTPClient(responses: [(404, "{}"), page("matched", items: [matching])])
        let preservedAt = local.updatedAt
        await fixture.refresh(matched)
        let settled = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.doctorContact, alpha.uuidString])
        XCTAssertNil(local.clinicReviewReason)
        XCTAssertEqual(local.updatedAt, preservedAt)
        XCTAssertNil(settled.preserveLocalEdit)
        XCTAssertNil(settled.needsReview)
        XCTAssertEqual(settled.acceptedBaseline?.syncVersion, 3)
        XCTAssertEqual(queries(matched), ["since=changed"])
    }

    func testLegacyPushAdoptionRetainsOmittedPhoneAndPracticeThenHoldsDifferentClinicPhone() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let id = UUID(uuidString: "00000000-0000-4000-8000-00000000000A")!
        let local = DoctorContact(id: id, name: "Synthetic Alpha", emailTo: "phone@example.test", phone: "555-0102")
        local.practice = "Phone practice"
        fixture.context.insert(local)
        let store = fixture.store.deviceRecordStore
        let absent = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("empty"), page("history"), page("ready")
        ])
        await fixture.refresh(absent)
        XCTAssertEqual(try store.load()[.doctorContact, id.uuidString]?.serverSyncVersion, 0)
        XCTAssertEqual(queries(absent), [nil, "since=0", "since=empty"])

        // An older iPhone already accepted the legacy projection. Stage 2 phones only adopt it.
        let projection = WebCDLDeviceRecordPushService.projection(
            of: local, formatter: WebCDLDeviceRecordPushService.isoFormatter()
        )
        let fingerprint = try XCTUnwrap(projection.projectionFingerprint())
        var previous = try store.load()
        previous[.doctorContact, id.uuidString] = .init(
            serverSyncVersion: 1, acceptedBaseline: .init(syncVersion: 1, fingerprint: fingerprint)
        )
        try store.save(previous)

        let blank = item(id, name: "Synthetic Alpha", version: 1, email: "phone@example.test",
                         emailCCJSON: "[]", practiceJSON: "null")
        let rename = item(id, name: "Clinic Alpha", version: 2, email: "phone@example.test",
                          emailCCJSON: "[]", practiceJSON: "null", phoneJSON: #""""#)
        let different = item(id, name: "Clinic Alpha", version: 3, email: "phone@example.test",
                             emailCCJSON: "[]", practiceJSON: "null", phoneJSON: #""555-0199""#)
        let clinic = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("adopted", items: [blank]),
            (404, "{}"), page("renamed", items: [rename]),
            (404, "{}"), page("different", items: [different])
        ])

        await fixture.refresh(clinic)
        XCTAssertEqual(local.clinicAuthorityVersion, 1)
        XCTAssertEqual(local.phone, "555-0102")
        XCTAssertEqual(local.practice, "Phone practice")
        XCTAssertNil(local.clinicReviewReason)
        await fixture.refresh(clinic)
        XCTAssertEqual(local.name, "Clinic Alpha")
        XCTAssertEqual(local.phone, "555-0102")
        XCTAssertEqual(local.practice, "Phone practice")
        XCTAssertNil(local.clinicReviewReason)
        await fixture.refresh(clinic)
        XCTAssertEqual(local.phone, "555-0102")
        XCTAssertNotNil(local.clinicReviewReason)
        XCTAssertEqual(try store.load()[.doctorContact, id.uuidString]?.needsReview?.conflictingFields, ["phone"])
        XCTAssertEqual(queries(clinic), ["since=ready", "since=adopted", "since=renamed"])
    }

    func testRemovingPhoneOnlyContactLeavesItRemovedAfterClinicRefresh() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let id = UUID(uuidString: "00000000-0000-4000-8000-000000000099")!
        let local = DoctorContact(id: id, name: "Synthetic local", emailTo: "local@example.test")
        fixture.context.insert(local)
        try fixture.context.save()
        let first = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("empty"), page("history"), page("ready")
        ])
        await fixture.refresh(first)
        XCTAssertEqual(try fixture.store.deviceRecordStore.load()[.doctorContact, id.uuidString]?.serverSyncVersion, 0)
        XCTAssertNil(local.clinicAuthorityScope)

        // Settings deletes a phone-only contact directly from the model context.
        fixture.context.delete(local)
        try fixture.context.save()
        let next = FakeWebCDLSyncHTTPClient(responses: [(404, "{}"), page("next")])
        await fixture.refresh(next)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<DoctorContact>()).isEmpty)
        XCTAssertNil(try fixture.store.deviceRecordStore.load()[.doctorContact, id.uuidString])
        XCTAssertEqual(queries(next), ["since=ready"])
    }

    func testContactEditorMergesOpenDraftAfterClinicAdoption() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "initial@example.test", phone: "555-0101")
        fixture.context.insert(local)
        let opened = DoctorContactEditorDraft(local)
        var draft = opened
        draft.phone = "555-0111"
        draft.emailTo = "staff@example.test"
        let initial = item(alpha, name: "Synthetic Alpha", version: 1, email: "initial@example.test", emailCCJSON: "[]")
        let update = item(alpha, name: "Clinic Alpha", version: 2, email: "clinic@example.test", emailCCJSON: "[]")
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("initial", items: [initial]), page("history", items: [initial]),
            page("updated", items: [update])
        ])
        await fixture.refresh(http)

        let conflicts = draft.apply(to: local, opened: opened)
        XCTAssertEqual(local.clinicAuthorityVersion, 2)
        XCTAssertEqual(local.name, "Clinic Alpha")
        XCTAssertEqual(local.emailTo, "staff@example.test")
        XCTAssertEqual(local.phone, "555-0111")
        XCTAssertEqual(conflicts, ["emailTo"])
        XCTAssertEqual(local.clinicReviewReason, "Local changes need review")
        let store = fixture.store.deviceRecordStore
        try DeviceRecordEditorMerge.recordReview(conflicts, for: local, type: .doctorContact, in: store)
        XCTAssertEqual(try store.load()[.doctorContact, alpha.uuidString]?.needsReview?.conflictingFields, ["emailTo"])
        XCTAssertEqual(queries(http), [nil, "since=0", "since=initial"])
    }

    func testPhoneOnlyContactEditorOverlapDoesNotStartClinicReview() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "initial@example.test")
        fixture.context.insert(local)
        try fixture.context.save()
        let opened = DoctorContactEditorDraft(local)
        var draft = opened
        draft.emailTo = "staff@example.test"
        local.emailTo = "concurrent@example.test"
        let conflicts = draft.apply(to: local, opened: opened)
        XCTAssertEqual(conflicts, ["emailTo"])
        let store = fixture.store.deviceRecordStore
        try DeviceRecordEditorMerge.recordReview(conflicts, for: local, type: .doctorContact, in: store)
        try fixture.context.save()
        XCTAssertNil(local.clinicReviewReason)
        XCTAssertNil(try store.load()[.doctorContact, alpha.uuidString])

        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot"), page("history"), page("delta")
        ])
        await fixture.refresh(http)

        let after = try store.load()
        XCTAssertEqual(local.emailTo, "staff@example.test")
        XCTAssertNil(local.clinicReviewReason)
        XCTAssertNil(after[.doctorContact, alpha.uuidString]?.needsReview)
        XCTAssertEqual(after.pushBase(for: .doctorContact, stableId: alpha.uuidString, fingerprint: "synthetic"), 0)
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])
    }

    func testRemovedContactsCannotDispatchOrMapColorAndCanBeResolved() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a = item(alpha, name: "Synthetic Alpha", version: 1)
        let b = item(beta, name: "Synthetic Beta", version: 1)
        let removals = [tombstone(alpha, 2), tombstone(beta, 2)]
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [a, b]), page("delta"),
            (404, "{}"), page("removed", tombstones: removals),
            (404, "{}"), (410, #"{"error":"cursor_reset"}"#), page("reset"), page("replay", tombstones: removals)
        ])
        await fixture.refresh(http)
        let removing = try XCTUnwrap(fixture.contacts().first { $0.id == alpha })
        let keeping = try XCTUnwrap(fixture.contacts().first { $0.id == beta })
        removing.emailTo = "alpha@example.test"
        keeping.emailTo = "beta@example.test"

        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        defer {
            lab.doctorPanColorMappings = originalMappings
            lab.saveSettings()
        }
        lab.doctorPanColorMappings = [
            LabDoctorPanColorMapping(doctorName: removing.name, panColorName: "Green"),
            LabDoctorPanColorMapping(doctorName: keeping.name, panColorName: "Purple")
        ]
        await fixture.refresh(http)
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })

        for held in [removing, keeping] {
            XCTAssertEqual(held.clinicReviewReason, DoctorContact.removedByClinicReason)
            XCTAssertFalse(clinic.manages(held))
            XCTAssertFalse(clinic.canUseClinicValues(held))
            XCTAssertTrue(held.sendDailyReport)
            XCTAssertFalse(DoctorDailyReportService.shouldSend(doctor: held, reportDate: .now, logs: [], resendOverride: true, isInactive: { _ in false }))
            XCTAssertNil(lab.panColor(for: held, clinic: clinic))
        }
        XCTAssertTrue(lab.effectivePanColors(for: [removing, keeping], clinic: clinic).isEmpty)

        try ClinicSettingsSyncService.resolveContactReview(.removeFromPhone, for: removing, clinic: clinic, in: fixture.context)
        try ClinicSettingsSyncService.resolveContactReview(.keepOnPhone, for: keeping, clinic: clinic, in: fixture.context)
        await fixture.refresh(http)

        XCTAssertEqual(try fixture.contacts().map(\.id), [beta])
        XCTAssertNil(keeping.clinicAuthorityScope)
        XCTAssertNil(keeping.clinicAuthorityVersion)
        XCTAssertNil(keeping.clinicAuthorityFingerprint)
        XCTAssertNil(keeping.clinicReviewReason)
        XCTAssertTrue(clinic.canEditContact(keeping))
        XCTAssertTrue(DoctorDailyReportService.shouldSend(doctor: keeping, reportDate: .now, logs: [], resendOverride: true, isInactive: { _ in false }))
        XCTAssertEqual(lab.panColor(for: keeping, clinic: clinic), "Purple")
        XCTAssertEqual(lab.effectivePanColors(for: [keeping], clinic: clinic).map(\.panColorName), ["Purple"])
    }

    func testReadoptingKeptContactsHoldsPhoneAndPracticeEdits() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let cc = #"["one@example.test"]"#
        let a = item(alpha, name: "Synthetic Alpha", version: 1, emailCCJSON: cc)
        let b = item(beta, name: "Synthetic Beta", version: 1, emailCCJSON: cc)
        let restored = [
            item(alpha, name: "Synthetic Alpha", version: 3, emailCCJSON: cc),
            item(beta, name: "Synthetic Beta", version: 3, emailCCJSON: cc)
        ]
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [a, b]), page("initial"),
            (404, "{}"), page("removed", tombstones: [tombstone(alpha, 2), tombstone(beta, 2)]),
            (404, "{}"), page("readopted", items: restored)
        ])
        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        let phoneEdit = try XCTUnwrap(contacts.first { $0.id == alpha })
        let practiceEdit = try XCTUnwrap(contacts.first { $0.id == beta })
        phoneEdit.phone = "555-0101"
        practiceEdit.practice = "Synthetic Former Practice"

        await fixture.refresh(http)
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        for doctor in [phoneEdit, practiceEdit] {
            XCTAssertTrue(doctor.isPendingClinicRemoval)
            try ClinicSettingsSyncService.resolveContactReview(.keepOnPhone, for: doctor, clinic: clinic, in: fixture.context)
            XCTAssertEqual(doctor.clinicKeptOnPhoneScope, clinic.scope)
        }
        phoneEdit.phone = "555-0102"
        practiceEdit.practice = "Synthetic Phone-Edited Practice"

        await fixture.refresh(http)

        XCTAssertEqual(phoneEdit.phone, "555-0102")
        XCTAssertEqual(practiceEdit.practice, "Synthetic Phone-Edited Practice")
        for doctor in [phoneEdit, practiceEdit] {
            XCTAssertEqual(doctor.clinicReviewReason, "Local changes need review")
            XCTAssertEqual(doctor.clinicAuthorityVersion, 3)
            XCTAssertNil(doctor.clinicKeptOnPhoneScope)
            XCTAssertTrue(clinic.canUseClinicValues(doctor))
        }
        XCTAssertEqual(queries(http), [nil, "since=snapshot", "since=initial", "since=removed"])
    }

    func testManagedPanColorEditsSurviveSettings404AndClinicAssignmentWins() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a = item(alpha, name: "Synthetic Alpha", version: 1)
        let b = item(beta, name: "Synthetic Beta", version: 1)
        let colors = #"{"\#(alpha.uuidString)":"Green Pearl"}"#
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [a, b]), page("delta"),
            (200, settingsJSON(colors: "{}")), page("next"),
            (200, settingsJSON(colors: colors)), page("assigned")
        ])
        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        let doctor = try XCTUnwrap(contacts.first { $0.id == alpha })
        let cleared = try XCTUnwrap(contacts.first { $0.id == beta })
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        defer { lab.doctorPanColorMappings = originalMappings }
        lab.doctorPanColorMappings = []
        doctor.linkedLocalPanColor = "Purple"
        cleared.linkedLocalPanColor = "Yellow"
        lab.setPanColor("Yellow", forDoctorName: cleared.name)
        try fixture.context.save()

        XCTAssertTrue(clinic.manages(doctor))
        XCTAssertFalse(clinic.managesPanColor(doctor))
        XCTAssertTrue(clinic.canEditContact(doctor))
        XCTAssertTrue(try lab.setLocalPanColor("  Blue  Pearl  ", for: doctor, clinic: clinic, in: fixture.context))
        XCTAssertTrue(try lab.setLocalPanColor("   ", for: cleared, clinic: clinic, in: fixture.context))
        XCTAssertEqual(lab.panColor(for: doctor, clinic: clinic), "Blue Pearl")
        XCTAssertFalse(fixture.context.hasChanges)
        let persistedContext = ModelContext(fixture.container)
        let persisted = try persistedContext.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(persisted.first { $0.id == alpha }?.linkedLocalPanColor, "Blue Pearl")
        let savedCleared = try XCTUnwrap(persisted.first { $0.id == beta })
        XCTAssertNil(savedCleared.linkedLocalPanColor)

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertTrue(clinic.managesPanColor(doctor))
        XCTAssertFalse(clinic.canEditContact(doctor))
        XCTAssertEqual(lab.panColor(for: doctor, clinic: clinic), "Blue Pearl")
        XCTAssertNil(lab.panColor(for: cleared, clinic: clinic))
        XCTAssertEqual(lab.effectivePanColors(for: contacts, clinic: clinic).map(\.panColorName), ["Blue Pearl"])
        XCTAssertFalse(try lab.setLocalPanColor("Red", for: doctor, clinic: clinic, in: fixture.context))
        XCTAssertEqual(lab.panColor(forDoctorName: doctor.name), "Blue Pearl")

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(lab.panColor(for: doctor, clinic: clinic), "Green Pearl")
        XCTAssertEqual(lab.effectivePanColors(for: contacts, clinic: clinic).map(\.panColorName), ["Green Pearl"])
    }

    func testLocalPanColorsSurviveBothEndpointsReturning404() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a = item(alpha, name: "Synthetic Alpha", version: 1)
        let b = item(beta, name: "Synthetic Beta", version: 1)
        let assigned = #"{"\#(beta.uuidString)":"Green Pearl"}"#
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settingsJSON(colors: assigned)), page("initial", items: [a, b]), page("before-outage"),
            (404, "{}"), (404, "{}"),
            (200, settingsJSON(colors: "{}")), page("restored", items: [a, b]), page("restored-delta"),
            (200, settingsJSON(colors: assigned)), page("reassigned")
        ])
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        defer { lab.doctorPanColorMappings = originalMappings }
        lab.doctorPanColorMappings = []

        await fixture.refresh(http)
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let contacts = try fixture.contacts()
        let unassigned = try XCTUnwrap(contacts.first { $0.id == alpha })
        let formerlyAssigned = try XCTUnwrap(contacts.first { $0.id == beta })
        unassigned.linkedLocalPanColor = "Purple"
        formerlyAssigned.linkedLocalPanColor = "Yellow"
        lab.setPanColor("Purple", forDoctorName: unassigned.name)
        lab.setPanColor("Yellow", forDoctorName: formerlyAssigned.name)
        try fixture.context.save()
        XCTAssertEqual(lab.panColor(for: formerlyAssigned, clinic: clinic), "Green Pearl")
        XCTAssertEqual(clinic.state.panColorAssignedIDs, Set([beta]))

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertNil(clinic.state.settings)
        XCTAssertFalse(clinic.manages(unassigned))
        XCTAssertFalse(clinic.manages(formerlyAssigned))
        XCTAssertTrue(try lab.setLocalPanColor("Blue Pearl", for: unassigned, clinic: clinic, in: fixture.context))

        // The full editor saves contact fields and the pan color together when the contact feed is off.
        let oldName = formerlyAssigned.name
        formerlyAssigned.name = "Synthetic Beta Phone"
        formerlyAssigned.phone = "555-0100"
        XCTAssertTrue(try lab.setLocalPanColor(
            "Red", for: formerlyAssigned, previousDoctorName: oldName, clinic: clinic, in: fixture.context
        ))
        XCTAssertNil(lab.panColor(forDoctorName: oldName))
        XCTAssertEqual(lab.panColor(forDoctorName: formerlyAssigned.name), "Red")
        let savedContext = ModelContext(fixture.container)
        let saved = try savedContext.fetch(FetchDescriptor<DoctorContact>())
        XCTAssertEqual(saved.first { $0.id == alpha }?.linkedLocalPanColor, "Blue Pearl")
        XCTAssertEqual(saved.first { $0.id == beta }?.linkedLocalPanColor, "Red")
        XCTAssertEqual(saved.first { $0.id == beta }?.phone, "555-0100")
        XCTAssertFalse(fixture.store.loadClinicState().panColorAssignedIDs?.contains(beta) ?? false)

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertTrue(clinic.managesPanColor(unassigned))
        XCTAssertTrue(clinic.managesPanColor(formerlyAssigned))
        XCTAssertEqual(lab.panColor(for: unassigned, clinic: clinic), "Blue Pearl")
        XCTAssertEqual(lab.panColor(for: formerlyAssigned, clinic: clinic), "Red")
        XCTAssertEqual(Set(lab.effectivePanColors(for: contacts, clinic: clinic).map(\.panColorName)), ["Blue Pearl", "Red"])
        XCTAssertEqual(formerlyAssigned.phone, "555-0100")

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(lab.panColor(for: formerlyAssigned, clinic: clinic), "Green Pearl")
        XCTAssertEqual(queries(http), [nil, "since=initial", "since=before-outage", nil, "since=restored", "since=restored-delta"])
    }

    func testClinicFeedRenameMovesPanColorAndKeepsInactiveSurnameHistory() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let oldName = "Synthetic Former Lark"
        let newName = "Synthetic Updated Fin"
        let activity = DoctorActivityStore.shared
        let originalActivity = activity.entries
        defer { activity.replace(originalActivity) }
        activity.replace([])
        let a = item(alpha, name: oldName, version: 1)
        let renamed = item(alpha, name: newName, version: 2)
        let assigned = #"{"\#(alpha.uuidString)":"Green Pearl"}"#
        let settings = settingsJSON(colors: assigned)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settings), page("snapshot", items: [a]), page("delta"),
            (200, settings), page("renamed", items: [renamed]),
            (404, "{}"), (404, "{}")
        ])
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        let mappingKey = "LabDoctorPanColorMappings"
        let originalStoredMappings = UserDefaults.standard.data(forKey: mappingKey)
        defer {
            lab.doctorPanColorMappings = originalMappings
            UserDefaults.standard.set(originalStoredMappings, forKey: mappingKey)
        }
        lab.doctorPanColorMappings = [LabDoctorPanColorMapping(doctorName: oldName, panColorName: "Red")]

        await fixture.refresh(http)
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let initial = try fixture.contacts()
        XCTAssertEqual(lab.effectivePanColors(for: initial, clinic: clinic).map(\.panColorName), ["Green Pearl"])
        let inactiveSince = Date(timeIntervalSince1970: 1_790_000_000)
        activity.setInactive(true, contact: try XCTUnwrap(initial.first), contacts: initial, at: inactiveSince)
        fixture.context.insert(CDLCaseLog(direction: "Outgoing", status: "completed", provider: oldName,
                                          patientId: "TEST, F0001", caseType: "Crown"))
        fixture.context.insert(CDLCaseLog(direction: "Outgoing", status: "completed", provider: "Lark",
                                          patientId: "TEST, F0002", caseType: "Crown"))
        try fixture.context.save()

        await fixture.refresh(http)
        clinic.reload()
        let contacts = try fixture.contacts()
        XCTAssertEqual(contacts.map(\.id), [alpha])
        XCTAssertEqual(contacts.map(\.name), [newName])
        XCTAssertEqual(contacts.first?.clinicAuthorityVersion, 2)
        XCTAssertEqual(activity.entries.first { $0.contactID == alpha }?.displayName, newName)
        let aliases = activity.entries.filter { $0.contactID == nil }
        XCTAssertEqual(Set(aliases.map(\.displayName)), [oldName, "Lark"])
        XCTAssertEqual(Set(aliases.map(\.markedInactiveAt)), [inactiveSince])
        XCTAssertEqual(
            try fixture.store.deviceRecordStore.load()[.doctorContact, alpha.uuidString]?.acceptedBaseline?.syncVersion, 2
        )
        XCTAssertNil(lab.panColor(forDoctorName: oldName))
        XCTAssertEqual(lab.panColor(forDoctorName: newName), "Red")
        let stored = try XCTUnwrap(UserDefaults.standard.data(forKey: mappingKey))
        let storedMappings = try JSONDecoder().decode([LabDoctorPanColorMapping].self, from: stored)
        XCTAssertEqual(storedMappings.map(\.doctorName), [newName])
        let effective = lab.effectivePanColors(for: contacts, clinic: clinic)
        XCTAssertEqual(effective.map(\.doctorName), [newName])
        XCTAssertEqual(effective.map(\.panColorName), ["Green Pearl"])

        await fixture.refresh(http)
        clinic.reload()
        let offline = lab.effectivePanColors(for: contacts, clinic: clinic)
        XCTAssertEqual(offline.map(\.doctorName), [newName])
        XCTAssertEqual(offline.map(\.panColorName), ["Red"])
        XCTAssertEqual(queries(http), [nil, "since=snapshot", "since=delta", "since=renamed"])
    }

    func testEffectivePanColorsHidesStaleMappingForManagedContactWithoutColor() throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let doctor = DoctorContact(id: alpha, name: "Synthetic Alpha", emailTo: "")
        doctor.clinicAuthorityScope = fixture.store.clinicScope
        try fixture.store.updateClinicState {
            $0.settings = .init(turnaround: .init(defaultWorkdays: 11, caseTypeOverrides: [:]), labs: [], panColors: [:])
        }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        defer { lab.doctorPanColorMappings = originalMappings }
        lab.doctorPanColorMappings = [LabDoctorPanColorMapping(doctorName: doctor.name, panColorName: "Red")]

        XCTAssertTrue(clinic.managesPanColor(doctor))
        XCTAssertEqual(lab.panColor(forDoctorName: doctor.name), "Red")
        XCTAssertNil(lab.panColor(for: doctor, clinic: clinic))
        XCTAssertTrue(lab.effectivePanColors(for: [doctor], clinic: clinic).isEmpty)
    }

    func testPhoneOnlySmithKeepsColorAlongsideManagedDrSmith() throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let managed = DoctorContact(id: alpha, name: "Dr Smith", emailTo: "")
        managed.clinicAuthorityScope = fixture.store.clinicScope
        let phone = DoctorContact(name: "Smith", emailTo: "")
        let lab = LabSettingsService.shared
        let originalMappings = lab.doctorPanColorMappings
        defer { lab.doctorPanColorMappings = originalMappings }
        lab.doctorPanColorMappings = [
            LabDoctorPanColorMapping(doctorName: phone.name, panColorName: "Red")
        ]

        try fixture.store.updateClinicState {
            $0.settings = .init(turnaround: .init(defaultWorkdays: 11, caseTypeOverrides: [:]), labs: [], panColors: [:])
            $0.contactFeedEnabled = true
        }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        XCTAssertEqual(lab.effectivePanColors(for: [managed, phone], clinic: clinic).map(\.panColorName), ["Red"])

        managed.linkedLocalPanColor = "Blue"
        XCTAssertEqual(lab.effectivePanColors(for: [managed, phone], clinic: clinic).map(\.panColorName), ["Red", "Blue"])
        XCTAssertEqual(lab.effectivePanColors(for: [managed], clinic: clinic).map(\.panColorName), ["Blue"])
    }

    func testLegacyDecodeAndScopedSettingsPersistence() throws {
        let legacy = try JSONDecoder().decode(ClinicSyncState.self, from: Data("{}".utf8))
        XCTAssertNil(legacy.settings)
        XCTAssertNil(legacy.contacts)
        let olderCaseState = try WebCDLSyncCoding.makeDecoder().decode(
            WebCDLSyncState.self, from: Data(#"{"lastPullCursor":"legacy"}"#.utf8)
        )
        XCTAssertEqual(olderCaseState.lastPullCursor, "legacy")
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let values = ClinicSettingsValues(turnaround: .init(defaultWorkdays: 11, caseTypeOverrides: [:]), labs: [], panColors: [alpha: "Metal Pearl"])
        try fixture.store.updateClinicState { $0.settings = values }
        let restored = ClinicSettingsCache(currentStore: { fixture.store })
        XCTAssertEqual(restored.state.settings, values)
        XCTAssertEqual(restored.state.settings?.offeredLabs, ["CDL"])
    }

    private func settingsJSON(colors: String) -> String {
        """
        {"sections":[{"section":"turnaround_rules","value":{"defaultWorkdays":11,"caseTypeOverrides":{}}},{"section":"labs","value":[]},{"section":"pan_colors","value":\(colors)}]}
        """
    }

    private func page(
        _ cursor: String, items: [String] = [], tombstones: [String] = [], hasMore: Bool = false
    ) -> (Int, String) {
        (200, """
        {"doctorContacts":[\(items.joined(separator: ","))],"tombstones":[\(tombstones.joined(separator: ","))],"hasMore":\(hasMore),"nextCursor":"\(cursor)"}
        """)
    }

    private func item(
        _ id: UUID, name: String, version: Int, email: String? = nil,
        emailCCJSON: String = #"["one@example.test","two@example.test"]"#,
        practiceJSON: String = #""Synthetic Practice""#, phoneJSON: String = "null"
    ) -> String {
        let emailJSON = email.map { "\"\($0)\"" } ?? "null"
        return """
        {"id":"\(id.uuidString)","name":"\(name)","practice":\(practiceJSON),"phone":\(phoneJSON),"email":\(emailJSON),"emailCc":\(emailCCJSON),"preferredTimezone":"America/Chicago","syncVersion":\(version),"createdAt":"\(time)","updatedAt":"\(time)"}
        """
    }

    private func tombstone(_ id: UUID, _ version: Int) -> String {
        """
        {"stableId":"\(id.uuidString)","syncVersion":\(version),"deletedAt":"\(time)"}
        """
    }

    private func queries(_ http: FakeWebCDLSyncHTTPClient) -> [String?] {
        http.requests.filter { $0.url?.path == "/v1/doctor-contacts" }.map { $0.url?.query }
    }

    private final class EditContactOnRequestHTTPClient: WebCDLSyncHTTPClient {
        let base: FakeWebCDLSyncHTTPClient
        let edit: @MainActor () -> Void

        init(responses: [(Int, String)], edit: @escaping @MainActor () -> Void) {
            base = FakeWebCDLSyncHTTPClient(responses: responses)
            self.edit = edit
        }

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            if request.url?.path == "/v1/doctor-contacts" { await edit() }
            return try await base.data(for: request)
        }
    }

    @MainActor
    private struct Fixture {
        let suite = "ClinicSettingsSyncServiceTests-\(UUID())"
        let defaults: UserDefaults
        let container: ModelContainer
        let context: ModelContext
        let store: WebCDLSyncStateStore

        init() throws {
            defaults = UserDefaults(suiteName: suite)!
            container = try ModelContainer(
                for: DoctorContact.self, DoctorDailyReportLog.self, CDLCaseLog.self, LabWorkLog.self,
                configurations: ModelConfiguration(isStoredInMemoryOnly: true)
            )
            context = container.mainContext
            store = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-clinic")
        }

        func cleanup() {
            defaults.removePersistentDomain(forName: suite)
        }

        func contacts() throws -> [DoctorContact] {
            try context.fetch(FetchDescriptor<DoctorContact>())
        }

        func refresh(_ http: WebCDLSyncHTTPClient) async {
            let client = try! WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
            await ClinicSettingsSyncService.refresh(client: client, store: store, in: context, at: Date())
        }
    }
}
