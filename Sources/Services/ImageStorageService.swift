import Foundation
import UIKit
import os

enum CasePhotoStorageLocation: String, CaseIterable, Identifiable {
    case documents
    case caches

    var id: String { rawValue }

    var title: String {
        switch self {
        case .documents:
            return "On-device secure"
        case .caches:
            return "Managed cache"
        }
    }

    var helperText: String {
        switch self {
        case .documents:
            return "Stored in app Documents. Most durable for long-term record photos."
        case .caches:
            return "Stored in app Caches. iOS may evict under storage pressure."
        }
    }
}

final class ImageStorageService {
    static let shared = ImageStorageService()

    private static let storageLocationKey = "CasePhotoStorageLocation"
    private let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "ImageStorageService")

    private init() {}

    var storageLocation: CasePhotoStorageLocation {
        get {
            let raw = UserDefaults.standard.string(forKey: Self.storageLocationKey) ?? CasePhotoStorageLocation.documents.rawValue
            return CasePhotoStorageLocation(rawValue: raw) ?? .documents
        }
        set {
            UserDefaults.standard.set(newValue.rawValue, forKey: Self.storageLocationKey)
        }
    }

    private var documentsDirectory: URL? {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
    }

    private var cachesDirectory: URL? {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    }

    private var allStorageDirectories: [URL] {
        var directories: [URL] = []
        if let documentsDirectory {
            directories.append(documentsDirectory)
        }
        if let cachesDirectory, !directories.contains(where: { $0.path == cachesDirectory.path }) {
            directories.append(cachesDirectory)
        }
        return directories
    }

    private func directory(for location: CasePhotoStorageLocation) -> URL? {
        switch location {
        case .documents:
            return documentsDirectory
        case .caches:
            return cachesDirectory
        }
    }

    private func ensureDirectoryExists(_ directory: URL) -> Bool {
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            return true
        } catch {
            logger.error("Error creating photo directory: \(error, privacy: .public)")
            return false
        }
    }

    private func sanitizedFilename(_ filename: String) -> String? {
        let trimmed = filename.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        let fileNameOnly = (trimmed as NSString).lastPathComponent
        guard !fileNameOnly.isEmpty, fileNameOnly != ".", fileNameOnly != ".." else { return nil }
        guard !fileNameOnly.contains("/") && !fileNameOnly.contains("\\") else { return nil }

        return fileNameOnly
    }

    private func isManagedImageFilename(_ filename: String) -> Bool {
        let lower = filename.lowercased()
        return lower.hasSuffix(".jpg") || lower.hasSuffix(".jpeg") || lower.hasSuffix(".png")
    }

    private func fileURL(for filename: String, in directory: URL) -> URL? {
        guard let safeName = sanitizedFilename(filename) else { return nil }
        return directory.appendingPathComponent(safeName, isDirectory: false)
    }

    private func activeFileURL(for filename: String) -> URL? {
        guard let activeDirectory = directory(for: storageLocation) else { return nil }
        guard ensureDirectoryExists(activeDirectory) else { return nil }
        return fileURL(for: filename, in: activeDirectory)
    }

    private func allFileURLs(for filename: String) -> [URL] {
        allStorageDirectories.compactMap { directory in
            fileURL(for: filename, in: directory)
        }
    }

    private func existingFileURL(for filename: String) -> URL? {
        for fileURL in allFileURLs(for: filename) where FileManager.default.fileExists(atPath: fileURL.path) {
            return fileURL
        }
        return nil
    }

    func save(image: UIImage, for caseId: UUID) -> String? {
        let filename = "\(caseId.uuidString)_\(UUID().uuidString).jpg"
        guard let fileURL = activeFileURL(for: filename) else { return nil }

        guard let data = image.jpegData(compressionQuality: 0.7) else { return nil }

        do {
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return filename
        } catch {
            logger.error("Error saving image: \(error, privacy: .public)")
            return nil
        }
    }

    func load(filename: String) -> UIImage? {
        guard let fileURL = existingFileURL(for: filename) else { return nil }
        return UIImage(contentsOfFile: fileURL.path)
    }

    func readData(filename: String) -> Data? {
        guard let fileURL = existingFileURL(for: filename) else { return nil }
        return try? Data(contentsOf: fileURL)
    }

    @discardableResult
    func write(data: Data, filename: String) -> Bool {
        guard let fileURL = activeFileURL(for: filename) else { return false }
        do {
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return true
        } catch {
            logger.error("Error writing image data: \(error, privacy: .public)")
            return false
        }
    }

    func delete(filename: String) {
        for fileURL in allFileURLs(for: filename) where FileManager.default.fileExists(atPath: fileURL.path) {
            try? FileManager.default.removeItem(at: fileURL)
        }
    }

    func localStorageUsageBytes() -> Int64 {
        var total: Int64 = 0
        for directory in allStorageDirectories {
            guard let files = try? FileManager.default.contentsOfDirectory(
                at: directory,
                includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey],
                options: [.skipsHiddenFiles]
            ) else {
                continue
            }
            for fileURL in files {
                guard isManagedImageFilename(fileURL.lastPathComponent) else { continue }
                guard let values = try? fileURL.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]),
                      values.isRegularFile == true else {
                    continue
                }
                total += Int64(values.fileSize ?? 0)
            }
        }
        return total
    }

    @discardableResult
    func cleanupUnreferencedFiles(referencedFilenames: Set<String>) -> Int {
        let references = Set(referencedFilenames.compactMap(sanitizedFilename))
        var deletedCount = 0
        for directory in allStorageDirectories {
            guard let files = try? FileManager.default.contentsOfDirectory(
                at: directory,
                includingPropertiesForKeys: [.isRegularFileKey],
                options: [.skipsHiddenFiles]
            ) else {
                continue
            }
            for fileURL in files {
                let filename = fileURL.lastPathComponent
                guard isManagedImageFilename(filename) else { continue }
                guard !references.contains(filename) else { continue }
                do {
                    try FileManager.default.removeItem(at: fileURL)
                    deletedCount += 1
                } catch {
                    logger.error("Error deleting unreferenced photo \(filename, privacy: .public): \(error, privacy: .public)")
                }
            }
        }
        return deletedCount
    }

    func migrateReferencedFiles(_ referencedFilenames: Set<String>, to destination: CasePhotoStorageLocation) -> (moved: Int, failed: Int) {
        guard let destinationDirectory = directory(for: destination) else { return (0, referencedFilenames.count) }
        guard ensureDirectoryExists(destinationDirectory) else { return (0, referencedFilenames.count) }

        var movedCount = 0
        var failedCount = 0
        let references = Set(referencedFilenames.compactMap(sanitizedFilename))

        for filename in references {
            guard let destinationURL = fileURL(for: filename, in: destinationDirectory) else {
                failedCount += 1
                continue
            }

            let sourceURLs = allStorageDirectories
                .filter { $0.path != destinationDirectory.path }
                .compactMap { fileURL(for: filename, in: $0) }
                .filter { FileManager.default.fileExists(atPath: $0.path) }

            if sourceURLs.isEmpty {
                continue
            }

            do {
                if !FileManager.default.fileExists(atPath: destinationURL.path),
                   let sourceData = try? Data(contentsOf: sourceURLs[0]) {
                    try sourceData.write(to: destinationURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                }
                for sourceURL in sourceURLs where FileManager.default.fileExists(atPath: sourceURL.path) {
                    try? FileManager.default.removeItem(at: sourceURL)
                }
                movedCount += 1
            } catch {
                failedCount += 1
                logger.error("Error migrating photo \(filename, privacy: .public): \(error, privacy: .public)")
            }
        }

        return (movedCount, failedCount)
    }
}
