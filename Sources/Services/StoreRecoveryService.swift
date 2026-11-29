import CoreData
import Foundation
import SQLite3
import SwiftData
import UIKit

enum StoreRecoveryError: LocalizedError {
    case storeOpenHasNotFailed
    case quarantineIncomplete
    case freshStoreUnavailable
    case freshStoreAwaitingRestore
    case retryable(String)

    var errorDescription: String? {
        if case let .retryable(message) = self { return message }
        return nil
    }
}

enum StoreRecoveryOutcome {
    case freshStoreAwaitingRestore
    case storeOpenedOnRetry(ModelContainer)
}

@MainActor
final class StoreRecoveryService {
    private enum QuarantineStatus: String, Codable {
        case moving
        case awaitingRestore
        case restored
        case abandoned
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

    // Headroom for the empty schema, its WAL and shared-memory file, and recovery metadata.
    private static let minimumFreeBytes: Int64 = 64 * 1024 * 1024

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
    private let isProtectedDataAvailable: @MainActor () -> Bool
    private let availableCapacity: (URL) -> Int64?
    private let openContainer: @MainActor (Schema, ModelConfiguration) throws -> ModelContainer
    private var openFailed = false
    private var preparedStore: (container: ModelContainer, quarantine: QuarantineSet)?

    private(set) var supportCode: String?

    init(
        storeURL: URL? = nil,
        fileManager: FileManager = .default,
        now: @escaping () -> Date = Date.init,
        syncStateStore: WebCDLSyncStateStore? = nil,
        isProtectedDataAvailable: (@MainActor () -> Bool)? = nil,
        availableCapacity: ((URL) -> Int64?)? = nil,
        openContainer: (@MainActor (Schema, ModelConfiguration) throws -> ModelContainer)? = nil
    ) {
        self.storeURL = storeURL ?? Self.defaultStoreURL
        self.fileManager = fileManager
        self.now = now
        self.syncStateStore = syncStateStore ?? .currentClinicStore()
        self.isProtectedDataAvailable = isProtectedDataAvailable ?? { UIApplication.shared.isProtectedDataAvailable }
        self.availableCapacity = availableCapacity ?? { directory in
            let values = try? directory.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
            return values?.volumeAvailableCapacityForImportantUsage
        }
        self.openContainer = openContainer ?? { schema, configuration in
            try ModelContainer(for: schema, migrationPlan: nil, configurations: [configuration])
        }
    }

    func attemptOpen() throws -> ModelContainer {
        guard preparedStore == nil else { throw StoreRecoveryError.freshStoreAwaitingRestore }
        do {
            let quarantine = try quarantineSets().first
            if let quarantine, quarantine.note.status == .moving || quarantine.note.status == .awaitingRestore {
                supportCode = quarantine.note.supportCode
            }
            // An interrupted move must go through recovery before opening the store.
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
            supportCode = nil
            return container
        } catch {
            openFailed = true
            if supportCode == nil { supportCode = Self.makeSupportCode() }
            throw error
        }
    }

    /// Retry the original store or prepare an unpublished replacement for restore.
    @discardableResult
    func quarantineAndOpenFresh() throws -> StoreRecoveryOutcome {
        guard openFailed else { throw StoreRecoveryError.storeOpenHasNotFailed }
        guard preparedStore == nil else { return .freshStoreAwaitingRestore }

        let sets = try quarantineSets()
        if let latest = sets.first, latest.note.status == .awaitingRestore {
            // Retrying a failed replacement open must not rotate out the original.
            do {
                return .storeOpenedOnRetry(try attemptOpen())
            } catch StoreRecoveryError.freshStoreAwaitingRestore {
                return .freshStoreAwaitingRestore
            }
        }

        let storeDirectory = storeURL.deletingLastPathComponent()
        let interruptedMove = sets.first.flatMap { $0.note.status == .moving ? $0 : nil }
        if interruptedMove == nil || fileManager.fileExists(atPath: storeURL.path) {
            switch Result(catching: { try openPersistentContainer() }) {
            case .success(let container):
                if var interruptedMove {
                    // SQLite may already have recreated companions. Preserve the detached
                    // files together without overwriting anything beside the reopened database.
                    interruptedMove.note.status = .abandoned
                    do {
                        try writeNote(interruptedMove)
                    } catch {
                        throw StoreRecoveryError.retryable("The interrupted recovery could not be updated. Try again.")
                    }
                }
                openFailed = false
                supportCode = nil
                return .storeOpenedOnRetry(container)
            case .failure(let error):
                try checkQuarantineConditions(in: storeDirectory, openError: error)
            }
        } else {
            // The database is already out of the way. Opening here would create an
            // empty store before the rest of the original set has been moved.
            try checkQuarantineConditions(in: storeDirectory, openError: nil)
        }

        var quarantine: QuarantineSet
        if let interruptedMove {
            quarantine = interruptedMove
        } else {
            quarantine = try makeQuarantine(after: sets.first?.note.createdAt)
        }
        supportCode = quarantine.note.supportCode
        let items = try fileManager.contentsOfDirectory(at: storeDirectory, includingPropertiesForKeys: nil)
        let companions = items.filter(isStoreCompanion)
        // Move the database first so a new interruption cannot detach its WAL
        // while leaving the database in place for the next retry.
        let storeName = storeURL.lastPathComponent
        for item in companions.filter({ $0.lastPathComponent == storeName }) +
            companions.filter({ $0.lastPathComponent != storeName }) {
            let destination = quarantine.directory.appendingPathComponent(item.lastPathComponent)
            try fileManager.moveItem(at: item, to: destination)
        }

        // These belong to the previous database. Invalidate them before any
        // new database can be opened, even after an interrupted recovery.
        try syncStateStore.invalidateRestoredDeviceRecordBaselines(restoredIDs: [:])
        try syncStateStore.rebaselineCasesAfterStoreRecovery()

        // An abandoned set may contain the only copy of a detached companion.
        let older = sets.filter { $0.directory != quarantine.directory && $0.note.status != .abandoned }
        for expired in older.dropFirst(2) {
            try fileManager.removeItem(at: expired.directory)
        }
        quarantine.note.status = .awaitingRestore
        try writeNote(quarantine)
        preparedStore = (try openPersistentContainer(), quarantine)
        return .freshStoreAwaitingRestore
    }

    private func checkQuarantineConditions(in directory: URL, openError: Error?) throws {
        guard isProtectedDataAvailable() else {
            throw StoreRecoveryError.retryable("Unlock your iPhone and try again.")
        }
        guard let freeBytes = availableCapacity(directory) else {
            throw StoreRecoveryError.retryable("Available iPhone storage could not be checked. Try again.")
        }
        guard freeBytes >= Self.minimumFreeBytes else {
            throw StoreRecoveryError.retryable("Free up at least 64 MiB of iPhone storage and try again.")
        }
        if let openError, Self.isRetryableOpenError(openError) {
            throw StoreRecoveryError.retryable("The saved data store is temporarily unavailable. Try again.")
        }
    }

    private static func isRetryableOpenError(_ error: Error) -> Bool {
        var pending = [error as NSError]
        var visited: [ObjectIdentifier: NSError] = [:]
        var corrupt = false
        var migrationFailed = false
        while let error = pending.popLast() {
            guard visited.updateValue(error, forKey: ObjectIdentifier(error)) == nil else { continue }
            let sqliteCode = error.domain == NSSQLiteErrorDomain
                ? error.code
                : (error.userInfo[NSSQLiteErrorDomain] as? NSNumber)?.intValue
            if let sqliteCode {
                // Extended SQLite results encode the primary result in the low byte.
                switch Int32(sqliteCode & 0xff) {
                case SQLITE_BUSY, SQLITE_LOCKED, SQLITE_FULL, SQLITE_CANTOPEN, SQLITE_IOERR,
                     SQLITE_READONLY, SQLITE_PERM, SQLITE_AUTH:
                    return true
                case SQLITE_CORRUPT, SQLITE_NOTADB:
                    corrupt = true
                default:
                    break
                }
            }
            if error.domain == NSCocoaErrorDomain {
                switch error.code {
                case CocoaError.fileWriteOutOfSpace.rawValue, CocoaError.fileReadNoPermission.rawValue,
                     CocoaError.fileWriteNoPermission.rawValue, NSPersistentStoreCoordinatorLockingError,
                     NSPersistentStoreTimeoutError:
                    return true
                case NSMigrationError, NSMigrationMissingSourceModelError, NSMigrationMissingMappingModelError,
                     NSPersistentStoreIncompatibleVersionHashError:
                    migrationFailed = true
                default:
                    break
                }
            }
            if let underlying = error.userInfo[NSUnderlyingErrorKey] as? Error {
                pending.append(underlying as NSError)
            }
            if let details = error.userInfo[NSDetailedErrorsKey] as? [NSError] {
                pending.append(contentsOf: details)
            }
        }
        // Explicit corruption can surface inside a migration error. Opaque errors
        // also permit quarantine after the original failed twice and the checks passed.
        return migrationFailed && !corrupt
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
        return try openContainer(schema, configuration)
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
