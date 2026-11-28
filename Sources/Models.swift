import Foundation
import SwiftData

// MARK: - Enumerations

enum CaseStatus: String, Codable, CaseIterable, Identifiable {
    case intake, active, closed
    var id: String { rawValue }
}

enum TaskStatus: String, Codable, CaseIterable, Identifiable {
    case pending, inProgress, completed, canceled
    var id: String { rawValue }
}

enum RiskLevel: String, Codable, CaseIterable, Identifiable {
    case low, medium, high
    var id: String { rawValue }
}

// MARK: - Models (SwiftData)

@Model
final class Patient: Identifiable {
    @Attribute(.unique) var id: UUID
    var firstName: String
    var lastName: String
    var last4: String = ""
    var clinicDisplayKey: String?
    var dateOfBirth: Date
    var phone: String?
    var email: String?
    var insurance: String?
    var risk: String
    var createdAt: Date
    var updatedAt: Date

    init(id: UUID = UUID(),
         firstName: String,
         lastName: String,
         last4: String = "",
         dateOfBirth: Date = Date(timeIntervalSince1970: 0),
         phone: String? = nil,
         email: String? = nil,
         insurance: String? = nil,
         risk: RiskLevel = .low,
         createdAt: Date = .now,
         updatedAt: Date = .now) {
        self.id = id
        self.firstName = firstName
        self.lastName = lastName
        self.last4 = last4
        self.dateOfBirth = dateOfBirth
        self.phone = phone
        self.email = email
        self.insurance = insurance
        self.risk = risk.rawValue
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

    var riskLevel: RiskLevel {
        get { RiskLevel(rawValue: risk) ?? .low }
        set { risk = newValue.rawValue }
    }

    func updateDisplayIdentity(firstName: String? = nil, lastName: String? = nil, last4: String? = nil) {
        let first = firstName ?? self.firstName
        let last = lastName ?? self.lastName
        let suffix = last4 ?? self.last4
        guard first != self.firstName || last != self.lastName || suffix != self.last4 else { return }
        self.firstName = first
        self.lastName = last
        self.last4 = suffix
        clinicDisplayKey = nil
    }

    func deleteFromPhone(in context: ModelContext) throws {
        let tasks = try context.fetch(FetchDescriptor<TaskItem>())
        let notes = try context.fetch(FetchDescriptor<CaseNote>())
        let appointments = try context.fetch(FetchDescriptor<Appointment>())
        let labRows = try context.fetch(FetchDescriptor<LabWorkLog>())
        // Keep task and patient sidecar entries so the next pull can hold the deletions.
        for task in tasks where task.patientID == id { context.delete(task) }
        for note in notes where note.patientID == id { context.delete(note) }
        for appointment in appointments where appointment.patientID == id { context.delete(appointment) }
        for row in labRows where row.patientRecordID == id { row.patientRecordID = nil }
        context.delete(self)
    }

    var displayLabel: String {
        if let clinicDisplayKey { return clinicDisplayKey }
        let last = lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let initial = firstName.trimmingCharacters(in: .whitespacesAndNewlines).first.map { String($0).uppercased() } ?? ""
        let suffix = last4.trimmingCharacters(in: .whitespacesAndNewlines)
        return [last, initial, suffix].filter { !$0.isEmpty }.joined(separator: " ")
    }

    var fullName: String {
        let first = firstName.trimmingCharacters(in: .whitespacesAndNewlines)
        let last = lastName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !first.isEmpty && !last.isEmpty {
            return "\(first) \(last)"
        }
        return displayLabel
    }
}

@Model
final class CaseRecord: Identifiable {
    @Attribute(.unique) var id: UUID
    var patientID: UUID
    var title: String
    var status: String
    var openedAt: Date
    var closedAt: Date?

    init(id: UUID = UUID(),
         patientID: UUID,
         title: String,
         status: CaseStatus = .intake,
         openedAt: Date = .now,
         closedAt: Date? = nil) {
        self.id = id
        self.patientID = patientID
        self.title = title
        self.status = status.rawValue
        self.openedAt = openedAt
        self.closedAt = closedAt
    }

    var caseStatus: CaseStatus {
        get { CaseStatus(rawValue: status) ?? .intake }
        set { status = newValue.rawValue }
    }
}

@Model
final class TaskItem: Identifiable {
    @Attribute(.unique) var id: UUID
    var patientID: UUID?
    var title: String
    var dueDate: Date?
    var status: String
    var createdAt: Date
    var updatedAt: Date

    init(id: UUID = UUID(),
         patientID: UUID? = nil,
         title: String,
         dueDate: Date? = nil,
         status: TaskStatus = .pending,
         createdAt: Date = .now,
         updatedAt: Date = .now) {
        self.id = id
        self.patientID = patientID
        self.title = title
        self.dueDate = dueDate
        self.status = status.rawValue
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

    var taskStatus: TaskStatus {
        get { TaskStatus(rawValue: status) ?? .pending }
        set { status = newValue.rawValue }
    }
}

@Model
final class CaseNote: Identifiable {
    @Attribute(.unique) var id: UUID
    var patientID: UUID?
    var text: String
    var createdAt: Date

    init(id: UUID = UUID(),
         patientID: UUID? = nil,
         text: String,
         createdAt: Date = .now) {
        self.id = id
        self.patientID = patientID
        self.text = text
        self.createdAt = createdAt
    }
}

@Model
final class Appointment: Identifiable {
    @Attribute(.unique) var id: UUID
    var patientID: UUID?
    var startsAt: Date
    var location: String?
    var purpose: String?

    init(id: UUID = UUID(),
         patientID: UUID? = nil,
         startsAt: Date,
         location: String? = nil,
         purpose: String? = nil) {
        self.id = id
        self.patientID = patientID
        self.startsAt = startsAt
        self.location = location
        self.purpose = purpose
    }
}

// MARK: - Helpers

extension Patient {
    var age: Int {
        let cal = Calendar.current
        let c = cal.dateComponents([.year], from: dateOfBirth, to: Date())
        return c.year ?? 0
    }
}
