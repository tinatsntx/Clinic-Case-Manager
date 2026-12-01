import Combine
import CryptoKit
import Foundation
import SwiftData

struct ClinicSettingsValues: Codable, Equatable {
    struct Turnaround: Codable, Equatable {
        let defaultWorkdays: Int
        let caseTypeOverrides: [String: Int]

        func overrideWorkdays(for key: String) -> Int? {
            caseTypeOverrides[key].map(CDLTurnaroundPolicyService.normalizedWorkdays)
        }
    }

    let turnaround: Turnaround
    let labs: [String]
    let panColors: [UUID: String]

    var offeredLabs: [String] {
        [CDLCaseLog.defaultLabName] + labs.filter {
            $0.caseInsensitiveCompare(CDLCaseLog.defaultLabName) != .orderedSame
        }
    }

    static func comparisonKey(_ name: String?) -> String {
        let key = asciiKey(name ?? "")
        return key.isEmpty ? "unspecified" : key
    }

    static func canLinkName(_ name: String) -> Bool {
        !asciiKey(name).isEmpty
    }

    private static func asciiKey(_ name: String) -> String {
        name.lowercased().replacingOccurrences(of: "[^a-z0-9]", with: "", options: .regularExpression)
    }

    struct Response: Decodable {
        let values: ClinicSettingsValues

        private struct Section: Decodable {
            let section: String
            let turnaround: Turnaround?
            let labs: [String]?
            let panColors: [UUID: String]?

            private enum CodingKeys: String, CodingKey { case section, value }

            init(from decoder: Decoder) throws {
                let container = try decoder.container(keyedBy: CodingKeys.self)
                section = try container.decode(String.self, forKey: .section)
                turnaround = section == "turnaround_rules" ? try container.decode(Turnaround.self, forKey: .value) : nil
                labs = section == "labs" ? try container.decode([String].self, forKey: .value) : nil
                if section == "pan_colors" {
                    let raw = try container.decode([String: String].self, forKey: .value)
                    var colors: [UUID: String] = [:]
                    for (id, color) in raw {
                        guard let uuid = UUID(uuidString: id), colors[uuid] == nil else {
                            throw WebCDLSyncError.invalidResponse
                        }
                        colors[uuid] = color
                    }
                    panColors = colors
                } else {
                    panColors = nil
                }
            }
        }

        private enum CodingKeys: String, CodingKey { case sections }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            let sections = try container.decode([Section].self, forKey: .sections)
            guard let raw = sections.compactMap(\.turnaround).first,
                  let labs = sections.compactMap(\.labs).first,
                  let colors = sections.compactMap(\.panColors).first else {
                throw WebCDLSyncError.invalidResponse
            }
            var overrides: [String: Int] = [:]
            for (name, days) in raw.caseTypeOverrides {
                let key = ClinicSettingsValues.comparisonKey(name)
                guard overrides[key] == nil else { throw WebCDLSyncError.invalidResponse }
                overrides[key] = CDLTurnaroundPolicyService.normalizedWorkdays(days)
            }
            values = ClinicSettingsValues(
                turnaround: .init(
                    defaultWorkdays: CDLTurnaroundPolicyService.normalizedWorkdays(raw.defaultWorkdays),
                    caseTypeOverrides: overrides
                ),
                labs: labs,
                panColors: colors
            )
        }
    }
}

struct ClinicContactProgress: Codable, Equatable {
    var checkpoint: String?
    var didReadHistory = false
    var tombstoneVersions: [UUID: Int] = [:]
}

struct ClinicSyncState: Codable, Equatable {
    var settings: ClinicSettingsValues?
    var contacts: ClinicContactProgress?
    var contactFeedEnabled: Bool?
    var panColorAssignedIDs: Set<UUID>?
    var lastAttemptAt: Date?
    var initialSettingsPending: Bool?
    var initialCasePullStartedAt: Date?

    var hasContactAuthority: Bool { contactFeedEnabled ?? (contacts != nil) }
}

final class ClinicSettingsCache: ObservableObject {
    static let shared = ClinicSettingsCache()

    @Published private(set) var state: ClinicSyncState
    private(set) var scope: String

    private let currentStore: () -> WebCDLSyncStateStore

    init(currentStore: @escaping () -> WebCDLSyncStateStore = WebCDLSyncStateStore.currentClinicStore) {
        self.currentStore = currentStore
        let store = currentStore()
        scope = store.clinicScope
        state = store.loadClinicState()
    }

    func reload() {
        let store = currentStore()
        let next = store.loadClinicState()
        let changed = scope != store.clinicScope ||
            state.settings != next.settings || state.panColorAssignedIDs != next.panColorAssignedIDs ||
            state.hasContactAuthority != next.hasContactAuthority
        scope = store.clinicScope
        if changed { state = next }
    }

    func currentDeviceRecordStore() -> WebCDLDeviceRecordSyncStateStore? {
        let store = currentStore()
        return store.isCurrentClinicScope && store.clinicScope == scope ? store.deviceRecordStore : nil
    }

    func manages(_ doctor: DoctorContact) -> Bool {
        state.hasContactAuthority && doctor.clinicAuthorityScope == scope && !doctor.isPendingClinicRemoval
    }

    func managesPanColor(_ doctor: DoctorContact) -> Bool {
        guard !doctor.isPendingClinicRemoval, doctor.clinicKeptOnPhoneScope != scope,
              let settings = state.settings else { return false }
        return doctor.clinicAuthorityScope == scope || settings.panColors[doctor.id] != nil ||
            state.panColorAssignedIDs?.contains(doctor.id) == true
    }

    func clearPriorPanColorAssignment(for id: UUID) throws {
        let store = currentStore()
        guard store.isCurrentClinicScope, store.clinicScope == scope else { return }
        let saved = store.loadClinicState()
        guard saved.settings?.panColors[id] == nil,
              saved.panColorAssignedIDs?.contains(id) == true else { return }
        // A phone edit supersedes a removed assignment until the clinic assigns a color again.
        try store.updateClinicState { _ = $0.panColorAssignedIDs?.remove(id) }
        reload()
    }

    func canEditContact(_ doctor: DoctorContact) -> Bool {
        !doctor.isPendingClinicRemoval && (!manages(doctor) || !managesPanColor(doctor))
    }

    func canUseClinicValues(_ doctor: DoctorContact) -> Bool {
        manages(doctor) && doctor.clinicReviewReason != nil && doctor.clinicAuthorityValues != nil
    }
}

struct ClinicDoctorContactPage: Decodable {
    let doctorContacts: [ClinicDoctorContactItem]
    let tombstones: [Tombstone]
    let hasMore: Bool
    let nextCursor: String

    struct Tombstone: Decodable {
        let stableId: UUID
        let syncVersion: Int
        let deletedAt: Date
    }
}

struct ClinicDoctorContactItem: Codable {
    typealias LegacyField = WebCDLDeviceRecordSyncState.Entry.LegacyContactField

    let id: UUID
    let name: String
    let practice: String?
    let phone: String?
    let email: String?
    let emailCc: [String]?
    let sendDailyReport: Bool?
    let preferredTimezone: String?
    let syncVersion: Int
    let createdAt: Date
    let updatedAt: Date

    func apply(to doctor: DoctorContact, preservingLegacyFields fields: [LegacyField] = []) {
        doctor.name = name
        if !fields.contains(.practice) || Self.nonBlank(practice) { doctor.practice = practice }
        if !fields.contains(.phone) || Self.nonBlank(phone) { doctor.phone = phone }
        doctor.emailTo = email ?? ""
        doctor.emailCC = emailCc.flatMap { $0.isEmpty ? nil : $0.joined(separator: ",") }
        doctor.sendDailyReport = sendDailyReport ?? true
        doctor.preferredTimezone = preferredTimezone
        doctor.createdAt = createdAt
        doctor.updatedAt = updatedAt
    }

    static func nonBlank(_ value: String?) -> Bool {
        value?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false
    }

    func matchesLegacyPush(from doctor: DoctorContact) -> Bool {
        func trimmed(_ value: String?) -> String? {
            guard let result = value?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !result.isEmpty else { return nil }
            return result
        }
        return trimmed(doctor.name) == trimmed(name) &&
            trimmed(doctor.emailTo) == trimmed(email) &&
            trimmed(doctor.emailCC) == trimmed(emailCc?.first) &&
            doctor.sendDailyReport == (sendDailyReport ?? true) &&
            trimmed(doctor.preferredTimezone) == trimmed(preferredTimezone)
    }

    func value(for field: LegacyField) -> String? {
        field == .phone ? phone : practice
    }

    func makeContact(preserving fields: [LegacyField] = [], from local: DoctorContact? = nil) -> DoctorContact {
        let contact = DoctorContact(id: id, name: name, emailTo: email ?? "", phone: local?.phone)
        contact.practice = local?.practice
        apply(to: contact, preservingLegacyFields: fields)
        return contact
    }
}

enum ClinicContactFeedError: Error {
    case cursorReset
    case scopeChanged
}

@MainActor
enum ClinicSettingsSyncService {
    private static var runningScopes: Set<String> = []

    enum ContactReviewChoice {
        case useClinicValues
        case removeFromPhone
        case keepOnPhone
    }

    static func resolveContactReview(
        _ choice: ContactReviewChoice, for doctor: DoctorContact,
        clinic: ClinicSettingsCache = .shared, in context: ModelContext
    ) throws {
        if context.hasChanges { try context.save() }
        let sidecar = doctor.clinicAuthorityScope == clinic.scope ? clinic.currentDeviceRecordStore() : nil
        let stableId = doctor.id.uuidString.lowercased()
        var resolvedEntry: WebCDLDeviceRecordSyncState.Entry?
        var orphanedPanColorName: String? = nil
        var panColorRename: (oldName: String, otherContacts: [DoctorContact])?
        var activityRename: (oldName: String, inactiveSince: Date, providers: [String])?
        switch choice {
        case .useClinicValues:
            guard clinic.canUseClinicValues(doctor), let data = doctor.clinicAuthorityValues else { return }
            let item = try JSONDecoder().decode(ClinicDoctorContactItem.self, from: data)
            guard item.id == doctor.id, item.syncVersion == doctor.clinicAuthorityVersion,
                  doctor.clinicAuthorityFingerprint != nil else { throw WebCDLSyncError.invalidResponse }
            let formatter = WebCDLDeviceRecordPushService.isoFormatter()
            guard let fingerprint = WebCDLDeviceRecordPushService.projection(of: item.makeContact(), formatter: formatter)
                .projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
            let prior = try sidecar?.load()[.doctorContact, stableId]
            let stillOmitted = (prior?.legacyContactOmittedFields ?? []).filter {
                !ClinicDoctorContactItem.nonBlank(item.value(for: $0))
            }
            resolvedEntry = .init(
                serverSyncVersion: item.syncVersion,
                acceptedBaseline: .init(syncVersion: item.syncVersion, fingerprint: fingerprint),
                legacyContactOmittedFields: stillOmitted.isEmpty ? nil : stillOmitted
            )
            if item.name != doctor.name {
                let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
                panColorRename = (doctor.name, contacts.filter { $0.id != doctor.id })
                if let inactiveSince = DoctorActivityStore.shared.resolver(contacts: contacts).markedInactiveAt(for: doctor) {
                    activityRename = (doctor.name, inactiveSince, try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.provider))
                }
            }
            item.apply(to: doctor, preservingLegacyFields: stillOmitted)
            doctor.clinicReviewReason = nil
        case .removeFromPhone:
            guard doctor.isPendingClinicRemoval else { return }
            let key = DoctorDailyReportService.doctorIdentityKey(doctor.name)
            let others = try context.fetch(FetchDescriptor<DoctorContact>())
            if !others.contains(where: {
                $0.id != doctor.id && DoctorDailyReportService.doctorIdentityKey($0.name) == key
            }) {
                orphanedPanColorName = doctor.name
            }
            context.delete(doctor)
        case .keepOnPhone:
            guard doctor.isPendingClinicRemoval else { return }
            doctor.clinicKeptOnPhoneScope = doctor.clinicAuthorityScope
            doctor.clinicAuthorityScope = nil
            doctor.clinicAuthorityVersion = nil
            doctor.clinicAuthorityFingerprint = nil
            doctor.clinicAuthorityName = nil
            doctor.clinicAuthorityValues = nil
            doctor.linkedLocalPanColor = nil
            doctor.clinicReviewReason = nil
        }
        do {
            try context.save()
        } catch {
            context.rollback()
            throw error
        }

        if let rename = panColorRename {
            if let activityRename {
                let keepPreviousName = DoctorContactSyncService.wouldBackfillName(
                    activityRename.oldName, providers: activityRename.providers, contacts: rename.otherContacts + [doctor]
                )
                DoctorActivityStore.shared.updateName(contactID: doctor.id, newName: doctor.name,
                                                      previousName: activityRename.oldName, inactiveSince: activityRename.inactiveSince,
                                                      keepPreviousName: keepPreviousName,
                                                      contacts: rename.otherContacts + [doctor])
            }
            LabSettingsService.shared.movePanColorMapping(
                from: rename.oldName, to: doctor.name, alongside: rename.otherContacts
            )
        }
        if let sidecar {
            var state = try sidecar.load()
            state[.doctorContact, stableId] = resolvedEntry
            try sidecar.save(state)
        }

        let lab = LabSettingsService.shared
        if let orphanedPanColorName, lab.panColor(forDoctorName: orphanedPanColorName) != nil {
            lab.setPanColor("", forDoctorName: orphanedPanColorName)
            lab.saveSettings()
        }
    }

    @discardableResult
    static func refresh(
        client: WebCDLSyncClient, store: WebCDLSyncStateStore, in context: ModelContext, at date: Date
    ) async -> Bool {
        guard store.isCurrentClinicScope, runningScopes.insert(store.clinicScope).inserted else { return false }
        defer { runningScopes.remove(store.clinicScope) }
        let sidecar = store.deviceRecordStore
        guard WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return false }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }
        let generation = store.clinicGeneration
        try? store.updateClinicState { $0.lastAttemptAt = date }

        // The feature gates are independent. A network or decode failure leaves the prior value applied.
        var settingsUpdated = false
        var contactsUpdated = false
        defer {
            if settingsUpdated, contactsUpdated, store.loadClinicState().initialSettingsPending == true {
                try? store.updateClinicState { $0.initialSettingsPending = nil }
            }
        }
        do {
            let settings = try await client.fetchClinicSettings()
            try checkScope(store, generation: generation)
            try store.updateClinicState { state in
                state.settings = settings
                if let settings {
                    state.panColorAssignedIDs = (state.panColorAssignedIDs ?? []).union(settings.panColors.keys)
                }
            }
            settingsUpdated = true
        } catch {}

        do {
            try checkScope(store, generation: generation)
            let reconcile = ClinicDoctorContactReconciler(scope: store.clinicScope, sidecar: sidecar, in: context)
            var progress = store.loadClinicState().contacts ?? ClinicContactProgress()
            // Early IP-06 holds did not retain the clinic values needed for offline review.
            if progress.checkpoint != nil {
                let requiresFullPull = try sidecar.load().entries(for: .doctorContact).values.contains {
                    $0.needsFullPull != nil || $0.submission != nil
                }
                let missingHeldValues = try reconcile.hasHoldWithoutClinicValues()
                if requiresFullPull || missingHeldValues {
                    progress.checkpoint = nil
                }
            }
            // Continuation cursors depend on the earlier pages staged in memory.
            // After an interruption, restart from the last applied checkpoint.
            store.setClinicCursor(nil)
            for attempt in 0...1 {
                do {
                    if progress.checkpoint == nil {
                        let revisions = try reconcile.localRevisions()
                        guard let snapshot = try await read(client, query: nil, store: store, generation: generation) else {
                            contactsUpdated = true
                            return settingsUpdated
                        }
                        var history: Batch?
                        if !progress.didReadHistory, try reconcile.hasLegacyContacts() {
                            history = try await read(
                                client, query: URLQueryItem(name: "since", value: "0"),
                                store: store, generation: generation
                            )
                            guard history != nil else {
                                contactsUpdated = true
                                return settingsUpdated
                            }
                        }
                        progress.tombstoneVersions = [:]
                        try reconcile.apply(
                            snapshot: snapshot.items, batch: history, progress: &progress,
                            settings: store.loadClinicState().settings, revisions: revisions
                        )
                        progress.didReadHistory = true
                        progress.checkpoint = snapshot.checkpoint
                        try store.updateClinicState {
                            $0.contacts = progress
                            $0.contactFeedEnabled = true
                        }
                    }
                    guard let checkpoint = progress.checkpoint else { return false }
                    let revisions = try reconcile.localRevisions()
                    guard let delta = try await read(
                        client, query: URLQueryItem(name: "since", value: checkpoint),
                        store: store, generation: generation
                    ) else {
                        contactsUpdated = true
                        return settingsUpdated
                    }
                    try reconcile.apply(
                        snapshot: nil, batch: delta, progress: &progress,
                        settings: store.loadClinicState().settings, revisions: revisions
                    )
                    progress.checkpoint = delta.checkpoint
                    try store.updateClinicState { $0.contacts = progress }
                    contactsUpdated = true
                    return settingsUpdated
                } catch ClinicContactFeedError.cursorReset {
                    progress.checkpoint = nil
                    try store.updateClinicState { state in
                        if state.contacts != nil { state.contacts = progress }
                    }
                    if attempt == 1 { return false }
                }
            }
        } catch {
            // Optional clinic reads must not turn a successful case sync into a failure.
        }
        return false
    }

    private static func checkScope(_ store: WebCDLSyncStateStore, generation: String?) throws {
        try Task.checkCancellation()
        guard store.isCurrentClinicScope, store.clinicGeneration == generation else {
            throw ClinicContactFeedError.scopeChanged
        }
    }

    struct Batch {
        var items: [ClinicDoctorContactItem] = []
        var tombstones: [ClinicDoctorContactPage.Tombstone] = []
        var checkpoint = ""
    }

    private static func read(
        _ client: WebCDLSyncClient,
        query: URLQueryItem?,
        store: WebCDLSyncStateStore,
        generation: String?
    ) async throws -> Batch? {
        var query = query
        var batch = Batch()
        var cursors: Set<String> = []
        defer {
            if store.clinicGeneration == generation { store.setClinicCursor(nil) }
        }
        while true {
            try checkScope(store, generation: generation)
            let page = try await client.fetchDoctorContacts(query: query)
            try checkScope(store, generation: generation)
            guard let page else {
                try store.updateClinicState {
                    $0.contacts?.checkpoint = nil
                    $0.contactFeedEnabled = false
                }
                return nil
            }
            guard !page.nextCursor.isEmpty, cursors.insert(page.nextCursor).inserted else {
                throw WebCDLSyncError.invalidResponse
            }
            batch.items.append(contentsOf: page.doctorContacts)
            batch.tombstones.append(contentsOf: page.tombstones)
            if !page.hasMore {
                batch.checkpoint = page.nextCursor
                return batch
            }
            store.setClinicCursor(page.nextCursor)
            query = URLQueryItem(name: "cursor", value: page.nextCursor)
        }
    }
}

@MainActor
private struct ClinicDoctorContactReconciler {
    let scope: String
    let sidecar: WebCDLDeviceRecordSyncStateStore
    let context: ModelContext

    init(scope: String, sidecar: WebCDLDeviceRecordSyncStateStore, in context: ModelContext) {
        self.scope = scope
        self.sidecar = sidecar
        self.context = context
    }

    func hasLegacyContacts() throws -> Bool {
        let descriptor = FetchDescriptor<DoctorContact>(
            predicate: #Predicate { $0.clinicAuthorityScope == nil }
        )
        return try context.fetchCount(descriptor) > 0
    }

    func hasHoldWithoutClinicValues() throws -> Bool {
        // Keep the store predicate to one comparison; the compiler times out type-checking the compound form.
        let currentScope: String? = scope
        let descriptor = FetchDescriptor<DoctorContact>(
            predicate: #Predicate<DoctorContact> { $0.clinicAuthorityScope == currentScope }
        )
        let scoped: [DoctorContact] = try context.fetch(descriptor)
        return scoped.contains { contact in
            contact.clinicAuthorityName != nil && contact.clinicReviewReason != nil && contact.clinicAuthorityValues == nil
        }
    }

    func localRevisions() throws -> [UUID: Date] {
        Dictionary(
            try context.fetch(FetchDescriptor<DoctorContact>()).map { ($0.id, $0.updatedAt) },
            uniquingKeysWith: { first, _ in first }
        )
    }

    func apply(
        snapshot: [ClinicDoctorContactItem]?,
        batch: ClinicSettingsSyncService.Batch?,
        progress: inout ClinicContactProgress,
        settings: ClinicSettingsValues?,
        revisions: [UUID: Date]
    ) throws {
        // Persist any unrelated pending work before the reconciliation transaction.
        if context.hasChanges { try context.save() }
        let existing = try context.fetch(FetchDescriptor<DoctorContact>())
        let activity = DoctorActivityStore.shared.resolver(contacts: existing)
        let previousNames = existing.filter { $0.clinicAuthorityScope == scope }.map {
            (id: $0.id, name: $0.name, inactiveSince: activity.markedInactiveAt(for: $0))
        }
        var activityRekeys: [(oldID: UUID, contact: DoctorContact)] = []
        var providers: [String] = []
        var contacts = Dictionary(existing.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var deviceRecords = try sidecar.load()
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let editedAfterSubmission = Set(existing.compactMap { doctor -> UUID? in
            let prior = deviceRecords[.doctorContact, doctor.id.uuidString]
            guard let prior, prior.submission != nil else { return nil }
            let projection = WebCDLDeviceRecordPushService.projection(of: doctor, formatter: formatter)
            guard let fingerprint = projection.projectionFingerprint() else { return doctor.id }
            return prior.editedAfterSubmission(fingerprint: fingerprint, updatedAt: doctor.updatedAt) ? doctor.id : nil
        })
        let editedWhilePulling = Set(existing.compactMap { doctor -> UUID? in
            guard let previous = revisions[doctor.id], doctor.updatedAt == previous else { return doctor.id }
            return nil
        })
        func mustPreserve(_ id: UUID) -> Bool {
            editedAfterSubmission.contains(id) || editedWhilePulling.contains(id) ||
                deviceRecords[.doctorContact, id.uuidString]?.preserveLocalEdit == true
        }

        do {
            if let snapshot {
                let seen = Set(snapshot.map(\.id))
                for doctor in existing where doctor.clinicAuthorityScope == scope && !seen.contains(doctor.id) {
                    remove(doctor, contacts: &contacts, preserve: mustPreserve(doctor.id))
                    if contacts[doctor.id] != nil { doctor.clinicAuthorityVersion = nil }
                }
                for item in snapshot {
                    let preserve = mustPreserve(item.id)
                    try upsert(item, authoritative: true, contacts: &contacts, tombstones: &progress.tombstoneVersions,
                               state: &deviceRecords, preserve: preserve, editedAfterSubmission: editedAfterSubmission.contains(item.id))
                }
            }
            if let batch {
                for item in batch.items {
                    let preserve = mustPreserve(item.id)
                    try upsert(item, authoritative: false, contacts: &contacts, tombstones: &progress.tombstoneVersions,
                               state: &deviceRecords, preserve: preserve, editedAfterSubmission: editedAfterSubmission.contains(item.id))
                }
                for tombstone in batch.tombstones {
                    let id = tombstone.stableId
                    let doctor = contacts[id]
                    let knownVersion = doctor?.clinicAuthorityScope == scope ? doctor?.clinicAuthorityVersion : nil
                    guard tombstone.syncVersion > (progress.tombstoneVersions[id] ?? 0),
                          tombstone.syncVersion >= (knownVersion ?? 0) else { continue }
                    if let doctor, doctor.clinicKeptOnPhoneScope != scope {
                        progress.tombstoneVersions[id] = tombstone.syncVersion
                        remove(doctor, contacts: &contacts, preserve: mustPreserve(id))
                    }
                }
            }
            for doctor in contacts.values where doctor.clinicAuthorityScope == scope &&
                doctor.clinicReviewReason != nil && !doctor.isPendingClinicRemoval {
                let prior = deviceRecords[.doctorContact, doctor.id.uuidString]
                let sameRevision = prior?.reviewedLocalUpdatedAt == doctor.updatedAt &&
                    !editedWhilePulling.contains(doctor.id) && !editedAfterSubmission.contains(doctor.id)
                if prior?.preserveLocalEdit != true || sameRevision,
                   fingerprint(doctor) == (try authorityFingerprint(for: doctor, prior: prior)) {
                    doctor.clinicReviewReason = nil
                }
            }
            if snapshot == nil {
                let protectedIDs = Set(contacts.keys.filter { mustPreserve($0) })
                activityRekeys = try linkPhoneContacts(contacts: &contacts, settings: settings, protectedIDs: protectedIDs)
            }
            if previousNames.contains(where: { previous in
                guard previous.inactiveSince != nil, let doctor = contacts[previous.id] else { return false }
                return !doctor.isPendingClinicRemoval && doctor.name != previous.name
            }) {
                providers = try context.fetch(FetchDescriptor<CDLCaseLog>()).map(\.provider)
            }
            try setDeviceRecordBases(
                contacts: contacts, completedSnapshot: snapshot != nil,
                tombstoneVersions: progress.tombstoneVersions,
                preserveRemovedEdits: editedAfterSubmission.union(editedWhilePulling), state: &deviceRecords
            )
            try context.save()
        } catch {
            context.rollback()
            throw error
        }
        let reconciled = Array(contacts.values)
        for (id, oldName, inactiveSince) in previousNames {
            guard let doctor = contacts[id], !doctor.isPendingClinicRemoval, doctor.name != oldName else { continue }
            LabSettingsService.shared.movePanColorMapping(from: oldName, to: doctor.name, alongside: reconciled)
            if let inactiveSince {
                let keepPreviousName = DoctorContactSyncService.wouldBackfillName(oldName, providers: providers, contacts: reconciled)
                DoctorActivityStore.shared.updateName(contactID: id, newName: doctor.name, previousName: oldName,
                                                      inactiveSince: inactiveSince, keepPreviousName: keepPreviousName,
                                                      contacts: reconciled)
            }
        }
        for rekey in activityRekeys {
            DoctorActivityStore.shared.rekey(from: rekey.oldID, to: rekey.contact)
        }
        try sidecar.save(deviceRecords)
    }

    private func setDeviceRecordBases(
        contacts: [UUID: DoctorContact],
        completedSnapshot: Bool,
        tombstoneVersions: [UUID: Int],
        preserveRemovedEdits: Set<UUID>,
        state: inout WebCDLDeviceRecordSyncState
    ) throws {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let type = WebCDLDeviceRecordType.doctorContact
        for (id, doctor) in contacts {
            let stableId = id.uuidString.lowercased()
            let prior = state[type, stableId]
            if doctor.clinicAuthorityScope == scope, let values = doctor.clinicAuthorityValues,
               let version = doctor.clinicAuthorityVersion, version > 0 {
                let item = try JSONDecoder().decode(ClinicDoctorContactItem.self, from: values)
                guard item.id == id, item.syncVersion == version else { throw WebCDLSyncError.invalidResponse }
                let server = WebCDLDeviceRecordPushService.projection(of: item.makeContact(), formatter: formatter)
                guard let fingerprint = server.projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
                var entry = WebCDLDeviceRecordSyncState.Entry(
                    serverSyncVersion: version,
                    acceptedBaseline: .init(syncVersion: version, fingerprint: fingerprint)
                )
                entry.legacyContactOmittedFields = prior?.legacyContactOmittedFields
                if doctor.clinicReviewReason != nil {
                    if prior?.preserveLocalEdit == true || prior?.submission != nil ||
                        prior?.needsFullPull == .unconfirmedBatch {
                        entry.preserveLocalEdit = true
                    }
                    entry.editorConflictFields = prior?.editorConflictFields
                    entry.reviewedLocalUpdatedAt = doctor.updatedAt
                    let local = WebCDLDeviceRecordPushService.projection(of: doctor, formatter: formatter)
                    entry.acceptedBaseline = prior?.acceptedBaseline
                    entry.needsReview = .init(
                        code: .syncConflict,
                        clientBaseSyncVersion: prior?.needsReview?.clientBaseSyncVersion ??
                            prior?.acceptedBaseline?.syncVersion ?? prior?.serverSyncVersion ?? 0,
                        conflictingFields: try server.differingFields(from: local, allowed: type.conflictFields)
                            .mergingConflictFields(prior?.editorConflictFields)
                            .mergingConflictFields(omittedConflicts(item, local: doctor, fields: entry.legacyContactOmittedFields ?? []))
                    )
                }
                state[type, stableId] = entry
            } else if doctor.clinicAuthorityScope == scope, doctor.isPendingClinicRemoval {
                let priorTombstone = prior?.needsReview?.code == .backendDeleted ? prior?.serverSyncVersion : nil
                let version = tombstoneVersions[id] ?? priorTombstone
                let base = prior?.needsReview?.clientBaseSyncVersion ??
                    prior?.acceptedBaseline?.syncVersion ?? prior?.serverSyncVersion ?? 0
                let outstandingSubmission = prior?.submission != nil || prior?.needsFullPull == .unconfirmedBatch
                var entry = WebCDLDeviceRecordSyncState.Entry(
                    serverSyncVersion: version, acceptedBaseline: prior?.acceptedBaseline,
                    needsReview: .init(
                        code: version == nil ? .syncConflict : .backendDeleted,
                        clientBaseSyncVersion: base, conflictingFields: ["deletedAt"]
                    )
                )
                if preserveRemovedEdits.contains(id) || outstandingSubmission || prior?.preserveLocalEdit == true {
                    entry.preserveLocalEdit = true
                }
                entry.editorConflictFields = prior?.editorConflictFields
                entry.legacyContactOmittedFields = prior?.legacyContactOmittedFields
                state[type, stableId] = entry
            } else if doctor.clinicAuthorityScope == nil, doctor.clinicKeptOnPhoneScope == nil,
                      doctor.clinicReviewReason == nil, !completedSnapshot {
                // Linking runs on the delta after the snapshot. Provision phone-only
                // IDs only after that pass has considered clinic matches.
                state[type, stableId] = WebCDLDeviceRecordPullService.absentEntry(prior)
            }
        }
        // Retire old IDs after clean removals and automatic name links.
        for key in state.entries(for: type).keys {
            if let id = UUID(uuidString: key), contacts[id] == nil { state[type, key] = nil }
        }
    }

    private func upsert(
        _ item: ClinicDoctorContactItem,
        authoritative: Bool,
        contacts: inout [UUID: DoctorContact],
        tombstones: inout [UUID: Int],
        state: inout WebCDLDeviceRecordSyncState,
        preserve: Bool,
        editedAfterSubmission: Bool
    ) throws {
        let prior = state[.doctorContact, item.id.uuidString]
        guard item.syncVersion > 0 else { throw WebCDLSyncError.invalidResponse }
        let existing = contacts[item.id]
        if !authoritative {
            let knownVersion = existing?.clinicAuthorityScope == scope ? existing?.clinicAuthorityVersion : nil
            guard item.syncVersion > (tombstones[item.id] ?? 0),
                  item.syncVersion > (knownVersion ?? 0) else { return }
        }
        let incoming = item.makeContact()
        let doctor = existing ?? incoming
        if existing == nil {
            contacts[item.id] = doctor
            context.insert(doctor)
        }
        let incomingFingerprint = fingerprint(incoming)
        let localFingerprint = fingerprint(doctor)
        let matchesLegacy = item.matchesLegacyPush(from: doctor)
        let firstAdoption = existing != nil && doctor.clinicAuthorityScope == nil &&
            doctor.clinicKeptOnPhoneScope == nil
        // An existing phone contact matched by ID may have been pushed before the sidecar
        // existed, and the clinic may have edited its legacy fields since then.
        let usedLegacyPush = firstAdoption || (existing != nil && doctor.clinicAuthorityScope == nil &&
            (prior?.serverSyncVersion ?? 0) > 0)
        var omitted = prior?.legacyContactOmittedFields ?? []
        if usedLegacyPush {
            omitted = [.phone, .practice]
        }
        omitted = omitted.filter { field in
            let local = field == .phone ? doctor.phone : doctor.practice
            let remote = item.value(for: field)
            return ClinicDoctorContactItem.nonBlank(local) && local != remote
        }
        let effectiveFingerprint = omitted.isEmpty ? incomingFingerprint :
            fingerprint(item.makeContact(preserving: omitted, from: doctor))
        let hasChanges = firstAdoption
            ? !matchesLegacy
            : localFingerprint != (try authorityFingerprint(for: doctor, prior: prior))
        let unknownSubmission = prior?.needsFullPull == .unconfirmedBatch && prior?.submission == nil
        let protectedEdit = existing != nil && (
            prior?.preserveLocalEdit == true || editedAfterSubmission ||
                (localFingerprint != effectiveFingerprint && (preserve || unknownSubmission))
        )
        var entry = prior ?? .init()
        entry.legacyContactOmittedFields = omitted.isEmpty ? nil : omitted
        if protectedEdit || !omittedConflicts(item, local: doctor, fields: omitted).isEmpty ||
            (existing != nil && localFingerprint != effectiveFingerprint &&
                (hasChanges || prior?.wasRestored == true)) {
            // Cleanup can accept a held matching revision without applying server fields.
            doctor.clinicReviewReason = "Local changes need review"
            if protectedEdit { entry.preserveLocalEdit = true }
        } else {
            if existing != nil && localFingerprint != effectiveFingerprint {
                item.apply(to: doctor, preservingLegacyFields: omitted)
            }
            doctor.clinicReviewReason = nil
        }
        state[.doctorContact, item.id.uuidString] = entry
        doctor.clinicAuthorityFingerprint = incomingFingerprint
        doctor.clinicAuthorityScope = scope
        doctor.clinicAuthorityVersion = item.syncVersion
        doctor.clinicAuthorityName = item.name
        doctor.clinicAuthorityValues = try JSONEncoder().encode(item)
        doctor.clinicKeptOnPhoneScope = nil
        tombstones.removeValue(forKey: item.id)
    }

    private func authorityFingerprint(
        for doctor: DoctorContact, prior: WebCDLDeviceRecordSyncState.Entry?
    ) throws -> String? {
        guard let fields = prior?.legacyContactOmittedFields, let values = doctor.clinicAuthorityValues else {
            return doctor.clinicAuthorityFingerprint
        }
        let item = try JSONDecoder().decode(ClinicDoctorContactItem.self, from: values)
        return fingerprint(item.makeContact(preserving: fields, from: doctor))
    }

    private func omittedConflicts(
        _ item: ClinicDoctorContactItem, local: DoctorContact, fields: [ClinicDoctorContactItem.LegacyField]
    ) -> [String] {
        fields.filter { field in
            let remote = item.value(for: field)
            let value = field == .phone ? local.phone : local.practice
            return ClinicDoctorContactItem.nonBlank(value) && ClinicDoctorContactItem.nonBlank(remote) && value != remote
        }.map(\.rawValue)
    }

    private func remove(_ doctor: DoctorContact, contacts: inout [UUID: DoctorContact], preserve: Bool) {
        if preserve || doctor.isPendingClinicRemoval || hasLocalEdits(doctor) {
            doctor.clinicAuthorityScope = scope
            doctor.clinicAuthorityName = nil
            doctor.clinicAuthorityValues = nil
            doctor.clinicReviewReason = DoctorContact.removedByClinicReason
        } else {
            contacts.removeValue(forKey: doctor.id)
            context.delete(doctor)
        }
    }

    private func hasLocalEdits(_ doctor: DoctorContact) -> Bool {
        // A legacy client never recorded which fields the server accepted.
        guard let baseline = doctor.clinicAuthorityFingerprint else { return true }
        return fingerprint(doctor) != baseline
    }

    private func linkPhoneContacts(
        contacts: inout [UUID: DoctorContact], settings: ClinicSettingsValues?, protectedIDs: Set<UUID>
    ) throws -> [(oldID: UUID, contact: DoctorContact)] {
        var activityRekeys: [(oldID: UUID, contact: DoctorContact)] = []
        let phone = Dictionary(grouping: contacts.values.filter {
            $0.clinicAuthorityScope == nil && $0.clinicKeptOnPhoneScope != scope && !protectedIDs.contains($0.id)
        }) {
            ClinicSettingsValues.comparisonKey($0.name)
        }
        let server = Dictionary(grouping: contacts.values.filter {
            $0.clinicAuthorityScope == scope && $0.clinicAuthorityName != nil
        }) {
            ClinicSettingsValues.comparisonKey($0.clinicAuthorityName)
        }
        for (key, localMatches) in phone {
            guard let serverMatches = server[key] else {
                for doctor in localMatches { doctor.clinicReviewReason = nil }
                continue
            }
            guard localMatches.count == 1, serverMatches.count == 1,
                  let local = localMatches.first, let remote = serverMatches.first,
                  ClinicSettingsValues.canLinkName(local.name),
                  ClinicSettingsValues.canLinkName(remote.clinicAuthorityName ?? ""),
                  remote.clinicReviewReason == nil else {
                for doctor in localMatches { doctor.clinicReviewReason = "Possible clinic contact match needs review" }
                continue
            }

            if settings?.panColors[remote.id] == nil {
                remote.linkedLocalPanColor = LabSettingsService.shared.panColor(forDoctorName: local.name)
            }
            if fingerprint(local, name: remote.name) != fingerprint(remote) {
                remote.practice = local.practice ?? remote.practice
                remote.phone = local.phone ?? remote.phone
                if !local.emailTo.isEmpty { remote.emailTo = local.emailTo }
                remote.emailCC = local.emailCC ?? remote.emailCC
                remote.sendDailyReport = local.sendDailyReport
                remote.preferredTimezone = local.preferredTimezone
                remote.updatedAt = local.updatedAt
                remote.clinicReviewReason = "Linked clinic contact. Local differences need review"
            }
            // Retain report deduplication history under the adopted ID.
            let oldID = local.id
            let logs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>(
                predicate: #Predicate { $0.doctorID == oldID }
            ))
            for log in logs {
                log.doctorID = remote.id
                log.doctorName = remote.name
            }
            contacts.removeValue(forKey: oldID)
            context.delete(local)
            activityRekeys.append((oldID, remote))
        }
        return activityRekeys
    }

    private func fingerprint(_ doctor: DoctorContact, name: String? = nil) -> String {
        let fields: [String?] = [
            name ?? doctor.name, doctor.practice, doctor.phone, doctor.emailTo, doctor.emailCC,
            doctor.sendDailyReport ? "true" : "false", doctor.preferredTimezone
        ]
        let data = (try? JSONEncoder().encode(fields)) ?? Data()
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}
