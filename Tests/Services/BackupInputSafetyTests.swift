import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class BackupInputSafetyTests: XCTestCase {
    func testExactLimitAndEmptyFilesRemainReadable() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        try Data(repeating: 7, count: 8).write(to: url)
        XCTAssertEqual(try BackupInputSafety.read(url, maximumBytes: 8), Data(repeating: 7, count: 8))
        try Data().write(to: url)
        XCTAssertEqual(try BackupInputSafety.read(url, maximumBytes: 8), Data())
    }

    func testSparseOversizedFileIsRejected() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        try Data().write(to: url)
        let handle = try FileHandle(forWritingTo: url)
        try handle.truncate(atOffset: UInt64(BackupInputSafety.metadataBytes + 1))
        try handle.close()
        XCTAssertThrowsError(try BackupInputSafety.read(url, maximumBytes: BackupInputSafety.metadataBytes)) {
            XCTAssertEqual($0 as? BackupInputError, .fileTooLarge(BackupInputSafety.metadataBytes))
        }
    }

    func testGrowthAfterSizeInspectionCannotExceedReadBudget() throws {
        var requests: [Int] = []
        XCTAssertThrowsError(try BackupInputSafety.readChunks(maximumBytes: 8) { requested in
            requests.append(requested)
            return Data(repeating: 0, count: requests.count == 1 ? 8 : 1)
        }) { XCTAssertEqual($0 as? BackupInputError, .fileTooLarge(8)) }
        XCTAssertEqual(requests, [9, 1])
    }

    func testSymlinkAndDirectoryAreRejected() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let file = root.appendingPathComponent("source")
        let link = root.appendingPathComponent("link")
        try Data("synthetic".utf8).write(to: file)
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: file)
        for url in [root, link] {
            XCTAssertThrowsError(try BackupInputSafety.read(url, maximumBytes: 64)) {
                XCTAssertEqual($0 as? BackupInputError, .notRegularFile)
            }
        }
    }

    func testCountsAreCheckedBeforeMaterializingRecordArrays() throws {
        let data = try JSONSerialization.data(withJSONObject: ["patients": Array(repeating: NSNull(), count: 6)])
        XCTAssertThrowsError(try BackupInputSafety.validateMetadata(data, maximumEntries: 5)) {
            XCTAssertEqual($0 as? BackupInputError, .tooManyEntries)
        }
        try BackupInputSafety.validateMetadata(data, maximumEntries: 6)
    }

    func testReferenceCountsShareTheRecordBudget() throws {
        let data = try JSONSerialization.data(withJSONObject: [
            "cdlCases": [["attachments": ["one", "two"], "handoffProofAttachments": ["three"]]],
            "imageFilenames": ["one"]
        ])
        try BackupInputSafety.validateMetadata(data, maximumEntries: 5)
        XCTAssertThrowsError(try BackupInputSafety.validateMetadata(data, maximumEntries: 4)) {
            XCTAssertEqual($0 as? BackupInputError, .tooManyEntries)
        }
    }
}
