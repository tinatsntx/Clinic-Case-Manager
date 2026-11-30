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
        let fileSize: Int?
        let modifiedAt: Date?
        let counts: Counts?
    }

    struct SearchResult {
        let stores: [Inspection]
        let declaredGroups: Int
        let accessibleGroups: Int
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

    nonisolated static func appGroupIDs(in profile: Data) -> [String] {
        guard let start = profile.range(of: Data("<?xml".utf8)),
              let end = profile.range(of: Data("</plist>".utf8), in: start.upperBound..<profile.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                from: profile.subdata(in: start.lowerBound..<end.upperBound), options: [], format: nil
              ) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any],
              let groups = entitlements["com.apple.security.application-groups"] as? [String]
        else { return [] }

        return Array(Set(groups.filter { !$0.isEmpty && !$0.contains("*") })).sorted()
    }

    static func find(liveStoreURL: URL) -> SearchResult {
        let manager = FileManager.default
        let profileURL = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision")
        let groups = profileURL.flatMap { try? Data(contentsOf: $0) }.map(appGroupIDs(in:)) ?? []
        let groupDirectories = groups.compactMap { manager.containerURL(forSecurityApplicationGroupIdentifier: $0) }
        return find(
            home: URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true),
            appGroupDirectories: groupDirectories,
            declaredGroups: groups.count,
            liveStoreURL: liveStoreURL
        )
    }

    static func find(
        home: URL, appGroupDirectories: [URL], declaredGroups: Int, liveStoreURL: URL
    ) -> SearchResult {
        let manager = FileManager.default
        let livePath = canonical(liveStoreURL).path
        var seen = Set([livePath])
        var candidates: [(url: URL, location: Location)] = []
        var searchIncomplete = false

        func scan(_ directory: URL, depth: Int, location: Location) {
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
                candidates.append((resolved, label))
            }
        }

        for group in appGroupDirectories {
            let support = group.appendingPathComponent("Library/Application Support", isDirectory: true)
            scan(support, depth: 1, location: .appGroup)
            scan(support.appendingPathComponent("StoreQuarantine", isDirectory: true), depth: 8, location: .setAside)
        }
        for folder in ["Library", "Documents"] {
            scan(home.appendingPathComponent(folder, isDirectory: true), depth: 8, location: .appContainer)
        }

        let stores = candidates.map { candidate in
            let values = try? candidate.url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
            let counts = try? readCopy(of: candidate.url, excluding: liveStoreURL) { try countRecords(in: $0) }
            return Inspection(
                url: candidate.url, location: candidate.location, fileSize: values?.fileSize,
                modifiedAt: values?.contentModificationDate, counts: counts
            )
        }
        return SearchResult(
            stores: stores, declaredGroups: declaredGroups, accessibleGroups: appGroupDirectories.count,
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
        try readCopy(of: store.url, excluding: liveStoreURL) { source in
            let earlier = try source.fetch(FetchDescriptor<DoctorContact>()).sorted { $0.id.uuidString < $1.id.uuidString }
            guard canRecover() else { throw RecoveryError.unavailable }
            return try EarlierDoctorContactRecovery.merge(earlier, into: container)
        }
    }

    private enum RecoveryError: Error {
        case unavailable
    }

    private static func readCopy<T>(
        of source: URL, excluding liveStoreURL: URL, read: (ModelContext) throws -> T
    ) throws -> T {
        guard canonical(source).path == source.path, source.path != canonical(liveStoreURL).path else {
            throw RecoveryError.unavailable
        }
        let members = try storeMembers(at: source)
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(
            at: directory, withIntermediateDirectories: false,
            attributes: [.protectionKey: FileProtectionType.complete]
        )
        defer { try? manager.removeItem(at: directory) }

        for member in members {
            try manager.copyItem(at: member.url, to: directory.appendingPathComponent(member.url.lastPathComponent))
        }
        // Avoid reading a mismatched database/WAL pair if a source changes during copying.
        guard try storeMembers(at: source) == members else { throw RecoveryError.unavailable }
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
        let container = try ModelContainer(for: schema, configurations: [configuration])
        let context = ModelContext(container)
        context.autosaveEnabled = false
        return try read(context)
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
    }

    static func merge(_ earlier: [DoctorContact], into container: ModelContainer) throws -> Result {
        // Save only this operation's changes, independently of the Settings context.
        let context = ModelContext(container)
        context.autosaveEnabled = false
        var current = try context.fetch(FetchDescriptor<DoctorContact>())
        var result = Result()
        for contact in earlier {
            let name = nameKey(contact.name)
            let sameID = current.first { $0.id == contact.id }
            let sameName = current.filter { nameKey($0.name) == name }
            // A duplicated name alone cannot identify the recipient of a report.
            if sameID == nil, sameName.count > 1 {
                result.unchanged += 1
                continue
            }
            if let match = sameID ?? sameName.first {
                if fillBlanks(on: match, from: contact) {
                    result.filled += 1
                } else {
                    result.unchanged += 1
                }
            } else {
                let copy = DoctorContact(
                    id: contact.id, name: contact.name, emailTo: contact.emailTo,
                    emailCC: contact.emailCC, phone: contact.phone, sendDailyReport: contact.sendDailyReport,
                    preferredTimezone: contact.preferredTimezone
                )
                copy.practice = contact.practice
                copy.linkedLocalPanColor = contact.linkedLocalPanColor
                context.insert(copy)
                current.append(copy)
                result.added += 1
            }
        }
        if context.hasChanges { try context.save() }
        return result
    }

    private static func nameKey(_ name: String) -> String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private static func fillBlanks(on current: DoctorContact, from earlier: DoctorContact) -> Bool {
        let nonBlank = EarlierStoreFinder.nonBlank
        var filled = false
        if !nonBlank(current.emailTo), nonBlank(earlier.emailTo) {
            current.emailTo = earlier.emailTo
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
