import Foundation
import UIKit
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

    func testLoadCacheIsEvictedByWriteAndDelete() throws {
        func solidImage(width: CGFloat) -> UIImage {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            return UIGraphicsImageRenderer(size: CGSize(width: width, height: 10), format: format).image { context in
                UIColor.gray.setFill()
                context.fill(CGRect(x: 0, y: 0, width: width, height: 10))
            }
        }
        let storage = ImageStorageService.shared
        let filename = try XCTUnwrap(storage.save(image: solidImage(width: 20), for: UUID()))
        defer { storage.delete(filename: filename) }

        XCTAssertEqual(storage.load(filename: filename)?.size.width, 20)
        // A cached decode must not hide new bytes written under the same name.
        let replacement = try XCTUnwrap(solidImage(width: 30).jpegData(compressionQuality: 0.9))
        XCTAssertTrue(storage.write(data: replacement, filename: filename))
        XCTAssertEqual(storage.load(filename: filename)?.size.width, 30)

        storage.delete(filename: filename)
        XCTAssertNil(storage.load(filename: filename))
    }

    func testExternalFolderPhotosAreReadFreshEachTime() throws {
        func jpeg(width: CGFloat) throws -> Data {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let image = UIGraphicsImageRenderer(size: CGSize(width: width, height: 10), format: format).image { context in
                UIColor.gray.setFill()
                context.fill(CGRect(x: 0, y: 0, width: width, height: 10))
            }
            return try XCTUnwrap(image.jpegData(compressionQuality: 0.9))
        }
        let folder = try makeTemporaryFolder()
        try ImageStorageService.shared.setExternalStorageFolder(url: folder)
        ImageStorageService.shared.storageLocation = .externalFolder
        let filename = "external-\(UUID().uuidString).jpg"
        let fileURL = folder.appendingPathComponent(filename, isDirectory: false)

        try jpeg(width: 20).write(to: fileURL, options: .atomic)
        XCTAssertEqual(ImageStorageService.shared.load(filename: filename)?.size.width, 20)
        // Another device or the Files app can replace a file in that folder.
        try jpeg(width: 30).write(to: fileURL, options: .atomic)
        XCTAssertEqual(ImageStorageService.shared.load(filename: filename)?.size.width, 30)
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

    func testAIPayloadNormalizesScreenScaleAndBoundsUploadSize() throws {
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 3
        format.opaque = true
        let source = UIGraphicsImageRenderer(
            size: CGSize(width: 1000, height: 800),
            format: format
        ).image { context in
            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(CGRect(x: 0, y: 0, width: 1000, height: 800))
            for row in 0..<20 {
                for column in 0..<25 where (row + column).isMultiple(of: 2) {
                    context.cgContext.setFillColor(UIColor(
                        red: CGFloat(column) / 25,
                        green: CGFloat(row) / 20,
                        blue: 0.55,
                        alpha: 1
                    ).cgColor)
                    context.cgContext.fill(CGRect(x: column * 40, y: row * 40, width: 40, height: 40))
                }
            }
        }

        XCTAssertEqual(source.cgImage?.width, 3000)
        let data = try XCTUnwrap(ImageStorageService.shared.aiPayloadJPEGData(for: source))
        let encodedImage = try XCTUnwrap(UIImage(data: data)?.cgImage)

        XCTAssertLessThanOrEqual(max(encodedImage.width, encodedImage.height), 1600)
        XCTAssertLessThanOrEqual(data.count, AIPayloadImagePolicy.maxBytes)
    }

    private func makeTemporaryFolder() throws -> URL {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImageStorageServiceTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        temporaryFolders.append(folder)
        return folder
    }

    func testBackupCopyPreservesExternalLegacyLookupAndRejectsOversize() throws {
        let source = try makeTemporaryFolder()
        let legacy = source.appendingPathComponent("Clinic Case Manager Photos", isDirectory: true)
        let destination = try makeTemporaryFolder()
        try FileManager.default.createDirectory(at: legacy, withIntermediateDirectories: true)
        let name = "bounded-\(UUID().uuidString).jpg"
        let photo = legacy.appendingPathComponent(name)
        try Data("synthetic".utf8).write(to: photo)
        let storage = ImageStorageService.shared
        try storage.setExternalStorageFolder(url: source)
        storage.storageLocation = .externalFolder
        XCTAssertTrue(try storage.copyManagedFile(filename: name, to: destination))
        XCTAssertEqual(try Data(contentsOf: destination.appendingPathComponent(name)), Data("synthetic".utf8))
        try FileManager.default.removeItem(at: destination.appendingPathComponent(name))
        let handle = try FileHandle(forWritingTo: photo)
        try handle.truncate(atOffset: UInt64(BackupInputSafety.photoBytes + 1))
        try handle.close()
        XCTAssertThrowsError(try storage.copyManagedFile(filename: name, to: destination)) {
            XCTAssertEqual($0 as? BackupInputError, .fileTooLarge(BackupInputSafety.photoBytes))
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: destination.appendingPathComponent(name).path))
    }
}
