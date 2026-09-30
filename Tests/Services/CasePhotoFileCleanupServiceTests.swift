import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class CasePhotoFileCleanupServiceTests: XCTestCase {
    func testDeletesOnlyFilesNoSavedRecordStillUses() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let deletedCase = makeCase(attachments: ["own.jpg", "shared-case.jpg"], proof: ["proof.jpg", "shared-lab.jpg"])
        let keptCase = makeCase(attachments: ["shared-case.jpg"], proof: nil)
        let labRow = LabWorkLog(
            doctorName: "Synthetic Doctor",
            patientDisplayKey: "SYNTHETIC, A9999",
            taskTypeKeys: [LabWorkTaskType.other.rawValue]
        )
        labRow.cardPhotoRelativePath = "shared-lab.jpg"
        context.insert(deletedCase)
        context.insert(keptCase)
        context.insert(labRow)
        try context.save()

        let photoFiles = CasePhotoFileCleanupService.photoFilenames(of: deletedCase)
        context.delete(deletedCase)
        try context.save()
        var removed: [String] = []
        let count = CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(photoFiles, in: context) { removed.append($0) }

        XCTAssertEqual(photoFiles, ["own.jpg", "shared-case.jpg", "proof.jpg", "shared-lab.jpg"])
        XCTAssertEqual(count, 2)
        XCTAssertEqual(removed, ["own.jpg", "proof.jpg"])
    }

    func testKeepsFilesWhileTheCaseIsStillSaved() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase(attachments: ["still-used.jpg"], proof: nil)
        context.insert(row)
        try context.save()
        var removed: [String] = []

        CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(["still-used.jpg"], in: context) { removed.append($0) }

        XCTAssertTrue(removed.isEmpty)
    }

    private func makeCase(attachments: [String]?, proof: [String]?) -> CDLCaseLog {
        CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Synthetic Doctor",
            patientId: "SYNTHETIC, A9999",
            caseType: "Crown",
            attachments: attachments,
            handoffProofAttachments: proof
        )
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self, CaseRecord.self, TaskItem.self,
            CaseNote.self, Appointment.self, CDLCaseLog.self,
            LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }
}
