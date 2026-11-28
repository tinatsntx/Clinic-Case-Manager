import Foundation
import SwiftData

enum DoctorContactSyncService {
    static func backfillFromCases(in context: ModelContext) -> Int {
        // Case-derived placeholders must not recreate contacts the clinic removed.
        guard !ClinicSettingsCache.shared.state.hasContactAuthority else { return 0 }
        do {
            let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let contacts = try context.fetch(FetchDescriptor<DoctorContact>())

            var existing = Set(contacts.map { DoctorDailyReportService.doctorIdentityKey($0.name) })
            var created = 0

            for provider in candidateProviderNames(from: rows) {
                let normalized = DoctorDailyReportService.doctorIdentityKey(provider)
                guard !normalized.isEmpty else { continue }
                guard !existing.contains(normalized) else { continue }
                // Reports already route this spelling (e.g. "Tran") to an existing
                // doctor. A new email-less contact would match it exactly, take the
                // cases, and drop them from the emailed report.
                guard !contacts.contains(where: {
                    DoctorDailyReportService.caseMatchesDoctor(providerName: provider, doctor: $0, allDoctors: contacts)
                }) else { continue }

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
            let normalized = DoctorDailyReportService.doctorIdentityKey(display)
            if ignored.contains(normalized) { continue }
            if let existing = firstDisplayNameByNormalized[normalized] {
                firstDisplayNameByNormalized[normalized] = preferredDisplayName(existing, display)
            } else {
                firstDisplayNameByNormalized[normalized] = display
            }
        }

        return firstDisplayNameByNormalized
            .values
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    private static func preferredDisplayName(_ lhs: String, _ rhs: String) -> String {
        let lhsScore = displayQualityScore(lhs)
        let rhsScore = displayQualityScore(rhs)
        if lhsScore != rhsScore {
            return lhsScore > rhsScore ? lhs : rhs
        }
        return lhs.localizedCaseInsensitiveCompare(rhs) == .orderedAscending ? lhs : rhs
    }

    private static func displayQualityScore(_ value: String) -> Int {
        let cleaned = value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let tokens = cleaned.split(separator: " ").map(String.init)
        var score = min(tokens.count, 4)
        if let first = tokens.first, first == "DR" || first == "DOCTOR" {
            score += 10
        }
        if tokens.contains(where: { ["DDS", "DMD", "MD", "PHD"].contains($0) }) {
            score += 5
        }
        return score
    }
}
