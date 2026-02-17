import Foundation
import UIKit

final class ImageStorageService {
    static let shared = ImageStorageService()

    private init() {}

    private var documentsDirectory: URL? {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
    }

    private func sanitizedFilename(_ filename: String) -> String? {
        let trimmed = filename.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        let fileNameOnly = (trimmed as NSString).lastPathComponent
        guard !fileNameOnly.isEmpty, fileNameOnly != ".", fileNameOnly != ".." else { return nil }
        guard !fileNameOnly.contains("/") && !fileNameOnly.contains("\\") else { return nil }

        return fileNameOnly
    }

    private func fileURL(for filename: String) -> URL? {
        guard let docs = documentsDirectory, let safeName = sanitizedFilename(filename) else { return nil }
        return docs.appendingPathComponent(safeName, isDirectory: false)
    }

    func save(image: UIImage, for caseId: UUID) -> String? {
        let filename = "\(caseId.uuidString)_\(UUID().uuidString).jpg"
        guard let fileURL = fileURL(for: filename) else { return nil }

        guard let data = image.jpegData(compressionQuality: 0.7) else { return nil }

        do {
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return filename
        } catch {
            print("Error saving image: \(error)")
            return nil
        }
    }

    func load(filename: String) -> UIImage? {
        guard let fileURL = fileURL(for: filename) else { return nil }
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return nil }
        return UIImage(contentsOfFile: fileURL.path)
    }

    func readData(filename: String) -> Data? {
        guard let fileURL = fileURL(for: filename) else { return nil }
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return nil }
        return try? Data(contentsOf: fileURL)
    }

    @discardableResult
    func write(data: Data, filename: String) -> Bool {
        guard let fileURL = fileURL(for: filename) else { return false }
        do {
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            return true
        } catch {
            print("Error writing image data: \(error)")
            return false
        }
    }

    func delete(filename: String) {
        guard let fileURL = fileURL(for: filename) else { return }
        try? FileManager.default.removeItem(at: fileURL)
    }
}
