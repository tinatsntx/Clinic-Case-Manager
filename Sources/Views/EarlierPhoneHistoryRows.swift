import Foundation

enum EarlierHistorySection: String, CaseIterable, Identifiable, Sendable {
    case unfinished = "Unfinished lab work"
    case lab = "All earlier lab work"
    case reports = "Report history"
    case appointments = "Appointments"
    case notes = "Case notes"
    case cases = "General cases"
    case comparison = "Only in the earlier data"

    var id: Self { self }
}

struct EarlierHistoryPage: Sendable {
    var rows: [EarlierHistoryRow] = []
    var nextOffset: Int?
    var unfinishedCount: Int?
    var comparisons: [EarlierHistoryComparison] = []
}

struct EarlierHistoryComparison: Identifiable, Equatable, Sendable {
    let id: String
    var earlierOnly = 0
    var currentOnly = 0
    var shared = 0
    var sharedButDifferent = 0
}

struct EarlierHistoryPatient: Sendable {
    let name: String
    let display: String

    func matches(_ query: String) -> Bool {
        name.localizedStandardContains(query) || display.localizedStandardContains(query)
    }
}

struct EarlierHistoryRow: Identifiable, Sendable {
    struct Field: Identifiable, Sendable {
        let label: String
        let value: String
        var id: String { label }

        init?(_ label: String, _ value: String?) {
            guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
            self.label = label
            self.value = value
        }

        init?(_ label: String, date: Date?) {
            self.init(label, date?.formatted(date: .abbreviated, time: .shortened))
        }
    }

    let id: UUID
    let title: String
    let fields: [Field]

    private init(id: UUID, title: String, fields: [Field?]) {
        self.id = id
        self.title = title
        self.fields = fields.compactMap { $0 }
    }

    static func lab(_ job: LabWorkLog, patient: EarlierHistoryPatient?) -> Self {
        let tasks = job.taskTypeKeys.map { LabWorkTaskType(rawValue: $0)?.displayName ?? $0 }
        return Self(id: job.id, title: job.patientDisplayKey, fields: [
            Field("Patient name", patient?.name),
            Field("Doctor", job.doctorName),
            Field("CDL case number", job.linkedCDLCaseNumber),
            Field("Work", tasks.joined(separator: ", ")),
            Field("Instructions", job.instructionNote),
            Field("Status", LabWorkStatus(rawValue: job.statusKey)?.displayName ?? job.statusKey),
            Field("Archived", job.isArchived ? "Yes" : "No"),
            Field("Received", date: job.receivedAt),
            Field("Due", date: job.dueAt),
            Field("Started", date: job.startedAt),
            Field("Paused", date: job.pausedAt),
            Field("Completed", date: job.completedAt),
            Field("Created", date: job.createdAt),
            Field("Last updated", date: job.updatedAt)
        ])
    }

    static func report(_ log: DoctorDailyReportLog) -> Self {
        let recipients = log.sentTo.components(separatedBy: CharacterSet(charactersIn: ",;\n\r"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
            .filter { !$0.isEmpty }
        // Transport errors can echo an address even when the recipients field is hidden.
        let error = log.errorMessage?.replacingOccurrences(
            of: #"[^\s,;<>()]+@[^\s,;<>()]+"#, with: "[address hidden]", options: .regularExpression
        )
        return Self(id: log.id, title: log.doctorName, fields: [
            Field("Report date", log.reportDate.formatted(date: .abbreviated, time: .omitted)),
            Field("Sent time", date: log.sentAt),
            Field("Status", log.status),
            Field("Recipients", String(Set(recipients).count)),
            Field("Error", error)
        ])
    }

    static func appointment(_ row: Appointment, patient: String) -> Self {
        Self(id: row.id, title: patient, fields: [
            Field("Starts", date: row.startsAt),
            Field("Purpose", row.purpose),
            Field("Location", row.location),
            Field("Patient record ID", row.patientID?.uuidString),
            Field("Appointment ID", row.id.uuidString)
        ])
    }

    static func note(_ row: CaseNote, patient: String) -> Self {
        Self(id: row.id, title: patient, fields: [
            Field("Created", date: row.createdAt),
            Field("Note", row.text),
            Field("Patient record ID", row.patientID?.uuidString),
            Field("Note ID", row.id.uuidString)
        ])
    }

    static func generalCase(_ row: CaseRecord, patient: String) -> Self {
        Self(id: row.id, title: row.title, fields: [
            Field("Patient", patient),
            Field("Status", row.status),
            Field("Opened", date: row.openedAt),
            Field("Closed", date: row.closedAt),
            Field("Patient record ID", row.patientID.uuidString),
            Field("Case ID", row.id.uuidString)
        ])
    }
}
