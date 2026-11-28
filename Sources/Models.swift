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
        self.last4 = Self.isValidLast4(last4) ? last4 : ""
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

    static func isValidLast4(_ value: String) -> Bool {
        value.utf8.count == 4 && value.utf8.allSatisfy { (48...57).contains($0) }
    }

    static func last4Input(_ value: String) -> String {
        String(decoding: value.utf8.filter { (48...57).contains($0) }.prefix(4), as: UTF8.self)
    }

    @discardableResult
    func updateDisplayIdentity(firstName: String? = nil, lastName: String? = nil, last4: String? = nil) -> Bool {
        let suffix = last4 ?? self.last4
        guard last4 == nil || Self.isValidLast4(suffix) else { return false }
        guard firstName.map({ $0 != self.firstName }) == true ||
                lastName.map({ $0 != self.lastName }) == true || suffix != self.last4 else { return true }

        var first = firstName ?? self.firstName
        var last = lastName ?? self.lastName
        if let clinicDisplayKey {
            if let identity = PatientCaseLinker.components(fromClinicDisplayKey: clinicDisplayKey) {
                if firstName == nil && normalizedInitial(first) != identity.firstInitial { first = identity.firstInitial }
                if lastName == nil && last.uppercased() != identity.lastName { last = identity.lastName }
            }
            guard !first.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  !last.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        }
        self.firstName = first
        self.lastName = last
        self.last4 = suffix
        clinicDisplayKey = nil
        return true
    }

    private func normalizedInitial(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1).uppercased()
    }

    enum RemovalError: LocalizedError {
        case linkedCases
        case changedSinceConfirmation

        var errorDescription: String? {
            switch self {
            case .linkedCases: return "This patient is linked to a case. Keep the patient on the phone to preserve the case link."
            case .changedSinceConfirmation: return "This patient or their linked work changed. Review it before confirming again."
            }
        }
    }

    func deleteFromPhone(in context: ModelContext, backendScope: String, removeLinkedWork: Bool = true) throws {
        let patientID = id
        var cases = FetchDescriptor<CaseRecord>(predicate: #Predicate { $0.patientID == patientID })
        cases.fetchLimit = 1
        guard try context.fetch(cases).isEmpty else { throw RemovalError.linkedCases }
        if removeLinkedWork {
            let tasks = try context.fetch(FetchDescriptor<TaskItem>()).filter { $0.patientID == id }
            let notes = try context.fetch(FetchDescriptor<CaseNote>()).filter { $0.patientID == id }
            let appointments = try context.fetch(FetchDescriptor<Appointment>()).filter { $0.patientID == id }
            let labRows = try context.fetch(FetchDescriptor<LabWorkLog>()).filter { $0.patientRecordID == id }
            for task in tasks { task.deleteFromPhone(in: context, backendScope: backendScope) }
            for note in notes { context.delete(note) }
            for appointment in appointments { context.delete(appointment) }
            for row in labRows { row.patientRecordID = nil }
        }
        DeviceRecordLocalDeletion.record(.patient, id: id, backendScope: backendScope, in: context)
        if let identity = PatientCaseLinker.removalIdentity(for: self) {
            context.insert(DeviceRecordLocalDeletion(caseIdentity: identity))
        }
        context.delete(self)
    }

    func saveEdits(save: () throws -> Void, apply: () -> Bool) throws -> Bool {
        let prior = (firstName, lastName, last4, clinicDisplayKey, risk, updatedAt, phone, email, insurance, dateOfBirth)
        guard apply() else { return false }
        do {
            try save()
            return true
        } catch {
            (firstName, lastName, last4, clinicDisplayKey, risk, updatedAt, phone, email, insurance, dateOfBirth) = prior
            throw error
        }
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
