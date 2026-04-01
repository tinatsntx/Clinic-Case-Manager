import Foundation
import SwiftData
import os

enum Seed {
    private static let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "Seed")
    private static let didSeedSampleDataKey = "Seed.didSeedSampleData.v1"
    private static let seedBannerDismissedKey = "Seed.bannerDismissed.v1"

    static func shouldShowSeedBanner(in context: ModelContext) -> Bool {
        guard UserDefaults.standard.bool(forKey: didSeedSampleDataKey) else { return false }
        guard !UserDefaults.standard.bool(forKey: seedBannerDismissedKey) else { return false }
        do {
            let patients = try context.fetch(FetchDescriptor<Patient>())
            return !patients.isEmpty
        } catch {
            return false
        }
    }

    static func dismissSeedBanner() {
        UserDefaults.standard.set(true, forKey: seedBannerDismissedKey)
    }

    static func ensureSampleDataIfNeeded(in context: ModelContext) {
        do {
            let existing = try context.fetch(FetchDescriptor<Patient>())
            if !existing.isEmpty { return }

            // Patients
            let p1 = Patient(firstName: "J", lastName: "Doe", last4: "1234", risk: .medium)
            let p2 = Patient(firstName: "M", lastName: "Gonzales", last4: "5678", risk: .high)
            let p3 = Patient(firstName: "W", lastName: "Zhang", last4: "9012", risk: .low)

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
            UserDefaults.standard.set(true, forKey: didSeedSampleDataKey)
            UserDefaults.standard.set(false, forKey: seedBannerDismissedKey)
        } catch {
            logger.error("Seeding failed: \(error, privacy: .public)")
        }
    }

    static func scrubPatientsIfNeeded(in context: ModelContext) {
        let key = "Seed.didScrubPatientsPII.v1"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        do {
            let patients = try context.fetch(FetchDescriptor<Patient>())
            for patient in patients {
                patient.lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
                let initial = patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).first.map { String($0).uppercased() } ?? ""
                patient.firstName = initial
                patient.last4 = String(patient.last4.filter(\.isNumber).prefix(4))

                patient.phone = nil
                patient.email = nil
                patient.insurance = nil
                patient.dateOfBirth = Date(timeIntervalSince1970: 0)
                patient.updatedAt = .now
            }
            try context.save()
            UserDefaults.standard.set(true, forKey: key)
        } catch {
            logger.error("Patient scrub failed: \(error, privacy: .public)")
        }
    }
}
