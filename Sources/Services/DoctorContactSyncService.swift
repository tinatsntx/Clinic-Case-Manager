import Foundation
import SwiftData

enum DoctorContactSyncService {
    static func backfillFromCases(in context: ModelContext) -> Int {
        do {
            let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let contacts = try context.fetch(FetchDescriptor<DoctorContact>())

            var existing = Set(contacts.map { DoctorDailyReportService.normalizedDoctorName($0.name) })
            var created = 0

            for provider in candidateProviderNames(from: rows) {
                let normalized = DoctorDailyReportService.normalizedDoctorName(provider)
                guard !normalized.isEmpty else { continue }
                guard !existing.contains(normalized) else { continue }

                let contact = DoctorContact(
                    name: provider,
                    emailTo: "",
                    sendDailyReport: true,
                    preferredTimezone: "America/Chicago"
                )
                context.insert(contact)
                existing.insert(normalized)
                created += 1
            }

            if created > 0 {
                try context.save()
            }
            return created
        } catch {
            return 0
        }
    }

    private static func candidateProviderNames(from rows: [CDLCaseLog]) -> [String] {
        let ignored: Set<String> = [
            "",
            "-",
            "--",
            "N/A",
            "NA",
            "UNKNOWN",
            "DR",
            "DOCTOR",
            "PROVIDER"
        ]

        var firstDisplayNameByNormalized: [String: String] = [:]
        for row in rows {
            let display = row.provider.trimmingCharacters(in: .whitespacesAndNewlines)
            if display.isEmpty { continue }
            let normalized = DoctorDailyReportService.normalizedDoctorName(display)
            if ignored.contains(normalized) { continue }
            if firstDisplayNameByNormalized[normalized] == nil {
                firstDisplayNameByNormalized[normalized] = display
            }
        }

        return firstDisplayNameByNormalized
            .values
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }
}
