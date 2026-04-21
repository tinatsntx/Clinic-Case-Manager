import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class ImageStorageServiceTests: XCTestCase {
    private var temporaryFolders: [URL] = []

    override func setUp() {
        super.setUp()
        ImageStorageService.shared.clearExternalStorageFolder()
        ImageStorageService.shared.storageLocation = .documents
    }

    override func tearDown() {
        ImageStorageService.shared.clearExternalStorageFolder()
        ImageStorageService.shared.storageLocation = .documents
        for folder in temporaryFolders {
            try? FileManager.default.removeItem(at: folder)
        }
        temporaryFolders = []
        super.tearDown()
    }

    func testReadDataSearchesSelectedExternalFolderAndLegacyManagedChildFolder() throws {
        let externalFolder = try makeTemporaryFolder()
        let legacyFolder = externalFolder.appendingPathComponent("Clinic Case Manager Photos", isDirectory: true)
        try FileManager.default.createDirectory(at: legacyFolder, withIntermediateDirectories: true)

        let baseFilename = "base-\(UUID().uuidString).jpg"
        let legacyFilename = "legacy-\(UUID().uuidString).jpg"
        let baseData = Data("base photo".utf8)
        let legacyData = Data("legacy photo".utf8)
        try baseData.write(to: externalFolder.appendingPathComponent(baseFilename, isDirectory: false), options: .atomic)
        try legacyData.write(to: legacyFolder.appendingPathComponent(legacyFilename, isDirectory: false), options: .atomic)

        try ImageStorageService.shared.setExternalStorageFolder(url: externalFolder)
        ImageStorageService.shared.storageLocation = .externalFolder

        XCTAssertEqual(ImageStorageService.shared.readData(filename: baseFilename), baseData)
        XCTAssertEqual(ImageStorageService.shared.readData(filename: legacyFilename), legacyData)
    }

    func testDeleteRemovesMatchingExternalPhotosFromBothFolderLayouts() throws {
        let externalFolder = try makeTemporaryFolder()
        let legacyFolder = externalFolder.appendingPathComponent("Clinic Case Manager Photos", isDirectory: true)
        try FileManager.default.createDirectory(at: legacyFolder, withIntermediateDirectories: true)

        let filename = "duplicate-\(UUID().uuidString).jpg"
        try Data("base photo".utf8).write(to: externalFolder.appendingPathComponent(filename, isDirectory: false), options: .atomic)
        try Data("legacy photo".utf8).write(to: legacyFolder.appendingPathComponent(filename, isDirectory: false), options: .atomic)

        try ImageStorageService.shared.setExternalStorageFolder(url: externalFolder)
        ImageStorageService.shared.storageLocation = .externalFolder

        ImageStorageService.shared.delete(filename: filename)

        XCTAssertFalse(FileManager.default.fileExists(atPath: externalFolder.appendingPathComponent(filename).path))
        XCTAssertFalse(FileManager.default.fileExists(atPath: legacyFolder.appendingPathComponent(filename).path))
    }

    private func makeTemporaryFolder() throws -> URL {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImageStorageServiceTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        temporaryFolders.append(folder)
        return folder
    }
}
