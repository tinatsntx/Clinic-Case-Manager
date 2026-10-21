import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

/// Opens an on-disk store written by an older `CDLCaseLog` shape with the
/// current schema, the way an app update opens the clinic's saved store.
/// If automatic migration fails there, the app falls back to temporary
/// memory mode, so this must stay green whenever a field is added.
final class CDLCaseLogStoreMigrationTests: XCTestCase {
    func testLegacyShapedStoreOpensWithCurrentSchema() throws {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("CDLCaseLogStoreMigration-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let legacyStoreURL = directory.appendingPathComponent("legacy.store", isDirectory: false)
        let upgradedStoreURL = directory.appendingPathComponent("upgraded.store", isDirectory: false)
        let caseID = UUID()

        try autoreleasepool {
            let legacySchema = Schema([LegacyCDLCaseLogStoreFixture.CDLCaseLog.self])
            let legacyContainer = try ModelContainer(
                for: legacySchema,
                configurations: ModelConfiguration(schema: legacySchema, url: legacyStoreURL)
            )
            let legacyContext = ModelContext(legacyContainer)
            legacyContext.insert(
                LegacyCDLCaseLogStoreFixture.CDLCaseLog(
                    id: caseID,
                    docCaseId: "LEGACY-1",
                    attachments: ["legacy-photo.jpg"]
                )
            )
            try legacyContext.save()
        }

        // Open a copy so no connection from the legacy container can touch
        // the file being migrated. SQLite rebuilds the -shm index on open.
        for suffix in ["", "-wal"] {
            let source = URL(fileURLWithPath: legacyStoreURL.path + suffix)
            guard FileManager.default.fileExists(atPath: source.path) else { continue }
            try FileManager.default.copyItem(at: source, to: URL(fileURLWithPath: upgradedStoreURL.path + suffix))
        }

        let container = try ModelContainer(
            for: Patient.self,
            CaseRecord.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            LabWorkLog.self,
            DoctorContact.self,
            DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(url: upgradedStoreURL)
        )
        let context = ModelContext(container)
        let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())

        XCTAssertEqual(rows.count, 1)
        let row = try XCTUnwrap(rows.first)
        XCTAssertEqual(row.id, caseID)
        XCTAssertEqual(row.docCaseId, "LEGACY-1")
        XCTAssertEqual(row.patientId, "SYNTHETIC, S0001")
        XCTAssertEqual(row.attachments, ["legacy-photo.jpg"])
        XCTAssertNil(row.photoRecords)
        XCTAssertNil(row.qcChecks)
        row.qcChecks = CDLCaseQCCheckService.setting(
            itemKey: "doctor_case_id", phase: .incoming, state: .pass, photos: [], note: "Checked directly",
            actor: "Synthetic Tech", values: nil, row: row
        )
        XCTAssertNotNil(row.qcChecks)

        XCTAssertTrue(
            CDLCasePhotoRecordService.appendRecord(
                filename: "legacy-photo.jpg",
                kind: .received,
                recordedAt: Date(timeIntervalSince1970: 1_790_000_000),
                to: row
            )
        )
        try context.save()
        let reread = try ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(reread.first.map { CDLCasePhotoRecordService.records(for: $0).map(\.filename) }, ["legacy-photo.jpg"])
        XCTAssertEqual(reread.first?.qcChecks, row.qcChecks)
    }
}

/// `CDLCaseLog` as stored before `photoRecords` existed. SwiftData names the
/// entity after the class, so this matches the app's entity.
enum LegacyCDLCaseLogStoreFixture {
    @Model
    final class CDLCaseLog {
        @Attribute(.unique) var id: UUID
        var date: Date
        var direction: String
        var status: String
        var provider: String
        var patientId: String
        var caseType: String
        var priority: String
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var notes: String?
        var caseKey: String
        var label: String?
        var digitalCase: Bool?
        var deliveryMode: String?
        var labName: String?
        var docCaseId: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var shipDate: Date?
        var estimatedArrivalAtCdl: Date?
        var requestedReturnDate: Date?
        var nextWalkoverDate: Date?
        var cdlLastStatusRequestSentAt: Date?
        var cdlFollowUpResponseSummary: String?
        var cdlPromisedReturnDate: Date?
        var cdlFollowUpAfterDate: Date?
        var cdlFollowUpRecordedAt: Date?
        var cdlPartialReturnRecords: [String]?
        var rxInstructionsRaw: String?
        var chartingNotesRaw: String?
        var needsReview: Bool
        var attachments: [String]?
        var handoffBatchCode: String?
        var handoffDeliveredAt: Date?
        var handoffDeliveredTo: String?
        var handoffBoxCount: Int?
        var handoffNote: String?
        var handoffProofAttachments: [String]?
        var createdAt: Date
        var updatedAt: Date

        init(id: UUID, docCaseId: String, attachments: [String]) {
            let timestamp = Date(timeIntervalSince1970: 1_789_000_000)
            self.id = id
            self.date = timestamp
            self.direction = "Incoming"
            self.status = "completed"
            self.provider = "Synthetic Provider"
            self.patientId = "SYNTHETIC, S0001"
            self.caseType = "Crown"
            self.priority = "routine"
            self.sentToCdlAt = timestamp
            self.receivedFromCdlAt = timestamp
            self.completedAt = timestamp
            self.notes = nil
            self.caseKey = "legacy | synthetic, s0001 | synthetic provider | crown"
            self.label = nil
            self.digitalCase = nil
            self.deliveryMode = nil
            self.labName = "CDL"
            self.docCaseId = docCaseId
            self.product = nil
            self.tooth = nil
            self.shade = nil
            self.shipDate = nil
            self.estimatedArrivalAtCdl = nil
            self.requestedReturnDate = nil
            self.nextWalkoverDate = nil
            self.cdlLastStatusRequestSentAt = nil
            self.cdlFollowUpResponseSummary = nil
            self.cdlPromisedReturnDate = nil
            self.cdlFollowUpAfterDate = nil
            self.cdlFollowUpRecordedAt = nil
            self.cdlPartialReturnRecords = nil
            self.rxInstructionsRaw = nil
            self.chartingNotesRaw = nil
            self.needsReview = false
            self.attachments = attachments
            self.handoffBatchCode = nil
            self.handoffDeliveredAt = nil
            self.handoffDeliveredTo = nil
            self.handoffBoxCount = nil
            self.handoffNote = nil
            self.handoffProofAttachments = nil
            self.createdAt = timestamp
            self.updatedAt = timestamp
        }
    }
}
