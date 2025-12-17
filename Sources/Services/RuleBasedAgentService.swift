import Foundation
import SwiftData

@MainActor
final class RuleBasedAgentService: ObservableObject, AgentService {

    func respond(to text: String, patients: [Patient], in context: ModelContext) async -> String {
        let input = text.trimmingCharacters(in: .whitespacesAndNewlines)

        if let reply = handleFollowUp(input, patients: patients, context: context) { return reply }
        if let reply = handleCreateTask(input, patients: patients, context: context) { return reply }
        if let reply = handleAddNote(input, patients: patients, context: context) { return reply }
        if let reply = handleScheduleAppointment(input, patients: patients, context: context) { return reply }

        return """
        I couldn't parse that instruction. Try one of these:
        - follow up with DOE J 1234 in 3 days about lab results
        - create task call DOE J 1234 tomorrow
        - add note for DOE J 1234: discussed benefits application
        - schedule appointment for DOE J 1234 on 2025-11-05 14:00 at Clinic A
        """
    }

    private func parseRelativeDays(_ s: String) -> Int? {
        if let groups = s.capture(regex: #"in\s+(\d+)\s+day[s]?"#) {
            return Int(groups[0])
        }
        return nil
    }

    private func matchPatient(in text: String, patients: [Patient]) -> Patient? {
        let normalizedText = normalize(text)
        for patient in patients {
            if normalizedText.contains(normalize(patient.displayLabel)) {
                return patient
            }
        }
        return nil
    }

    private func normalize(_ s: String) -> String {
        s.uppercased().filter { $0.isLetter || $0.isNumber }
    }

    // MARK: Follow-up

    private func handleFollowUp(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        guard text.lowercased().hasPrefix("follow up") else { return nil }

        let patient = matchPatient(in: text, patients: patients)
        let days = parseRelativeDays(text) ?? 2
        let title = text.capture(regex: #"about\s+(.+)$"#)?.first ?? "Follow up"
        let due = Calendar.current.date(byAdding: .day, value: days, to: Date())

        let task = TaskItem(patientID: patient?.id, title: title, dueDate: due)
        context.insert(task)
        try? context.save()

        let who = patient.map { " for \($0.displayLabel)" } ?? ""
        let when = due.map { " due \($0.formatted(date: .abbreviated, time: .omitted))" } ?? ""
        return "Created follow-up task\(who)\(when): \"\(title)\"."
    }

    // MARK: Create task

    private func handleCreateTask(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        guard text.lowercased().hasPrefix("create task") else { return nil }

        let patient = matchPatient(in: text, patients: patients)

        var title = text.replacingOccurrences(of: "(?i)^create task\\s*", with: "", options: .regularExpression)
        if let label = patient?.displayLabel, !label.isEmpty {
            title = title.replacingOccurrences(of: label, with: "", options: [.caseInsensitive])
        }
        title = title.replacingOccurrences(of: #"(?i)\btomorrow\b"#, with: "", options: .regularExpression)
        title = title.replacingOccurrences(of: #"(?i)\bin\s+\d+\s+day[s]?\b"#, with: "", options: .regularExpression)
        title = title.replacingOccurrences(of: #"(?i)\bon\s+\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?\b"#, with: "", options: .regularExpression)
        title = title.replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
        title = title.trimmingCharacters(in: .whitespacesAndNewlines)

        var due: Date? = nil
        if text.lowercased().contains("tomorrow") {
            due = Calendar.current.date(byAdding: .day, value: 1, to: Date())
        } else if let n = parseRelativeDays(text) {
            due = Calendar.current.date(byAdding: .day, value: n, to: Date())
        } else if let iso = text.capture(regex: #"on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)"#)?.first {
            let df = DateFormatter()
            df.locale = Locale(identifier: "en_US_POSIX")
            df.dateFormat = iso.contains(":") ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd"
            due = df.date(from: iso)
        }

        let task = TaskItem(patientID: patient?.id, title: title, dueDate: due)
        context.insert(task)
        try? context.save()

        let who = patient.map { " for \($0.displayLabel)" } ?? ""
        let when = due.map { ", due \($0.formatted(date: .abbreviated, time: .omitted))" } ?? ""
        return "Created task\(who)\(when): \"\(title)\"."
    }

    // MARK: Add note

    private func handleAddNote(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        guard text.lowercased().hasPrefix("add note") else { return nil }

        let patient = matchPatient(in: text, patients: patients)

        var body = text.capture(regex: #":\s*(.+)$"#)?.first
            ?? text.replacingOccurrences(of: "(?i)^add note\\s*", with: "", options: .regularExpression)
        if let label = patient?.displayLabel, !label.isEmpty {
            body = body.replacingOccurrences(of: label, with: "", options: [.caseInsensitive])
        }
        body = body.replacingOccurrences(of: #"(?i)^\s*for\s+"#, with: "", options: .regularExpression)
        body = body.trimmingCharacters(in: .whitespacesAndNewlines)

        let note = CaseNote(patientID: patient?.id, text: body)
        context.insert(note)
        try? context.save()

        let who = patient.map { " for \($0.displayLabel)" } ?? ""
        return "Added note\(who): \"\(body)\"."
    }

    // MARK: Schedule appointment

    private func handleScheduleAppointment(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        guard text.lowercased().hasPrefix("schedule appointment") else { return nil }

        let patient = matchPatient(in: text, patients: patients)
        let when = text.capture(regex: #"on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)"#)?.first
        let location = text.capture(regex: #"at\s+(.+)$"#)?.first

        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = (when?.contains(":") ?? false) ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd"
        let date = when.flatMap { df.date(from: $0) } ?? Calendar.current.date(byAdding: .day, value: 7, to: .now)!

        let appt = Appointment(patientID: patient?.id, startsAt: date, location: location, purpose: "Follow-up")
        context.insert(appt)
        try? context.save()

        let who = patient.map { " for \($0.displayLabel)" } ?? ""
        let whereText = location.map { " at \($0)" } ?? ""
        return "Scheduled appointment\(who) on \(date.formatted(date: .abbreviated, time: .shortened))\(whereText)."
    }
}
