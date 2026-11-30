import CoreData
import Foundation
import SQLite3
import SwiftData
import UIKit

enum StoreRecoveryError: LocalizedError {
    case storeOpenHasNotFailed
    case quarantineIncomplete
    case retainedSetsChanged
    case freshStoreUnavailable
    case freshStoreAwaitingRestore
    case incompleteSQLiteStoreWithWAL
    case externalPhotoFolderUnavailable
    case photoCleanupPaused
    case retryable(String)

    var errorDescription: String? {
        switch self {
        case .retainedSetsChanged:
            return "The set-aside records changed. Review the counts again."
        case .externalPhotoFolderUnavailable:
            return "The photo folder in Files is not available. Ask an admin to continue recovery."
        case .photoCleanupPaused:
            return "Photo cleanup is paused because records set aside earlier may use photos in a Files folder that could not be checked."
        case .retryable(let message):
            return message
        default:
            return nil
        }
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

    private enum StoreIntegrity {
        case damaged
        case passesQuickCheck
        case unavailable

        init(sqliteResult: Int32) {
            switch sqliteResult & 0xff {
            case SQLITE_CORRUPT, SQLITE_NOTADB: self = .damaged
            default: self = .unavailable
            }
        }
    }

    private struct QuarantineNote: Codable {
        let supportCode: String
        let createdAt: Date
        var status: QuarantineStatus
        var protectedPhotoFilenames: [String]?
        var externalPhotoFolderUnverified: Bool?
    }

    private struct QuarantineSet {
        let directory: URL
        var note: QuarantineNote

        var noteURL: URL { directory.appendingPathComponent("quarantine.json") }
    }

    static let modelTypes: [any PersistentModel.Type] = [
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
    private let managedPhotoInventory: () throws -> ManagedPhotoInventory
    private let isProtectedDataAvailable: @MainActor () -> Bool
    private let availableCapacity: (URL) -> Int64?
    private let openContainer: @MainActor (Schema, ModelConfiguration) throws -> ModelContainer
    private static let sqliteMagic = Array("SQLite format 3\0".utf8)
    private static let couldNotCheck = "The records on this phone could not be checked. Try again."
    private var lastOpenError: Error?
    private var openFailed: Bool { lastOpenError != nil }
    private var preparedStore: (container: ModelContainer, quarantine: QuarantineSet)?

    private(set) var supportCode: String?
    var canRestore: Bool { preparedStore != nil }

    init(
        storeURL: URL? = nil,
        fileManager: FileManager = .default,
        now: @escaping () -> Date = Date.init,
        syncStateStore: WebCDLSyncStateStore? = nil,
        managedPhotoInventory: @escaping () throws -> ManagedPhotoInventory = {
            try ImageStorageService.shared.managedPhotoInventory()
        },
        isProtectedDataAvailable: (@MainActor () -> Bool)? = nil,
        availableCapacity: ((URL) -> Int64?)? = nil,
        openContainer: (@MainActor (Schema, ModelConfiguration) throws -> ModelContainer)? = nil
    ) {
        self.storeURL = storeURL ?? Self.defaultStoreURL
        self.fileManager = fileManager
        self.now = now
        self.syncStateStore = syncStateStore ?? .currentClinicStore()
        self.managedPhotoInventory = managedPhotoInventory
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
        try openStore(resumingInterruptedMove: false)
    }

    func retryOpen() throws -> ModelContainer {
        try openStore(resumingInterruptedMove: true)
    }

    private func openStore(resumingInterruptedMove: Bool) throws -> ModelContainer {
        guard preparedStore == nil else { throw StoreRecoveryError.freshStoreAwaitingRestore }
        do {
            let quarantine = try quarantineSets().first
            if let quarantine, quarantine.note.status == .moving || quarantine.note.status == .awaitingRestore {
                supportCode = quarantine.note.supportCode
            }
            if quarantine?.note.status == .moving {
                // Reopening a missing store would create an empty database beside its WAL.
                guard resumingInterruptedMove, fileManager.fileExists(atPath: storeURL.path) else {
                    throw StoreRecoveryError.quarantineIncomplete
                }
            }
            let container = try openPersistentContainer()
            if let quarantine, quarantine.note.status == .moving {
                try abandonInterruptedMove(quarantine)
            } else if var pending = quarantine, pending.note.status == .awaitingRestore {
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
            lastOpenError = nil
            supportCode = nil
            return container
        } catch {
            lastOpenError = error
            if supportCode == nil { supportCode = Self.makeSupportCode() }
            throw error
        }
    }

    /// Explain why the staff action is unavailable, using the same checks as the move.
    func staffQuarantineRefusal() -> String? {
        guard let lastOpenError, !canRestore else { return nil }
        do {
            let latest = try quarantineSets().first
            try requireStaffQuarantineEvidence(for: latest, openError: lastOpenError)
            let interruptedMove = latest.flatMap { $0.note.status == .moving ? $0 : nil }
            _ = try photoProtection(for: interruptedMove, allowUnverifiedExternalPhotoFolder: false)
            return nil
        } catch {
            return (error as? StoreRecoveryError)?.errorDescription ?? Self.couldNotCheck
        }
    }

    /// Retry the original store or prepare an unpublished replacement for restore.
    @discardableResult
    func quarantineAndOpenFresh() throws -> StoreRecoveryOutcome {
        try retryAndQuarantine(requiresCorruptionEvidence: true, allowUnverifiedExternalPhotoFolder: false)
    }

    /// For a support action after admin confirmation. Skips the corruption check.
    /// Moves the original store and its companions to quarantine without deleting them.
    /// An incomplete Files inventory requires separate confirmation.
    @discardableResult
    func quarantineAnywayForSupport(allowUnverifiedExternalPhotoFolder: Bool = false) throws -> StoreRecoveryOutcome {
        try retryAndQuarantine(
            requiresCorruptionEvidence: false,
            allowUnverifiedExternalPhotoFolder: allowUnverifiedExternalPhotoFolder
        )
    }

    private func retryAndQuarantine(
        requiresCorruptionEvidence: Bool, allowUnverifiedExternalPhotoFolder: Bool
    ) throws -> StoreRecoveryOutcome {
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
                if let interruptedMove { try abandonInterruptedMove(interruptedMove) }
                lastOpenError = nil
                supportCode = nil
                return .storeOpenedOnRetry(container)
            case .failure(let error):
                lastOpenError = error
                try checkQuarantineConditions(in: storeDirectory, openError: error)
                if requiresCorruptionEvidence { try requireCorruptionEvidence() }
            }
        } else {
            // Opening a missing database before moving its WAL can discard the WAL.
            try checkQuarantineConditions(in: storeDirectory, openError: nil)
            if requiresCorruptionEvidence, let interruptedMove {
                try requireSavedDatabase(in: interruptedMove)
            }
        }

        let photos = try photoProtection(
            for: interruptedMove, allowUnverifiedExternalPhotoFolder: allowUnverifiedExternalPhotoFolder
        )
        var quarantine: QuarantineSet
        if let interruptedMove {
            quarantine = interruptedMove
            if quarantine.note.protectedPhotoFilenames == nil {
                quarantine.note.protectedPhotoFilenames = photos.filenames.sorted()
                quarantine.note.externalPhotoFolderUnverified = photos.externalPhotoFolderUnverified ? true : nil
                try writeNote(quarantine)
            }
        } else {
            quarantine = try makeQuarantine(after: sets.first?.note.createdAt, protectedPhotos: photos)
        }
        supportCode = quarantine.note.supportCode
        let items = try fileManager.contentsOfDirectory(at: storeDirectory, includingPropertiesForKeys: nil)
        let companions = items.filter(isStoreCompanion)
        // Move the database first so a new interruption cannot detach its WAL
        // while leaving the database in place for the next retry.
        let storeName = storeURL.lastPathComponent
        for item in companions.filter({ $0.lastPathComponent == storeName }) +
            companions.filter({ $0.lastPathComponent != storeName }) {
            var destination = quarantine.directory.appendingPathComponent(item.lastPathComponent)
            if interruptedMove != nil, fileManager.fileExists(atPath: destination.path) {
                // A prior attempt already preserved a file with this name.
                let duplicates = quarantine.directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                try fileManager.createDirectory(at: duplicates, withIntermediateDirectories: false)
                destination = duplicates.appendingPathComponent(item.lastPathComponent)
            }
            try fileManager.moveItem(at: item, to: destination)
        }

        // These belong to the previous database. Invalidate them before any
        // new database can be opened, even after an interrupted recovery.
        try syncStateStore.invalidateRestoredDeviceRecordBaselines(restoredIDs: [:])
        try syncStateStore.rebaselineCasesAfterStoreRecovery()

        // A set-aside store may still hold records missing from every available backup.
        quarantine.note.status = .awaitingRestore
        try writeNote(quarantine)
        preparedStore = (try openPersistentContainer(), quarantine)
        return .freshStoreAwaitingRestore
    }

    private func abandonInterruptedMove(_ original: QuarantineSet) throws {
        // SQLite may already have recreated companions. Keep the detached files together.
        var quarantine = original
        quarantine.note.status = .abandoned
        do {
            try writeNote(quarantine)
        } catch {
            throw StoreRecoveryError.retryable("The interrupted recovery could not be updated. Try again.")
        }
    }

    private func requireStaffQuarantineEvidence(for latest: QuarantineSet?, openError: Error) throws {
        if latest?.note.status == .awaitingRestore {
            throw StoreRecoveryError.retryable("The records have been set aside. Try again to get ready for a backup restore.")
        }
        let storeDirectory = storeURL.deletingLastPathComponent()
        if let latest, latest.note.status == .moving, !fileManager.fileExists(atPath: storeURL.path) {
            try checkQuarantineConditions(in: storeDirectory, openError: nil)
            try requireSavedDatabase(in: latest)
        } else {
            try checkQuarantineConditions(in: storeDirectory, openError: openError)
            try requireCorruptionEvidence()
        }
    }

    private func requireSavedDatabase(in quarantine: QuarantineSet) throws {
        let savedStore = quarantine.directory.appendingPathComponent(storeURL.lastPathComponent)
        guard fileManager.fileExists(atPath: savedStore.path) else {
            throw StoreRecoveryError.retryable(Self.couldNotCheck)
        }
    }

    private func requireCorruptionEvidence() throws {
        switch inspectStoreIntegrity() {
        case .damaged:
            return
        case .passesQuickCheck:
            throw StoreRecoveryError.retryable(
                "Your records are intact but the app could not open them. Try again, or update the app."
            )
        case .unavailable:
            throw StoreRecoveryError.retryable(Self.couldNotCheck)
        }
    }

    private var walURL: URL { URL(fileURLWithPath: storeURL.path + "-wal") }

    private func fileSizeIfPresent(at url: URL) throws -> Int64? {
        do {
            let attributes = try fileManager.attributesOfItem(atPath: url.path)
            guard let size = attributes[.size] as? NSNumber else { throw CocoaError(.fileReadUnknown) }
            return size.int64Value
        } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
            return nil
        }
    }

    private func inspectStoreIntegrity() -> StoreIntegrity {
        // Use ordinary SQLite locking so the check includes committed WAL pages.
        var connection: OpaquePointer?
        let openResult = sqlite3_open_v2(storeURL.path, &connection, SQLITE_OPEN_READONLY, nil)
        defer { if let connection { sqlite3_close_v2(connection) } }
        guard openResult == SQLITE_OK, let connection else { return StoreIntegrity(sqliteResult: openResult) }
        return inspectStoreIntegrity(on: connection)
    }

    private func inspectStoreIntegrity(on connection: OpaquePointer) -> StoreIntegrity {
        if let failure = inspectSQLiteHeader(on: connection) { return failure }

        var statement: OpaquePointer?
        let prepareResult = sqlite3_prepare_v2(connection, "PRAGMA quick_check", -1, &statement, nil)
        defer { if let statement { sqlite3_finalize(statement) } }
        guard prepareResult == SQLITE_OK, let statement else { return StoreIntegrity(sqliteResult: prepareResult) }

        var result = sqlite3_step(statement)
        guard result == SQLITE_ROW else { return StoreIntegrity(sqliteResult: result) }
        guard let text = sqlite3_column_text(statement, 0) else { return .unavailable }
        var singleOK = String(cString: text) == "ok"
        result = sqlite3_step(statement)
        while result == SQLITE_ROW {
            singleOK = false
            result = sqlite3_step(statement)
        }
        guard result == SQLITE_DONE else { return StoreIntegrity(sqliteResult: result) }
        return singleOK ? .passesQuickCheck : .damaged
    }

    private func readReferencedPhotoFilenames() -> Set<String>? {
        // Use an ordinary read-only connection and a single snapshot, including committed WAL pages.
        var connection: OpaquePointer?
        let openResult = sqlite3_open_v2(storeURL.path, &connection, SQLITE_OPEN_READONLY, nil)
        defer { if let connection { sqlite3_close_v2(connection) } }
        guard openResult == SQLITE_OK, let connection,
              sqlite3_exec(connection, "BEGIN", nil, nil, nil) == SQLITE_OK,
              case .passesQuickCheck = inspectStoreIntegrity(on: connection) else { return nil }

        // Match the photo fields used by Settings. A missing table or column falls back to disk inventory.
        let sql = """
            SELECT ZATTACHMENTS, ZHANDOFFPROOFATTACHMENTS, NULL FROM ZCDLCASELOG
            UNION ALL
            SELECT NULL, NULL, ZCARDPHOTORELATIVEPATH FROM ZLABWORKLOG
            """
        var query: OpaquePointer?
        let prepareResult = sqlite3_prepare_v2(connection, sql, -1, &query, nil)
        defer { if let query { sqlite3_finalize(query) } }
        guard prepareResult == SQLITE_OK, let query else { return nil }

        var filenames: Set<String> = []
        var result = sqlite3_step(query)
        while result == SQLITE_ROW {
            for column in Int32(0)...1 where sqlite3_column_type(query, column) != SQLITE_NULL {
                guard let attachments = Self.readAttachmentArray(from: query, column: column) else { return nil }
                filenames.formUnion(attachments.compactMap(ImageStorageService.sanitizedFilename))
            }
            if sqlite3_column_type(query, 2) != SQLITE_NULL {
                guard sqlite3_column_type(query, 2) == SQLITE_TEXT,
                      let value = sqlite3_column_text(query, 2) else { return nil }
                let bytes = UnsafeBufferPointer(start: value, count: Int(sqlite3_column_bytes(query, 2)))
                guard let path = String(bytes: bytes, encoding: .utf8) else { return nil }
                if let filename = ImageStorageService.sanitizedFilename(path) {
                    filenames.insert(filename)
                }
            }
            result = sqlite3_step(query)
        }
        return result == SQLITE_DONE ? filenames : nil
    }

    private static func readAttachmentArray(from query: OpaquePointer, column: Int32) -> [String]? {
        let type = sqlite3_column_type(query, column)
        guard type == SQLITE_BLOB || type == SQLITE_TEXT,
              let bytes = sqlite3_column_blob(query, column) else { return nil }
        let data = Data(bytes: bytes, count: Int(sqlite3_column_bytes(query, column)))
        if let values = try? JSONDecoder().decode([String].self, from: data) { return values }
        if let values = try? PropertyListDecoder().decode([String].self, from: data) { return values }

        // Accept only string arrays from keyed archives. Any unrecognized encoding protects all files.
        return (try? NSKeyedUnarchiver.unarchivedArrayOfObjects(ofClass: NSString.self, from: data))?.map { $0 as String }
    }

    private func photoProtection(
        for interruptedMove: QuarantineSet?, allowUnverifiedExternalPhotoFolder: Bool
    ) throws -> ManagedPhotoInventory {
        var inventory: ManagedPhotoInventory
        if let note = interruptedMove?.note, let filenames = note.protectedPhotoFilenames {
            inventory = ManagedPhotoInventory(filenames: Set(filenames))
        } else if interruptedMove == nil, let references = readReferencedPhotoFilenames() {
            inventory = ManagedPhotoInventory(filenames: references)
        } else {
            // A move begun by an older build may have already separated the database from its WAL.
            do {
                inventory = try managedPhotoInventory()
            } catch {
                throw StoreRecoveryError.retryable("The photo files could not be checked. Try again.")
            }
        }
        if interruptedMove?.note.externalPhotoFolderUnverified == true {
            inventory.externalPhotoFolderUnverified = true
        }
        if inventory.externalPhotoFolderUnverified && !allowUnverifiedExternalPhotoFolder {
            throw StoreRecoveryError.externalPhotoFolderUnavailable
        }
        return inventory
    }

    private func inspectSQLiteHeader(on connection: OpaquePointer) -> StoreIntegrity? {
        // Use SQLite's descriptor. Closing a separate descriptor on the same file
        // can clear SQLite's POSIX locks held elsewhere in this process.
        var file: UnsafeMutablePointer<sqlite3_file>?
        let result = sqlite3_file_control(connection, "main", SQLITE_FCNTL_FILE_POINTER, &file)
        guard result == SQLITE_OK, let file, let methods = file.pointee.pMethods?.pointee,
              let read = methods.xRead else { return .unavailable }

        let magic = Self.sqliteMagic
        var header = [UInt8](repeating: 0, count: magic.count)
        let readResult = header.withUnsafeMutableBytes { bytes in
            read(file, bytes.baseAddress, Int32(bytes.count), 0)
        }
        if readResult == SQLITE_OK {
            guard header != magic else { return nil }
            // A committed WAL page 1 can supersede the main file header.
            do {
                let walSize = try fileSizeIfPresent(at: walURL) ?? 0
                return walSize > 0 ? nil : .damaged
            } catch {
                return .unavailable
            }
        }

        // SQLITE_IOERR_SHORT_READ proves damage only when the file is actually too short.
        let shortRead = SQLITE_IOERR | (2 << 8)
        var size: sqlite3_int64 = 0
        guard readResult == shortRead, let fileSize = methods.xFileSize,
              fileSize(file, &size) == SQLITE_OK, size < Int64(magic.count) else { return .unavailable }
        return .damaged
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
            throw StoreRecoveryError.retryable("The records on this phone are temporarily unavailable. Try again.")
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
        // Explicit corruption can surface inside a migration error. Returning false
        // only removes this refusal signal. It does not establish database damage.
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
        lastOpenError = nil
        return (prepared.container, summary)
    }

    /// Replays CDL cases from the clinic when the database opened without the cases a sync ledger
    /// still expects (incident 2026-11-30: an empty phone archived 600 cases). That is no local
    /// cases, or many missing and fewer than half present. The replay follows the set-aside path:
    /// old ledgers, queued archives and device-record baselines are dropped, and phone-side
    /// deletion records left by the lost store are removed, so absent local rows can never
    /// become clinic archives or deletions. Returns true when a replay was set up.
    @discardableResult
    static func rebaselineIfCasesMissing(
        in context: ModelContext,
        syncStateStore: WebCDLSyncStateStore = .currentClinicStore()
    ) -> Bool {
        guard let localCases = try? context.fetchCount(FetchDescriptor<CDLCaseLog>()) else { return false }
        let knownCases = syncStateStore.knownServerCaseCount()
        let missing = knownCases - localCases
        guard knownCases > 0, missing > 0,
              localCases == 0 ||
                (missing > WebCDLSyncChangeLedger.maxSnapshotArchivesPerPlan && localCases * 2 < knownCases)
        else { return false }
        do {
            try syncStateStore.invalidateRestoredDeviceRecordBaselines(restoredIDs: [:], clearAllLocalDeletions: true)
            try context.delete(model: DeviceRecordLocalDeletion.self)
            try context.save()
            try syncStateStore.rebaselineCasesAfterStoreRecovery()
            return true
        } catch {
            // The push ledger still refuses archives from an empty phone.
            return false
        }
    }

    private func hasRecords<Model: PersistentModel>(of type: Model.Type, in context: ModelContext) throws -> Bool {
        try context.fetchCount(FetchDescriptor<Model>()) > 0
    }

    private func openPersistentContainer() throws -> ModelContainer {
        try fileManager.createDirectory(at: storeURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        if try (fileSizeIfPresent(at: walURL) ?? 0) > 0 {
            // Prevent a writable open from discarding a WAL beside a zero-page database.
            let mainSize = try fileSizeIfPresent(at: storeURL) ?? 0
            guard mainSize >= Int64(Self.sqliteMagic.count) else {
                throw StoreRecoveryError.incompleteSQLiteStoreWithWAL
            }
        }
        let schema = Self.schema
        let configuration = ModelConfiguration(schema: schema, url: storeURL)
        return try openContainer(schema, configuration)
    }

    static func protectedPhotoFilenames(for storeURL: URL? = nil) throws -> Set<String> {
        let sets = try quarantineSets(for: storeURL ?? defaultStoreURL, fileManager: .default)
        guard !sets.contains(where: { $0.note.externalPhotoFolderUnverified == true }) else {
            throw StoreRecoveryError.photoCleanupPaused
        }
        return Set(sets.flatMap { $0.note.protectedPhotoFilenames ?? [] })
    }

    private func quarantineSets() throws -> [QuarantineSet] {
        try Self.quarantineSets(for: storeURL, fileManager: fileManager)
    }

    private static func quarantineRoot(for storeURL: URL) -> URL {
        storeURL.deletingLastPathComponent().appendingPathComponent("StoreQuarantine", isDirectory: true)
    }

    private static func quarantineSets(for storeURL: URL, fileManager: FileManager) throws -> [QuarantineSet] {
        let directories: [URL]
        do {
            directories = try fileManager.contentsOfDirectory(
                at: quarantineRoot(for: storeURL), includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey]
            )
        } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
            return []
        }
        return try directories.compactMap { directory -> QuarantineSet? in
            let values = try directory.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
            guard values.isDirectory == true, values.isSymbolicLink != true else { return nil }
            let noteURL = directory.appendingPathComponent("quarantine.json")
            let data: Data
            do {
                data = try Data(contentsOf: noteURL)
            } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
                return nil
            }
            let note = try JSONDecoder().decode(QuarantineNote.self, from: data)
            return QuarantineSet(directory: directory, note: note)
        }.sorted { $0.note.createdAt > $1.note.createdAt }
    }

    private static func quarantineNote(in directory: URL) throws -> QuarantineNote? {
        let url = directory.appendingPathComponent("quarantine.json")
        do {
            guard try url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true else {
                throw StoreRecoveryError.quarantineIncomplete
            }
            return try JSONDecoder().decode(QuarantineNote.self, from: Data(contentsOf: url))
        } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
            return nil
        }
    }

    fileprivate struct ScannedDirectory: Equatable {
        let url: URL
        let device: UInt64
        let inode: UInt64
    }

    // attributesOfItem reads the link itself and does not reuse directory-enumerator metadata.
    private func scannedDirectory(at url: URL) throws -> ScannedDirectory {
        let path = url.path
        // A trailing slash would tell the filesystem to follow a final directory symlink.
        let itemPath = path.hasSuffix("/") ? String(path.dropLast()) : path
        let attributes = try fileManager.attributesOfItem(atPath: itemPath)
        guard attributes[.type] as? FileAttributeType == .typeDirectory,
              let device = attributes[.systemNumber] as? NSNumber,
              let inode = attributes[.systemFileNumber] as? NSNumber else {
            throw StoreRecoveryError.retainedSetsChanged
        }
        return ScannedDirectory(url: url.resolvingSymlinksInPath().standardizedFileURL,
                                device: device.uint64Value, inode: inode.uint64Value)
    }

    private func containsLiveStoreFile(in directory: URL) throws -> Bool {
        for file in [storeURL, walURL, URL(fileURLWithPath: storeURL.path + "-shm")] {
            let target = file.resolvingSymlinksInPath().standardizedFileURL
            var relationship = FileManager.URLRelationship.other
            do {
                try fileManager.getRelationship(&relationship, ofDirectoryAt: directory, toItemAt: target)
            } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
                continue // SQLite companions can be absent.
            }
            if relationship != .other { return true }
        }
        return false
    }

    struct RetainedSets: Equatable {
        fileprivate struct Candidate: Equatable {
            let directory: URL
            let identity: ScannedDirectory
            let createdAt: Date
            let restored: Bool
        }
        fileprivate var root: ScannedDirectory?
        fileprivate var candidates: [Candidate] = []
        fileprivate var protectedPhotoNames: Set<String> = []
        var count = 0
        var bytes: Int64 = 0
        var restoredCount: Int { candidates.filter(\.restored).count }
        var abandonedCount: Int { candidates.count - restoredCount }
        var keptCount: Int { count - candidates.count }
    }

    func retainedSets() throws -> RetainedSets {
        let root = Self.quarantineRoot(for: storeURL)
        var inventory = RetainedSets()
        do {
            inventory.root = try scannedDirectory(at: root)
        } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
            return inventory
        }
        let directoryKeys: Set<URLResourceKey> = [.isDirectoryKey, .isSymbolicLinkKey]
        let entries = try fileManager.contentsOfDirectory(at: root, includingPropertiesForKeys: Array(directoryKeys))
        let directories = try entries.filter {
            let values = try $0.resourceValues(forKeys: directoryKeys)
            return values.isDirectory == true && values.isSymbolicLink == false
        }
        var notes: [URL: QuarantineNote] = [:]
        for directory in directories {
            notes[directory] = try Self.quarantineNote(in: directory)
        }
        inventory.protectedPhotoNames = Set(notes.values.flatMap { $0.protectedPhotoFilenames ?? [] }.map { $0.lowercased() })
        for directory in directories.sorted(by: { $0.path < $1.path }) {
            let identity = try scannedDirectory(at: directory)
            inventory.count += 1
            let contents = try retainedContents(in: identity.url, protecting: inventory.protectedPhotoNames)
            inventory.bytes += contents.bytes
            if let note = notes[directory], note.status == .restored || note.status == .abandoned,
               !contents.mustKeep, note.protectedPhotoFilenames?.isEmpty == true,
               note.externalPhotoFolderUnverified != true {
                inventory.candidates.append(.init(
                    directory: directory, identity: identity, createdAt: note.createdAt, restored: note.status == .restored
                ))
            }
        }
        return inventory
    }

    private func retainedContents(in directory: URL, protecting photoNames: Set<String>) throws -> (bytes: Int64, mustKeep: Bool) {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .fileSizeKey, .isSymbolicLinkKey]
        var scanError: Error?
        guard let files = fileManager.enumerator(
            at: directory, includingPropertiesForKeys: Array(keys), errorHandler: { _, error in
                scanError = error
                return false
            }
        ) else { throw StoreRecoveryError.quarantineIncomplete }
        var bytes: Int64 = 0
        var mustKeep = false
        for case let file as URL in files {
            let values = try file.resourceValues(forKeys: keys)
            if values.isSymbolicLink == true {
                files.skipDescendants()
                let target = file.resolvingSymlinksInPath().standardizedFileURL
                if !fileManager.fileExists(atPath: file.path) || !target.pathComponents.starts(with: directory.pathComponents) {
                    mustKeep = true
                }
            } else if values.isRegularFile == true {
                guard let size = values.fileSize else { throw StoreRecoveryError.quarantineIncomplete }
                bytes += Int64(size)
                if photoNames.contains(file.lastPathComponent.lowercased()) { mustKeep = true }
            }
        }
        if let scanError { throw scanError }
        if try containsLiveStoreFile(in: directory) { mustKeep = true }
        return (bytes, mustKeep)
    }

    private func verifiedDirectory(_ candidate: RetainedSets.Candidate, under scannedRoot: ScannedDirectory?) throws -> URL {
        let root = Self.quarantineRoot(for: storeURL)
        guard let realRoot = try? scannedDirectory(at: root), realRoot == scannedRoot,
              let child = try? scannedDirectory(at: candidate.directory), child == candidate.identity,
              child.url.deletingLastPathComponent().path == realRoot.url.path else {
            throw StoreRecoveryError.retainedSetsChanged
        }
        return child.url
    }

    func deleteRetainedSets(confirmed: RetainedSets, afterRescan: () throws -> Void = {}) throws {
        let current = try retainedSets()
        guard current == confirmed else {
            throw StoreRecoveryError.retainedSetsChanged
        }
        try afterRescan()
        for candidate in current.candidates {
            let directory = try verifiedDirectory(candidate, under: current.root)
            let contents = try retainedContents(in: directory, protecting: current.protectedPhotoNames)
            guard !contents.mustKeep else {
                throw StoreRecoveryError.retainedSetsChanged
            }
            try fileManager.removeItem(at: verifiedDirectory(candidate, under: current.root))
        }
    }

    private func makeQuarantine(after newest: Date?, protectedPhotos: ManagedPhotoInventory) throws -> QuarantineSet {
        // Preserve creation order even if the device clock was set backward.
        let date = max(now(), newest?.addingTimeInterval(0.01) ?? .distantPast)
        let stamp = ISO8601DateFormatter()
        stamp.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let reference = supportCode ?? Self.makeSupportCode()
        let directory = Self.quarantineRoot(for: storeURL).appendingPathComponent(
            "\(stamp.string(from: date))-\(UUID().uuidString)", isDirectory: true
        )
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        let quarantine = QuarantineSet(
            directory: directory,
            note: QuarantineNote(
                supportCode: reference, createdAt: date, status: .moving,
                protectedPhotoFilenames: protectedPhotos.filenames.sorted(),
                externalPhotoFolderUnverified: protectedPhotos.externalPhotoFolderUnverified ? true : nil
            )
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
