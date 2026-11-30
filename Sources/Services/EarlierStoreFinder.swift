import CoreData
import Foundation
import SwiftData

@MainActor
enum EarlierStoreFinder {
    enum Location: String {
        case appGroup = "App group"
        case appContainer = "App container"
        case setAside = "Set-aside store"
    }

    struct ModelCount: Identifiable {
        let id: String
        let count: Int
    }

    struct Counts {
        let models: [ModelCount]
        let doctorContacts: Int
        let contactsWithEmail: Int
    }

    struct Inspection: Identifiable {
        let id = UUID()
        fileprivate let url: URL
        let location: Location
        let groupID: String?
        let fileSize: Int?
        let modifiedAt: Date?
        let counts: Counts?
        let failure: Failure?
    }

    enum ProfileStatus: Equatable {
        case missing
        case unparseable
        case noGroups
        case groups([String])

        var message: String {
            switch self {
            case .missing: return "Signing profile missing."
            case .unparseable: return "Signing profile could not be read or parsed."
            case .noGroups: return "Signing profile declares no app groups."
            case .groups(let ids): return "Signing profile declares \(ids.count) app group(s)."
            }
        }
    }

    struct AppGroup {
        let id: String
        let directory: URL?

        var isReachable: Bool { directory != nil }
    }

    struct Failure: Error {
        enum Category: String {
            case source = "Source unavailable"
            case copy = "Copy failed"
            case open = "Copied store could not be opened"
            case read = "Records could not be read"
            case recoveryUnavailable = "Recovery unavailable"
            case save = "Contact recovery could not be saved"
        }

        let category: Category
        let domain: String
        let code: Int
        private let underlying: [String]

        init(_ category: Category, error: Error) {
            let details = error as NSError
            self.category = category
            domain = details.domain
            code = details.code
            underlying = category == .open ? Self.underlyingDetails(of: details) : []
        }

        var message: String {
            let top = "\(category.rawValue) (\(domain) \(code))."
            guard !underlying.isEmpty else { return top }
            return "\(top) Underlying errors (\(underlying.joined(separator: ", ")))."
        }

        private static func underlyingDetails(of error: NSError) -> [String] {
            let rootID = ObjectIdentifier(error)
            var pending = [error]
            var visited: [ObjectIdentifier: NSError] = [:]
            var details: [String] = []
            while let next = pending.popLast() {
                let id = ObjectIdentifier(next)
                guard visited[id] == nil else { continue }
                visited[id] = next
                if id != rootID {
                    details.append("\(next.domain) \(next.code)")
                }
                if let children = next.userInfo[NSDetailedErrorsKey] as? [NSError] {
                    pending.append(contentsOf: children.reversed())
                }
                if let underlying = next.userInfo[NSUnderlyingErrorKey] as? Error {
                    pending.append(underlying as NSError)
                }
            }
            return details
        }
    }

    struct SearchResult {
        let stores: [Inspection]
        let profileStatus: ProfileStatus
        let appGroups: [AppGroup]
        let searchIncomplete: Bool
    }

    struct DuplicateCounts: Equatable {
        let open: Int
        let all: Int
    }

    private struct Member: Equatable {
        let url: URL
        let size: UInt64
        let modifiedAt: Date
    }

    private static let scanKeys: Set<URLResourceKey> = [.isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey]

    private static var copiesDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("EarlierStoreCopies", isDirectory: true)
    }

    static func sweepTemporaryCopies() {
        try? FileManager.default.removeItem(at: copiesDirectory)
    }

    nonisolated static func profileStatus(in profile: Data) -> ProfileStatus {
        guard let start = profile.range(of: Data("<?xml".utf8)),
              let end = profile.range(of: Data("</plist>".utf8), in: start.upperBound..<profile.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                from: profile.subdata(in: start.lowerBound..<end.upperBound), options: [], format: nil
              ) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any]
        else { return .unparseable }

        guard let declaration = entitlements["com.apple.security.application-groups"] else { return .noGroups }
        guard let groups = declaration as? [String] else { return .unparseable }
        let ids = Array(Set(groups.filter { !$0.isEmpty })).sorted()
        return ids.isEmpty ? .noGroups : .groups(ids)
    }

    static func find(liveStoreURL: URL) -> SearchResult {
        let manager = FileManager.default
        let status: ProfileStatus
        if let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision") {
            status = (try? Data(contentsOf: url)).map(profileStatus(in:)) ?? .unparseable
        } else {
            status = .missing
        }
        let groups: [AppGroup]
        if case .groups(let ids) = status {
            groups = ids.map { id in
                let directory = id.contains("*") ? nil : manager.containerURL(forSecurityApplicationGroupIdentifier: id)
                return AppGroup(id: id, directory: directory.flatMap { manager.isReadableFile(atPath: $0.path) ? $0 : nil })
            }
        } else {
            groups = []
        }
        return find(
            home: URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true),
            profileStatus: status,
            appGroups: groups,
            liveStoreURL: liveStoreURL
        )
    }

    static func find(
        home: URL, profileStatus: ProfileStatus, appGroups: [AppGroup], liveStoreURL: URL
    ) -> SearchResult {
        sweepTemporaryCopies()
        let manager = FileManager.default
        let livePath = canonical(liveStoreURL).path
        var seen = Set([livePath])
        var candidates: [(url: URL, location: Location, groupID: String?)] = []
        var searchIncomplete = false

        func scan(_ directory: URL, depth: Int, location: Location, groupID: String? = nil) {
            guard manager.fileExists(atPath: directory.path) else { return }
            guard let entries = manager.enumerator(
                at: canonical(directory), includingPropertiesForKeys: Array(scanKeys),
                options: [], errorHandler: { _, _ in
                    searchIncomplete = true
                    return true
                }
            ) else {
                searchIncomplete = true
                return
            }
            for (index, entry) in entries.enumerated() {
                guard index < 12_000, candidates.count < 32 else {
                    searchIncomplete = true
                    break
                }
                guard let url = entry as? URL, let values = try? url.resourceValues(forKeys: scanKeys) else {
                    searchIncomplete = true
                    continue
                }
                if values.isSymbolicLink == true {
                    entries.skipDescendants()
                    continue
                }
                if values.isDirectory == true, entries.level >= depth {
                    // Group Application Support is intentionally searched at its top level.
                    if depth > 1 { searchIncomplete = true }
                    entries.skipDescendants()
                }
                guard values.isRegularFile == true, url.pathExtension.lowercased() == "store" else { continue }
                let resolved = canonical(url)
                guard seen.insert(resolved.path).inserted else { continue }
                let label: Location = resolved.pathComponents.contains("StoreQuarantine") ? .setAside : location
                candidates.append((resolved, label, groupID))
            }
        }

        for group in appGroups {
            guard let directory = group.directory else { continue }
            let support = directory.appendingPathComponent("Library/Application Support", isDirectory: true)
            scan(support, depth: 1, location: .appGroup, groupID: group.id)
            scan(support.appendingPathComponent("StoreQuarantine", isDirectory: true), depth: 8, location: .setAside, groupID: group.id)
        }
        for folder in ["Library", "Documents"] {
            scan(home.appendingPathComponent(folder, isDirectory: true), depth: 8, location: .appContainer)
        }

        let stores = candidates.map { candidate in
            let values = try? candidate.url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
            let counts: Counts?
            let failure: Failure?
            do {
                counts = try readCopy(of: candidate.url, excluding: liveStoreURL) { try countRecords(in: $0) }
                failure = nil
            } catch {
                counts = nil
                failure = error as? Failure ?? Failure(.read, error: error)
            }
            return Inspection(
                url: candidate.url, location: candidate.location, groupID: candidate.groupID,
                fileSize: values?.fileSize, modifiedAt: values?.contentModificationDate, counts: counts, failure: failure
            )
        }
        return SearchResult(
            stores: stores, profileStatus: profileStatus, appGroups: appGroups,
            searchIncomplete: searchIncomplete
        )
    }

    static func countRecords(in context: ModelContext) throws -> Counts {
        let models = try StoreRecoveryService.modelTypes.map { try count($0, in: context) }
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        return Counts(
            models: models, doctorContacts: contacts.count,
            contactsWithEmail: contacts.filter { nonBlank($0.emailTo) || nonBlank($0.emailCC) }.count
        )
    }

    private static func count<Model: PersistentModel>(_ type: Model.Type, in context: ModelContext) throws -> ModelCount {
        ModelCount(id: String(describing: type), count: try context.fetchCount(FetchDescriptor<Model>()))
    }

    static func duplicateCounts(in rows: [CDLCaseLog]) -> DuplicateCounts {
        let all = rows.compactMap { ReceiveKnownCaseIndex.duplicateNumberKey($0.docCaseId) }
        let open = rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn).compactMap { ReceiveKnownCaseIndex.duplicateNumberKey($0.docCaseId) }
        return DuplicateCounts(open: repeatedNumbers(in: open), all: repeatedNumbers(in: all))
    }

    private static func repeatedNumbers(in keys: [String]) -> Int {
        Dictionary(grouping: keys, by: { $0 }).values.count { $0.count > 1 }
    }

    static func recoverContacts(
        from store: Inspection, into container: ModelContainer, liveStoreURL: URL, canRecover: () -> Bool
    ) throws -> EarlierDoctorContactRecovery.Result {
        sweepTemporaryCopies()
        return try readCopy(of: store.url, excluding: liveStoreURL) { source in
            let earlier = try source.fetch(FetchDescriptor<DoctorContact>())
            guard canRecover() else { throw Failure(.recoveryUnavailable, error: RecoveryError.unavailable) }
            do {
                let cache = ClinicSettingsCache.shared
                return try EarlierDoctorContactRecovery.merge(
                    earlier, into: container, hasContactAuthority: cache.state.hasContactAuthority,
                    isClinicManaged: { cache.manages($0) }
                )
            } catch {
                throw Failure(.save, error: error)
            }
        }
    }

    private enum RecoveryError: Error {
        case unavailable
    }

    private static func readCopy<T>(
        of source: URL, excluding liveStoreURL: URL, read: (ModelContext) throws -> T
    ) throws -> T {
        let members: [Member]
        do {
            guard canonical(source).path == source.path, source.path != canonical(liveStoreURL).path else {
                throw RecoveryError.unavailable
            }
            members = try storeMembers(at: source)
        } catch {
            throw Failure(.source, error: error)
        }
        let manager = FileManager.default
        var parent = copiesDirectory
        let directory = parent.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let protection: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.complete]
        do {
            try manager.createDirectory(at: parent, withIntermediateDirectories: true, attributes: protection)
            var resourceValues = URLResourceValues()
            resourceValues.isExcludedFromBackup = true
            try parent.setResourceValues(resourceValues)
            try manager.createDirectory(
                at: directory, withIntermediateDirectories: false,
                attributes: protection
            )
        } catch {
            throw Failure(.copy, error: error)
        }
        defer { try? manager.removeItem(at: directory) }

        do {
            for member in members {
                let destination = directory.appendingPathComponent(member.url.lastPathComponent)
                try manager.copyItem(at: member.url, to: destination)
                try manager.setAttributes(protection, ofItemAtPath: destination.path)
            }
            // Avoid reading a mismatched database/WAL pair if a source changes during copying.
            guard try storeMembers(at: source) == members else { throw RecoveryError.unavailable }
        } catch {
            throw Failure(.copy, error: error)
        }
        return try openCopy(at: directory.appendingPathComponent(source.lastPathComponent), read: read)
    }

    private static func storeMembers(at source: URL) throws -> [Member] {
        try ["", "-wal", "-shm"].compactMap { suffix in
            let url = URL(fileURLWithPath: source.path + suffix)
            let metadata: [FileAttributeKey: Any]
            do {
                metadata = try FileManager.default.attributesOfItem(atPath: url.path)
            } catch let error as CocoaError where !suffix.isEmpty &&
                (error.code == .fileReadNoSuchFile || error.code == .fileNoSuchFile) {
                return nil
            }
            guard metadata[.type] as? FileAttributeType == .typeRegular,
                  canonical(url).path == url.path,
                  let size = metadata[.size] as? NSNumber,
                  let modifiedAt = metadata[.modificationDate] as? Date,
                  !suffix.isEmpty || size.uint64Value >= 100
            else { throw RecoveryError.unavailable }
            return Member(url: url, size: size.uint64Value, modifiedAt: modifiedAt)
        }
    }

    private static func openCopy<T>(at url: URL, read: (ModelContext) throws -> T) throws -> T {
        let schema = StoreRecoveryService.schema
        let configuration = ModelConfiguration(schema: schema, url: url, cloudKitDatabase: .none)
        let container: ModelContainer
        do {
            container = try ModelContainer(for: schema, configurations: [configuration])
        } catch {
            throw Failure(.open, error: error)
        }
        let context = ModelContext(container)
        context.autosaveEnabled = false
        do {
            return try read(context)
        } catch let failure as Failure {
            throw failure
        } catch {
            throw Failure(.read, error: error)
        }
    }

    private static func canonical(_ url: URL) -> URL {
        url.standardizedFileURL.resolvingSymlinksInPath()
    }

    fileprivate static func nonBlank(_ value: String?) -> Bool {
        !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

@MainActor
enum EarlierDoctorContactRecovery {
    struct Result: Equatable {
        var added = 0
        var filled = 0
        var unchanged = 0
        var skippedAmbiguous = 0
        var skippedClinicManaged = 0
        var notRestoredClinicManagesContacts = 0
    }

    static func merge(
        _ earlier: [DoctorContact], into container: ModelContainer,
        hasContactAuthority: Bool, isClinicManaged: (DoctorContact) -> Bool
    ) throws -> Result {
        // Save only this operation's changes, independently of the Settings context.
        let context = ModelContext(container)
        context.autosaveEnabled = false
        let current = try context.fetch(FetchDescriptor<DoctorContact>())
        let currentByID = Dictionary(uniqueKeysWithValues: current.map { ($0.id, $0) })
        let earlierByName = Dictionary(grouping: earlier) { ClinicSettingsValues.comparisonKey($0.name) }
        let currentByName = Dictionary(grouping: current) { ClinicSettingsValues.comparisonKey($0.name) }
        let earlierByIdentity = Dictionary(grouping: earlier) { DoctorDailyReportService.doctorIdentityKey($0.name) }
        let currentByIdentity = Dictionary(grouping: current) { DoctorDailyReportService.doctorIdentityKey($0.name) }
        let clinicNames = current.compactMap(\.clinicAuthorityName).filter(ClinicSettingsValues.canLinkName)
        let clinicNameKeys = Set(clinicNames.map { ClinicSettingsValues.comparisonKey($0) })
        let clinicIdentityKeys = Set(clinicNames.map(DoctorDailyReportService.doctorIdentityKey).filter { !$0.isEmpty })
        var result = Result()
        var claimedIDs: Set<UUID> = []
        var withoutIDMatch: [DoctorContact] = []

        func hasClinicName(_ name: String) -> Bool {
            guard ClinicSettingsValues.canLinkName(name) else { return false }
            return clinicNameKeys.contains(ClinicSettingsValues.comparisonKey(name)) ||
                clinicIdentityKeys.contains(DoctorDailyReportService.doctorIdentityKey(name))
        }

        func apply(_ contact: DoctorContact, to match: DoctorContact) {
            if match.clinicAuthorityScope != nil || isClinicManaged(match) ||
                match.clinicReviewReason != nil || hasClinicName(match.name) {
                result.skippedClinicManaged += 1
            } else if fillBlanks(on: match, from: contact) {
                match.updatedAt = .now
                result.filled += 1
            } else {
                result.unchanged += 1
            }
        }

        for contact in earlier {
            let match = currentByID[contact.id]
            if let match { claimedIDs.insert(match.id) }
            guard contact.clinicAuthorityScope == nil, !contact.isPendingClinicRemoval else {
                result.skippedClinicManaged += 1
                continue
            }
            if let match {
                apply(contact, to: match)
            } else {
                withoutIDMatch.append(contact)
            }
        }

        var nameMatches: [(earlier: DoctorContact, current: DoctorContact)] = []
        for contact in withoutIDMatch {
            let nameKey = ClinicSettingsValues.comparisonKey(contact.name)
            let identityKey = DoctorDailyReportService.doctorIdentityKey(contact.name)
            let nameMatchesForContact = currentByName[nameKey] ?? []
            let identityMatchesForContact = identityKey.isEmpty ? [] : currentByIdentity[identityKey] ?? []
            let nameMatch = nameMatchesForContact.first
            let identityMatch = identityMatchesForContact.first
            let match = nameMatch ?? identityMatch
            guard ClinicSettingsValues.canLinkName(contact.name),
                  earlierByName[nameKey]?.count == 1,
                  identityKey.isEmpty || earlierByIdentity[identityKey]?.count == 1,
                  nameMatchesForContact.count <= 1, identityMatchesForContact.count <= 1 else {
                result.skippedAmbiguous += 1
                continue
            }
            if let nameMatch, let identityMatch, nameMatch.id != identityMatch.id {
                result.skippedAmbiguous += 1
            } else if let match, claimedIDs.contains(match.id) {
                result.skippedAmbiguous += 1
            } else if hasClinicName(contact.name) {
                result.skippedClinicManaged += 1
            } else if let match {
                nameMatches.append((contact, match))
            } else if hasContactAuthority {
                // Like case backfill, absence cannot distinguish a removed clinic contact.
                result.notRestoredClinicManagesContacts += 1
            } else if claimedIDs.insert(contact.id).inserted {
                let copy = DoctorContact(
                    id: contact.id, name: contact.name, emailTo: contact.emailTo,
                    emailCC: contact.emailCC, phone: contact.phone, sendDailyReport: contact.sendDailyReport,
                    preferredTimezone: contact.preferredTimezone
                )
                copy.practice = contact.practice
                copy.linkedLocalPanColor = contact.linkedLocalPanColor
                context.insert(copy)
                result.added += 1
            } else {
                result.skippedAmbiguous += 1
            }
        }
        let matchesByID = Dictionary(grouping: nameMatches) { $0.current.id }
        for match in nameMatches {
            // Different keys can independently point to the same current contact.
            guard matchesByID[match.current.id]?.count == 1 else {
                result.skippedAmbiguous += 1
                continue
            }
            apply(match.earlier, to: match.current)
        }
        if context.hasChanges { try context.save() }
        return result
    }

    private static func fillBlanks(on current: DoctorContact, from earlier: DoctorContact) -> Bool {
        let nonBlank = EarlierStoreFinder.nonBlank
        var filled = false
        if !nonBlank(current.emailTo), nonBlank(earlier.emailTo) {
            current.emailTo = earlier.emailTo
            current.sendDailyReport = current.sendDailyReport && earlier.sendDailyReport
            if (!nonBlank(current.preferredTimezone) || current.preferredTimezone == "America/Chicago"),
               nonBlank(earlier.preferredTimezone) {
                current.preferredTimezone = earlier.preferredTimezone
            }
            filled = true
        }
        if !nonBlank(current.emailCC), nonBlank(earlier.emailCC) {
            current.emailCC = earlier.emailCC
            filled = true
        }
        if !nonBlank(current.phone), nonBlank(earlier.phone) {
            current.phone = earlier.phone
            filled = true
        }
        if !nonBlank(current.practice), nonBlank(earlier.practice) {
            current.practice = earlier.practice
            filled = true
        }
        return filled
    }
}
