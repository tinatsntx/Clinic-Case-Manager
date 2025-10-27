import Foundation
import SwiftData

enum Seed {
    static func shouldShowSeedBanner(in context: ModelContext) -> Bool {
        do {
            let patients = try context.fetch(FetchDescriptor<Patient>())
            return !patients.isEmpty
        } catch {
            return false
        }
    }

    static func ensureSampleDataIfNeeded(in context: ModelContext) {
        do {
            let existing = try context.fetch(FetchDescriptor<Patient>())
            if !existing.isEmpty { return }

            // Patients
            let p1 = Patient(firstName: "John", lastName: "Doe", dateOfBirth: Calendar.current.date(byAdding: .year, value: -44, to: .now)!, phone: "555-1200", email: "john.doe@example.com", insurance: "Acme Health", risk: .medium)
            let p2 = Patient(firstName: "Maria", lastName: "Gonzales", dateOfBirth: Calendar.current.date(byAdding: .year, value: -37, to: .now)!, phone: "555-2200", email: "maria.g@example.com", insurance: "Allied Care", risk: .high)
            let p3 = Patient(firstName: "Wei", lastName: "Zhang", dateOfBirth: Calendar.current.date(byAdding: .year, value: -29, to: .now)!, phone: "555-3300", email: "wei.zhang@example.com", insurance: "Sunrise Health", risk: .low)

            context.insert(p1); context.insert(p2); context.insert(p3)

            // Cases
            context.insert(CaseRecord(patientID: p1.id, title: "Benefits Enrollment", status: .active))
            context.insert(CaseRecord(patientID: p2.id, title: "Housing Support", status: .intake))
            context.insert(CaseRecord(patientID: p3.id, title: "Transportation Voucher", status: .active))

            // Tasks
            context.insert(TaskItem(patientID: p1.id, title: "Call patient about lab results", dueDate: Calendar.current.date(byAdding: .day, value: 1, to: .now)!))
            context.insert(TaskItem(patientID: p2.id, title: "Submit benefits application", dueDate: Calendar.current.date(byAdding: .day, value: 3, to: .now)!))
            context.insert(TaskItem(patientID: p3.id, title: "Arrange clinic transportation", dueDate: Calendar.current.date(byAdding: .day, value: 0, to: .now)!))

            // Notes
            context.insert(CaseNote(patientID: p1.id, text: "Patient prefers morning calls."))
            context.insert(CaseNote(patientID: p2.id, text: "Interpreter needed (Spanish)."))
            context.insert(CaseNote(patientID: p3.id, text: "Works night shifts."))

            // Appointments
            context.insert(Appointment(patientID: p1.id, startsAt: Calendar.current.date(byAdding: .day, value: 2, to: .now)!, location: "Clinic A", purpose: "Follow-up"))
            context.insert(Appointment(patientID: p2.id, startsAt: Calendar.current.date(byAdding: .day, value: 5, to: .now)!, location: "Clinic B", purpose: "Intake"))
            context.insert(Appointment(patientID: p3.id, startsAt: Calendar.current.date(byAdding: .day, value: 1, to: .now)!, location: "Clinic A", purpose: "Transport setup"))

            try context.save()
        } catch {
            print("Seeding failed: \(error)")
        }
    }
}
