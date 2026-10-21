import ImageIO
import SwiftUI
import UIKit

/// Refresh on review/foreground/photo changes, never from body or a note edit.
@MainActor
final class CDLQCPhotoEvidence: ObservableObject {
    @Published private(set) var digests: [String: String] = [:]
    @Published private(set) var previews: [String: UIImage] = [:]
    @Published private(set) var isLoading = true
    @Published private(set) var checkedAt: Date?
    private var revision = 0

    @discardableResult
    func refresh(filenames: [String]) async -> Bool {
        revision += 1
        let request = revision
        isLoading = true
        // Snapshot the shared storage service on its UI caller, once per refresh.
        // Only immutable byte values cross to the hashing worker.
        var data: [String: Data] = [:]
        for filename in Set(filenames) {
            data[filename] = ImageStorageService.shared.readData(filename: filename)
        }
        let bytes = data
        let names = filenames
        let hashes = await Task.detached(priority: .utility) {
            CDLCaseQCCheckService.photoDigests(for: names, readPhoto: { bytes[$0] })
        }.value
        guard request == revision else { return false }
        var thumbnails: [String: UIImage] = [:]
        for (filename, bytes) in data {
            guard let source = CGImageSourceCreateWithData(bytes as CFData, nil),
                  let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceThumbnailMaxPixelSize: 600,
                    kCGImageSourceCreateThumbnailWithTransform: true
                  ] as CFDictionary) else { continue }
            thumbnails[filename] = UIImage(cgImage: image)
        }
        previews = thumbnails
        digests = hashes.filter { thumbnails[$0.key] != nil }
        checkedAt = .now
        isLoading = false
        return true
    }
}

@MainActor
struct CDLQCPhotoPreview: View {
    let filename: String
    let title: String
    @State private var image: UIImage?

    var body: some View {
        ScrollView {
            if let image {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                Text("Photo unavailable")
            }
        }
        .navigationTitle(title)
        .task(id: filename) { image = ImageStorageService.shared.load(filename: filename) }
    }
}
