import Foundation
import SwiftData

@MainActor
final class RuleBasedAgentService: ObservableObject, AgentService {

    func respond(to text: String, patients: [Patient], in context: ModelContext) async -> String {
        let input = text.trimmingCharacters(in: .whitespacesAndNewlines)

        if let reply = handleSearch(input, patients: patients, context: context) { return reply }
        if let reply = handleFollowUp(input, patients: patients, context: context) { return reply }
        if let reply = handleCreateTask(input, patients: patients, context: context) { return reply }
        if let reply = handleAddNote(input, patients: patients, context: context) { return reply }
        if let reply = handleScheduleAppointment(input, patients: patients, context: context) { return reply }

        return """
        I couldn't parse that instruction. Try one of these:
        - search case CN870254-1
        - find doctor PHU TRAN
        - follow up with DOE J 1234 in 3 days about lab results
        - create task call DOE J 1234 tomorrow
        - add note for DOE J 1234: discussed benefits application
        - schedule appointment for DOE J 1234 on 2026-11-05 14:00 at Clinic A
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

    // MARK: Search

    private func handleSearch(_ text: String, patients: [Patient], context: ModelContext) -> String? {
        let lower = text.lowercased()
        let prefixes = ["search", "find", "lookup", "look up", "show"]
        guard prefixes.contains(where: { lower.hasPrefix($0) }) else { return nil }

        let query = searchQueryText(from: text).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else {
            return "Tell me what to search for, for example: search case CN870254-1"
        }

        let normalizedQuery = normalize(query)
        guard !normalizedQuery.isEmpty else {
            return "Search text must include letters or numbers."
        }

        let domainSpecified =
            lower.contains("case")
            || lower.contains("cdl")
            || lower.contains("task")
            || lower.contains("patient")
            || lower.contains("doctor")
            || lower.contains("provider")

        let searchCases = !domainSpecified || lower.contains("case") || lower.contains("cdl")
        let searchTasks = !domainSpecified || lower.contains("task")
        let searchPatients = !domainSpecified || lower.contains("patient")
        let searchDoctors = !domainSpecified || lower.contains("doctor") || lower.contains("provider")

        var lines: [String] = []

        if searchCases {
            if let caseLines = caseSearchLines(query: normalizedQuery, context: context), !caseLines.isEmpty {
                lines.append("Cases")
                lines.append(contentsOf: caseLines)
                lines.append("")
            }
        }

        if searchTasks {
            if let taskLines = taskSearchLines(query: normalizedQuery, context: context), !taskLines.isEmpty {
                lines.append("Tasks")
                lines.append(contentsOf: taskLines)
                lines.append("")
            }
        }

        if searchPatients {
            let patientLines = patients
                .filter { patient in
                    let haystack = [patient.displayLabel, patient.fullName].map(normalize).joined()
                    return haystack.contains(normalizedQuery)
                }
                .prefix(5)
                .map { "- \($0.displayLabel)" }

            if !patientLines.isEmpty {
                lines.append("Patients")
                lines.append(contentsOf: patientLines)
                lines.append("")
            }
        }

        if searchDoctors {
            if let doctorLines = doctorSearchLines(query: normalizedQuery, context: context), !doctorLines.isEmpty {
                lines.append("Doctors")
                lines.append(contentsOf: doctorLines)
                lines.append("")
            }
        }

        while lines.last == "" {
            lines.removeLast()
        }
        if lines.isEmpty {
            return "No matches found for \"\(query)\"."
        }
        return lines.joined(separator: "\n")
    }

    private func searchQueryText(from text: String) -> String {
        let withoutCommand = text.replacingOccurrences(
            of: #"(?i)^\s*(search|find|lookup|look up|show)\s*"#,
            with: "",
            options: .regularExpression
        )
        return withoutCommand.replacingOccurrences(
            of: #"(?i)^\s*(case|cdl|task|patient|doctor|provider)\s+"#,
            with: "",
            options: .regularExpression
        )
    }

    private func caseSearchLines(query: String, context: ModelContext) -> [String]? {
        guard let rows = try? context.fetch(FetchDescriptor<CDLCaseLog>()) else { return nil }
        let matches = rows.filter { row in
            let haystack = [
                row.docCaseId ?? "",
                row.patientId,
                row.provider,
                row.caseType,
                row.product ?? "",
                row.status
            ]
            .map(normalize)
            .joined(separator: "|")
            return haystack.contains(query) ||
                CDLCaseSearchService.caseNumberMatches(query: query, docCaseId: row.docCaseId)
        }
        .sorted { $0.updatedAt > $1.updatedAt }
        .prefix(5)

        return matches.map { row in
            let caseID = row.docCaseId?.trimmingCharacters(in: .whitespacesAndNewlines)
            let displayCase = (caseID?.isEmpty == false ? caseID! : "CASE-\(row.id.uuidString.prefix(6).uppercased())")
            return "- \(displayCase) | \(row.provider) | \(row.statusDisplayName)"
        }
    }

    private func taskSearchLines(query: String, context: ModelContext) -> [String]? {
        guard let rows = try? context.fetch(FetchDescriptor<TaskItem>()) else { return nil }
        let matches = rows.filter { row in
            let haystack = normalize(row.title)
            return haystack.contains(query)
        }
        .sorted { $0.updatedAt > $1.updatedAt }
        .prefix(5)

        return matches.map { row in
            let due = row.dueDate?.formatted(date: .abbreviated, time: .omitted) ?? "No due date"
            return "- \(row.title) | \(row.status) | \(due)"
        }
    }

    private func doctorSearchLines(query: String, context: ModelContext) -> [String]? {
        guard let rows = try? context.fetch(FetchDescriptor<DoctorContact>()) else { return nil }
        let matches = rows.filter { row in
            let haystack = [row.name, row.emailTo, row.emailCC ?? ""]
                .map(normalize)
                .joined(separator: "|")
            return haystack.contains(query)
        }
        .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        .prefix(5)

        return matches.map { row in
            let to = row.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Email not set" : row.emailTo
            return "- \(row.name) | \(to)"
        }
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
