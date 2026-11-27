import Foundation

/// The editable Case Detail form, independent of SwiftData and its autosave.
struct CDLCaseDetailFields: Equatable {
    var patientId: String
    var provider: String
    var caseType: String
    var direction: String
    var status: String
    var docCaseId: String?
    var doctorNumber: String?
    var labName: String?
    var product: String?
    var tooth: String?
    var shade: String?
    var digitalCase: Bool?
    var deliveryMode: String?
    var priority: String
    var sentToCdlAt: Date?
    var receivedFromCdlAt: Date?
    var completedAt: Date?
    var requestedReturnDate: Date?
    var cdlFollowUpResponseSummary: String?
    var cdlPromisedReturnDate: Date?
    var cdlFollowUpAfterDate: Date?
    var cdlFollowUpRecordedAt: Date?
    var notes: String?

    init(row: CDLCaseLog, keepingEdits draft: Self? = nil, since baseline: Self? = nil) {
        func value<Value: Equatable>(_ field: KeyPath<Self, Value>, stored: Value) -> Value {
            if let draft, let baseline, draft[keyPath: field] != baseline[keyPath: field] {
                return draft[keyPath: field]
            }
            return stored
        }

        patientId = value(\.patientId, stored: row.patientId)
        provider = value(\.provider, stored: row.provider)
        caseType = value(\.caseType, stored: row.caseType)
        direction = value(\.direction, stored: row.direction)
        status = value(\.status, stored: row.status)
        docCaseId = value(\.docCaseId, stored: row.docCaseId)
        doctorNumber = value(\.doctorNumber, stored: row.doctorNumber)
        labName = value(\.labName, stored: row.labName)
        product = value(\.product, stored: row.product)
        tooth = value(\.tooth, stored: row.tooth)
        shade = value(\.shade, stored: row.shade)
        digitalCase = value(\.digitalCase, stored: row.digitalCase)
        deliveryMode = value(\.deliveryMode, stored: row.deliveryMode)
        priority = value(\.priority, stored: row.priority)
        sentToCdlAt = value(\.sentToCdlAt, stored: row.sentToCdlAt)
        receivedFromCdlAt = value(\.receivedFromCdlAt, stored: row.receivedFromCdlAt)
        completedAt = value(\.completedAt, stored: row.completedAt)
        requestedReturnDate = value(\.requestedReturnDate, stored: row.requestedReturnDate)
        cdlFollowUpResponseSummary = value(\.cdlFollowUpResponseSummary, stored: row.cdlFollowUpResponseSummary)
        cdlPromisedReturnDate = value(\.cdlPromisedReturnDate, stored: row.cdlPromisedReturnDate)
        cdlFollowUpAfterDate = value(\.cdlFollowUpAfterDate, stored: row.cdlFollowUpAfterDate)
        cdlFollowUpRecordedAt = value(\.cdlFollowUpRecordedAt, stored: row.cdlFollowUpRecordedAt)
        notes = value(\.notes, stored: row.notes)
    }

    func apply(to row: CDLCaseLog) {
        row.direction = direction
        row.status = status
        row.docCaseId = docCaseId
        row.doctorNumber = doctorNumber
        row.labName = labName
        row.product = product
        row.tooth = tooth
        row.shade = shade
        row.digitalCase = digitalCase
        row.deliveryMode = deliveryMode
        row.priority = priority
        row.sentToCdlAt = sentToCdlAt
        row.receivedFromCdlAt = receivedFromCdlAt
        row.completedAt = completedAt
        row.requestedReturnDate = requestedReturnDate
        row.cdlFollowUpResponseSummary = cdlFollowUpResponseSummary
        row.cdlPromisedReturnDate = cdlPromisedReturnDate
        row.cdlFollowUpAfterDate = cdlFollowUpAfterDate
        row.cdlFollowUpRecordedAt = cdlFollowUpRecordedAt
        row.notes = notes
    }
}
