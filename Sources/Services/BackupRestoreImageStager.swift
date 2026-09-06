enum BackupRestoreImageError: Error, Equatable {
    case invalidFilename
    case invalidDestination
}

/// Writes replacement images without overwriting originals. The commit closure
/// must save the replacement records before returning; failures remove only the
/// newly staged files. The caller removes obsolete originals after success.
enum BackupRestoreImageStager {
    static func withStagedImages<Image, Result>(
        filenames: [String],
        makeFilename: (String) -> String,
        read: (String) throws -> Image,
        write: (Image, String) throws -> Void,
        delete: (String) -> Void,
        commit: ([String: String]) throws -> Result
    ) throws -> Result {
        let originals = Set(filenames)
        guard originals.allSatisfy(isValidFilename) else {
            throw BackupRestoreImageError.invalidFilename
        }
        var mapping: [String: String] = [:]
        var staged: Set<String> = []
        do {
            for original in originals.sorted() {
                let image = try read(original)
                let destination = makeFilename(original)
                guard isValidFilename(destination),
                      !originals.contains(destination),
                      !staged.contains(destination) else {
                    throw BackupRestoreImageError.invalidDestination
                }
                // Include this path before writing, so a partially failed write
                // is cleaned up along with previously staged files.
                staged.insert(destination)
                try write(image, destination)
                mapping[original] = destination
            }
            return try commit(mapping)
        } catch {
            staged.forEach(delete)
            throw error
        }
    }

    private static func isValidFilename(_ filename: String) -> Bool {
        !filename.isEmpty && filename != "." && filename != ".."
            && !filename.contains("/") && !filename.contains("\\")
            && !filename.contains("\0")
    }
}
