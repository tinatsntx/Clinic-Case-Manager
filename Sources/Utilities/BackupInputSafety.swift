import Foundation
import Darwin

enum BackupInputError: LocalizedError, Equatable {
    case fileTooLarge(Int)
    case tooManyEntries
    case notRegularFile

    var errorDescription: String? {
        switch self {
        case .fileTooLarge(let maximumBytes):
            return "A backup file exceeds the safety limit of \(maximumBytes / 1_048_576) MiB. Your records, photos and source files have been kept."
        case .tooManyEntries:
            return "The backup contains too many records or references to restore safely. Your records, photos and source files have been kept."
        case .notRegularFile:
            return "The backup contains an unsupported file type. Your records, photos and source files have been kept."
        }
    }
}

/// Allocation budgets, shared by export and restore. Package photos are staged
/// one at a time; there is no aggregate photo-byte cap or silent truncation.
enum BackupInputSafety {
    static let metadataBytes = 64 * 1_048_576
    static let photoBytes = 32 * 1_048_576
    static let maximumEntries = 100_000
    private static let entryLimitKey = CodingUserInfoKey(rawValue: "backup-entry-limit")!

    static func read(_ url: URL, maximumBytes: Int) throws -> Data {
        // Nonblocking open plus fstat prevents a substituted FIFO/device from
        // blocking the app. Inspect the opened descriptor, not a stale URL size.
        let descriptor = open(url.path, O_RDONLY | O_CLOEXEC | O_NONBLOCK | O_NOFOLLOW)
        guard descriptor >= 0 else {
            if errno == ELOOP { throw BackupInputError.notRegularFile }
            throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
        }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(descriptor, &info) == 0 else {
            throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
        }
        guard info.st_mode & mode_t(S_IFMT) == mode_t(S_IFREG) else {
            throw BackupInputError.notRegularFile
        }
        guard info.st_size >= 0, info.st_size <= Int64(maximumBytes) else {
            throw BackupInputError.fileTooLarge(maximumBytes)
        }
        return try readChunks(maximumBytes: maximumBytes) { count in
            try handle.read(upToCount: count) ?? Data()
        }
    }

    static func readChunks(maximumBytes: Int, read: (Int) throws -> Data) throws -> Data {
        precondition(maximumBytes >= 0 && maximumBytes < Int.max)
        var result = Data()
        while true {
            // Include one overflow byte, so a file growing after fstat is still
            // rejected and a valid file exactly at the limit remains readable.
            let chunk = try read(min(65_536, maximumBytes - result.count + 1))
            if chunk.isEmpty { return result }
            guard chunk.count <= maximumBytes - result.count else {
                throw BackupInputError.fileTooLarge(maximumBytes)
            }
            result.append(chunk)
        }
    }

    static func validateMetadata(_ data: Data, maximumEntries: Int = BackupInputSafety.maximumEntries) throws {
        guard data.count <= metadataBytes else { throw BackupInputError.fileTooLarge(metadataBytes) }
        let decoder = JSONDecoder()
        decoder.userInfo[entryLimitKey] = maximumEntries
        _ = try decoder.decode(EntryCounts.self, from: data)
    }

    private struct Key: CodingKey {
        let stringValue: String
        var intValue: Int? { nil }
        init(_ value: String) { stringValue = value }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { return nil }
    }

    private struct EntryCounts: Decodable {
        init(from decoder: Decoder) throws {
            let root = try decoder.container(keyedBy: Key.self)
            var remaining = decoder.userInfo[entryLimitKey] as? Int ?? BackupInputSafety.maximumEntries
            let arrays = ["patients", "caseRecords", "tasks", "notes", "appointments", "cdlCases",
                          "labWorkLogs", "labDoctorPanColorMappings", "doctorContacts", "doctorReportLogs",
                          "operationalAssets", "imageFilenames", "images"]
            func consume(_ count: Int?) throws {
                guard let count, count <= remaining else { throw BackupInputError.tooManyEntries }
                remaining -= count
            }
            for name in arrays {
                let key = Key(name)
                guard root.contains(key), try !root.decodeNil(forKey: key) else { continue }
                var entries = try root.nestedUnkeyedContainer(forKey: key)
                try consume(entries.count)
                let nestedNames: [String]
                switch name {
                case "cdlCases": nestedNames = ["attachments", "handoffProofAttachments", "photoRecords", "cdlPartialReturnRecords"]
                case "labWorkLogs": nestedNames = ["pauseIntervalRecords", "taskStepTimingRecords", "taskTypeKeys"]
                case "images": nestedNames = []
                default: continue
                }
                while !entries.isAtEnd {
                    let entry = try entries.nestedContainer(keyedBy: Key.self)
                    for nestedName in nestedNames {
                        let nestedKey = Key(nestedName)
                        guard entry.contains(nestedKey), try !entry.decodeNil(forKey: nestedKey) else { continue }
                        try consume(entry.nestedUnkeyedContainer(forKey: nestedKey).count)
                    }
                    if name == "images" {
                        let encoded = try entry.decode(String.self, forKey: Key("data"))
                        let count = encoded.utf8.count
                        let padding = encoded.hasSuffix("==") ? 2 : (encoded.hasSuffix("=") ? 1 : 0)
                        guard count <= ((BackupInputSafety.photoBytes + 2) / 3) * 4,
                              (count / 4) * 3 - padding <= BackupInputSafety.photoBytes else {
                            throw BackupInputError.fileTooLarge(BackupInputSafety.photoBytes)
                        }
                    }
                }
            }
        }
    }
}
