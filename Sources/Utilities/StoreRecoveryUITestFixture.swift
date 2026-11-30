#if DEBUG && targetEnvironment(simulator)
import Foundation
import SwiftData

/// Uses an isolated store directory and bypasses only system Files selection.
@MainActor
struct StoreRecoveryUITestFixture {
    let recovery: StoreRecoveryService
    let backup: URL?

    private struct SimulatedOpenFailure: Error {}

    init() throws {
        let directory = URL.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let store = directory.appendingPathComponent("default.store")
        try Data(repeating: 0x5a, count: 4096).write(to: store)
        let suiteName = "ClinicCaseManager.StoreRecoveryUITests.\(UUID().uuidString)"
        guard let defaults = UserDefaults(suiteName: suiteName) else { throw SimulatedOpenFailure() }

        let waitsForBackup = AppUITestConfiguration.usesStoreRecoveryBackup
        let unavailablePhotoFolder = ProcessInfo.processInfo.arguments.contains("--store-recovery-ui-test-unavailable-files")
        let originalStoreStaysDamaged = waitsForBackup || unavailablePhotoFolder
        var firstOpen = true
        recovery = StoreRecoveryService(
            storeURL: store,
            syncStateStore: WebCDLSyncStateStore(defaults: defaults, key: suiteName),
            managedPhotoInventory: { ManagedPhotoInventory(externalPhotoFolderUnverified: unavailablePhotoFolder) },
            isProtectedDataAvailable: { true },
            availableCapacity: { _ in 64 * 1024 * 1024 },
            openContainer: { _, _ in
                if firstOpen || (originalStoreStaysDamaged && FileManager.default.fileExists(atPath: store.path)) {
                    firstOpen = false
                    throw SimulatedOpenFailure()
                }
                if ProcessInfo.processInfo.arguments.contains("--store-recovery-ui-test-unreadable-inventory") {
                    let set = directory.appendingPathComponent("StoreQuarantine/incomplete", isDirectory: true)
                    try FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
                    try Data("invalid synthetic note".utf8).write(to: set.appendingPathComponent("quarantine.json"))
                }
                return try StoreRecoveryService.makeMemoryContainer()
            }
        )
        backup = waitsForBackup ? try Self.writeBackup(in: directory) : nil
    }

    private static func writeBackup(in directory: URL) throws -> URL {
        let backup = directory.appendingPathComponent("Fictional.ccmbackup7", isDirectory: true)
        try FileManager.default.createDirectory(at: backup, withIntermediateDirectories: true)
        let encryption = try BackupEncryption.forExport(
            passphrase: "Fictional recovery phrase", workFactor: .testing
        )
        let payload = Data("""
        {
          "schemaVersion": 6,
          "exportedAt": "2026-11-27T12:00:00Z",
          "patients": [{
            "id": "00000000-0000-4000-8000-000000000077",
            "firstName": "Fictional",
            "lastName": "Recovery",
            "last4": "0001",
            "dateOfBirth": "2000-01-01T12:00:00Z",
            "risk": "low",
            "createdAt": "2026-11-27T12:00:00Z",
            "updatedAt": "2026-11-27T12:00:00Z"
          }],
          "caseRecords": [], "tasks": [], "notes": [], "appointments": [], "cdlCases": [],
          "imageFilenames": []
        }
        """.utf8)
        let entry = BackupEncryption.metadataEntry
        try encryption.headerData.write(to: backup.appendingPathComponent(BackupEncryption.headerFilename))
        try encryption.seal(payload, entry: entry, path: "metadata.json")
            .write(to: backup.appendingPathComponent(entry))
        return backup
    }
}
#endif
