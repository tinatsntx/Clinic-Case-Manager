#if !BACKUP_STAGING_STANDALONE
@testable import ClinicCaseManagerAgent
#endif

enum BackupRestoreImageScenarios {
    enum Failure: Error { case injected, assertion(String) }

    static func require(_ condition: Bool, _ message: String) throws {
        if !condition { throw Failure.assertion(message) }
    }

    static func missingImageKeepsOriginals() throws {
        var files = ["old.jpg": "original"]
        var committed = false
        do {
            try BackupRestoreImageStager.withStagedImages(
                filenames: ["a.jpg", "missing.jpg"],
                makeFilename: { "new-" + $0 },
                read: { name -> String in
                    if name == "missing.jpg" { throw Failure.injected }
                    return "replacement"
                },
                write: { files[$1] = $0 },
                delete: { files.removeValue(forKey: $0) },
                commit: { _ in committed = true }
            )
            throw Failure.assertion("Missing image was accepted")
        } catch Failure.injected {}
        try require(!committed, "Records changed before every photo was staged")
        try require(files == ["old.jpg": "original"], "Original photos changed or staged files leaked")
    }

    static func failedWriteRemovesPartialFile() throws {
        var files = ["old.jpg": "original"]
        do {
            try BackupRestoreImageStager.withStagedImages(
                filenames: ["a.jpg", "b.jpg"],
                makeFilename: { "new-" + $0 },
                read: { _ in "replacement" },
                write: { data, name in
                    files[name] = data
                    if name == "new-b.jpg" { throw Failure.injected }
                },
                delete: { files.removeValue(forKey: $0) },
                commit: { _ in throw Failure.assertion("Committed after a failed write") }
            )
            throw Failure.assertion("Failed write was accepted")
        } catch Failure.injected {}
        try require(files == ["old.jpg": "original"], "Failed write damaged originals or left a partial file")
    }

    static func failedSaveKeepsOriginals() throws {
        var files = ["shared.jpg": "original"]
        do {
            try BackupRestoreImageStager.withStagedImages(
                filenames: ["shared.jpg"],
                makeFilename: { "new-" + $0 },
                read: { _ in "replacement" },
                write: { files[$1] = $0 },
                delete: { files.removeValue(forKey: $0) },
                commit: { mapping in
                    try require(files["shared.jpg"] == "original", "Original overwritten before save")
                    try require(files[mapping["shared.jpg"]!] == "replacement", "Replacement missing at save")
                    throw Failure.injected
                }
            )
            throw Failure.assertion("Failed database save was accepted")
        } catch Failure.injected {}
        try require(files == ["shared.jpg": "original"], "Save failure removed originals or leaked replacements")
    }

    static func successfulSaveMapsSharedReferencesOnce() throws {
        var files = ["shared.jpg": "original"]
        var writes = 0
        let mapping = try BackupRestoreImageStager.withStagedImages(
            filenames: ["shared.jpg", "shared.jpg"],
            makeFilename: { "new-" + $0 },
            read: { _ in "replacement" },
            write: { files[$1] = $0; writes += 1 },
            delete: { files.removeValue(forKey: $0) },
            commit: { $0 }
        )
        try require(writes == 1, "Shared photo was written more than once")
        try require(mapping["shared.jpg"] == "new-shared.jpg", "References did not receive the new filename")
        try require(files == ["shared.jpg": "original", "new-shared.jpg": "replacement"], "Success removed a needed file")
    }

    static func rejectsUnsafeFilenamesBeforeIO() throws {
        for name in ["", ".", "..", "../photo.jpg", "images/photo.jpg", "images\\photo.jpg", "bad\0.jpg"] {
            var touched = false
            do {
                try BackupRestoreImageStager.withStagedImages(
                    filenames: [name],
                    makeFilename: { "new-" + $0 },
                    read: { _ -> String in touched = true; return "data" },
                    write: { _, _ in touched = true },
                    delete: { _ in touched = true },
                    commit: { _ in touched = true }
                )
                throw Failure.assertion("Unsafe filename was accepted")
            } catch BackupRestoreImageError.invalidFilename {}
            try require(!touched, "Unsafe filename reached storage")
        }
    }

    static func rejectsDestinationCollision() throws {
        var files = ["a.jpg": "original"]
        do {
            try BackupRestoreImageStager.withStagedImages(
                filenames: ["a.jpg"],
                makeFilename: { $0 },
                read: { _ in "replacement" },
                write: { files[$1] = $0 },
                delete: { files.removeValue(forKey: $0) },
                commit: { _ in throw Failure.assertion("Committed a colliding destination") }
            )
            throw Failure.assertion("Destination collision was accepted")
        } catch BackupRestoreImageError.invalidDestination {}
        try require(files == ["a.jpg": "original"], "Destination collision overwrote an original")
    }
}
