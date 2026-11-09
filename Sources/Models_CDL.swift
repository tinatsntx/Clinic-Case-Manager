import Foundation
import SwiftData

@Model
final class CDLCaseLog: Identifiable {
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
    var photoRecords: [String]?
    /// Shared by every separate case row that ships to the lab as one combo
    /// (same patient, sent together). Nil when the case stands alone.
    var comboGroupId: String?
    var createdAt: Date
    var updatedAt: Date

    init(id: UUID = UUID(),
         date: Date = .now,
         direction: String,
         status: String,
         provider: String,
         patientId: String,
         caseType: String,
         priority: String = "routine",
         sentToCdlAt: Date? = nil,
         receivedFromCdlAt: Date? = nil,
         completedAt: Date? = nil,
         notes: String? = nil,
         label: String? = nil,
         digitalCase: Bool? = nil,
         deliveryMode: String? = nil,
         labName: String? = nil,
         docCaseId: String? = nil,
         product: String? = nil,
         tooth: String? = nil,
         shade: String? = nil,
         shipDate: Date? = nil,
         estimatedArrivalAtCdl: Date? = nil,
         requestedReturnDate: Date? = nil,
         nextWalkoverDate: Date? = nil,
         cdlLastStatusRequestSentAt: Date? = nil,
         cdlFollowUpResponseSummary: String? = nil,
         cdlPromisedReturnDate: Date? = nil,
         cdlFollowUpAfterDate: Date? = nil,
         cdlFollowUpRecordedAt: Date? = nil,
         cdlPartialReturnRecords: [String]? = nil,
         rxInstructionsRaw: String? = nil,
         chartingNotesRaw: String? = nil,
         needsReview: Bool = false,
         attachments: [String]? = nil,
         handoffBatchCode: String? = nil,
         handoffDeliveredAt: Date? = nil,
         handoffDeliveredTo: String? = nil,
         handoffBoxCount: Int? = nil,
         handoffNote: String? = nil,
         handoffProofAttachments: [String]? = nil,
         photoRecords: [String]? = nil,
         comboGroupId: String? = nil,
         createdAt: Date = .now,
         updatedAt: Date = .now) {

        self.id = id
        self.date = date
        self.direction = direction
        self.status = status
        self.provider = provider
        self.patientId = patientId
        self.caseType = caseType
        self.priority = priority
        self.sentToCdlAt = sentToCdlAt
        self.receivedFromCdlAt = receivedFromCdlAt
        self.completedAt = completedAt
        self.notes = notes
        self.label = label
        self.digitalCase = digitalCase
        self.deliveryMode = deliveryMode
        self.labName = CDLCaseLog.normalizedLabName(labName)
        self.docCaseId = docCaseId
        self.product = product
        self.tooth = tooth
        self.shade = shade
        self.shipDate = shipDate
        self.estimatedArrivalAtCdl = estimatedArrivalAtCdl
        self.requestedReturnDate = requestedReturnDate
        self.nextWalkoverDate = nextWalkoverDate
        self.cdlLastStatusRequestSentAt = cdlLastStatusRequestSentAt
        self.cdlFollowUpResponseSummary = CDLCaseLog.trimmedValue(cdlFollowUpResponseSummary)
        self.cdlPromisedReturnDate = cdlPromisedReturnDate
        self.cdlFollowUpAfterDate = cdlFollowUpAfterDate
        self.cdlFollowUpRecordedAt = cdlFollowUpRecordedAt
        self.cdlPartialReturnRecords = cdlPartialReturnRecords
        self.rxInstructionsRaw = rxInstructionsRaw
        self.chartingNotesRaw = chartingNotesRaw
        self.needsReview = needsReview
        self.attachments = attachments
        self.handoffBatchCode = CDLCaseLog.trimmedValue(handoffBatchCode)
        self.handoffDeliveredAt = handoffDeliveredAt
        self.handoffDeliveredTo = CDLCaseLog.trimmedValue(handoffDeliveredTo)
        self.handoffBoxCount = handoffBoxCount
        self.handoffNote = CDLCaseLog.trimmedValue(handoffNote)
        self.handoffProofAttachments = handoffProofAttachments
        self.photoRecords = photoRecords
        self.comboGroupId = CDLCaseLog.trimmedValue(comboGroupId)
        self.createdAt = createdAt
        self.updatedAt = updatedAt

        let ymd = CDLCaseLog.isoDayFormatter.string(from: date)
        self.caseKey = "\(ymd) | \(patientId) | \(provider) | \(caseType)".lowercased()
    }

    static let isoDayFormatter: DateFormatter = {
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = "yyyy-MM-dd"
        return df
    }()

    static let defaultLabName = "CDL"

    static func normalizedLabName(_ value: String?) -> String? {
        trimmedValue(value)
    }

    static func trimmedValue(_ value: String?) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    var resolvedLabName: String {
        CDLCaseLog.normalizedLabName(labName) ?? CDLCaseLog.defaultLabName
    }

    static func isWalkoverDeliveryMode(_ value: String?) -> Bool {
        let normalized = (value ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        return normalized == "walk-over"
            || normalized == "walkover"
            || normalized == "walk over"
            || normalized == "hand-carry"
            || normalized == "hand carry"
    }

    var isWalkoverDelivery: Bool {
        CDLCaseLog.isWalkoverDeliveryMode(deliveryMode)
    }

    var hasWalkoverProof: Bool {
        guard isWalkoverDelivery else { return false }
        guard CDLCaseLog.trimmedValue(handoffBatchCode) != nil else { return false }
        guard handoffDeliveredAt != nil else { return false }
        guard CDLCaseLog.trimmedValue(handoffDeliveredTo) != nil else { return false }
        return !(handoffProofAttachments ?? []).isEmpty
    }

    var isQueuedForWalkover: Bool {
        isWalkoverDelivery
            && sentToCdlAt == nil
            && receivedFromCdlAt == nil
            && handoffDeliveredAt == nil
            && nextWalkoverDate != nil
    }

    var statusDisplayName: String {
        switch normalizedStatus {
        case "at-cdl", "at cdl", "atcdl":
            return "at \(resolvedLabName)"
        case "completed":
            return "completed"
        case "rework":
            return "rework"
        case "partial-return", "partial return", "partialreturn":
            return "partial return"
        case "intake":
            return "intake"
        default:
            return status
        }
    }

    var turnaroundDays: Double? {
        if let r = receivedFromCdlAt, let s = sentToCdlAt {
            return Double(BusinessDayCalendar.elapsedBusinessDays(from: s, to: r))
        }
        if let c = completedAt, let s = sentToCdlAt {
            return Double(BusinessDayCalendar.elapsedBusinessDays(from: s, to: c))
        }
        return nil
    }

    var isOpenForDashboard: Bool {
        normalizedStatus != "completed"
    }

    var isOverdueAtCDL: Bool {
        CDLTurnaroundPolicyService.shared.isOverdueAtCDL(self)
    }

    var normalizedStatus: String {
        status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}

enum LabelBuilder {
    static func panLabel(lastName: String, firstName: String, last4: String) -> String {
        let initial = firstName.first.map { String($0).uppercased() } ?? ""
        return "\(lastName.uppercased()) \(initial) \(last4)"
    }
}
