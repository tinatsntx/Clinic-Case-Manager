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

    func manages(_ doctor: DoctorContact) -> Bool {
        state.hasContactAuthority && doctor.clinicAuthorityScope == scope
    }

    func managesPanColor(_ doctor: DoctorContact) -> Bool {
        guard let settings = state.settings else { return false }
        return doctor.clinicAuthorityScope == scope || settings.panColors[doctor.id] != nil ||
            state.panColorAssignedIDs?.contains(doctor.id) == true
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

struct ClinicDoctorContactItem: Decodable {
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

    func apply(to doctor: DoctorContact) {
        doctor.name = name
        doctor.practice = practice
        doctor.phone = phone
        doctor.emailTo = email ?? ""
        doctor.emailCC = emailCc.flatMap { $0.isEmpty ? nil : $0.joined(separator: ",") }
        doctor.sendDailyReport = sendDailyReport ?? true
        doctor.preferredTimezone = preferredTimezone
        doctor.createdAt = createdAt
        doctor.updatedAt = updatedAt
    }

    func makeContact() -> DoctorContact {
        let contact = DoctorContact(id: id, name: name, emailTo: email ?? "")
        apply(to: contact)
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

    static func refresh(
        client: WebCDLSyncClient, store: WebCDLSyncStateStore, in context: ModelContext, at date: Date
    ) async {
        guard store.isCurrentClinicScope, runningScopes.insert(store.clinicScope).inserted else { return }
        defer { runningScopes.remove(store.clinicScope) }
        let generation = store.clinicGeneration
        try? store.updateClinicState { $0.lastAttemptAt = date }

        // The feature gates are independent. A network or decode failure leaves the prior value applied.
        do {
            let settings = try await client.fetchClinicSettings()
            try checkScope(store, generation: generation)
            try store.updateClinicState { state in
                state.settings = settings
                if let settings {
                    state.panColorAssignedIDs = (state.panColorAssignedIDs ?? []).union(settings.panColors.keys)
                }
            }
        } catch {}

        do {
            try checkScope(store, generation: generation)
            let reconcile = ClinicDoctorContactReconciler(scope: store.clinicScope, in: context)
            var progress = store.loadClinicState().contacts ?? ClinicContactProgress()
            // Continuation cursors depend on the earlier pages staged in memory.
            // After an interruption, restart from the last applied checkpoint.
            store.setClinicCursor(nil)
            for attempt in 0...1 {
                do {
                    if progress.checkpoint == nil {
                        guard let snapshot = try await read(client, query: nil, store: store, generation: generation) else { return }
                        var history: Batch?
                        if !progress.didReadHistory, try reconcile.hasLegacyContacts() {
                            history = try await read(
                                client, query: URLQueryItem(name: "since", value: "0"),
                                store: store, generation: generation
                            )
                            guard history != nil else { return }
                        }
                        progress.tombstoneVersions = [:]
                        try reconcile.apply(snapshot: snapshot.items, batch: history, progress: &progress, settings: store.loadClinicState().settings)
                        progress.didReadHistory = true
                        progress.checkpoint = snapshot.checkpoint
                        try store.updateClinicState {
                            $0.contacts = progress
                            $0.contactFeedEnabled = true
                        }
                    }
                    guard let checkpoint = progress.checkpoint,
                          let delta = try await read(
                            client, query: URLQueryItem(name: "since", value: checkpoint),
                            store: store, generation: generation
                          ) else { return }
                    try reconcile.apply(snapshot: nil, batch: delta, progress: &progress, settings: store.loadClinicState().settings)
                    progress.checkpoint = delta.checkpoint
                    try store.updateClinicState { $0.contacts = progress }
                    return
                } catch ClinicContactFeedError.cursorReset {
                    progress.checkpoint = nil
                    try store.updateClinicState { state in
                        if state.contacts != nil { state.contacts = progress }
                    }
                    if attempt == 1 { return }
                }
            }
        } catch {
            // Optional clinic reads must not turn a successful case sync into a failure.
        }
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
    let context: ModelContext

    init(scope: String, in context: ModelContext) {
        self.scope = scope
        self.context = context
    }

    func hasLegacyContacts() throws -> Bool {
        let descriptor = FetchDescriptor<DoctorContact>(
            predicate: #Predicate { $0.clinicAuthorityScope == nil }
        )
        return try context.fetchCount(descriptor) > 0
    }

    func apply(
        snapshot: [ClinicDoctorContactItem]?,
        batch: ClinicSettingsSyncService.Batch?,
        progress: inout ClinicContactProgress,
        settings: ClinicSettingsValues?
    ) throws {
        // Persist any unrelated pending work before the reconciliation transaction.
        if context.hasChanges { try context.save() }
        let existing = try context.fetch(FetchDescriptor<DoctorContact>())
        var contacts = Dictionary(existing.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        do {
            if let snapshot {
                let seen = Set(snapshot.map(\.id))
                for doctor in existing where doctor.clinicAuthorityScope == scope && !seen.contains(doctor.id) {
                    remove(doctor, contacts: &contacts)
                    if contacts[doctor.id] != nil { doctor.clinicAuthorityVersion = nil }
                }
                for item in snapshot {
                    upsert(item, authoritative: true, contacts: &contacts, tombstones: &progress.tombstoneVersions)
                }
            }
            if let batch {
                for item in batch.items {
                    upsert(item, authoritative: false, contacts: &contacts, tombstones: &progress.tombstoneVersions)
                }
                for tombstone in batch.tombstones {
                    let id = tombstone.stableId
                    let doctor = contacts[id]
                    let knownVersion = doctor?.clinicAuthorityScope == scope ? doctor?.clinicAuthorityVersion : nil
                    guard tombstone.syncVersion > (progress.tombstoneVersions[id] ?? 0),
                          tombstone.syncVersion >= (knownVersion ?? 0) else { continue }
                    if let doctor {
                        progress.tombstoneVersions[id] = tombstone.syncVersion
                        remove(doctor, contacts: &contacts)
                    }
                }
            }
            if snapshot == nil {
                try linkPhoneContacts(contacts: contacts, settings: settings)
            }
            try context.save()
        } catch {
            context.rollback()
            throw error
        }
    }

    private func upsert(
        _ item: ClinicDoctorContactItem,
        authoritative: Bool,
        contacts: inout [UUID: DoctorContact],
        tombstones: inout [UUID: Int]
    ) {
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
        if existing != nil, localFingerprint != incomingFingerprint,
           hasLocalEdits(doctor) {
            doctor.clinicReviewReason = "Local changes need review"
        } else {
            item.apply(to: doctor)
            doctor.clinicReviewReason = nil
        }
        doctor.clinicAuthorityFingerprint = incomingFingerprint
        doctor.clinicAuthorityScope = scope
        doctor.clinicAuthorityVersion = item.syncVersion
        doctor.clinicAuthorityName = item.name
        tombstones.removeValue(forKey: item.id)
    }

    private func remove(_ doctor: DoctorContact, contacts: inout [UUID: DoctorContact]) {
        if hasLocalEdits(doctor) {
            doctor.clinicAuthorityScope = scope
            doctor.clinicAuthorityName = nil
            doctor.clinicReviewReason = "Clinic contact removed. Local changes need review"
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

    private func linkPhoneContacts(contacts: [UUID: DoctorContact], settings: ClinicSettingsValues?) throws {
        let phone = Dictionary(grouping: contacts.values.filter { $0.clinicAuthorityScope == nil }) {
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
            context.delete(local)
        }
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
