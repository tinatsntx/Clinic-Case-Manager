import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class LabWorkLogStoreMigrationTests: XCTestCase {
    func testLegacyLabWorkLogStoreOpensWithCurrentSchema() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("LabWorkMigration-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let legacyURL = directory.appendingPathComponent("legacy.store")
        let upgradedURL = directory.appendingPathComponent("upgraded.store")
        let id = UUID()
        try autoreleasepool {
            let schema = Schema([LegacyLabWorkLogStoreFixture.LabWorkLog.self])
            let container = try ModelContainer(for: schema, configurations: ModelConfiguration(schema: schema, url: legacyURL))
            let context = ModelContext(container)
            context.insert(LegacyLabWorkLogStoreFixture.LabWorkLog(id: id))
            try context.save()
        }
        for suffix in ["", "-wal"] {
            let source = URL(fileURLWithPath: legacyURL.path + suffix)
            if FileManager.default.fileExists(atPath: source.path) {
                try FileManager.default.copyItem(at: source, to: URL(fileURLWithPath: upgradedURL.path + suffix))
            }
        }
        let container = try ModelContainer(for: LabWorkLog.self, configurations: ModelConfiguration(url: upgradedURL))
        let context = ModelContext(container)
        let rows = try context.fetch(FetchDescriptor<LabWorkLog>())
        let row = try XCTUnwrap(rows.first)
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(row.id, id)
        XCTAssertEqual(row.patientDisplayKey, "SYNTHETIC S 0000")
        XCTAssertNil(row.panColorName)
        XCTAssertNil(row.doctorNotifiedAt)
        XCTAssertNil(row.doctorNotifiedRecipients)
        XCTAssertNil(row.doctorNotifiedCompletionAt)
        row.panColorName = "Green"
        try context.save()
        XCTAssertEqual(try ModelContext(container).fetch(FetchDescriptor<LabWorkLog>()).first?.panColorName, "Green")
    }
}

enum LegacyLabWorkLogStoreFixture {
    @Model
    final class LabWorkLog {
        @Attribute(.unique) var id: UUID
        var createdAt: Date
        var updatedAt: Date
        var receivedAt: Date
        var startedAt: Date?
        var pausedAt: Date?
        var pausedDurationSeconds: Double?
        var pauseIntervalRecords: [String]?
        var batchWorkCount: Int?
        var taskStepTimingRecords: [String]?
        var activeTaskStepKey: String?
        var activeTaskStepStartedAt: Date?
        var autoResumeAt: Date?
        var completedAt: Date?
        var dueAt: Date?
        var doctorName: String
        var patientDisplayKey: String
        var patientRecordID: UUID?
        var taskTypeKeys: [String]
        var primaryTaskTypeKey: String?
        var workUnitCount: Int?
        var statusKey: String
        var instructionNote: String?
        var linkedCDLCaseNumber: String?
        var createdByTech: String?
        var completedByTech: String?
        var sourceKey: String
        var cardPhotoRelativePath: String?
        var isArchived: Bool

        init(id: UUID) {
            self.id = id
            self.createdAt = Date(timeIntervalSince1970: 1_790_000_000)
            self.updatedAt = Date(timeIntervalSince1970: 1_790_000_000)
            self.receivedAt = Date(timeIntervalSince1970: 1_790_000_000)
            self.startedAt = nil
            self.pausedAt = nil
            self.pausedDurationSeconds = nil
            self.pauseIntervalRecords = nil
            self.batchWorkCount = nil
            self.taskStepTimingRecords = nil
            self.activeTaskStepKey = nil
            self.activeTaskStepStartedAt = nil
            self.autoResumeAt = nil
            self.completedAt = nil
            self.dueAt = nil
            self.doctorName = "Sample Alpha"
            self.patientDisplayKey = "SYNTHETIC S 0000"
            self.patientRecordID = nil
            self.taskTypeKeys = ["customTray"]
            self.primaryTaskTypeKey = nil
            self.workUnitCount = nil
            self.statusKey = "received"
            self.instructionNote = nil
            self.linkedCDLCaseNumber = nil
            self.createdByTech = nil
            self.completedByTech = nil
            self.sourceKey = "inHouseLab"
            self.cardPhotoRelativePath = nil
            self.isArchived = false
        }
    }
}
