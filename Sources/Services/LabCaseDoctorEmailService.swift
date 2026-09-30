import Foundation

struct LabCaseDoctorEmailDraft: Identifiable {
    let id = UUID()
    let toRecipients: [String]
    let ccRecipients: [String]
    let subject: String
    let body: String
}

enum LabCaseDoctorEmailService {
    enum RecipientResolution {
        case ready(contact: DoctorContact, to: [String], cc: [String])
        case noContact(doctorName: String)
        case noEmail(contact: DoctorContact)
        case ambiguous([DoctorContact])
    }

    static func recipientResolution(for row: LabWorkLog, contacts: [DoctorContact]) -> RecipientResolution {
        let key = DoctorDailyReportService.doctorIdentityKey(row.doctorName)
        let exact = contacts.filter { DoctorDailyReportService.doctorIdentityKey($0.name) == key && !key.isEmpty }
        let candidates: [DoctorContact]
        if !exact.isEmpty { candidates = exact }
        else {
            // Run the existing matcher for each identity before comparing its
            // score. A tied surname must be reported as ambiguous, not missing.
            let matches = contacts.filter { DoctorDailyReportService.caseMatchesDoctor(providerName: row.doctorName, doctor: $0, allDoctors: [$0]) }
            guard let bestScore = matches.map({ DoctorDailyReportService.doctorMatchScore($0.name, row.doctorName) }).max() else {
                return .noContact(doctorName: row.doctorName)
            }
            candidates = matches.filter { DoctorDailyReportService.doctorMatchScore($0.name, row.doctorName) == bestScore }
        }
        let groups = Dictionary(grouping: candidates, by: { DoctorDailyReportService.doctorIdentityKey($0.name) })
        guard groups.count == 1, let duplicates = groups.values.first else {
            return .ambiguous(candidates.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending })
        }
        let contact = duplicates.sorted(by: preferredContact).first!
        let to = DoctorDailyReportService.parseEmailList(contact.emailTo)
        guard !to.isEmpty else { return .noEmail(contact: contact) }
        return .ready(contact: contact, to: to, cc: DoctorDailyReportService.parseEmailList(contact.emailCC))
    }

    private static func preferredContact(_ lhs: DoctorContact, _ rhs: DoctorContact) -> Bool {
        let leftEmail = !DoctorDailyReportService.parseEmailList(lhs.emailTo).isEmpty
        let rightEmail = !DoctorDailyReportService.parseEmailList(rhs.emailTo).isEmpty
        if leftEmail != rightEmail { return leftEmail }
        let leftPhone = !(lhs.phone ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let rightPhone = !(rhs.phone ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if leftPhone != rightPhone { return leftPhone }
        if lhs.updatedAt != rhs.updatedAt { return lhs.updatedAt > rhs.updatedAt }
        return lhs.id.uuidString < rhs.id.uuidString
    }

    static func draft(
        for row: LabWorkLog, to: [String], cc: [String],
        taskLabel: (String) -> String, technicianName: String,
        timeZone: TimeZone = DoctorDailyReportService.defaultTimeZone, now: Date = .now
    ) -> LabCaseDoctorEmailDraft {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "MMM d, yyyy 'at' h:mm a z"
        let completedBy = LabWorkLog.trimmedValue(row.completedByTech) ?? technicianName
        var lines = [
            "Hello \(row.doctorName),", "",
            "Patient: \(row.patientDisplayKey)",
            "Work: \(row.taskTypeKeys.map(taskLabel).joined(separator: ", "))",
            "Completed: \(formatter.string(from: row.completedAt ?? now)) by \(completedBy)"
        ]
        if let number = LabWorkLog.trimmedValue(row.linkedCDLCaseNumber) { lines.append("Linked CDL case: \(number)") }
        lines += ["", "Your internal lab case is finished and ready for you.", "", "Thank you,", technicianName]
        return LabCaseDoctorEmailDraft(toRecipients: to, ccRecipients: cc, subject: "Internal lab case ready", body: lines.joined(separator: "\n"))
    }

    static func isNotifiedForCurrentCompletion(_ row: LabWorkLog) -> Bool {
        row.status == .completed && row.doctorNotifiedAt != nil && row.doctorNotifiedCompletionAt == row.completedAt
    }

    static func markNotified(_ row: LabWorkLog, recipients: [String], sentAt: Date = .now) {
        row.doctorNotifiedAt = sentAt
        row.doctorNotifiedRecipients = recipients.joined(separator: ", ")
        row.doctorNotifiedCompletionAt = row.completedAt
        row.updatedAt = sentAt
    }
}
