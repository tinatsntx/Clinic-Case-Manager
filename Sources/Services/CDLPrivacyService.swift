import Foundation
import SwiftData
import os

enum CDLPrivacyService {
    private static let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "CDLPrivacyService")
    static let noteMigrationDoneKey = "cdl.notes.doctorNumberField.v1"

    enum NoteMigrationOutcome: Equatable { case unchanged, movedDoctorNumber }

    @MainActor @discardableResult
    static func migrateCaseNotesIfNeeded(
        in container: ModelContainer,
        defaults: UserDefaults = .standard,
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) -> Bool {
        guard !defaults.bool(forKey: noteMigrationDoneKey) else { return true }
        // Close the migration gate before bootstrap returns, even if the legacy notes stay inline.
        defer { defaults.set(true, forKey: noteMigrationDoneKey) }

        for attempt in 1...3 {
            let context = ModelContext(container)
            context.autosaveEnabled = false
            do {
                for row in try context.fetch(FetchDescriptor<CDLCaseLog>()) {
                    _ = migrateLegacyNote(on: row)
                }
                if context.hasChanges { try save(context) }
                return true
            } catch {
                context.rollback()
                logger.error("Case note migration failed on attempt \(attempt, privacy: .public) of 3.")
            }
        }
        return false
    }

    static func migrateLegacyNote(on row: CDLCaseLog) -> NoteMigrationOutcome {
        guard row.doctorNumber == nil, let notes = row.notes else { return .unchanged }
        let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(from: notes)
        guard let number = legacy.doctorNumber else { return .unchanged }
        row.notes = legacy.notes
        row.doctorNumber = number
        return .movedDoctorNumber
    }
}
