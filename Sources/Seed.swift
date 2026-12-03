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
            var descriptor = FetchDescriptor<Patient>()
            descriptor.fetchLimit = 1
            return try !context.fetch(descriptor).isEmpty
        } catch {
            return false
        }
    }

    static func dismissSeedBanner() {
        UserDefaults.standard.set(true, forKey: seedBannerDismissedKey)
    }

    static func scrubPatientsIfNeeded(in context: ModelContext, defaults: UserDefaults = .standard) {
        let key = "Seed.didScrubPatientsPII.v1"
        guard !defaults.bool(forKey: key) else { return }
        do {
            let patients = try context.fetch(FetchDescriptor<Patient>())
            for patient in patients {
                let initial = patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).first.map { String($0).uppercased() } ?? ""
                patient.updateDisplayIdentity(
                    firstName: initial,
                    lastName: patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
                    last4: String(patient.last4.filter(\.isNumber).prefix(4))
                )

                patient.phone = nil
                patient.email = nil
                patient.insurance = nil
                patient.dateOfBirth = Date(timeIntervalSince1970: 0)
                patient.updatedAt = .now
            }
            try context.save()
            defaults.set(true, forKey: key)
        } catch {
            logger.error("Patient scrub failed: \(error, privacy: .public)")
        }
    }

    static func scrubLegacyPatientFieldsIfNeeded(in context: ModelContext, defaults: UserDefaults = .standard) {
        let key = "Seed.didScrubPatientsPII.v2"
        guard !defaults.bool(forKey: key), !context.hasChanges else { return }
        do {
            let patients = try context.fetch(FetchDescriptor<Patient>())
            let sentinel = Date(timeIntervalSince1970: 0)
            for patient in patients where patient.phone != nil || patient.email != nil ||
                patient.insurance != nil || patient.dateOfBirth != sentinel {
                patient.phone = nil
                patient.email = nil
                patient.insurance = nil
                patient.dateOfBirth = sentinel
            }
            if context.hasChanges { try context.save() }
            defaults.set(true, forKey: key)
        } catch {
            context.rollback()
            logger.error("Legacy patient fields could not be cleared.")
        }
    }
}
