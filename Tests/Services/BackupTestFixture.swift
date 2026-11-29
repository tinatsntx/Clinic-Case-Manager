import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

enum BackupTestFixture {
    static let passphrase = "Fictional backup phrase 31"
    static let workFactor: BackupEncryption.WorkFactor = {
        #if DEBUG
        return .testing
        #else
        return .production
        #endif
    }()

    static func export(
        in context: ModelContext,
        auditDirectory: URL = .documentsDirectory,
        onHistoryWarning: (String) -> Void = { _ in }
    ) throws -> URL {
        try AppBackupService.exportBackup(
            in: context, passphrase: passphrase, workFactor: workFactor,
            auditDirectory: auditDirectory, onHistoryWarning: onHistoryWarning
        )
    }

    @discardableResult
    static func restore(
        from url: URL,
        in context: ModelContext,
        passphrase: String = BackupTestFixture.passphrase,
        operations: AppBackupRestoreOperations = .live,
        restoreLabSettings: Bool = true,
        auditDirectory: URL = .documentsDirectory,
        auditActor: CaseLabAuditActor? = nil
    ) throws -> AppBackupSummary {
        try AppBackupService.restoreBackup(
            from: url, in: context, passphrase: passphrase, workFactor: workFactor, operations: operations,
            restoreLabSettings: restoreLabSettings, auditDirectory: auditDirectory, auditActor: auditActor
        )
    }

    static func metadata(in package: URL) throws -> Data {
        let header = try Data(contentsOf: package.appendingPathComponent(BackupEncryption.headerFilename))
        let encryption = try BackupEncryption.forRestore(headerData: header, passphrase: passphrase, workFactor: workFactor)
        let entry = BackupEncryption.metadataEntry
        return try encryption.open(Data(contentsOf: package.appendingPathComponent(entry)), entry: entry, path: "metadata.json")
    }

    static func plaintextV6(metadata: [String: Any], images: [String: Data] = [:]) throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("Fictional-\(UUID().uuidString).ccmbackup", isDirectory: true)
        do {
            let imageDirectory = directory.appendingPathComponent("images", isDirectory: true)
            try FileManager.default.createDirectory(at: imageDirectory, withIntermediateDirectories: true)
            var payload = metadata
            payload["schemaVersion"] = 6
            try JSONSerialization.data(withJSONObject: payload).write(to: AppBackupService.metadataURL(in: directory))
            for (name, data) in images { try data.write(to: imageDirectory.appendingPathComponent(name)) }
            return directory
        } catch {
            AppBackupService.cleanupPreparedBackup(at: directory)
            throw error
        }
    }
}
