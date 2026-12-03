import Foundation
import UIKit
import os

enum CasePhotoStorageLocation: String, CaseIterable, Identifiable {
    case documents
    case externalFolder
    case caches

    var id: String { rawValue }

    var title: String {
        switch self {
        case .documents:
            return "On-device secure"
        case .externalFolder:
            return "Files or cloud folder"
        case .caches:
            return "Managed cache"
        }
    }

    var helperText: String {
        switch self {
        case .documents:
            return "Stored in app Documents. Best when photos should stay on this device."
        case .externalFolder:
            return "Stored in a managed photo folder that you place in Files, including iCloud Drive, SMB servers, or other cloud providers."
        case .caches:
            return "Stored in app Caches. iOS may evict under storage pressure."
        }
    }
}

enum ExternalPhotoStorageFolderError: LocalizedError {
    case invalidFolder
    case bookmarkCreationFailed
    case writeAccessFailed

    var errorDescription: String? {
        switch self {
        case .invalidFolder:
            return "Choose a folder from Files to store case photos."
        case .bookmarkCreationFailed:
            return "The selected folder could not be saved for future use."
        case .writeAccessFailed:
            return "The selected Files folder could not be written to. Choose it again."
        }
    }
}

enum AIPayloadImagePolicy {
    static let maxPixelDimension: CGFloat = 1600
    static let minimumPixelDimension: CGFloat = 1200
    static let pixelDimensionStep: CGFloat = 200
    static let maxBytes = 1_000_000
    static let compressionQualities: [CGFloat] = [0.60, 0.50, 0.42, 0.34]
}

struct ManagedPhotoInventory {
    var filenames: Set<String> = []
    var externalPhotoFolderUnverified = false
}

final class ImageStorageService {
    static let shared = ImageStorageService()

    private struct ResolvedDirectory {
        let accessURL: URL?
        let storageURL: URL
    }

    private static let storageLocationKey = "CasePhotoStorageLocation"
    private static let externalFolderBookmarkKey = "CasePhotoExternalFolderBookmark"
    private static let externalFolderDisplayPathKey = "CasePhotoExternalFolderDisplayPath"
    private static let legacyExternalFolderName = "Clinic Case Manager Photos"
    private static let maxSavedImageDimension: CGFloat = 2200
    private static let jpegCompressionQuality: CGFloat = 0.68
    // Vision models downscale an uploaded image before tiling it, so pixels past
    // this point cost upload time on the clinic's connection without reaching the
    // model. Archived case photos keep the larger dimension above.
    private let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "ImageStorageService")
    private let defaults: UserDefaults
    private let documentsDirectory: URL?
    private let cachesDirectory: URL?
    private var activeExternalFolderURL: URL?
    // Decoded photos from on-device storage only, which just this app writes;
    // while an external folder is set up, nothing is cached (see `load`).
    // Writes, deletes and storage changes bump the generation, and a load
    // that started before a bump does not store what it read.
    private let decodedImageCache: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.totalCostLimit = 96 * 1024 * 1024
        return cache
    }()
    private let decodedImageCacheLock = NSLock()
    private var decodedImageCacheGeneration = 0
    private var externalDirectoriesCache: (basePath: String, resolved: [URL], cachedAt: Date)?
    private static let externalDirectoriesCacheTTL: TimeInterval = 5

    init(
        defaults: UserDefaults = .standard,
        documentsDirectory: URL? = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
        cachesDirectory: URL? = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    ) {
        self.defaults = defaults
        self.documentsDirectory = documentsDirectory
        self.cachesDirectory = cachesDirectory
    }

    var storageLocation: CasePhotoStorageLocation {
        get {
            let raw = defaults.string(forKey: Self.storageLocationKey) ?? CasePhotoStorageLocation.documents.rawValue
            return CasePhotoStorageLocation(rawValue: raw) ?? .documents
        }
        set {
            defaults.set(newValue.rawValue, forKey: Self.storageLocationKey)
            invalidateDecodedImages()
        }
    }

    private func invalidateDecodedImages(filename: String? = nil) {
        decodedImageCacheLock.lock()
        decodedImageCacheGeneration += 1
        externalDirectoriesCache = nil
        if let filename {
            if let key = Self.sanitizedFilename(filename) {
                decodedImageCache.removeObject(forKey: key as NSString)
            }
        } else {
            decodedImageCache.removeAllObjects()
        }
        decodedImageCacheLock.unlock()
    }

    private func currentDecodedImageGeneration() -> Int {
        decodedImageCacheLock.lock()
        defer { decodedImageCacheLock.unlock() }
        return decodedImageCacheGeneration
    }

    var hasExternalStorageFolder: Bool {
        defaults.data(forKey: Self.externalFolderBookmarkKey) != nil
    }

    var externalStorageFolderDisplayPath: String? {
        let value = defaults.string(forKey: Self.externalFolderDisplayPathKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return value?.isEmpty == false ? value : nil
    }

    func setExternalStorageFolder(url: URL) throws {
        let didAccess = url.startAccessingSecurityScopedResource()
        defer {
            if didAccess {
                url.stopAccessingSecurityScopedResource()
            }
        }

        let values = try? url.resourceValues(forKeys: [.isDirectoryKey])
        guard values?.isDirectory == true || url.hasDirectoryPath else {
            throw ExternalPhotoStorageFolderError.invalidFolder
        }

        let bookmarkData: Data
        do {
            bookmarkData = try url.bookmarkData(
                options: [],
                includingResourceValuesForKeys: nil,
                relativeTo: nil
            )
        } catch {
            throw ExternalPhotoStorageFolderError.bookmarkCreationFailed
        }

        guard verifyWritableExternalFolder(url) else {
            throw ExternalPhotoStorageFolderError.writeAccessFailed
        }

        defaults.set(bookmarkData, forKey: Self.externalFolderBookmarkKey)
        defaults.set(url.path, forKey: Self.externalFolderDisplayPathKey)
        activeExternalFolderURL = url
        invalidateDecodedImages()
    }

    func clearExternalStorageFolder() {
        activeExternalFolderURL = nil
        defaults.removeObject(forKey: Self.externalFolderBookmarkKey)
        defaults.removeObject(forKey: Self.externalFolderDisplayPathKey)
        invalidateDecodedImages()
        if storageLocation == .externalFolder {
            storageLocation = .documents
        }
    }

    func externalStorageFolderIsWritable() -> Bool {
        withResolvedDirectory(for: .externalFolder, createIfNeeded: true) { directory in
            verifyWritableExternalFolder(directory)
        } ?? false
    }

    private var localStorageLocations: [CasePhotoStorageLocation] {
        [.documents, .caches]
    }

    private var allConfiguredLocations: [CasePhotoStorageLocation] {
        var locations = localStorageLocations
        if hasExternalStorageFolder {
            locations.insert(.externalFolder, at: 1)
        }
        return locations
    }

    private func writeOptions(for location: CasePhotoStorageLocation) -> Data.WritingOptions {
        switch location {
        case .documents, .caches:
            return [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
        case .externalFolder:
            return [.atomic]
        }
    }

    private func applyExternalFileProtection(to fileURL: URL) {
        do {
            try FileManager.default.setAttributes(
                [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
                ofItemAtPath: fileURL.path
            )
        } catch {
            logger.warning("Could not apply file protection to external image data: \(error, privacy: .public)")
        }
    }

    private func resolveExternalBaseFolder() -> URL? {
        if let activeExternalFolderURL {
            return activeExternalFolderURL
        }
        guard let bookmarkData = defaults.data(forKey: Self.externalFolderBookmarkKey) else { return nil }
        var isStale = false
        do {
            let resolvedURL = try URL(
                resolvingBookmarkData: bookmarkData,
                options: [],
                relativeTo: nil,
                bookmarkDataIsStale: &isStale
            )
            if isStale {
                try setExternalStorageFolder(url: resolvedURL)
            }
            activeExternalFolderURL = resolvedURL
            return resolvedURL
        } catch {
            logger.error("Error resolving external photo folder bookmark: \(error, privacy: .public)")
            return nil
        }
    }

    private func resolvedDirectories(for location: CasePhotoStorageLocation) -> [ResolvedDirectory] {
        switch location {
        case .documents:
            guard let documentsDirectory else { return [] }
            return [ResolvedDirectory(accessURL: nil, storageURL: documentsDirectory)]
        case .caches:
            guard let cachesDirectory else { return [] }
            return [ResolvedDirectory(accessURL: nil, storageURL: cachesDirectory)]
        case .externalFolder:
            guard let baseFolder = resolveExternalBaseFolder() else { return [] }
            return resolvedExternalStorageDirectories(from: baseFolder).map { storageURL in
                ResolvedDirectory(accessURL: baseFolder, storageURL: storageURL)
            }
        }
    }

    private func resolvedExternalStorageDirectories(from baseFolder: URL) -> [URL] {
        let basePath = baseFolder.standardizedFileURL.path
        let now = Date()
        decodedImageCacheLock.lock()
        if let cached = externalDirectoriesCache,
           cached.basePath == basePath,
           now.timeIntervalSince(cached.cachedAt) < Self.externalDirectoriesCacheTTL {
            decodedImageCacheLock.unlock()
            return cached.resolved
        }
        decodedImageCacheLock.unlock()

        let legacyFolder = baseFolder.appendingPathComponent(Self.legacyExternalFolderName, isDirectory: true)
        let baseHasManagedFiles = directoryContainsManagedFiles(at: baseFolder)
        let legacyHasManagedFiles = directoryContainsManagedFiles(at: legacyFolder)

        // Older builds stored cloud photos in a managed child folder under the selected location.
        // Keep writing there when it already contains images, but always keep both locations readable.
        let resolved: [URL]
        if legacyHasManagedFiles && !baseHasManagedFiles {
            resolved = [legacyFolder, baseFolder]
        } else {
            resolved = [baseFolder, legacyFolder]
        }

        decodedImageCacheLock.lock()
        externalDirectoriesCache = (basePath, resolved, now)
        decodedImageCacheLock.unlock()
        return resolved
    }

    private func directoryContainsManagedFiles(at directory: URL) -> Bool {
        guard let files = try? FileManager.default.contentsOfDirectory(
            at: directory,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        ) else {
            return false
        }

        for fileURL in files {
            guard isManagedImageFilename(fileURL.lastPathComponent) else { continue }
            guard let values = try? fileURL.resourceValues(forKeys: [.isRegularFileKey]),
                  values.isRegularFile == true else {
                continue
            }
            return true
        }

        return false
    }

    private func withResolvedDirectory<T>(
        for location: CasePhotoStorageLocation,
        createIfNeeded: Bool = false,
        _ body: (URL) throws -> T?
    ) rethrows -> T? {
        for resolved in resolvedDirectories(for: location) {
            let accessed = resolved.accessURL?.startAccessingSecurityScopedResource() ?? false
            defer {
                if accessed {
                    resolved.accessURL?.stopAccessingSecurityScopedResource()
                }
            }
            if createIfNeeded, !ensureDirectoryExists(resolved.storageURL, coordinated: location == .externalFolder) {
                continue
            }
            if let result = try body(resolved.storageURL) {
                return result
            }
        }
        return nil
    }

    @discardableResult
    private func forEachResolvedDirectory(
        for location: CasePhotoStorageLocation,
        createIfNeeded: Bool = false,
        _ body: (URL) throws -> Bool
    ) rethrows -> Bool {
        var didApply = false
        for resolved in resolvedDirectories(for: location) {
            let accessed = resolved.accessURL?.startAccessingSecurityScopedResource() ?? false
            defer {
                if accessed {
                    resolved.accessURL?.stopAccessingSecurityScopedResource()
                }
            }
            if createIfNeeded, !ensureDirectoryExists(resolved.storageURL, coordinated: location == .externalFolder) {
                continue
            }
            if try body(resolved.storageURL) {
                didApply = true
            }
        }
        return didApply
    }

    private func ensureDirectoryExists(_ directory: URL, coordinated: Bool = false) -> Bool {
        if FileManager.default.fileExists(atPath: directory.path) {
            return true
        }

        if coordinated {
            let parentDirectory = directory.deletingLastPathComponent()
            var coordinationError: NSError?
            var success = false
            let coordinator = NSFileCoordinator()
            coordinator.coordinate(writingItemAt: parentDirectory, options: [], error: &coordinationError) { coordinatedParent in
                let coordinatedDirectory = coordinatedParent.appendingPathComponent(directory.lastPathComponent, isDirectory: true)
                do {
                    try FileManager.default.createDirectory(at: coordinatedDirectory, withIntermediateDirectories: true)
                    success = true
                } catch {
                    logger.error("Error creating coordinated photo directory: \(error, privacy: .public)")
                }
            }
            if let coordinationError {
                logger.error("Error coordinating photo directory creation: \(coordinationError, privacy: .public)")
            }
            return success
        }

        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            return true
        } catch {
            logger.error("Error creating photo directory: \(error, privacy: .public)")
            return false
        }
    }

    static func sanitizedFilename(_ filename: String) -> String? {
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
        guard let safeName = Self.sanitizedFilename(filename) else { return nil }
        return directory.appendingPathComponent(safeName, isDirectory: false)
    }

    private func verifyWritableExternalFolder(_ directory: URL) -> Bool {
        let probeName = ".ccm-write-test-\(UUID().uuidString).tmp"
        let probeData = Data("probe".utf8)
        guard coordinatedWrite(data: probeData, filename: probeName, in: directory) else {
            return false
        }
        coordinatedDeleteItem(named: probeName, in: directory)
        return true
    }

    private func coordinatedRead(from fileURL: URL) -> Data? {
        var coordinationError: NSError?
        var readData: Data?
        let coordinator = NSFileCoordinator()
        coordinator.coordinate(readingItemAt: fileURL, options: [], error: &coordinationError) { coordinatedURL in
            readData = try? Data(contentsOf: coordinatedURL)
        }
        if let coordinationError {
            logger.error("Error coordinating image read: \(coordinationError, privacy: .public)")
        }
        return readData
    }

    private func coordinatedWrite(data: Data, filename: String, in directory: URL) -> Bool {
        var coordinationError: NSError?
        var success = false
        let coordinator = NSFileCoordinator()
        coordinator.coordinate(writingItemAt: directory, options: [], error: &coordinationError) { coordinatedDirectory in
            let destinationURL = coordinatedDirectory.appendingPathComponent(filename, isDirectory: false)
            do {
                try data.write(to: destinationURL, options: writeOptions(for: .externalFolder))
                applyExternalFileProtection(to: destinationURL)
                success = true
            } catch {
                logger.error("Error writing coordinated image data: \(error, privacy: .public)")
            }
        }
        if let coordinationError {
            logger.error("Error coordinating image write: \(coordinationError, privacy: .public)")
        }
        return success
    }

    @discardableResult
    private func coordinatedDeleteItem(named filename: String, in directory: URL) -> Bool {
        var coordinationError: NSError?
        var success = false
        let coordinator = NSFileCoordinator()
        coordinator.coordinate(writingItemAt: directory, options: [], error: &coordinationError) { coordinatedDirectory in
            let fileURL = coordinatedDirectory.appendingPathComponent(filename, isDirectory: false)
            guard FileManager.default.fileExists(atPath: fileURL.path) else {
                success = true
                return
            }
            do {
                try FileManager.default.removeItem(at: fileURL)
                success = true
            } catch {
                logger.error("Error deleting coordinated image data: \(error, privacy: .public)")
            }
        }
        if let coordinationError {
            logger.error("Error coordinating image deletion: \(coordinationError, privacy: .public)")
        }
        return success
    }

    private func preparedJPEGData(
        for image: UIImage,
        maxDimension: CGFloat = ImageStorageService.maxSavedImageDimension,
        compressionQuality: CGFloat = ImageStorageService.jpegCompressionQuality
    ) -> Data? {
        preparedImage(for: image, maxPixelDimension: maxDimension)?
            .jpegData(compressionQuality: compressionQuality)
    }

    private func preparedImage(for image: UIImage, maxPixelDimension: CGFloat) -> UIImage? {
        let originalSize = image.size
        guard originalSize.width > 0, originalSize.height > 0 else {
            return nil
        }

        let logicalLongestSide = max(originalSize.width, originalSize.height)
        let sourcePixelLongestSide = logicalLongestSide * max(image.scale, 1)
        if sourcePixelLongestSide <= maxPixelDimension, image.scale == 1 {
            return image
        }

        let targetPixelLongestSide = min(sourcePixelLongestSide, maxPixelDimension)
        let resizeScale = targetPixelLongestSide / logicalLongestSide
        let targetSize = CGSize(
            width: max(1, floor(originalSize.width * resizeScale)),
            height: max(1, floor(originalSize.height * resizeScale))
        )
        let format = UIGraphicsImageRendererFormat.default()
        format.opaque = true
        // The default renderer uses the screen scale (3x on many iPhones),
        // silently turning a 1600-point upload back into roughly 4800 pixels.
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: targetSize))
        }
    }

    private func firstExistingLocation(for filename: String) -> CasePhotoStorageLocation? {
        guard Self.sanitizedFilename(filename) != nil else { return nil }
        for location in allConfiguredLocations {
            let exists = withResolvedDirectory(for: location) { directory -> Bool? in
                guard let fileURL = fileURL(for: filename, in: directory) else { return nil }
                return FileManager.default.fileExists(atPath: fileURL.path) ? true : nil
            }
            if exists == true {
                return location
            }
        }
        return nil
    }

    func save(image: UIImage, for caseId: UUID) -> String? {
        let filename = "\(caseId.uuidString)_\(UUID().uuidString).jpg"
        guard let data = managedJPEGData(for: image) else { return nil }
        return write(data: data, filename: filename) ? filename : nil
    }

    func managedJPEGData(for image: UIImage) -> Data? {
        preparedJPEGData(for: image)
    }

    /// Encoding for images sent to the AI proxy, sized for upload speed rather
    /// than archival quality.
    func aiPayloadJPEGData(for image: UIImage) -> Data? {
        var dimension = AIPayloadImagePolicy.maxPixelDimension

        while dimension >= AIPayloadImagePolicy.minimumPixelDimension {
            guard let prepared = preparedImage(for: image, maxPixelDimension: dimension) else {
                return nil
            }
            for quality in AIPayloadImagePolicy.compressionQualities {
                guard let data = prepared.jpegData(compressionQuality: quality) else { continue }
                if data.count <= AIPayloadImagePolicy.maxBytes {
                    return data
                }
            }
            dimension -= AIPayloadImagePolicy.pixelDimensionStep
        }

        return nil
    }

    func load(filename: String) -> UIImage? {
        // Views call this from their bodies, which rerun on every keystroke;
        // reading and decoding the photo each time made typing stall.
        // Keyed by the name disk access resolves to, so every spelling of a
        // filename shares one entry and one eviction.
        guard let cacheKey = Self.sanitizedFilename(filename) else { return nil }
        let generation = currentDecodedImageGeneration()
        if let cached = decodedImageCache.object(forKey: cacheKey as NSString) {
            return cached
        }
        guard let found = readDataAndLocation(filename: filename),
              let image = UIImage(data: found.data) else { return nil }
        // With an external folder set up, a file there outranks the local copy
        // and can change outside the app, so nothing is cached.
        guard !hasExternalStorageFolder, found.location != .externalFolder else { return image }
        let pixels = image.size.width * image.scale * image.size.height * image.scale
        decodedImageCacheLock.lock()
        if decodedImageCacheGeneration == generation {
            decodedImageCache.setObject(image, forKey: cacheKey as NSString, cost: Int(pixels) * 4)
        }
        decodedImageCacheLock.unlock()
        return image
    }

    func readData(filename: String) -> Data? {
        readDataAndLocation(filename: filename)?.data
    }

    private func readDataAndLocation(filename: String) -> (data: Data, location: CasePhotoStorageLocation)? {
        guard Self.sanitizedFilename(filename) != nil else { return nil }
        for location in allConfiguredLocations {
            let data: Data? = withResolvedDirectory(for: location) { directory -> Data? in
                guard let fileURL = fileURL(for: filename, in: directory) else {
                    return nil
                }
                if location == .externalFolder {
                    return coordinatedRead(from: fileURL)
                }
                guard FileManager.default.fileExists(atPath: fileURL.path) else {
                    return nil
                }
                return try? Data(contentsOf: fileURL)
            }
            if let data {
                return (data, location)
            }
        }
        return nil
    }

    @discardableResult
    func write(data: Data, filename: String) -> Bool {
        invalidateDecodedImages(filename: filename)
        defer { invalidateDecodedImages(filename: filename) }
        let location = storageLocation == .externalFolder && !hasExternalStorageFolder ? CasePhotoStorageLocation.documents : storageLocation
        if write(data: data, filename: filename, to: location) {
            return true
        }

        guard location == .externalFolder else { return false }
        logger.error("Falling back to on-device photo storage after external photo write failed for \(filename, privacy: .public)")
        return write(data: data, filename: filename, to: .documents)
    }

    @discardableResult
    private func write(data: Data, filename: String, to location: CasePhotoStorageLocation) -> Bool {
        return withResolvedDirectory(for: location, createIfNeeded: true) { directory in
            if location == .externalFolder {
                guard let safeName = Self.sanitizedFilename(filename) else { return false }
                return coordinatedWrite(data: data, filename: safeName, in: directory)
            }
            guard let fileURL = fileURL(for: filename, in: directory) else { return false }
            do {
                try data.write(to: fileURL, options: writeOptions(for: location))
                return true
            } catch {
                logger.error("Error writing image data: \(error, privacy: .public)")
                return false
            }
        } ?? false
    }

    func delete(filename: String) {
        invalidateDecodedImages(filename: filename)
        defer { invalidateDecodedImages(filename: filename) }
        guard Self.sanitizedFilename(filename) != nil else { return }
        for location in allConfiguredLocations {
            deleteFromLocation(location, filename: filename)
        }
    }

    func localStorageUsageBytesAsync() async -> Int64 {
        await withCheckedContinuation { (continuation: CheckedContinuation<Int64, Never>) in
            DispatchQueue.global(qos: .utility).async {
                continuation.resume(returning: self.localStorageUsageBytes())
            }
        }
    }

    func localStorageUsageBytes() -> Int64 {
        var total: Int64 = 0
        for location in localStorageLocations {
            let locationBytes: Int64 = withResolvedDirectory(for: location) { directory -> Int64 in
                storageUsageBytes(in: directory)
            } ?? 0
            total += locationBytes
        }
        return total
    }

    private func storageUsageBytes(in directory: URL) -> Int64 {
        guard let enumerator = FileManager.default.enumerator(
            at: directory,
            includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey],
            options: [.skipsHiddenFiles, .skipsPackageDescendants, .skipsSubdirectoryDescendants]
        ) else {
            return 0
        }

        var total: Int64 = 0
        for case let fileURL as URL in enumerator {
            guard isManagedImageFilename(fileURL.lastPathComponent) else { continue }
            guard let values = try? fileURL.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]),
                  values.isRegularFile == true else {
                continue
            }
            total += Int64(values.fileSize ?? 0)
        }
        return total
    }

    private func managedPhotoFiles(in directory: URL) throws -> [URL]? {
        let files: [URL]
        do {
            files = try FileManager.default.contentsOfDirectory(
                at: directory, includingPropertiesForKeys: [.isRegularFileKey], options: [.skipsHiddenFiles]
            )
        } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
            return nil
        }
        return try files.filter { file in
            guard isManagedImageFilename(file.lastPathComponent) else { return false }
            do {
                return try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true
            } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
                return false
            }
        }
    }

    func managedPhotoInventory() throws -> ManagedPhotoInventory {
        var inventory = ManagedPhotoInventory()
        var localInventoryError: Error?
        for location in allConfiguredLocations {
            let checked = forEachResolvedDirectory(for: location) { directory in
                do {
                    guard let files = try managedPhotoFiles(in: directory) else { return false }
                    inventory.filenames.formUnion(files.map(\.lastPathComponent))
                    return true
                } catch {
                    if location == .externalFolder {
                        inventory.externalPhotoFolderUnverified = true
                    } else {
                        localInventoryError = error
                    }
                    return false
                }
            }
            if location == .externalFolder && !checked {
                inventory.externalPhotoFolderUnverified = true
            }
        }
        // A partial Files inventory requires admin confirmation and pauses cleanup.
        // Otherwise, retain the existing refusal for unexpected local read errors.
        if let localInventoryError, !inventory.externalPhotoFolderUnverified {
            throw localInventoryError
        }
        return inventory
    }

    @MainActor
    @discardableResult
    func cleanupUnreferencedFiles(referencedFilenames: Set<String>, storeURL: URL? = nil) throws -> Int {
        let protected = try StoreRecoveryService.protectedPhotoFilenames(for: storeURL)
        let references = Set(referencedFilenames.compactMap {
            Self.sanitizedFilename($0)?.lowercased()
        }).union(protected.map { $0.lowercased() })
        defer { invalidateDecodedImages() }
        var deletedCount = 0

        for location in allConfiguredLocations {
            _ = forEachResolvedDirectory(for: location) { directory in
                guard let files = try? managedPhotoFiles(in: directory) else {
                    return false
                }

                var localDeletedCount = 0
                for fileURL in files {
                    let filename = fileURL.lastPathComponent
                    guard !references.contains(filename.lowercased()) else { continue }
                    if location == .externalFolder {
                        if coordinatedDeleteItem(named: filename, in: directory) {
                            localDeletedCount += 1
                        }
                        continue
                    }
                    do {
                        try FileManager.default.removeItem(at: fileURL)
                        localDeletedCount += 1
                    } catch {
                        logger.error("Error deleting unreferenced photo \(filename, privacy: .public): \(error, privacy: .public)")
                    }
                }
                deletedCount += localDeletedCount
                return localDeletedCount > 0
            }
        }

        return deletedCount
    }

    func migrateReferencedFiles(_ referencedFilenames: Set<String>, to destination: CasePhotoStorageLocation) -> (moved: Int, failed: Int) {
        defer { invalidateDecodedImages() }
        guard destination != .externalFolder || hasExternalStorageFolder else {
            return (0, referencedFilenames.count)
        }

        let references = Set(referencedFilenames.compactMap(Self.sanitizedFilename))
        guard !references.isEmpty else { return (0, 0) }

        var movedCount = 0
        var failedCount = 0

        for filename in references {
            guard let sourceLocation = firstExistingLocation(for: filename) else { continue }
            if sourceLocation == destination {
                continue
            }
            guard let data = readData(filename: filename), write(data: data, filename: filename, to: destination) else {
                failedCount += 1
                continue
            }
            deleteFromLocation(sourceLocation, filename: filename)
            movedCount += 1
        }

        return (movedCount, failedCount)
    }

    private func deleteFromLocation(_ location: CasePhotoStorageLocation, filename: String) {
        guard Self.sanitizedFilename(filename) != nil else { return }
        _ = forEachResolvedDirectory(for: location) { directory in
            if location == .externalFolder {
                guard let safeName = Self.sanitizedFilename(filename) else { return false }
                return coordinatedDeleteItem(named: safeName, in: directory)
            }
            guard let fileURL = fileURL(for: filename, in: directory),
                  FileManager.default.fileExists(atPath: fileURL.path) else {
                return false
            }
            try? FileManager.default.removeItem(at: fileURL)
            return true
        }
    }
}
