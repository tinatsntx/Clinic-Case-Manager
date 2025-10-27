import Foundation
import SwiftData

@MainActor
final class RuleBasedAgentService: ObservableObject, AgentService {

    func respond(to text: String, patients: [Patient], in context: ModelContext) async -> String {
        // Normalize
        let input = text.trimmingCharacters(in: .whitespacesAndNewlines)

        // Try patterns in order of specificity
        if let reply = handleFollowUp(input, patients: patients, context: context) { return reply }
        if let reply = handleCreateTask(input, patients: patients, context: context) { return reply }
        if let reply = handleAddNote(input, patients: patients, context: context) { return reply }
        if let reply = handleScheduleAppointment(input, patients: patients, context: context) { return reply }

        return "I couldn't parse that instruction. Try one of these:
• follow up with John Doe in 3 days about lab results
• create task call Maria Gonzales tomorrow
• add note for John Doe: discussed benefits application
• schedule appointment for Maria Gonzales on 2025-11-05 14:00 at Clinic A"
    }

    private func findPatient(named name: String?, patients: [Patient]) -> Patient? {
        guard let name = name else { return nil }
        let parts = name.split(separator: " ")
        if parts.count >= 2 {
            let first = parts.first!.lowercased()
            let last = parts.last!.lowercased()
            return patients.first { $0.firstName.lowercased() == first && $0.lastName.lowercased() == last }
                ?? patients.first { $0.fullName.lowercased().contains(name.lowercased()) }
        } else {
            return patients.first { $0.fullName.lowercased().contains(name.lowercased()) }
        }
    }

    private func parseRelativeDays(_ s: String) -> Int? {
        // "in 3 days", "in 1 day"
        if let groups = s.capture(regex: #"in\s+(\d+)\s+day[s]?"#) {
            return Int(groups[0])
        }
        return nil
    }

    // MARK: Follow-up

    private func handleFollowUp(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        // e.g., "follow up with John Doe in 3 days about lab results"
        guard text.lowercased().hasPrefix("follow up") else { return nil }
        let name = text.capture(regex: #"with\s+([A-Za-z]+\s+[A-Za-z]+)"#)?.first
        let days = parseRelativeDays(text) ?? 2
        let title = text.capture(regex: #"about\s+(.+)$"#)?.first ?? "Follow up"
        let due = Calendar.current.date(byAdding: .day, value: days, to: Date())

        let p = findPatient(named: name, patients: patients)
        let task = TaskItem(patientID: p?.id, title: title, dueDate: due)
        context.insert(task)
        try? context.save()
        return "✅ Created follow-up task\(p != nil ? " for \(p!.fullName)" : "") due \(due?.formatted(date: .abbreviated, time: .omitted) ?? "soon"): "\(title)"."
    }

    // MARK: Create task

    private func handleCreateTask(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        // e.g., "create task call Maria Gonzales tomorrow"
        guard text.lowercased().hasPrefix("create task") else { return nil }

        // Try to find a patient name present in text
        let patientNames = patients.map { $0.fullName }
        let matchedName = text.firstMatch(patientNames)
        let p = findPatient(named: matchedName, patients: patients)

        // Title: everything after "create task" minus date tokens and name
        var title = text.replacingOccurrences(of: "(?i)^create task\s*", with: "", options: .regularExpression)
        if let name = matchedName { title = title.replacingOccurrences(of: name, with: "").trimmingCharacters(in: .whitespaces) }

        // Due date
        var due: Date? = nil
        if text.lowercased().contains("tomorrow") {
            due = Calendar.current.date(byAdding: .day, value: 1, to: Date())
        } else if let n = parseRelativeDays(text) {
            due = Calendar.current.date(byAdding: .day, value: n, to: Date())
        } else if let iso = text.capture(regex: #"on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)"#)?.first {
            // supports "on 2025-11-05" or "on 2025-11-05 14:00"
            let df = DateFormatter()
            df.locale = Locale(identifier: "en_US_POSIX")
            df.dateFormat = iso.contains(":") ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd"
            due = df.date(from: iso)
        }

        let task = TaskItem(patientID: p?.id, title: title, dueDate: due)
        context.insert(task); try? context.save()

        if let p = p {
            return "📝 Created task for \(p.fullName)\(due != nil ? ", due \(due!.formatted(date: .abbreviated, time: .omitted))" : ""):
“\(title)”"
        } else {
            return "📝 Created general task\(due != nil ? ", due \(due!.formatted(date: .abbreviated, time: .omitted))" : ""):
“\(title)”"
        }
    }

    // MARK: Add note

    private func handleAddNote(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        // e.g., "add note for John Doe: discussed benefits application"
        guard text.lowercased().hasPrefix("add note") else { return nil }
        let name = text.capture(regex: #"for\s+([A-Za-z]+\s+[A-Za-z]+)"#)?.first
        let body = text.capture(regex: #":\s*(.+)$"#)?.first ??
                   text.replacingOccurrences(of: "(?i)^add note\s*", with: "", options: .regularExpression)

        let p = findPatient(named: name, patients: patients)
        let note = CaseNote(patientID: p?.id, text: body)
        context.insert(note); try? context.save()

        return "🗒️ Added note\(p != nil ? " for \(p!.fullName)" : ""): “\(body)”"
    }

    // MARK: Schedule appointment

    private func handleScheduleAppointment(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        // e.g., "schedule appointment for John Doe on 2025-11-05 14:00 at Clinic A"
        guard text.lowercased().hasPrefix("schedule appointment") else { return nil }
        let name = text.capture(regex: #"for\s+([A-Za-z]+\s+[A-Za-z]+)"#)?.first
        let when = text.capture(regex: #"on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)"#)?.first
        let location = text.capture(regex: #"at\s+(.+)$"#)?.first

        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        df.dateFormat = (when?.contains(":") ?? false) ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd"
        let date = when.flatMap { df.date(from: $0) } ?? Calendar.current.date(byAdding: .day, value: 7, to: .now)!

        let p = findPatient(named: name, patients: patients)
        let appt = Appointment(patientID: p?.id, startsAt: date, location: location, purpose: "Follow-up")
        context.insert(appt); try? context.save()

        return "📅 Scheduled appointment\(p != nil ? " for \(p!.fullName)" : "") on \(date.formatted(date: .abbreviated, time: .shortened))\(location != nil ? " at \(location!)" : "")."
    }
}
