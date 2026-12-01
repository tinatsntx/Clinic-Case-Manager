import Combine
import Foundation
import SwiftData

struct InactiveDoctorEntry: Codable, Hashable {
    var contactID: UUID?
    var identityKey: String
    var displayName: String
    var markedInactiveAt: Date
    // Historical aliases suppress placeholders. Delete tombstones still allow inactive rows to return.
    var blocksBackfill: Bool? = nil
}

struct DoctorActivityResolver {
    struct ContactSnapshot: Equatable {
        let namesByID: [UUID: String]

        init(_ contacts: [DoctorContact]) {
            namesByID = Dictionary(contacts.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first })
        }
    }

    private let contactNames: [String]
    private let inactiveSince: [String: Date]

    init(entries: [InactiveDoctorEntry], contacts: [DoctorContact]) {
        self.init(entries: entries, snapshot: ContactSnapshot(contacts))
    }

    init(entries: [InactiveDoctorEntry], snapshot: ContactSnapshot) {
        contactNames = Array(snapshot.namesByID.values)
        guard !entries.isEmpty else {
            inactiveSince = [:]
            return
        }
        let keysByID = snapshot.namesByID.mapValues(Self.identityKey)
        var dates: [String: Date] = [:]
        for entry in entries {
            let key = entry.contactID.flatMap { keysByID[$0] } ?? entry.identityKey
            dates[key] = min(dates[key] ?? entry.markedInactiveAt, entry.markedInactiveAt)
        }
        inactiveSince = dates
    }

    static func identityKey(_ name: String) -> String {
        DoctorDailyReportService.doctorIdentityKey(name)
    }

    func isInactive(_ contact: DoctorContact) -> Bool {
        markedInactiveAt(for: contact) != nil
    }

    func markedInactiveAt(for contact: DoctorContact) -> Date? {
        guard !inactiveSince.isEmpty else { return nil }
        return inactiveSince[Self.identityKey(contact.name)]
    }

    func isInactiveExactName(_ name: String) -> Bool {
        !inactiveSince.isEmpty && inactiveSince[Self.identityKey(name)] != nil
    }

    func isInactive(providerName: String) -> Bool {
        markedInactiveAt(forProvider: providerName) != nil
    }

    func isHidden(providerName: String, periodStart: Date) -> Bool {
        guard let date = markedInactiveAt(forProvider: providerName) else { return false }
        return periodStart >= date
    }

    func markedInactiveAt(forProvider name: String) -> Date? {
        guard !inactiveSince.isEmpty else { return nil }
        let key = Self.identityKey(name)
        guard !key.isEmpty else { return nil }
        if let date = inactiveSince[key] { return date }
        let routed = DoctorDailyReportService.routedDoctorIdentityKey(providerName: name, doctorNames: contactNames)
        return routed.flatMap { inactiveSince[$0] }
    }

    func contactKeysWithNewCases(in rows: [CDLCaseLog]) -> Set<String> {
        guard let earliestInactivation = inactiveSince.values.min() else { return [] }
        var latestByProvider: [String: Date] = [:]
        for row in rows where row.createdAt > earliestInactivation {
            latestByProvider[row.provider] = max(latestByProvider[row.provider] ?? row.createdAt, row.createdAt)
        }

        var result: Set<String> = []
        for (provider, createdAt) in latestByProvider {
            guard let key = DoctorDailyReportService.routedDoctorIdentityKey(
                providerName: provider, doctorNames: contactNames
            ), let markedInactiveAt = inactiveSince[key], createdAt > markedInactiveAt else { continue }
            result.insert(key)
        }
        return result
    }

    static func preservedEntries(
        before: Self, after: ContactSnapshot, entries: [InactiveDoctorEntry], providerNames: [String]
    ) -> [InactiveDoctorEntry] {
        let after = Self(entries: entries, snapshot: after)
        var seen: Set<String> = []
        var updated = entries
        for name in providerNames {
            let key = identityKey(name)
            guard seen.insert(key).inserted, let date = before.markedInactiveAt(forProvider: name) else { continue }
            if let afterDate = after.markedInactiveAt(forProvider: name), afterDate <= date { continue }
            updated.append(InactiveDoctorEntry(contactID: nil, identityKey: key, displayName: name,
                                               markedInactiveAt: date, blocksBackfill: true))
        }
        return updated
    }
}

final class DoctorActivityStore: ObservableObject {
    static let shared = DoctorActivityStore(
        defaults: AppUITestConfiguration.isEnabled ? AppUITestConfiguration.doctorActivityDefaults : .standard
    )
    static let defaultsKey = "DoctorInactiveContacts.v1"
    static let loadWarning = "Some inactive doctor settings could not be read. Automatic daily reports are paused. Review recipients before sending."

    private let defaults: UserDefaults
    @Published private(set) var entries: [InactiveDoctorEntry] = []
    private(set) var hasLoadFailure = false

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        guard let stored = defaults.object(forKey: Self.defaultsKey) else { return }
        guard let data = stored as? Data,
              let elements = try? JSONSerialization.jsonObject(with: data) as? [Any] else {
            hasLoadFailure = true
            return
        }
        let decoder = JSONDecoder()
        for element in elements {
            guard JSONSerialization.isValidJSONObject(element),
                  let data = try? JSONSerialization.data(withJSONObject: element),
                  let entry = try? decoder.decode(InactiveDoctorEntry.self, from: data),
                  !entry.identityKey.isEmpty else {
                hasLoadFailure = true
                continue
            }
            entries.append(entry)
        }
    }

    var backfillSuppressedKeys: Set<String> {
        Set(entries.filter { $0.blocksBackfill == true }.map(\.identityKey))
    }

    func resolver(contacts: [DoctorContact]) -> DoctorActivityResolver {
        DoctorActivityResolver(entries: entries, contacts: contacts)
    }

    func setInactive(_ inactive: Bool, contact: DoctorContact, contacts: [DoctorContact], at date: Date = .now) {
        let key = DoctorActivityResolver.identityKey(contact.name)
        guard !key.isEmpty else { return }
        if inactive {
            guard !resolver(contacts: contacts).isInactive(contact) else { return }
            replace(entries + [InactiveDoctorEntry(contactID: contact.id, identityKey: key,
                                                  displayName: contact.name, markedInactiveAt: date)])
        } else {
            let keysByID = Dictionary(contacts.map { ($0.id, DoctorActivityResolver.identityKey($0.name)) },
                                      uniquingKeysWith: { first, _ in first })
            replace(entries.filter { entry in
                let effectiveKey = entry.contactID.flatMap { keysByID[$0] } ?? entry.identityKey
                return effectiveKey != key
            })
        }
    }

    struct ContactMutation {
        let before: DoctorActivityResolver.ContactSnapshot
        let providerNames: [String]
    }

    private static func providerNames(in context: ModelContext, cdlRows: [CDLCaseLog]? = nil) throws -> [String] {
        let cdlRows = try (cdlRows ?? context.fetch(FetchDescriptor<CDLCaseLog>()))
        let labRows = try context.fetch(FetchDescriptor<LabWorkLog>(predicate: #Predicate { !$0.isArchived }))
        return cdlRows.map(\.provider) + labRows.map(\.doctorName)
    }

    func captureContactMutation(
        contacts: [DoctorContact], in context: ModelContext, cdlRows: [CDLCaseLog]? = nil
    ) throws -> ContactMutation {
        try captureContactMutation(before: .init(contacts), in: context, cdlRows: cdlRows)
    }

    func captureContactMutation(
        before: DoctorActivityResolver.ContactSnapshot, in context: ModelContext, cdlRows: [CDLCaseLog]? = nil
    ) throws -> ContactMutation {
        guard !hasLoadFailure || entries.isEmpty else { throw ContactMutationError.unreadableActivity }
        let names = entries.isEmpty ? [] : try Self.providerNames(in: context, cdlRows: cdlRows)
        return ContactMutation(before: before, providerNames: names)
    }

    enum ContactMutationError: LocalizedError {
        case unreadableActivity

        var errorDescription: String? {
            "Doctor contact changes cannot be saved while inactive doctor settings are partly unreadable."
        }
    }

    @discardableResult
    func preserveContactMutation(
        _ mutation: ContactMutation, contacts: [DoctorContact], rekeys: [UUID: UUID] = [:],
        deletedContactID: UUID? = nil, at date: Date = .now
    ) -> Bool {
        guard !entries.isEmpty || deletedContactID != nil else { return false }
        let after = DoctorActivityResolver.ContactSnapshot(contacts)
        guard mutation.before != after else { return false }
        let before = DoctorActivityResolver(entries: entries, snapshot: mutation.before)
        let remainingKeys = Set(after.namesByID.values.map(DoctorActivityResolver.identityKey))
        var carried: [InactiveDoctorEntry] = []
        var replacedIDs: Set<UUID> = []
        var providerNames = mutation.providerNames

        // Carry inactivity with renamed or adopted contacts, even if a same-key sibling supplied it.
        for (id, oldName) in mutation.before.namesByID {
            let newID = rekeys[id] ?? id
            guard let newName = after.namesByID[newID], newID != id || newName != oldName,
                  let inactiveDate = before.markedInactiveAt(forProvider: oldName) else { continue }
            let oldKey = DoctorActivityResolver.identityKey(oldName)
            let newKey = DoctorActivityResolver.identityKey(newName)
            guard !newKey.isEmpty else { continue }
            replacedIDs.insert(id)
            carried.append(InactiveDoctorEntry(contactID: newID, identityKey: newKey,
                                               displayName: newName, markedInactiveAt: inactiveDate))
            if oldKey != newKey && (newID != id || remainingKeys.contains(oldKey)) {
                providerNames.append(oldName)
            }
        }

        var updated = entries.filter { entry in
            entry.contactID.map { !replacedIDs.contains($0) } ?? true
        } + carried
        let preserved = DoctorActivityResolver.preservedEntries(
            before: before, after: after, entries: updated, providerNames: providerNames
        )
        let addedAliases = preserved.count > updated.count
        updated = preserved
        if let id = deletedContactID, let name = mutation.before.namesByID[id] {
            let key = DoctorActivityResolver.identityKey(name)
            if !key.isEmpty {
                let inactiveDate = before.markedInactiveAt(forProvider: name) ?? date
                updated.removeAll { $0.contactID == id }
                if !updated.contains(where: {
                    $0.contactID == nil && $0.identityKey == key && $0.markedInactiveAt <= inactiveDate
                }) {
                    updated.append(InactiveDoctorEntry(contactID: nil, identityKey: key,
                                                       displayName: name, markedInactiveAt: inactiveDate))
                }
            }
        }
        replace(Self.coalesced(updated))
        return addedAliases
    }

    /// Replaying a mutation must not stack identical entries; keep the earliest inactivity date.
    static func coalesced(_ entries: [InactiveDoctorEntry]) -> [InactiveDoctorEntry] {
        var result: [InactiveDoctorEntry] = []
        for entry in entries {
            if let index = result.firstIndex(where: {
                $0.contactID == entry.contactID && $0.identityKey == entry.identityKey &&
                    $0.blocksBackfill == entry.blocksBackfill
            }) {
                if entry.markedInactiveAt < result[index].markedInactiveAt { result[index] = entry }
            } else {
                result.append(entry)
            }
        }
        return result
    }

    func reconcile(contacts: [DoctorContact]) {
        let ids = Set(contacts.map(\.id))
        let byKey = Dictionary(grouping: contacts) { DoctorActivityResolver.identityKey($0.name) }
        replace(entries.map { entry in
            if entry.blocksBackfill == true { return entry }
            if let id = entry.contactID, ids.contains(id) { return entry }
            guard let matches = byKey[entry.identityKey], matches.count == 1, let contact = matches.first else { return entry }
            var rebound = entry
            rebound.contactID = contact.id
            return rebound
        })
    }

    func replace(_ updated: [InactiveDoctorEntry]) {
        guard !hasLoadFailure, updated != entries, let data = try? JSONEncoder().encode(updated) else { return }
        defaults.set(data, forKey: Self.defaultsKey)
        entries = updated
    }
}
