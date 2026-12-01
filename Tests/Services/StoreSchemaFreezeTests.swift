import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class StoreSchemaFreezeTests: XCTestCase {
    func testProductionModelPropertiesMatchPreInactiveDoctorsSchema() {
        // Frozen from the shipping model declarations at e36e68ad.
        let frozen: [String: String] = [
            "Appointment": """
                id patientID startsAt location purpose
                """,
            "CDLCaseLog": """
                id date direction status provider patientId caseType priority sentToCdlAt receivedFromCdlAt
                completedAt notes caseKey label digitalCase deliveryMode labName docCaseId product tooth shade
                shipDate estimatedArrivalAtCdl requestedReturnDate nextWalkoverDate cdlLastStatusRequestSentAt
                cdlFollowUpResponseSummary cdlPromisedReturnDate cdlFollowUpAfterDate cdlFollowUpRecordedAt
                cdlPartialReturnRecords rxInstructionsRaw chartingNotesRaw needsReview attachments
                handoffBatchCode handoffDeliveredAt handoffDeliveredTo handoffBoxCount handoffNote
                handoffProofAttachments photoRecords doctorNumber createdAt updatedAt
                """,
            "CaseNote": """
                id patientID text createdAt
                """,
            "CaseRecord": """
                id patientID title status openedAt closedAt
                """,
            "DeviceRecordLocalDeletion": """
                recordType stableID backendScope caseIdentity
                """,
            "DoctorContact": """
                id name emailTo emailCC phone sendDailyReport preferredTimezone createdAt updatedAt practice
                clinicAuthorityScope clinicAuthorityVersion clinicAuthorityFingerprint clinicAuthorityName
                clinicAuthorityValues clinicReviewReason clinicKeptOnPhoneScope linkedLocalPanColor
                """,
            "DoctorDailyReportLog": """
                id doctorID doctorName reportDate sentAt sentTo status errorMessage
                """,
            "LabWorkLog": """
                id createdAt updatedAt receivedAt startedAt pausedAt pausedDurationSeconds pauseIntervalRecords
                batchWorkCount taskStepTimingRecords activeTaskStepKey activeTaskStepStartedAt autoResumeAt
                completedAt dueAt doctorName panColorName doctorNotifiedAt doctorNotifiedRecipients
                doctorNotifiedCompletionAt patientDisplayKey patientRecordID taskTypeKeys primaryTaskTypeKey
                workUnitCount statusKey instructionNote linkedCDLCaseNumber createdByTech completedByTech
                sourceKey cardPhotoRelativePath isArchived
                """,
            "OperationalAsset": """
                id createdAt updatedAt templateKey name categoryKey statusKey manufacturer modelName
                serialNumber assetTag location systemURL vendorName serviceContact internalOwner billingOwner
                backupOwner installedAt calibrationDueAt preventiveMaintenanceDueAt serviceFollowUpAt
                warrantyExpiresAt licenseRenewsAt recordReviewDueAt serviceTicketReference repeatedIssueSummary
                repeatedIssueCount notes
                """,
            "Patient": """
                id firstName lastName last4 clinicDisplayKey dateOfBirth phone email insurance risk createdAt
                updatedAt
                """,
            "TaskItem": """
                id patientID title dueDate status createdAt updatedAt
                """,
        ]
        let schema = Schema(StoreRecoveryService.modelTypes)
        let actual = Dictionary(uniqueKeysWithValues: schema.entities.map { entity in
            (entity.name, Set(entity.properties.map { $0.name }))
        })
        let expected = frozen.mapValues { Set($0.split(whereSeparator: { $0.isWhitespace }).map(String.init)) }
        XCTAssertEqual(Set(actual.keys), Set(expected.keys))
        for (name, properties) in expected {
            XCTAssertEqual(actual[name], properties, "Persisted properties changed for \(name)")
        }
    }
}
