import Foundation

/// The editable Case Detail form, independent of SwiftData and its autosave.
struct CDLCaseDetailFields: Equatable {
    struct Workflow: Equatable {
        var direction: String
        var status: String
        var receivedFromCdlAt: Date?
        var completedAt: Date?
    }

    struct Merge {
        let fields: CDLCaseDetailFields
        let conflicts: [String]
    }

    var patientId: String
    var provider: String
    var caseType: String
    var workflow: Workflow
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
    var requestedReturnDate: Date?
    var cdlFollowUpResponseSummary: String?
    var cdlPromisedReturnDate: Date?
    var cdlFollowUpAfterDate: Date?
    var cdlFollowUpRecordedAt: Date?
    var notes: String?

    init(row: CDLCaseLog) {
        patientId = row.patientId
        provider = row.provider
        caseType = row.caseType
        workflow = Workflow(
            direction: row.direction, status: row.status,
            receivedFromCdlAt: row.receivedFromCdlAt, completedAt: row.completedAt
        )
        docCaseId = row.docCaseId
        doctorNumber = row.doctorNumber
        labName = row.labName
        product = row.product
        tooth = row.tooth
        shade = row.shade
        digitalCase = row.digitalCase
        deliveryMode = row.deliveryMode
        priority = row.priority
        sentToCdlAt = row.sentToCdlAt
        requestedReturnDate = row.requestedReturnDate
        cdlFollowUpResponseSummary = row.cdlFollowUpResponseSummary
        cdlPromisedReturnDate = row.cdlPromisedReturnDate
        cdlFollowUpAfterDate = row.cdlFollowUpAfterDate
        cdlFollowUpRecordedAt = row.cdlFollowUpRecordedAt
        notes = row.notes
    }

    /// On a conflict, the result keeps the stored value so it can also be used to reload the form.
    func merging(draft: Self, since base: Self) -> Merge {
        var merged = self
        var conflicts: [String] = []

        func merge<Value: Equatable>(_ field: WritableKeyPath<Self, Value>, _ label: String) {
            let edited = draft[keyPath: field]
            let original = base[keyPath: field]
            let stored = self[keyPath: field]
            guard edited != original, edited != stored else { return }
            if stored == original {
                merged[keyPath: field] = edited
            } else {
                conflicts.append(label)
            }
        }

        merge(\.patientId, "Patient ID")
        merge(\.provider, "Provider")
        merge(\.caseType, "Case Type")
        merge(\.docCaseId, "CN number")
        merge(\.doctorNumber, "Doctor number")
        merge(\.labName, "Lab")
        merge(\.product, "Product")
        merge(\.tooth, "Tooth")
        merge(\.shade, "Shade")
        merge(\.digitalCase, "Digital Case")
        merge(\.deliveryMode, "Delivery Mode")
        merge(\.priority, "Priority")
        merge(\.sentToCdlAt, "Sent to Lab")
        merge(\.requestedReturnDate, "Requested return")
        merge(\.cdlFollowUpResponseSummary, "CDL response")
        merge(\.cdlPromisedReturnDate, "Promised return")
        merge(\.cdlFollowUpAfterDate, "Follow-up after")
        merge(\.cdlFollowUpRecordedAt, "Follow-up recorded at")
        merge(\.notes, "Notes")
        merge(\.workflow, "Status")
        return Merge(fields: merged, conflicts: conflicts)
    }

    func apply(to row: CDLCaseLog) {
        row.direction = workflow.direction
        row.status = workflow.status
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
        row.receivedFromCdlAt = workflow.receivedFromCdlAt
        row.completedAt = workflow.completedAt
        row.requestedReturnDate = requestedReturnDate
        row.cdlFollowUpResponseSummary = cdlFollowUpResponseSummary
        row.cdlPromisedReturnDate = cdlPromisedReturnDate
        row.cdlFollowUpAfterDate = cdlFollowUpAfterDate
        row.cdlFollowUpRecordedAt = cdlFollowUpRecordedAt
        row.notes = notes
    }
}
