import Combine
import Foundation

struct InactiveDoctorEntry: Codable, Hashable {
    var contactID: UUID?
    var identityKey: String
    var displayName: String
    var markedInactiveAt: Date
}

struct DoctorActivityResolver {
    private let contacts: [DoctorContact]
    private let inactiveSince: [String: Date]

    init(entries: [InactiveDoctorEntry], contacts: [DoctorContact]) {
        self.contacts = contacts
        guard !entries.isEmpty else {
            inactiveSince = [:]
            return
        }
        let keysByID = Dictionary(contacts.map { ($0.id, Self.identityKey($0.name)) }, uniquingKeysWith: { first, _ in first })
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

    private func markedInactiveAt(forProvider name: String) -> Date? {
        guard !inactiveSince.isEmpty else { return nil }
        let key = Self.identityKey(name)
        guard !key.isEmpty else { return nil }
        if let date = inactiveSince[key] { return date }
        if contacts.contains(where: { Self.identityKey($0.name) == key }) { return nil }
        let routed = contacts.first {
            DoctorDailyReportService.caseMatchesDoctor(providerName: name, doctor: $0, allDoctors: contacts)
        }
        return routed.flatMap { markedInactiveAt(for: $0) }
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

    func retainDeletedContact(id: UUID, name: String, inactiveSince: Date?, at date: Date = .now) {
        let key = DoctorActivityResolver.identityKey(name)
        guard !key.isEmpty else { return }
        let retained = InactiveDoctorEntry(contactID: nil, identityKey: key, displayName: name,
                                           markedInactiveAt: inactiveSince ?? date)
        replace(entries.filter { $0.contactID != id && !($0.contactID == nil && $0.identityKey == key) } + [retained])
    }

    func rekey(from oldID: UUID, to contact: DoctorContact) {
        replace(entries.map { entry in
            guard entry.contactID == oldID else { return entry }
            return InactiveDoctorEntry(contactID: contact.id, identityKey: DoctorActivityResolver.identityKey(contact.name),
                                       displayName: contact.name, markedInactiveAt: entry.markedInactiveAt)
        })
    }

    func mergeInactiveContact(id: UUID, name: String, inactiveSince: Date, into primary: DoctorContact) {
        let oldKey = DoctorActivityResolver.identityKey(name)
        let newKey = DoctorActivityResolver.identityKey(primary.name)
        var updated = entries.filter { $0.contactID != id }
        updated.append(InactiveDoctorEntry(contactID: primary.id, identityKey: newKey,
                                           displayName: primary.name, markedInactiveAt: inactiveSince))
        // A similar spelling can be distinct to backfill, even when the user merges the contacts.
        if oldKey != newKey {
            updated.append(InactiveDoctorEntry(contactID: nil, identityKey: oldKey,
                                               displayName: name, markedInactiveAt: inactiveSince))
        }
        replace(updated)
    }

    @discardableResult
    func updateName(
        contact: DoctorContact, previousName: String, inactiveSince: Date,
        providers: [String], contactNamesBefore: [String], contacts: [DoctorContact]
    ) -> Bool {
        let newKey = DoctorActivityResolver.identityKey(contact.name)
        let oldKey = DoctorActivityResolver.identityKey(previousName)
        guard !newKey.isEmpty else { return false }
        var updated = entries.filter { $0.contactID != contact.id }
        updated.append(InactiveDoctorEntry(contactID: contact.id, identityKey: newKey,
                                           displayName: contact.name, markedInactiveAt: inactiveSince))

        var aliases: [String] = []
        if oldKey != newKey && !oldKey.isEmpty {
            aliases = DoctorContactSyncService.newlyExposedBackfillCandidates(
                providers: providers, before: contactNamesBefore, after: contacts.map(\.name)
            ).map(\.name).filter { name in
                // Clinic sync can change several contacts in a batch. Keep names this identity previously routed.
                DoctorDailyReportService.routedDoctorIdentityKey(providerName: name, doctorNames: contactNamesBefore) == oldKey
            }
            if contacts.contains(where: { $0.id != contact.id && DoctorActivityResolver.identityKey($0.name) == oldKey }) {
                aliases.append(previousName)
            }
        }
        for name in aliases {
            let key = DoctorActivityResolver.identityKey(name)
            let aliasesForKey = updated.filter { $0.contactID == nil && $0.identityKey == key }
            let date = min(aliasesForKey.map(\.markedInactiveAt).min() ?? inactiveSince, inactiveSince)
            updated.removeAll { $0.contactID == nil && $0.identityKey == key }
            updated.append(InactiveDoctorEntry(contactID: nil, identityKey: key,
                                               displayName: name, markedInactiveAt: date))
        }
        replace(updated)
        return !aliases.isEmpty
    }

    func reconcile(contacts: [DoctorContact]) {
        let ids = Set(contacts.map(\.id))
        let byKey = Dictionary(grouping: contacts) { DoctorActivityResolver.identityKey($0.name) }
        replace(entries.map { entry in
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
