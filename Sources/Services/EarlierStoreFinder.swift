import CoreData
import Foundation
import os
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
        enum HistoryAccess: Equatable {
            case available, needsUpgrade, unavailable
        }

        let id = UUID()
        fileprivate let url: URL
        let location: Location
        let groupID: String?
        let fileSize: Int?
        let modifiedAt: Date?
        let historyAccess: HistoryAccess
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

    nonisolated private static var copiesDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("EarlierStoreCopies", isDirectory: true)
    }

    // Inspection and contact recovery can sweep their short-lived copies while a
    // history visit in another window still owns its read-only store.
    nonisolated private static var historyCopiesDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("EarlierHistoryCopies", isDirectory: true)
    }

    // A copy reserves its UUID before creating its directory and releases it after attempting deletion.
    nonisolated private static let ownedCopyNames = OSAllocatedUnfairLock(initialState: Set<String>())

    nonisolated static func sweepTemporaryCopies() {
        sweepInspectionCopies()
        sweepUnusedHistoryCopies()
    }

    nonisolated static func sweepUnusedHistoryCopies() {
        let manager = FileManager.default
        guard let entries = try? manager.contentsOfDirectory(
            at: historyCopiesDirectory, includingPropertiesForKeys: nil
        ) else { return }
        // Take the ownership snapshot after listing. A directory created after the listing cannot be swept.
        let owned = ownedCopyNames.withLock { $0 }
        for entry in entries where !owned.contains(entry.lastPathComponent) {
            try? manager.removeItem(at: entry)
        }
    }

    nonisolated private static func sweepInspectionCopies() {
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

    static func find(liveStoreURL: URL, historySchema: Schema? = nil) -> SearchResult {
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
            liveStoreURL: liveStoreURL, historySchema: historySchema
        )
    }

    static func find(
        home: URL, profileStatus: ProfileStatus, appGroups: [AppGroup], liveStoreURL: URL, historySchema: Schema? = nil
    ) -> SearchResult {
        sweepInspectionCopies()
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
            var historyAccess = Inspection.HistoryAccess.unavailable
            do {
                counts = try readCopy(of: candidate.url, excluding: liveStoreURL, beforeWritableOpen: { url in
                    // Release the probe before the existing count/recovery path opens the same copy for migration.
                    let canOpen = autoreleasepool {
                        (try? openHistoryCopy(at: url, schema: historySchema ?? StoreRecoveryService.schema)) != nil
                    }
                    historyAccess = canOpen ? .available : .needsUpgrade
                }) { context in
                    try countRecords(in: context)
                }
                failure = nil
            } catch {
                counts = nil
                failure = error as? Failure ?? Failure(.read, error: error)
            }
            return Inspection(
                url: candidate.url, location: candidate.location, groupID: candidate.groupID,
                fileSize: values?.fileSize, modifiedAt: values?.contentModificationDate,
                historyAccess: historyAccess, counts: counts, failure: failure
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
        sweepInspectionCopies()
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
        of source: URL, excluding liveStoreURL: URL,
        beforeWritableOpen: (URL) -> Void = { _ in }, read: (ModelContext) throws -> T
    ) throws -> T {
        let copy = try protectedCopy(of: source, excluding: liveStoreURL, in: copiesDirectory)
        return try withExtendedLifetime(copy) {
            beforeWritableOpen(copy.url)
            let container = try openCopy(at: copy.url, schema: StoreRecoveryService.schema, allowsSave: true)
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
    }

    static func historyReader(for store: Inspection, live: ModelContainer, liveStoreURL: URL) -> EarlierHistoryReader {
        let source = store.url
        return EarlierHistoryReader(live: live) {
            try protectedCopy(of: source, excluding: liveStoreURL, in: historyCopiesDirectory) {
                try Task.checkCancellation()
            }
        }
    }

    final class ProtectedCopy: Sendable {
        let url: URL
        fileprivate init(url: URL) { self.url = url }

        deinit {
            let directory = url.deletingLastPathComponent()
            try? FileManager.default.removeItem(at: directory)
            _ = EarlierStoreFinder.ownedCopyNames.withLock { $0.remove(directory.lastPathComponent) }
        }
    }

    nonisolated static func protectedCopy(
        of source: URL, excluding liveStoreURL: URL, in parentDirectory: URL, checkCancellation: () throws -> Void = {}
    ) throws -> ProtectedCopy {
        try checkCancellation()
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
        try checkCancellation()
        var parent = parentDirectory
        let directory = parent.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let protection: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.complete]
        _ = ownedCopyNames.withLock { $0.insert(directory.lastPathComponent) }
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
            _ = ownedCopyNames.withLock { $0.remove(directory.lastPathComponent) }
            throw Failure(.copy, error: error)
        }
        let copy = ProtectedCopy(url: directory.appendingPathComponent(source.lastPathComponent))
        do {
            for member in members {
                try checkCancellation()
                let destination = directory.appendingPathComponent(member.url.lastPathComponent)
                try manager.copyItem(at: member.url, to: destination)
                try manager.setAttributes(protection, ofItemAtPath: destination.path)
            }
            try checkCancellation()
            // Avoid reading a mismatched database/WAL pair if a source changes during copying.
            guard try storeMembers(at: source) == members else { throw RecoveryError.unavailable }
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw Failure(.copy, error: error)
        }
        return copy
    }

    nonisolated private static func storeMembers(at source: URL) throws -> [Member] {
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

    nonisolated fileprivate static func openHistoryCopy(at url: URL, schema: Schema) throws -> ModelContainer {
        try openCopy(at: url, schema: schema, allowsSave: false)
    }

    nonisolated private static func openCopy(at url: URL, schema: Schema, allowsSave: Bool) throws -> ModelContainer {
        let configuration = ModelConfiguration(schema: schema, url: url, allowsSave: allowsSave, cloudKitDatabase: .none)
        do {
            return try ModelContainer(for: schema, configurations: [configuration])
        } catch {
            throw Failure(.open, error: error)
        }
    }

    nonisolated private static func canonical(_ url: URL) -> URL {
        url.standardizedFileURL.resolvingSymlinksInPath()
    }

    fileprivate static func nonBlank(_ value: String?) -> Bool {
        !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

protocol EarlierHistoryReading: Actor {
    func read(_ section: EarlierHistorySection, search: String, offset: Int) async throws -> EarlierHistoryPage
    func close() async
}

// The source stays immutable. SQLite can update the shared-memory sidecar on the temporary copy
// even during a read-only open. Closing the visit releases the container and deletes the copy.
// Each ModelContext stays on this actor. Only value projections leave it.
actor EarlierHistoryReader: EarlierHistoryReading {
    private let live: ModelContainer
    private let makeCopy: @Sendable () throws -> EarlierStoreFinder.ProtectedCopy
    private var copy: EarlierStoreFinder.ProtectedCopy?
    private var earlier: ModelContainer?
    private var closed = false
    private var patients: [UUID: EarlierHistoryPatient]?
    private var unfinishedCount: Int?
    static let pageSize = 40

    init(live: ModelContainer, makeCopy: @escaping @Sendable () throws -> EarlierStoreFinder.ProtectedCopy) {
        self.live = live
        self.makeCopy = makeCopy
    }

    func close() {
        closed = true
        patients = nil
        unfinishedCount = nil
        earlier = nil
        copy = nil
    }

    private func readContext() throws -> ModelContext {
        try Task.checkCancellation()
        guard !closed else { throw CancellationError() }
        if earlier == nil {
            let newCopy = try makeCopy()
            try Task.checkCancellation()
            earlier = try EarlierStoreFinder.openHistoryCopy(at: newCopy.url, schema: live.schema)
            copy = newCopy
        }
        try Task.checkCancellation()
        guard let earlier else { throw CancellationError() }
        let context = ModelContext(earlier)
        context.autosaveEnabled = false
        return context
    }

    private func earlierPatients(in context: ModelContext) throws -> [UUID: EarlierHistoryPatient] {
        if let patients { return patients }
        try Task.checkCancellation()
        var names: [UUID: EarlierHistoryPatient] = [:]
        for patient in try context.fetch(Self.batched(FetchDescriptor<Patient>()), batchSize: Self.pageSize) {
            try Task.checkCancellation()
            names[patient.id] = EarlierHistoryPatient(name: patient.fullName, display: patient.displayLabel)
        }
        patients = names
        return names
    }

    func read(_ section: EarlierHistorySection, search: String = "", offset: Int = 0) throws -> EarlierHistoryPage {
        let context = try readContext()
        func name(_ id: UUID?) throws -> String {
            guard let id else { return "No patient recorded" }
            let patients = try earlierPatients(in: context)
            return patients[id]?.name ?? "Patient missing from earlier data"
        }

        switch section {
        case .comparison:
            let current = ModelContext(live)
            current.autosaveEnabled = false
            return EarlierHistoryPage(comparisons: try [
                compare("Patients", id: \Patient.id, values: Self.patientValues, earlier: context, current: current),
                compare("Tasks", id: \TaskItem.id, values: Self.taskValues, earlier: context, current: current),
                compare("CDL cases", id: \CDLCaseLog.id, values: Self.cdlValues, earlier: context, current: current),
                compare("Operational assets", id: \OperationalAsset.id, values: Self.assetValues, earlier: context, current: current)
            ])
        case .reports:
            return try page(in: context, offset: offset, sortedBy: [
                SortDescriptor(\DoctorDailyReportLog.reportDate, order: .reverse),
                SortDescriptor(\.sentAt, order: .reverse), SortDescriptor(\.id)
            ], project: EarlierHistoryRow.report)
        case .unfinished, .lab:
            let patients = try earlierPatients(in: context)
            let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
            if section == .unfinished, unfinishedCount == nil {
                try Task.checkCancellation()
                var count = 0
                for job in try context.fetch(Self.batched(FetchDescriptor<LabWorkLog>()), batchSize: Self.pageSize) {
                    try Task.checkCancellation()
                    if job.isOpen { count += 1 }
                }
                unfinishedCount = count
            }
            var result = try page(in: context, offset: offset, sortedBy: [
                SortDescriptor(\LabWorkLog.receivedAt, order: .reverse), SortDescriptor(\.id)
            ]) { job in
                if section == .unfinished && !job.isOpen { return nil }
                let patient = job.patientRecordID.flatMap { patients[$0] }
                if section == .lab && !query.isEmpty {
                    guard job.doctorName.localizedStandardContains(query) ||
                        job.patientDisplayKey.localizedStandardContains(query) ||
                        job.linkedCDLCaseNumber?.localizedStandardContains(query) == true ||
                        patient?.matches(query) == true else { return nil }
                }
                return EarlierHistoryRow.lab(job, patient: patient)
            }
            if section == .unfinished { result.unfinishedCount = unfinishedCount }
            return result
        case .appointments:
            return try page(in: context, offset: offset, sortedBy: [
                SortDescriptor(\Appointment.startsAt, order: .reverse), SortDescriptor(\.id)
            ]) { try EarlierHistoryRow.appointment($0, patient: name($0.patientID)) }
        case .notes:
            return try page(in: context, offset: offset, sortedBy: [
                SortDescriptor(\CaseNote.createdAt, order: .reverse), SortDescriptor(\.id)
            ]) { try EarlierHistoryRow.note($0, patient: name($0.patientID)) }
        case .cases:
            return try page(in: context, offset: offset, sortedBy: [
                SortDescriptor(\CaseRecord.openedAt, order: .reverse), SortDescriptor(\.id)
            ]) { try EarlierHistoryRow.generalCase($0, patient: name($0.patientID)) }
        }
    }

    private func page<Model: PersistentModel>(
        in context: ModelContext, offset: Int, sortedBy: [SortDescriptor<Model>],
        project: (Model) throws -> EarlierHistoryRow?
    ) throws -> EarlierHistoryPage {
        var result = EarlierHistoryPage()
        var descriptor = FetchDescriptor<Model>(sortBy: sortedBy)
        let limit = Self.pageSize + 1
        descriptor.fetchLimit = limit
        var start = offset
        while true {
            try Task.checkCancellation()
            descriptor.fetchOffset = start
            let batch = try context.fetch(descriptor)
            for (index, model) in batch.enumerated() {
                try Task.checkCancellation()
                guard let row = try project(model) else { continue }
                if result.rows.count == Self.pageSize {
                    result.nextOffset = start + index
                    return result
                }
                result.rows.append(row)
            }
            guard batch.count == limit else { return result }
            start += batch.count
        }
    }

    // Both cursors are sorted by the unique stored UUID. Batching bounds the
    // number of full records needed for exact field-by-field comparison.
    private func compare<Model: PersistentModel>(
        _ label: String, id: KeyPath<Model, UUID> & Sendable, values: (Model) -> [AnyHashable],
        earlier: ModelContext, current: ModelContext
    ) throws -> EarlierHistoryComparison {
        try Task.checkCancellation()
        let descriptor = Self.batched(FetchDescriptor<Model>(sortBy: [SortDescriptor(id)]))
        var oldRows = try earlier.fetch(descriptor, batchSize: Self.pageSize).makeIterator()
        try Task.checkCancellation()
        var newRows = try current.fetch(descriptor, batchSize: Self.pageSize).makeIterator()
        var old = oldRows.next()
        var new = newRows.next()
        var counts = EarlierHistoryComparison(id: label)
        while old != nil || new != nil {
            try Task.checkCancellation()
            if let left = old, let right = new, left[keyPath: id] == right[keyPath: id] {
                counts.shared += 1
                if values(left) != values(right) { counts.sharedButDifferent += 1 }
                old = oldRows.next()
                new = newRows.next()
            } else if let left = old, new.map({ left[keyPath: id] < $0[keyPath: id] }) ?? true {
                counts.earlierOnly += 1
                old = oldRows.next()
            } else {
                counts.currentOnly += 1
                new = newRows.next()
            }
        }
        return counts
    }

    // SwiftData rejects fetch(_:batchSize:) unless pending changes are excluded.
    // These contexts are fresh and never modified, so nothing pending is skipped.
    private static func batched<Model: PersistentModel>(_ descriptor: FetchDescriptor<Model>) -> FetchDescriptor<Model> {
        var descriptor = descriptor
        descriptor.includePendingChanges = false
        return descriptor
    }

    private static func patientValues(_ row: Patient) -> [AnyHashable] {
        [
            row.firstName, row.lastName, row.last4, row.clinicDisplayKey, row.dateOfBirth, row.phone,
            row.email, row.insurance, row.risk, row.createdAt, row.updatedAt
        ]
    }

    private static func taskValues(_ row: TaskItem) -> [AnyHashable] {
        [
            row.patientID, row.title, row.dueDate, row.status, row.createdAt, row.updatedAt
        ]
    }

    private static func cdlValues(_ row: CDLCaseLog) -> [AnyHashable] {
        [
            row.date, row.direction, row.status, row.provider, row.patientId, row.caseType,
            row.priority, row.sentToCdlAt, row.receivedFromCdlAt, row.completedAt, row.notes,
            row.caseKey, row.label, row.digitalCase, row.deliveryMode, row.labName, row.docCaseId,
            row.product, row.tooth, row.shade, row.shipDate, row.estimatedArrivalAtCdl,
            row.requestedReturnDate, row.nextWalkoverDate, row.cdlLastStatusRequestSentAt,
            row.cdlFollowUpResponseSummary, row.cdlPromisedReturnDate, row.cdlFollowUpAfterDate,
            row.cdlFollowUpRecordedAt, row.cdlPartialReturnRecords, row.rxInstructionsRaw,
            row.chartingNotesRaw, row.needsReview, row.attachments, row.handoffBatchCode,
            row.handoffDeliveredAt, row.handoffDeliveredTo, row.handoffBoxCount, row.handoffNote,
            row.handoffProofAttachments, row.photoRecords, row.doctorNumber, row.createdAt,
            row.updatedAt
        ]
    }

    private static func assetValues(_ row: OperationalAsset) -> [AnyHashable] {
        [
            row.createdAt, row.updatedAt, row.templateKey, row.name, row.categoryKey, row.statusKey,
            row.manufacturer, row.modelName, row.serialNumber, row.assetTag, row.location,
            row.systemURL, row.vendorName, row.serviceContact, row.internalOwner, row.billingOwner,
            row.backupOwner, row.installedAt, row.calibrationDueAt, row.preventiveMaintenanceDueAt,
            row.serviceFollowUpAt, row.warrantyExpiresAt, row.licenseRenewsAt, row.recordReviewDueAt,
            row.serviceTicketReference, row.repeatedIssueSummary, row.repeatedIssueCount, row.notes
        ]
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
        var addedContacts: [DoctorContact] = []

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
                addedContacts.append(copy)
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
        let activityStore = DoctorActivityStore.shared
        let mutation = addedContacts.isEmpty ? nil : try activityStore.captureContactMutation(contacts: current, in: context)
        for contact in addedContacts { context.insert(contact) }
        if context.hasChanges { try context.save() }
        if let mutation {
            activityStore.preserveContactMutation(mutation, contacts: current + addedContacts)
        }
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
