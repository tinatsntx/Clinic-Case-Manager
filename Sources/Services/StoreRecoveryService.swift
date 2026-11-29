import Foundation
import SwiftData

enum StoreRecoveryError: Error {
    case storeOpenHasNotFailed
    case quarantineIncomplete
    case freshStoreUnavailable
    case freshStoreAwaitingRestore
}

@MainActor
final class StoreRecoveryService {
    private enum QuarantineStatus: String, Codable {
        case moving
        case awaitingRestore
        case restored
    }

    private struct QuarantineNote: Codable {
        let supportCode: String
        let createdAt: Date
        var status: QuarantineStatus
    }

    private struct QuarantineSet {
        let directory: URL
        var note: QuarantineNote

        var noteURL: URL { directory.appendingPathComponent("quarantine.json") }
    }

    private static let modelTypes: [any PersistentModel.Type] = [
        Patient.self, CaseRecord.self, TaskItem.self, CaseNote.self, Appointment.self,
        CDLCaseLog.self, LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
        OperationalAsset.self, DeviceRecordLocalDeletion.self
    ]

    static var schema: Schema { Schema(modelTypes) }

    static var defaultStoreURL: URL {
        URL.applicationSupportDirectory.appendingPathComponent("default.store", isDirectory: false)
    }

    static func makeMemoryContainer() throws -> ModelContainer {
        let schema = Self.schema
        return try ModelContainer(
            for: schema,
            configurations: [ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)]
        )
    }

    let storeURL: URL
    private let fileManager: FileManager
    private let now: () -> Date
    private let syncStateStore: WebCDLSyncStateStore
    private var openFailed = false
    private var preparedStore: (container: ModelContainer, quarantine: QuarantineSet)?

    private(set) var supportCode: String?

    init(
        storeURL: URL? = nil,
        fileManager: FileManager = .default,
        now: @escaping () -> Date = Date.init,
        syncStateStore: WebCDLSyncStateStore? = nil
    ) {
        self.storeURL = storeURL ?? Self.defaultStoreURL
        self.fileManager = fileManager
        self.now = now
        self.syncStateStore = syncStateStore ?? .currentClinicStore()
    }

    func attemptOpen() throws -> ModelContainer {
        guard preparedStore == nil else { throw StoreRecoveryError.freshStoreAwaitingRestore }
        do {
            let quarantine = try quarantineSets().first
            if let quarantine, quarantine.note.status != .restored {
                supportCode = quarantine.note.supportCode
            }
            // Finish moving all companions before SwiftData opens the store.
            guard quarantine?.note.status != .moving else {
                throw StoreRecoveryError.quarantineIncomplete
            }
            let container = try openPersistentContainer()
            if var pending = quarantine, pending.note.status == .awaitingRestore {
                let populated = try Self.modelTypes.contains {
                    try hasRecords(of: $0, in: container.mainContext)
                }
                guard populated else {
                    preparedStore = (container, pending)
                    throw StoreRecoveryError.freshStoreAwaitingRestore
                }
                // A restore may have committed just before this note was updated.
                // Publish the populated store and never restore over it automatically.
                pending.note.status = .restored
                try? writeNote(pending)
            }
            openFailed = false
            return container
        } catch {
            openFailed = true
            if supportCode == nil { supportCode = Self.makeSupportCode() }
            throw error
        }
    }

    /// Prepare the replacement without publishing it to queries or sync.
    func quarantineAndOpenFresh() throws {
        guard openFailed else { throw StoreRecoveryError.storeOpenHasNotFailed }
        guard preparedStore == nil else { return }

        let sets = try quarantineSets()
        if let latest = sets.first, latest.note.status == .awaitingRestore {
            // Retrying a failed replacement open must not rotate out the original.
            do {
                _ = try attemptOpen()
            } catch StoreRecoveryError.freshStoreAwaitingRestore {
                return
            }
            throw StoreRecoveryError.storeOpenHasNotFailed
        }
        var quarantine: QuarantineSet
        if let latest = sets.first, latest.note.status == .moving {
            quarantine = latest
        } else {
            quarantine = try makeQuarantine(after: sets.first?.note.createdAt)
        }
        supportCode = quarantine.note.supportCode
        let storeDirectory = storeURL.deletingLastPathComponent()
        let items = try fileManager.contentsOfDirectory(at: storeDirectory, includingPropertiesForKeys: nil)
        for item in items.filter(isStoreCompanion) {
            let destination = quarantine.directory.appendingPathComponent(item.lastPathComponent)
            try fileManager.moveItem(at: item, to: destination)
        }

        // These belong to the previous database. Invalidate them before any
        // new database can be opened, even after an interrupted recovery.
        try syncStateStore.invalidateRestoredDeviceRecordBaselines(restoredIDs: [:])
        try syncStateStore.rebaselineCasesAfterStoreRecovery()

        let older = sets.filter { $0.directory != quarantine.directory }
        for expired in older.dropFirst(2) {
            try fileManager.removeItem(at: expired.directory)
        }
        quarantine.note.status = .awaitingRestore
        try writeNote(quarantine)
        preparedStore = (try openPersistentContainer(), quarantine)
    }

    /// On success the caller installs this container as the app's live store.
    func restoreIntoFresh(
        from fileURL: URL,
        passphrase: String? = nil,
        workFactor: BackupEncryption.WorkFactor = .production,
        operations: AppBackupRestoreOperations = .live,
        restoreLabSettings: Bool = true
    ) throws -> (container: ModelContainer, summary: AppBackupSummary) {
        guard var prepared = preparedStore else { throw StoreRecoveryError.freshStoreUnavailable }
        let accessed = fileURL.startAccessingSecurityScopedResource()
        defer { if accessed { fileURL.stopAccessingSecurityScopedResource() } }

        var recoveryOperations = operations
        // The existing on-device history files stay in place during store recovery.
        recoveryOperations.restoresAuditHistory = false
        recoveryOperations.invalidateDeviceRecordBaselines = { restoredIDs in
            try self.syncStateStore.invalidateRestoredDeviceRecordBaselines(restoredIDs: restoredIDs)
        }
        let context = ModelContext(prepared.container)
        let summary = try AppBackupService.restoreBackup(
            from: fileURL, in: context, passphrase: passphrase, workFactor: workFactor,
            operations: recoveryOperations, restoreLabSettings: restoreLabSettings
        )
        prepared.quarantine.note.status = .restored
        try? writeNote(prepared.quarantine)
        preparedStore = nil
        openFailed = false
        return (prepared.container, summary)
    }

    private func hasRecords<Model: PersistentModel>(of type: Model.Type, in context: ModelContext) throws -> Bool {
        try context.fetchCount(FetchDescriptor<Model>()) > 0
    }

    private func openPersistentContainer() throws -> ModelContainer {
        try fileManager.createDirectory(at: storeURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        let schema = Self.schema
        let configuration = ModelConfiguration(schema: schema, url: storeURL)
        return try ModelContainer(for: schema, migrationPlan: nil, configurations: [configuration])
    }

    private var quarantineRoot: URL {
        storeURL.deletingLastPathComponent().appendingPathComponent("StoreQuarantine", isDirectory: true)
    }

    private func quarantineSets() throws -> [QuarantineSet] {
        guard fileManager.fileExists(atPath: quarantineRoot.path) else { return [] }
        let directories = try fileManager.contentsOfDirectory(
            at: quarantineRoot, includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey]
        )
        return try directories.compactMap { directory -> QuarantineSet? in
            let values = try directory.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
            guard values.isDirectory == true, values.isSymbolicLink != true else { return nil }
            let noteURL = directory.appendingPathComponent("quarantine.json")
            guard fileManager.fileExists(atPath: noteURL.path) else { return nil }
            let note = try JSONDecoder().decode(QuarantineNote.self, from: Data(contentsOf: noteURL))
            return QuarantineSet(directory: directory, note: note)
        }.sorted { $0.note.createdAt > $1.note.createdAt }
    }

    private func makeQuarantine(after newest: Date?) throws -> QuarantineSet {
        // Preserve creation order even if the device clock was set backward.
        let date = max(now(), newest?.addingTimeInterval(0.01) ?? .distantPast)
        let stamp = ISO8601DateFormatter()
        stamp.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let reference = supportCode ?? Self.makeSupportCode()
        let directory = quarantineRoot.appendingPathComponent(
            "\(stamp.string(from: date))-\(UUID().uuidString)", isDirectory: true
        )
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        let quarantine = QuarantineSet(
            directory: directory, note: QuarantineNote(supportCode: reference, createdAt: date, status: .moving)
        )
        try writeNote(quarantine)
        return quarantine
    }

    private func writeNote(_ quarantine: QuarantineSet) throws {
        try JSONEncoder().encode(quarantine.note).write(to: quarantine.noteURL, options: .atomic)
    }

    private static func makeSupportCode() -> String {
        "STORE-\(UUID().uuidString.prefix(8))"
    }

    private func isStoreCompanion(_ url: URL) -> Bool {
        let name = url.lastPathComponent
        let store = storeURL.lastPathComponent
        let stem = storeURL.deletingPathExtension().lastPathComponent
        return name == store || name.hasPrefix("\(store)-") || name.hasPrefix("\(store).") ||
            name.hasPrefix("\(store)_") || name == ".\(store)_SUPPORT" || name == ".\(stem)_SUPPORT"
    }
}
