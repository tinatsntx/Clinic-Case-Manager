import Foundation
import SwiftData

struct AppBackupSummary {
    let patients: Int
    let cdlCases: Int
    let labWorkLogs: Int
    let tasks: Int
    let caseRecords: Int
    let notes: Int
    let appointments: Int
    let operationalAssets: Int
    let images: Int
}

enum AppBackupError: LocalizedError {
    case unsupportedSchema(Int)
    case invalidBackupPackage
    case duplicateLegacyImageFilename(String)
    case imageUnavailable
    case imageWriteFailed
    case exportImageUnavailable
    case unsavedChanges
    case historyRestoreFailed
    case passphraseTooShort
    case passphraseRequired
    case encryptionFailed
    case encryptedBackupUnreadable

    var errorDescription: String? {
        switch self {
        case .unsupportedSchema(let version):
            return "Unsupported backup schema v\(version)."
        case .invalidBackupPackage:
            return "The backup package is invalid."
        case .duplicateLegacyImageFilename:
            return "The backup contains duplicate image filenames."
        case .imageUnavailable:
            return "A required backup photo could not be read. Your existing records and photos have been kept."
        case .imageWriteFailed:
            return "A replacement photo could not be saved. Your existing records and photos have been kept."
        case .exportImageUnavailable:
            return "A case photo could not be copied. No incomplete backup was created. Check photo storage and try again."
        case .unsavedChanges:
            return "Save or cancel pending changes before restoring a backup."
        case .passphraseTooShort:
            return "Use a clinic backup passphrase with at least 12 characters."
        case .passphraseRequired:
            return "Enter the clinic backup passphrase to restore this backup."
        case .encryptionFailed:
            return "The backup could not be encrypted."
        case .encryptedBackupUnreadable:
            return "The passphrase is incorrect or the backup is damaged. Your existing data was kept."
        case .historyRestoreFailed:
            return "Records and settings were restored, but some history could not be saved. Retry this backup to finish restoring history."
        }
    }
}

struct AppBackupRestoreOperations {
    var writeImage: (Data, String) -> Bool
    var deleteImage: (String) -> Void
    var save: (ModelContext) throws -> Void
    var restoresAuditHistory = true
    var invalidateDeviceRecordBaselines: ([WebCDLDeviceRecordType: Set<UUID>]) throws -> Void = { _ in }

    static let live = AppBackupRestoreOperations(
        writeImage: { ImageStorageService.shared.write(data: $0, filename: $1) },
        deleteImage: { ImageStorageService.shared.delete(filename: $0) },
        save: { try $0.save() },
        invalidateDeviceRecordBaselines: { restoredIDs in
            try WebCDLSyncStateStore.currentClinicStore().invalidateRestoredDeviceRecordBaselines(restoredIDs: restoredIDs)
        }
    )
}

enum AppBackupService {
    private static let legacySchemaVersion = 1
    private static let packageSchemaVersion = 6
    private static let supportedPackageVersions = 2...packageSchemaVersion
    private static let webImportSchemaVersion = 5
    private static let metadataFilename = "metadata.json"
    private static let imagesDirectoryName = "images"

    static func exportBackup(
        in context: ModelContext,
        passphrase: String,
        workFactor: BackupEncryption.WorkFactor = .production,
        auditDirectory: URL = .documentsDirectory,
        onHistoryWarning: (String) -> Void = { _ in }
    ) throws -> URL {
        guard passphrase.count >= 12 else { throw AppBackupError.passphraseTooShort }
        let encryption = try BackupEncryption.forExport(passphrase: passphrase, workFactor: workFactor)
        let cdlCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let labWorkLogs = try context.fetch(FetchDescriptor<LabWorkLog>())
        let cdlImageFilenames = cdlCases.flatMap { row in
            (row.attachments ?? []) + (row.handoffProofAttachments ?? [])
        }
        let labImageFilenames = labWorkLogs.compactMap(\.cardPhotoRelativePath)
        let imageFilenames = Set(
            cdlImageFilenames + labImageFilenames
        )
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        let filename = "ClinicCaseManager-backup-\(formatter.string(from: .now))-\(UUID().uuidString).\(BackupEncryption.fileExtension)"
        let packageURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename, isDirectory: true)
        var completed = false
        defer { if !completed { cleanupPreparedBackup(at: packageURL) } }
        try FileManager.default.createDirectory(at: packageURL, withIntermediateDirectories: true)

        let sortedImageFilenames = imageFilenames.sorted()
        for (index, filename) in sortedImageFilenames.enumerated() {
            try autoreleasepool {
                guard let data = ImageStorageService.shared.readData(filename: filename), !data.isEmpty else {
                    throw AppBackupError.exportImageUnavailable
                }
                let entry = BackupEncryption.attachmentEntry(index)
                let sealed = try encryption.seal(data, entry: entry, path: imagePath(filename))
                try sealed.write(to: packageURL.appendingPathComponent(entry), options: .atomic)
            }
        }

        let caseEvents = try? CDLCaseAuditService.backupEvents(in: auditDirectory)
        let labEvents = try? LabWorkAuditService.backupEvents(in: auditDirectory)
        let payload = try makePayload(
            in: context,
            imageFilenames: sortedImageFilenames,
            history: BackupHistory(caseEvents: caseEvents ?? [], labEvents: labEvents ?? []),
            prefetchedCDLCases: cdlCases,
            prefetchedLabWorkLogs: labWorkLogs
        )
        let data = try encodedPayloadData(for: payload, includesAuditHistory: true, compact: true)
        let entry = BackupEncryption.metadataEntry
        let sealed = try encryption.seal(data, entry: entry, path: metadataFilename)
        try sealed.write(to: packageURL.appendingPathComponent(entry), options: .atomic)
        try encryption.headerData.write(
            to: packageURL.appendingPathComponent(BackupEncryption.headerFilename), options: .atomic
        )
        completed = true
        if caseEvents == nil || labEvents == nil ||
            CDLCaseAuditService.hasQuarantinedHistory(in: auditDirectory) ||
            LabWorkAuditService.hasQuarantinedHistory(in: auditDirectory) {
            onHistoryWarning("Some audit history could not be included in the backup.")
        }
        return packageURL
    }

    static func exportWebImportMetadata(in context: ModelContext) throws -> URL {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        let directoryName = "ClinicCaseManager-web-import-\(formatter.string(from: .now))-\(UUID().uuidString)"
        let packageURL = FileManager.default.temporaryDirectory.appendingPathComponent(directoryName, isDirectory: true)

        cleanupPreparedBackup(at: packageURL)
        try FileManager.default.createDirectory(at: packageURL, withIntermediateDirectories: true)

        let cdlCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let payload = WebImportMetadataPayload(
            schemaVersion: webImportSchemaVersion,
            exportedAt: .now,
            cdlCases: cdlCases.map(WebImportMetadataPayload.CDLCaseRecord.init)
        )
        let data = try encodedPayloadData(for: payload)
        let metadataURL = packageURL.appendingPathComponent(metadataFilename, isDirectory: false)
        try data.write(to: metadataURL, options: .atomic)
        return packageURL
    }

    @discardableResult
    static func restoreBackup(
        from fileURL: URL,
        in context: ModelContext,
        passphrase: String? = nil,
        workFactor: BackupEncryption.WorkFactor = .production,
        operations: AppBackupRestoreOperations = .live,
        restoreLabSettings: Bool = true,
        auditDirectory: URL = .documentsDirectory,
        auditActor: CaseLabAuditActor? = nil
    ) throws -> AppBackupSummary {
        if isEncryptedBackup(at: fileURL) {
            guard let passphrase, !passphrase.isEmpty else { throw AppBackupError.passphraseRequired }
            return try restoreEncryptedPackage(
                from: fileURL, passphrase: passphrase, workFactor: workFactor, in: context, operations: operations,
                restoreLabSettings: restoreLabSettings, auditDirectory: auditDirectory, auditActor: auditActor
            )
        }
        let values = try fileURL.resourceValues(forKeys: [.isDirectoryKey])
        if values.isDirectory == true {
            return try restoreBackupPackage(
                from: fileURL, in: context, operations: operations,
                restoreLabSettings: restoreLabSettings, auditDirectory: auditDirectory, auditActor: auditActor
            )
        }
        return try restoreLegacyBackup(
            from: fileURL, in: context, operations: operations,
            restoreLabSettings: restoreLabSettings, auditDirectory: auditDirectory, auditActor: auditActor
        )
    }

    static func isEncryptedBackup(at url: URL) -> Bool {
        url.pathExtension.lowercased() == BackupEncryption.fileExtension ||
            FileManager.default.fileExists(atPath: url.appendingPathComponent(BackupEncryption.headerFilename).path)
    }

    static func savePreparedBackup(from preparedBackupURL: URL, to directoryURL: URL) throws -> URL {
        let accessed = directoryURL.startAccessingSecurityScopedResource()
        defer {
            if accessed {
                directoryURL.stopAccessingSecurityScopedResource()
            }
        }

        let destinationURL = uniqueBackupDestinationURL(for: preparedBackupURL, in: directoryURL)
        try FileManager.default.copyItem(at: preparedBackupURL, to: destinationURL)
        return destinationURL
    }

    static func cleanupPreparedBackup(at url: URL) {
        try? FileManager.default.removeItem(at: url)
    }

    static func metadataURL(in packageURL: URL) -> URL {
        packageURL.appendingPathComponent(metadataFilename, isDirectory: false)
    }

    private static func uniqueBackupDestinationURL(for sourceURL: URL, in directoryURL: URL) -> URL {
        let originalName = sourceURL.lastPathComponent
        let ext = sourceURL.pathExtension
        let baseName = sourceURL.deletingPathExtension().lastPathComponent
        let isDirectory = sourceURL.hasDirectoryPath

        var candidateURL = directoryURL.appendingPathComponent(originalName, isDirectory: isDirectory)
        var suffix = 2

        while FileManager.default.fileExists(atPath: candidateURL.path) {
            let candidateName: String
            if ext.isEmpty {
                candidateName = "\(baseName)-\(suffix)"
            } else {
                candidateName = "\(baseName)-\(suffix).\(ext)"
            }
            candidateURL = directoryURL.appendingPathComponent(candidateName, isDirectory: isDirectory)
            suffix += 1
        }

        return candidateURL
    }

    private static func encodedPayloadData<T: Encodable>(
        for payload: T,
        includesAuditHistory: Bool = false,
        compact: Bool = false
    ) throws -> Data {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if includesAuditHistory {
            encoder.userInfo[BackupAuditTimestamp.formatterKey] = BackupAuditTimestamp.makeFormatter()
        }
        encoder.outputFormatting = compact ? [.sortedKeys] : [.prettyPrinted, .sortedKeys]
        return try encoder.encode(payload)
    }

    private static func decodedPayload(from data: Data) throws -> BackupPayload {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        decoder.userInfo[BackupAuditTimestamp.formatterKey] = BackupAuditTimestamp.makeFormatter()
        return try decoder.decode(BackupPayload.self, from: data)
    }

    private static func makePayload(
        in context: ModelContext,
        imageFilenames: [String],
        history: BackupHistory,
        prefetchedCDLCases: [CDLCaseLog]? = nil,
        prefetchedLabWorkLogs: [LabWorkLog]? = nil
    ) throws -> BackupPayload {
        let patients = try context.fetch(FetchDescriptor<Patient>())
        let caseRecords = try context.fetch(FetchDescriptor<CaseRecord>())
        let tasks = try context.fetch(FetchDescriptor<TaskItem>())
        let notes = try context.fetch(FetchDescriptor<CaseNote>())
        let appointments = try context.fetch(FetchDescriptor<Appointment>())
        let cdlCases = try prefetchedCDLCases ?? context.fetch(FetchDescriptor<CDLCaseLog>())
        let labWorkLogs = try prefetchedLabWorkLogs ?? context.fetch(FetchDescriptor<LabWorkLog>())
        let doctorContacts = try context.fetch(FetchDescriptor<DoctorContact>())
        let doctorReportLogs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())
        let operationalAssets = try context.fetch(FetchDescriptor<OperationalAsset>())

        return BackupPayload(
            schemaVersion: packageSchemaVersion,
            exportedAt: .now,
            patients: patients.map { BackupPayload.PatientRecord($0, includeLegacyFields: false) },
            caseRecords: caseRecords.map(BackupPayload.CaseRecordRecord.init),
            tasks: tasks.map(BackupPayload.TaskRecord.init),
            notes: notes.map(BackupPayload.NoteRecord.init),
            appointments: appointments.map(BackupPayload.AppointmentRecord.init),
            cdlCases: cdlCases.map(BackupPayload.CDLCaseRecord.init),
            labWorkLogs: labWorkLogs.map(BackupPayload.LabWorkRecord.init),
            labDoctorPanColorMappings: nil,
            doctorContacts: doctorContacts.map(BackupPayload.DoctorContactRecord.init),
            doctorReportLogs: doctorReportLogs.map(BackupPayload.DoctorReportLogRecord.init),
            operationalAssets: operationalAssets.map(BackupPayload.OperationalAssetRecord.init),
            imageFilenames: imageFilenames,
            images: nil,
            settings: BackupSettings.snapshot(),
            history: history
        )
    }

    private static func restoreLegacyBackup(
        from fileURL: URL,
        in context: ModelContext,
        operations: AppBackupRestoreOperations,
        restoreLabSettings: Bool,
        auditDirectory: URL,
        auditActor: CaseLabAuditActor?
    ) throws -> AppBackupSummary {
        let data = try Data(contentsOf: fileURL)
        let payload = try decodedPayload(from: data)
        if supportedPackageVersions.contains(payload.schemaVersion), fileURL.lastPathComponent == metadataFilename {
            return try restoreBackupPackage(
                from: fileURL.deletingLastPathComponent(), in: context, operations: operations,
                restoreLabSettings: restoreLabSettings, auditDirectory: auditDirectory, auditActor: auditActor
            )
        }
        guard payload.schemaVersion == legacySchemaVersion else {
            throw AppBackupError.unsupportedSchema(payload.schemaVersion)
        }

        let legacyImages = try validatedLegacyImages(payload.images ?? [])

        return try replaceLocalData(
            with: payload, in: context, operations: operations, restoreLabSettings: restoreLabSettings,
            auditDirectory: auditDirectory, auditActor: auditActor
        ) { filename in
            legacyImages[filename]
        }
    }

    private static func validatedLegacyImages(_ images: [BackupPayload.ImageBlob]) throws -> [String: Data] {
        var lookup: [String: Data] = [:]
        for image in images {
            if lookup.updateValue(image.data, forKey: image.filename) != nil {
                throw AppBackupError.duplicateLegacyImageFilename(image.filename)
            }
        }
        return lookup
    }

    private static func imagePath(_ filename: String) -> String {
        "\(imagesDirectoryName)/\(filename)"
    }

    private static func readEncryptedEntry(_ entry: String, in packageURL: URL, maximumBytes: Int? = nil) throws -> Data {
        let url = packageURL.appendingPathComponent(entry, isDirectory: false)
        do {
            let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
            guard values.isRegularFile == true, values.isSymbolicLink != true else {
                throw AppBackupError.encryptedBackupUnreadable
            }
            if let maximumBytes, (values.fileSize ?? Int.max) > maximumBytes {
                throw AppBackupError.encryptedBackupUnreadable
            }
            return try Data(contentsOf: url)
        } catch {
            throw AppBackupError.encryptedBackupUnreadable
        }
    }

    private static func restoreEncryptedPackage(
        from packageURL: URL,
        passphrase: String,
        workFactor: BackupEncryption.WorkFactor,
        in context: ModelContext,
        operations: AppBackupRestoreOperations,
        restoreLabSettings: Bool,
        auditDirectory: URL,
        auditActor: CaseLabAuditActor?
    ) throws -> AppBackupSummary {
        let metadataEntry = BackupEncryption.metadataEntry
        let headerEntry = BackupEncryption.headerFilename
        let encryption: BackupEncryption
        let payload: BackupPayload
        let attachments: [String: (entry: String, path: String)]
        do {
            let header = try readEncryptedEntry(headerEntry, in: packageURL, maximumBytes: 1_024)
            encryption = try BackupEncryption.forRestore(headerData: header, passphrase: passphrase, workFactor: workFactor)
            let sealed = try readEncryptedEntry(metadataEntry, in: packageURL)
            payload = try decodedPayload(from: encryption.open(sealed, entry: metadataEntry, path: metadataFilename))
            guard payload.schemaVersion == packageSchemaVersion,
                  let manifest = payload.imageFilenames,
                  payload.images == nil,
                  Set(manifest).count == manifest.count,
                  Set(referencedImageFilenames(in: payload)).isSubset(of: manifest) else {
                throw AppBackupError.encryptedBackupUnreadable
            }
            attachments = Dictionary(uniqueKeysWithValues: manifest.enumerated().map {
                ($0.element, (entry: BackupEncryption.attachmentEntry($0.offset), path: imagePath($0.element)))
            })
            // Every entry this format owns must be present, and no unexpected sealed entry may
            // appear. Other files that Finder, Files providers or network shares add inside the
            // package (.DS_Store, AppleDouble "._" files, desktop.ini) are never read, so they
            // must not block a restore.
            let expected = Set(attachments.values.map { $0.entry }).union([headerEntry, metadataEntry])
            let entries = Set(try FileManager.default.contentsOfDirectory(atPath: packageURL.path))
            let unexpectedSealed = entries.subtracting(expected).filter { $0.hasSuffix(".sealed") && !$0.hasPrefix("._") }
            guard expected.isSubset(of: entries), unexpectedSealed.isEmpty else {
                throw AppBackupError.encryptedBackupUnreadable
            }
        } catch {
            throw AppBackupError.encryptedBackupUnreadable
        }

        func openAttachment(_ filename: String) throws -> Data {
            guard let attachment = attachments[filename] else { throw AppBackupError.encryptedBackupUnreadable }
            let sealed = try readEncryptedEntry(attachment.entry, in: packageURL)
            let data = try encryption.open(sealed, entry: attachment.entry, path: attachment.path)
            guard !data.isEmpty else { throw AppBackupError.encryptedBackupUnreadable }
            return data
        }

        // Authenticate every file before touching phone storage. Read and
        // authenticate again during staging to keep memory bounded and reject
        // changes from a Files provider between verification and staging.
        for filename in attachments.keys {
            try autoreleasepool {
                _ = try openAttachment(filename)
            }
        }

        return try applyPackage(
            payload, in: context, operations: operations, restoreLabSettings: restoreLabSettings,
            auditDirectory: auditDirectory, auditActor: auditActor
        ) { try openAttachment($0) }
    }

    private static func restoreBackupPackage(
        from packageURL: URL,
        in context: ModelContext,
        operations: AppBackupRestoreOperations,
        restoreLabSettings: Bool,
        auditDirectory: URL,
        auditActor: CaseLabAuditActor?
    ) throws -> AppBackupSummary {
        let metadataURL = packageURL.appendingPathComponent(metadataFilename, isDirectory: false)
        guard FileManager.default.fileExists(atPath: metadataURL.path) else {
            throw AppBackupError.invalidBackupPackage
        }

        let payload = try decodedPayload(from: Data(contentsOf: metadataURL))
        guard supportedPackageVersions.contains(payload.schemaVersion) else {
            throw AppBackupError.unsupportedSchema(payload.schemaVersion)
        }

        let imagesDirectory = packageURL.appendingPathComponent(imagesDirectoryName, isDirectory: true)
        return try applyPackage(
            payload, in: context, operations: operations, restoreLabSettings: restoreLabSettings,
            auditDirectory: auditDirectory, auditActor: auditActor
        ) { filename in
            let imageURL = imagesDirectory.appendingPathComponent(filename, isDirectory: false)
            return try? Data(contentsOf: imageURL)
        }
    }

    private static func applyPackage(
        _ payload: BackupPayload,
        in context: ModelContext,
        operations: AppBackupRestoreOperations,
        restoreLabSettings: Bool,
        auditDirectory: URL,
        auditActor: CaseLabAuditActor?,
        imageDataProvider: (String) throws -> Data?
    ) throws -> AppBackupSummary {
        let summary = try replaceLocalData(
            with: payload, in: context, operations: operations, restoreLabSettings: restoreLabSettings,
            auditDirectory: auditDirectory, auditActor: auditActor, imageDataProvider: imageDataProvider
        )

        if payload.schemaVersion >= 6 {
            payload.settings?.restore(restoreLabSettings: restoreLabSettings)
        }
        if payload.schemaVersion >= 6, operations.restoresAuditHistory {
            do {
                try CDLCaseAuditService.mergeBackupEvents(payload.history?.caseEvents ?? [], in: auditDirectory)
                try LabWorkAuditService.mergeBackupEvents(payload.history?.labEvents ?? [], in: auditDirectory)
            } catch {
                // Event IDs make it safe to retry a partial history import.
                throw AppBackupError.historyRestoreFailed
            }
        }
        return summary
    }

    private static func referencedImageFilenames(in payload: BackupPayload) -> [String] {
        payload.cdlCases.flatMap { ($0.attachments ?? []) + ($0.handoffProofAttachments ?? []) }
            + (payload.labWorkLogs ?? []).compactMap(\.cardPhotoRelativePath)
    }

    private static func replaceLocalData(
        with originalPayload: BackupPayload,
        in context: ModelContext,
        operations: AppBackupRestoreOperations,
        restoreLabSettings: Bool,
        auditDirectory: URL,
        auditActor: CaseLabAuditActor?,
        imageDataProvider: (String) throws -> Data?
    ) throws -> AppBackupSummary {
        // Rollback must never discard unrelated edits, and autosave must not
        // commit a partly replaced store while restoration is in progress.
        guard !context.hasChanges else { throw AppBackupError.unsavedChanges }
        let wasAutosaveEnabled = context.autosaveEnabled
        context.autosaveEnabled = false
        defer { context.autosaveEnabled = wasAutosaveEnabled }

        let existingCDLCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let existingLabRows = try context.fetch(FetchDescriptor<LabWorkLog>())
        let replacedCaseIDs = existingCDLCases.map(\.id)
        let replacedLabIDs = existingLabRows.map(\.id)
        let existingImages = Set(
            existingCDLCases.flatMap { ($0.attachments ?? []) + ($0.handoffProofAttachments ?? []) }
            + existingLabRows.compactMap(\.cardPhotoRelativePath)
        )
        // Validate both declared images and every record reference; older or
        // incomplete exports can contain references absent from the manifest.
        let imageFilenames = (originalPayload.imageFilenames ?? [])
            + (originalPayload.images ?? []).map(\.filename)
            + referencedImageFilenames(in: originalPayload)

        return try BackupRestoreImageStager.withStagedImages(
            filenames: imageFilenames,
            makeFilename: { _ in "restore-\(UUID().uuidString).jpg" },
            read: { filename in
                guard let data = try imageDataProvider(filename), !data.isEmpty else {
                    throw AppBackupError.imageUnavailable
                }
                return data
            },
            write: { data, filename in
                guard operations.writeImage(data, filename) else {
                    throw AppBackupError.imageWriteFailed
                }
            },
            delete: operations.deleteImage
        ) { mapping in
            var payload = originalPayload
            for index in payload.cdlCases.indices {
                payload.cdlCases[index].attachments = payload.cdlCases[index].attachments?.map { mapping[$0]! }
                payload.cdlCases[index].handoffProofAttachments = payload.cdlCases[index].handoffProofAttachments?.map { mapping[$0]! }
                payload.cdlCases[index].photoRecords = CDLCasePhotoRecordService.remappedStoredValues(
                    payload.cdlCases[index].photoRecords,
                    mapping: mapping
                )
            }
            if var labRows = payload.labWorkLogs {
                for index in labRows.indices {
                    labRows[index].cardPhotoRelativePath = labRows[index].cardPhotoRelativePath.map { mapping[$0]! }
                }
                payload.labWorkLogs = labRows
            }
            let restoredIDs: [WebCDLDeviceRecordType: Set<UUID>] = [
                .patient: Set(payload.patients.map(\.id)),
                .taskItem: Set(payload.tasks.map(\.id)),
                .doctorContact: Set((payload.doctorContacts ?? []).map(\.id)),
                .operationalAsset: Set((payload.operationalAssets ?? []).map(\.id))
            ]
            do {
                try replaceRecords(with: payload, restoredIDs: restoredIDs, in: context)
                // Persist the hold first. If the database write fails or is interrupted,
                // an extra reconciliation is safe, while retaining an old base is not.
                try operations.invalidateDeviceRecordBaselines(restoredIDs)
                try operations.save(context)
            } catch {
                context.rollback()
                throw error
            }

            if operations.restoresAuditHistory, let auditActor, auditActor.id != nil {
                let restoredCaseIDs = Set(payload.cdlCases.map(\.id))
                let restoredLabIDs = Set((payload.labWorkLogs ?? []).map(\.id))
                CDLCaseAuditService.log(
                    caseIDs: restoredCaseIDs.union(replacedCaseIDs), action: "backup-restored",
                    details: "Replaced local case data from backup", actor: auditActor, in: auditDirectory
                )
                LabWorkAuditService.log(
                    workIDs: restoredLabIDs.union(replacedLabIDs), action: "backup-restored",
                    details: "Replaced local lab data from backup", actor: auditActor, in: auditDirectory
                )
            }

            // Only a successful durable save makes the originals obsolete.
            // An interruption before cleanup can leave unused files, not broken
            // references in the saved database.
            if payload.schemaVersion < 6, restoreLabSettings,
               let mappings = payload.labDoctorPanColorMappings, !mappings.isEmpty {
                let settings = LabSettingsService.shared
                settings.doctorPanColorMappings = LabSettingsService.sanitizedDoctorPanColorMappings(settings.doctorPanColorMappings + mappings)
                settings.saveSettings()
            }
            existingImages.forEach(operations.deleteImage)
            _ = PatientCaseLinker.backfillPatientsFromCases(in: context)
            return AppBackupSummary(
                patients: payload.patients.count,
                cdlCases: payload.cdlCases.count,
                labWorkLogs: payload.labWorkLogs?.count ?? 0,
                tasks: payload.tasks.count,
                caseRecords: payload.caseRecords.count,
                notes: payload.notes.count,
                appointments: payload.appointments.count,
                operationalAssets: payload.operationalAssets?.count ?? 0,
                images: mapping.count
            )
        }
    }

    private static func replaceRecords(
        with payload: BackupPayload, restoredIDs: [WebCDLDeviceRecordType: Set<UUID>], in context: ModelContext
    ) throws {
        for deletion in try context.fetch(FetchDescriptor<DeviceRecordLocalDeletion>()) {
            if let id = deletion.stableID, let rawType = deletion.recordType,
               let type = WebCDLDeviceRecordType(rawValue: rawType), restoredIDs[type]?.contains(id) == true {
                context.delete(deletion)
            }
        }

        let existingPatients = try context.fetch(FetchDescriptor<Patient>())
        for row in existingPatients { context.delete(row) }

        let existingCaseRecords = try context.fetch(FetchDescriptor<CaseRecord>())
        for row in existingCaseRecords { context.delete(row) }

        let existingTasks = try context.fetch(FetchDescriptor<TaskItem>())
        for row in existingTasks { context.delete(row) }

        let existingNotes = try context.fetch(FetchDescriptor<CaseNote>())
        for row in existingNotes { context.delete(row) }

        let existingAppointments = try context.fetch(FetchDescriptor<Appointment>())
        for row in existingAppointments { context.delete(row) }

        let existingCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        for row in existingCases { context.delete(row) }

        for row in try context.fetch(FetchDescriptor<LabWorkLog>()) { context.delete(row) }

        let existingDoctorContacts = try context.fetch(FetchDescriptor<DoctorContact>())
        for row in existingDoctorContacts { context.delete(row) }

        let existingDoctorReportLogs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())
        for row in existingDoctorReportLogs { context.delete(row) }

        let existingOperationalAssets = try context.fetch(FetchDescriptor<OperationalAsset>())
        for row in existingOperationalAssets { context.delete(row) }

        for record in payload.patients {
            context.insert(record.model())
        }
        for record in payload.caseRecords {
            context.insert(record.model())
        }
        for record in payload.tasks {
            context.insert(record.model())
        }
        for record in payload.notes {
            context.insert(record.model())
        }
        for record in payload.appointments {
            context.insert(record.model())
        }
        for record in payload.cdlCases {
            context.insert(record.model())
        }
        for record in payload.labWorkLogs ?? [] {
            context.insert(record.model())
        }
        for record in payload.doctorContacts ?? [] {
            context.insert(record.model())
        }
        for record in payload.doctorReportLogs ?? [] {
            context.insert(record.model())
        }
        for record in payload.operationalAssets ?? [] {
            context.insert(record.model())
        }

    }

}

private struct WebImportMetadataPayload: Codable {
    struct CDLCaseRecord: Codable {
        var id: UUID
        var date: Date
        var direction: String
        var status: String
        var provider: String
        var patientId: String
        var caseType: String
        var priority: String
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var labName: String?
        var docCaseId: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var requestedReturnDate: Date?
        var cdlLastStatusRequestSentAt: Date?
        var cdlFollowUpResponseSummary: String?
        var cdlPromisedReturnDate: Date?
        var cdlFollowUpAfterDate: Date?
        var cdlFollowUpRecordedAt: Date?
        var cdlPartialReturnRecords: [String]?
        var needsReview: Bool
        var createdAt: Date
        var updatedAt: Date

        init(_ model: CDLCaseLog) {
            id = model.id
            date = model.date
            direction = model.direction
            status = model.status
            provider = model.provider
            patientId = model.patientId
            caseType = model.caseType
            priority = model.priority
            sentToCdlAt = model.sentToCdlAt
            receivedFromCdlAt = model.receivedFromCdlAt
            completedAt = model.completedAt
            labName = model.labName
            docCaseId = model.docCaseId
            product = model.product
            tooth = model.tooth
            shade = model.shade
            requestedReturnDate = model.requestedReturnDate
            cdlLastStatusRequestSentAt = model.cdlLastStatusRequestSentAt
            cdlFollowUpResponseSummary = model.cdlFollowUpResponseSummary
            cdlPromisedReturnDate = model.cdlPromisedReturnDate
            cdlFollowUpAfterDate = model.cdlFollowUpAfterDate
            cdlFollowUpRecordedAt = model.cdlFollowUpRecordedAt
            cdlPartialReturnRecords = model.cdlPartialReturnRecords
            needsReview = model.needsReview
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }
    }

    var schemaVersion: Int
    var exportedAt: Date
    var cdlCases: [CDLCaseRecord]
}

// Select operational preferences explicitly. The export never reads Keychain items,
// OIDC sessions, token-store values, or Web Sync connection settings.
private struct BackupSettings: Codable {
    var inactiveDoctors: [InactiveDoctorEntry]?
    var panColors: [LabDoctorPanColorMapping]?
    var turnaroundRules: CDLTurnaroundPolicyService.BackupSettings?
    var labSettings: LabSettingsService.BackupSettings?
    private var reportSettings: ReportSettings?

    private struct ReportSettings: Codable {
        var dailyLabRecipientEmail: String?
        var executiveExtraRecipients: String?
        var doctorFromAddress: String?
        var doctorIncludeCasePhotos: Bool?
    }

    static func snapshot() -> BackupSettings {
        let lab = LabSettingsService.shared
        let doctor = DoctorReportDeliverySettingsService.shared
        let activity = DoctorActivityStore.shared
        return BackupSettings(
            inactiveDoctors: activity.hasLoadFailure ? nil : activity.entries,
            panColors: lab.doctorPanColorMappings,
            turnaroundRules: CDLTurnaroundPolicyService.shared.backupSettings,
            labSettings: lab.backupSettings,
            reportSettings: ReportSettings(
                dailyLabRecipientEmail: DailyLabReportDeliveryService.shared.recipientEmail,
                executiveExtraRecipients: ExecutiveReportDeliverySettingsService.shared.extraRecipientsText,
                doctorFromAddress: doctor.fromAddress,
                doctorIncludeCasePhotos: doctor.includeCasePhotos
            )
        )
    }

    func restore(restoreLabSettings: Bool) {
        if let inactiveDoctors { DoctorActivityStore.shared.replace(inactiveDoctors) }
        if restoreLabSettings {
            LabSettingsService.shared.restoreBackupSettings(labSettings, panColors: panColors)
        }
        if let turnaroundRules {
            CDLTurnaroundPolicyService.shared.restoreBackupSettings(turnaroundRules)
        }
        if let address = reportSettings?.dailyLabRecipientEmail {
            let settings = DailyLabReportDeliveryService.shared
            settings.recipientEmail = address
            settings.saveSettings()
        }
        if let recipients = reportSettings?.executiveExtraRecipients {
            let settings = ExecutiveReportDeliverySettingsService.shared
            settings.extraRecipientsText = recipients
            settings.saveSettings()
        }
        let doctor = DoctorReportDeliverySettingsService.shared
        if let address = reportSettings?.doctorFromAddress {
            doctor.fromAddress = address
            doctor.saveSettings()
        }
        if let enabled = reportSettings?.doctorIncludeCasePhotos {
            doctor.setIncludeCasePhotos(enabled)
        }
    }
}

private struct BackupHistory: Codable {
    var caseEvents: [CDLCaseAuditEvent]?
    var labEvents: [LabWorkAuditEvent]?
}

private struct BackupPayload: Codable {
    struct PatientRecord: Codable {
        var id: UUID
        var firstName: String
        var lastName: String
        var clinicDisplayKey: String?
        var last4: String
        var dateOfBirth: Date
        var phone: String?
        var email: String?
        var insurance: String?
        var risk: String
        var createdAt: Date
        var updatedAt: Date

        init(_ model: Patient, includeLegacyFields: Bool = true) {
            id = model.id
            firstName = model.firstName
            lastName = model.lastName
            clinicDisplayKey = model.clinicDisplayKey
            last4 = model.last4
            dateOfBirth = includeLegacyFields ? model.dateOfBirth : Date(timeIntervalSince1970: 0)
            phone = includeLegacyFields ? model.phone : nil
            email = includeLegacyFields ? model.email : nil
            insurance = includeLegacyFields ? model.insurance : nil
            risk = model.risk
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> Patient {
            let asciiLast4 = last4.unicodeScalars.map { scalar -> String in
                if scalar.properties.numericType == .decimal,
                   let digit = Character(String(scalar)).wholeNumberValue {
                    return String(digit)
                }
                return String(scalar)
            }.joined()
            // Legacy backups still decode these fields. Restored patients use the scrubbed defaults.
            let restored = Patient(
                id: id,
                firstName: firstName,
                lastName: lastName,
                last4: Patient.isValidLast4(asciiLast4) ? asciiLast4 : last4,
                risk: RiskLevel(rawValue: risk) ?? .low,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.clinicDisplayKey = clinicDisplayKey
            restored.risk = risk
            return restored
        }
    }

    struct CaseRecordRecord: Codable {
        var id: UUID
        var patientID: UUID
        var title: String
        var status: String
        var openedAt: Date
        var closedAt: Date?

        init(_ model: CaseRecord) {
            id = model.id
            patientID = model.patientID
            title = model.title
            status = model.status
            openedAt = model.openedAt
            closedAt = model.closedAt
        }

        func model() -> CaseRecord {
            let restored = CaseRecord(
                id: id,
                patientID: patientID,
                title: title,
                status: CaseStatus(rawValue: status) ?? .intake,
                openedAt: openedAt,
                closedAt: closedAt
            )
            restored.status = status
            return restored
        }
    }

    struct TaskRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var title: String
        var dueDate: Date?
        var status: String
        var createdAt: Date
        var updatedAt: Date

        init(_ model: TaskItem) {
            id = model.id
            patientID = model.patientID
            title = model.title
            dueDate = model.dueDate
            status = model.status
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> TaskItem {
            let restored = TaskItem(
                id: id,
                patientID: patientID,
                title: title,
                dueDate: dueDate,
                status: TaskStatus(rawValue: status) ?? .pending,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.status = status
            return restored
        }
    }

    struct NoteRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var text: String
        var createdAt: Date

        init(_ model: CaseNote) {
            id = model.id
            patientID = model.patientID
            text = model.text
            createdAt = model.createdAt
        }

        func model() -> CaseNote {
            CaseNote(id: id, patientID: patientID, text: text, createdAt: createdAt)
        }
    }

    struct AppointmentRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var startsAt: Date
        var location: String?
        var purpose: String?

        init(_ model: Appointment) {
            id = model.id
            patientID = model.patientID
            startsAt = model.startsAt
            location = model.location
            purpose = model.purpose
        }

        func model() -> Appointment {
            Appointment(id: id, patientID: patientID, startsAt: startsAt, location: location, purpose: purpose)
        }
    }

    struct CDLCaseRecord: Codable {
        var id: UUID
        var date: Date
        var direction: String
        var status: String
        var provider: String
        var patientId: String
        var caseType: String
        var priority: String
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var notes: String?
        var caseKey: String
        var label: String?
        var digitalCase: Bool?
        var deliveryMode: String?
        var labName: String?
        var docCaseId: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var shipDate: Date?
        var estimatedArrivalAtCdl: Date?
        var requestedReturnDate: Date?
        var nextWalkoverDate: Date?
        var cdlLastStatusRequestSentAt: Date?
        var cdlFollowUpResponseSummary: String?
        var cdlPromisedReturnDate: Date?
        var cdlFollowUpAfterDate: Date?
        var cdlFollowUpRecordedAt: Date?
        var cdlPartialReturnRecords: [String]?
        var rxInstructionsRaw: String?
        var chartingNotesRaw: String?
        var needsReview: Bool
        var attachments: [String]?
        var handoffBatchCode: String?
        var handoffDeliveredAt: Date?
        var handoffDeliveredTo: String?
        var handoffBoxCount: Int?
        var handoffNote: String?
        var handoffProofAttachments: [String]?
        var photoRecords: [String]?
        var notesFormat: Int?
        var notesText: String?
        var doctorNumber: String?
        var createdAt: Date
        var updatedAt: Date

        init(_ model: CDLCaseLog) {
            id = model.id
            date = model.date
            direction = model.direction
            status = model.status
            provider = model.provider
            patientId = model.patientId
            caseType = model.caseType
            priority = model.priority
            sentToCdlAt = model.sentToCdlAt
            receivedFromCdlAt = model.receivedFromCdlAt
            completedAt = model.completedAt
            notes = CDLDocumentIdentifierService.legacyNotes(model.notes, doctorNumber: model.doctorNumber)
            caseKey = model.caseKey
            label = model.label
            digitalCase = model.digitalCase
            deliveryMode = model.deliveryMode
            labName = model.labName
            docCaseId = model.docCaseId
            product = model.product
            tooth = model.tooth
            shade = model.shade
            shipDate = model.shipDate
            estimatedArrivalAtCdl = model.estimatedArrivalAtCdl
            requestedReturnDate = model.requestedReturnDate
            nextWalkoverDate = model.nextWalkoverDate
            cdlLastStatusRequestSentAt = model.cdlLastStatusRequestSentAt
            cdlFollowUpResponseSummary = model.cdlFollowUpResponseSummary
            cdlPromisedReturnDate = model.cdlPromisedReturnDate
            cdlFollowUpAfterDate = model.cdlFollowUpAfterDate
            cdlFollowUpRecordedAt = model.cdlFollowUpRecordedAt
            cdlPartialReturnRecords = model.cdlPartialReturnRecords
            rxInstructionsRaw = model.rxInstructionsRaw
            chartingNotesRaw = model.chartingNotesRaw
            needsReview = model.needsReview
            attachments = model.attachments
            handoffBatchCode = model.handoffBatchCode
            handoffDeliveredAt = model.handoffDeliveredAt
            handoffDeliveredTo = model.handoffDeliveredTo
            handoffBoxCount = model.handoffBoxCount
            handoffNote = model.handoffNote
            handoffProofAttachments = model.handoffProofAttachments
            photoRecords = model.photoRecords
            notesFormat = 2
            notesText = model.notes
            doctorNumber = model.doctorNumber
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> CDLCaseLog {
            let restoredNotes: String?
            let restoredDoctorNumber: String?
            if (notesFormat ?? 1) >= 2 {
                restoredNotes = notesText
                restoredDoctorNumber = doctorNumber
            } else {
                let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(from: notes)
                restoredNotes = legacy.notes
                restoredDoctorNumber = legacy.doctorNumber
            }
            let restored = CDLCaseLog(
                id: id,
                date: date,
                direction: direction,
                status: status,
                provider: provider,
                patientId: patientId,
                caseType: caseType,
                priority: priority,
                sentToCdlAt: sentToCdlAt,
                receivedFromCdlAt: receivedFromCdlAt,
                completedAt: completedAt,
                notes: restoredNotes,
                label: label,
                digitalCase: digitalCase,
                deliveryMode: deliveryMode,
                labName: labName,
                docCaseId: docCaseId,
                product: product,
                tooth: tooth,
                shade: shade,
                shipDate: shipDate,
                estimatedArrivalAtCdl: estimatedArrivalAtCdl,
                requestedReturnDate: requestedReturnDate,
                nextWalkoverDate: nextWalkoverDate,
                cdlLastStatusRequestSentAt: cdlLastStatusRequestSentAt,
                cdlFollowUpResponseSummary: cdlFollowUpResponseSummary,
                cdlPromisedReturnDate: cdlPromisedReturnDate,
                cdlFollowUpAfterDate: cdlFollowUpAfterDate,
                cdlFollowUpRecordedAt: cdlFollowUpRecordedAt,
                cdlPartialReturnRecords: cdlPartialReturnRecords,
                rxInstructionsRaw: rxInstructionsRaw,
                chartingNotesRaw: chartingNotesRaw,
                needsReview: needsReview,
                attachments: attachments,
                handoffBatchCode: handoffBatchCode,
                handoffDeliveredAt: handoffDeliveredAt,
                handoffDeliveredTo: handoffDeliveredTo,
                handoffBoxCount: handoffBoxCount,
                handoffNote: handoffNote,
                handoffProofAttachments: handoffProofAttachments,
                photoRecords: photoRecords,
                doctorNumber: restoredDoctorNumber,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.caseKey = caseKey
            return restored
        }
    }

    struct LabWorkRecord: Codable {
        var id: UUID
        var createdAt: Date
        var updatedAt: Date
        var receivedAt: Date
        var startedAt: Date?
        var pausedAt: Date?
        var pausedDurationSeconds: Double?
        var pauseIntervalRecords: [String]?
        var batchWorkCount: Int?
        var taskStepTimingRecords: [String]?
        var activeTaskStepKey: String?
        var activeTaskStepStartedAt: Date?
        var autoResumeAt: Date?
        var completedAt: Date?
        var dueAt: Date?
        var doctorName: String
        var panColorName: String?
        var doctorNotifiedAt: Date?
        var doctorNotifiedRecipients: String?
        var doctorNotifiedCompletionAt: Date?
        var patientDisplayKey: String
        var patientRecordID: UUID?
        var taskTypeKeys: [String]
        var primaryTaskTypeKey: String?
        var workUnitCount: Int?
        var statusKey: String
        var instructionNote: String?
        var linkedCDLCaseNumber: String?
        var createdByTech: String?
        var completedByTech: String?
        var sourceKey: String
        var cardPhotoRelativePath: String?
        var isArchived: Bool

        init(_ model: LabWorkLog) {
            id = model.id
            createdAt = model.createdAt
            updatedAt = model.updatedAt
            receivedAt = model.receivedAt
            startedAt = model.startedAt
            pausedAt = model.pausedAt
            pausedDurationSeconds = model.pausedDurationSeconds
            pauseIntervalRecords = model.pauseIntervalRecords
            batchWorkCount = model.batchWorkCount
            taskStepTimingRecords = model.taskStepTimingRecords
            activeTaskStepKey = model.activeTaskStepKey
            activeTaskStepStartedAt = model.activeTaskStepStartedAt
            autoResumeAt = model.autoResumeAt
            completedAt = model.completedAt
            dueAt = model.dueAt
            doctorName = model.doctorName
            panColorName = model.panColorName
            doctorNotifiedAt = model.doctorNotifiedAt
            doctorNotifiedRecipients = model.doctorNotifiedRecipients
            doctorNotifiedCompletionAt = model.doctorNotifiedCompletionAt
            patientDisplayKey = model.patientDisplayKey
            patientRecordID = model.patientRecordID
            taskTypeKeys = model.taskTypeKeys
            primaryTaskTypeKey = model.primaryTaskTypeKey
            workUnitCount = model.workUnitCount
            statusKey = model.statusKey
            instructionNote = model.instructionNote
            linkedCDLCaseNumber = model.linkedCDLCaseNumber
            createdByTech = model.createdByTech
            completedByTech = model.completedByTech
            sourceKey = model.sourceKey
            cardPhotoRelativePath = model.cardPhotoRelativePath
            isArchived = model.isArchived
        }

        func model() -> LabWorkLog {
            LabWorkLog(
                id: id,
                createdAt: createdAt,
                updatedAt: updatedAt,
                receivedAt: receivedAt,
                startedAt: startedAt,
                pausedAt: pausedAt,
                pausedDurationSeconds: pausedDurationSeconds,
                pauseIntervalRecords: pauseIntervalRecords,
                autoResumeAt: autoResumeAt,
                completedAt: completedAt,
                dueAt: dueAt,
                doctorName: doctorName,
                patientDisplayKey: patientDisplayKey,
                patientRecordID: patientRecordID,
                taskTypeKeys: taskTypeKeys,
                primaryTaskTypeKey: primaryTaskTypeKey,
                workUnitCount: workUnitCount,
                batchWorkCount: batchWorkCount,
                taskStepTimingRecords: taskStepTimingRecords,
                activeTaskStepKey: activeTaskStepKey,
                activeTaskStepStartedAt: activeTaskStepStartedAt,
                statusKey: statusKey,
                instructionNote: instructionNote,
                linkedCDLCaseNumber: linkedCDLCaseNumber,
                createdByTech: createdByTech,
                completedByTech: completedByTech,
                sourceKey: sourceKey,
                cardPhotoRelativePath: cardPhotoRelativePath,
                isArchived: isArchived,
                panColorName: panColorName,
                doctorNotifiedAt: doctorNotifiedAt,
                doctorNotifiedRecipients: doctorNotifiedRecipients,
                doctorNotifiedCompletionAt: doctorNotifiedCompletionAt
            )
        }
    }

    struct DoctorContactRecord: Codable {
        var id: UUID
        var name: String
        var emailTo: String
        var emailCC: String?
        var practice: String?
        var phone: String?
        var sendDailyReport: Bool
        var preferredTimezone: String?
        var createdAt: Date
        var updatedAt: Date

        init(_ model: DoctorContact) {
            id = model.id
            name = model.name
            emailTo = model.emailTo
            emailCC = model.emailCC
            practice = model.practice
            phone = model.phone
            sendDailyReport = model.sendDailyReport
            preferredTimezone = model.preferredTimezone
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> DoctorContact {
            let contact = DoctorContact(
                id: id,
                name: name,
                emailTo: emailTo,
                emailCC: emailCC,
                phone: phone,
                sendDailyReport: sendDailyReport,
                preferredTimezone: preferredTimezone,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            contact.practice = practice
            return contact
        }
    }

    struct DoctorReportLogRecord: Codable {
        var id: UUID
        var doctorID: UUID
        var doctorName: String
        var reportDate: Date
        var sentAt: Date
        var sentTo: String
        var status: String
        var errorMessage: String?

        init(_ model: DoctorDailyReportLog) {
            id = model.id
            doctorID = model.doctorID
            doctorName = model.doctorName
            reportDate = model.reportDate
            sentAt = model.sentAt
            sentTo = model.sentTo
            status = model.status
            errorMessage = model.errorMessage
        }

        func model() -> DoctorDailyReportLog {
            DoctorDailyReportLog(
                id: id,
                doctorID: doctorID,
                doctorName: doctorName,
                reportDate: reportDate,
                sentAt: sentAt,
                sentTo: sentTo,
                status: status,
                errorMessage: errorMessage
            )
        }
    }

    struct OperationalAssetRecord: Codable {
        var id: UUID
        var createdAt: Date
        var updatedAt: Date
        var templateKey: String?
        var name: String
        var categoryKey: String
        var statusKey: String
        var manufacturer: String?
        var modelName: String?
        var serialNumber: String?
        var assetTag: String?
        var location: String?
        var systemURL: String?
        var vendorName: String?
        var serviceContact: String?
        var internalOwner: String?
        var billingOwner: String?
        var backupOwner: String?
        var installedAt: Date?
        var calibrationDueAt: Date?
        var preventiveMaintenanceDueAt: Date?
        var serviceFollowUpAt: Date?
        var warrantyExpiresAt: Date?
        var licenseRenewsAt: Date?
        var recordReviewDueAt: Date?
        var serviceTicketReference: String?
        var repeatedIssueSummary: String?
        var repeatedIssueCount: Int
        var notes: String?

        init(_ model: OperationalAsset) {
            id = model.id
            createdAt = model.createdAt
            updatedAt = model.updatedAt
            templateKey = model.templateKey
            name = model.name
            categoryKey = model.categoryKey
            statusKey = model.statusKey
            manufacturer = model.manufacturer
            modelName = model.modelName
            serialNumber = model.serialNumber
            assetTag = model.assetTag
            location = model.location
            systemURL = model.systemURL
            vendorName = model.vendorName
            serviceContact = model.serviceContact
            internalOwner = model.internalOwner
            billingOwner = model.billingOwner
            backupOwner = model.backupOwner
            installedAt = model.installedAt
            calibrationDueAt = model.calibrationDueAt
            preventiveMaintenanceDueAt = model.preventiveMaintenanceDueAt
            serviceFollowUpAt = model.serviceFollowUpAt
            warrantyExpiresAt = model.warrantyExpiresAt
            licenseRenewsAt = model.licenseRenewsAt
            recordReviewDueAt = model.recordReviewDueAt
            serviceTicketReference = model.serviceTicketReference
            repeatedIssueSummary = model.repeatedIssueSummary
            repeatedIssueCount = model.repeatedIssueCount
            notes = model.notes
        }

        func model() -> OperationalAsset {
            let restored = OperationalAsset(
                id: id,
                createdAt: createdAt,
                updatedAt: updatedAt,
                templateKey: templateKey,
                name: name,
                category: OperationalAssetCategory(rawValue: categoryKey) ?? .other,
                status: OperationalAssetStatus(rawValue: statusKey) ?? .active,
                manufacturer: manufacturer,
                modelName: modelName,
                serialNumber: serialNumber,
                assetTag: assetTag,
                location: location,
                systemURL: systemURL,
                vendorName: vendorName,
                serviceContact: serviceContact,
                internalOwner: internalOwner,
                billingOwner: billingOwner,
                backupOwner: backupOwner,
                installedAt: installedAt,
                calibrationDueAt: calibrationDueAt,
                preventiveMaintenanceDueAt: preventiveMaintenanceDueAt,
                serviceFollowUpAt: serviceFollowUpAt,
                warrantyExpiresAt: warrantyExpiresAt,
                licenseRenewsAt: licenseRenewsAt,
                recordReviewDueAt: recordReviewDueAt,
                serviceTicketReference: serviceTicketReference,
                repeatedIssueSummary: repeatedIssueSummary,
                repeatedIssueCount: repeatedIssueCount,
                notes: notes
            )
            restored.categoryKey = categoryKey
            restored.statusKey = statusKey
            return restored
        }
    }

    struct ImageBlob: Codable {
        var filename: String
        var data: Data
    }

    var schemaVersion: Int
    var exportedAt: Date
    var patients: [PatientRecord]
    var caseRecords: [CaseRecordRecord]
    var tasks: [TaskRecord]
    var notes: [NoteRecord]
    var appointments: [AppointmentRecord]
    var cdlCases: [CDLCaseRecord]
    var labWorkLogs: [LabWorkRecord]?
    var labDoctorPanColorMappings: [LabDoctorPanColorMapping]?
    var doctorContacts: [DoctorContactRecord]?
    var doctorReportLogs: [DoctorReportLogRecord]?
    var operationalAssets: [OperationalAssetRecord]?
    var imageFilenames: [String]?
    var images: [ImageBlob]?
    var settings: BackupSettings?
    var history: BackupHistory?
}

/// In-memory comparison only. Never persisted or sent to the clinic.
struct DeviceRecordRemovalRevision: Equatable {
    let modelID: PersistentIdentifier
    let values: Data
    let hasLinkedCaseRecords: Bool

    fileprivate init<Value: Encodable>(
        _ modelID: PersistentIdentifier, values: Value, hasLinkedCaseRecords: Bool = false
    ) throws {
        self.modelID = modelID
        self.hasLinkedCaseRecords = hasLinkedCaseRecords
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        self.values = try encoder.encode(values)
    }
}

extension Patient {
    private struct RemovalValues: Encodable {
        let patient: BackupPayload.PatientRecord
        let tasks: [BackupPayload.TaskRecord]
        let notes: [BackupPayload.NoteRecord]
        let appointments: [BackupPayload.AppointmentRecord]
        let labIDs: [UUID]
        let cases: [BackupPayload.CaseRecordRecord]
    }

    func removalRevision(in context: ModelContext) throws -> DeviceRecordRemovalRevision {
        let tasks = try context.fetch(FetchDescriptor<TaskItem>()).sorted { $0.id.uuidString < $1.id.uuidString }
        let notes = try context.fetch(FetchDescriptor<CaseNote>()).sorted { $0.id.uuidString < $1.id.uuidString }
        let appointments = try context.fetch(FetchDescriptor<Appointment>()).sorted { $0.id.uuidString < $1.id.uuidString }
        let lab = try context.fetch(FetchDescriptor<LabWorkLog>())
        let patientID = id
        let cases = try context.fetch(FetchDescriptor<CaseRecord>(predicate: #Predicate { $0.patientID == patientID }))
            .sorted { $0.id.uuidString < $1.id.uuidString }
        return try DeviceRecordRemovalRevision(persistentModelID, values: RemovalValues(
            patient: .init(self),
            tasks: tasks.filter { $0.patientID == id }.map(BackupPayload.TaskRecord.init),
            notes: notes.filter { $0.patientID == id }.map(BackupPayload.NoteRecord.init),
            appointments: appointments.filter { $0.patientID == id }.map(BackupPayload.AppointmentRecord.init),
            labIDs: lab.filter { $0.patientRecordID == id }.map(\.id).sorted { $0.uuidString < $1.uuidString },
            cases: cases.map(BackupPayload.CaseRecordRecord.init)
        ), hasLinkedCaseRecords: !cases.isEmpty)
    }
}

extension TaskItem {
    func removalRevision() throws -> DeviceRecordRemovalRevision {
        try DeviceRecordRemovalRevision(persistentModelID, values: BackupPayload.TaskRecord(self))
    }
}

extension OperationalAsset {
    func removalRevision() throws -> DeviceRecordRemovalRevision {
        try DeviceRecordRemovalRevision(persistentModelID, values: BackupPayload.OperationalAssetRecord(self))
    }
}
