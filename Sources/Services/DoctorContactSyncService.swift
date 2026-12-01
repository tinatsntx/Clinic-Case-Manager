import Foundation
import SwiftData

enum DoctorContactSyncService {
    static func backfillFromCases(in context: ModelContext, clinic: ClinicSettingsCache = .shared) -> Int {
        // Case-derived placeholders must not recreate contacts the clinic removed.
        guard !clinic.state.hasContactAuthority else { return 0 }
        do {
            let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let contacts = try context.fetch(FetchDescriptor<DoctorContact>())

            // Kept inactive contacts participate in routing just like active contacts.
            let candidates = backfillCandidates(providers: rows.map(\.provider), contacts: contacts)
            for candidate in candidates {
                context.insert(DoctorContact(
                    name: candidate.name, emailTo: "", sendDailyReport: true, preferredTimezone: "America/Chicago"
                ))
            }

            if !candidates.isEmpty { try context.save() }
            return candidates.count
        } catch {
            return 0
        }
    }

    struct BackfillCandidate {
        let name: String
        let caseCount: Int
    }

    static func historyRecreatedByRemoving(
        _ contact: DoctorContact, providers: [String], contacts: [DoctorContact]
    ) -> [BackfillCandidate] {
        let existing = Set(backfillCandidates(providers: providers, contacts: contacts).map {
            DoctorActivityResolver.identityKey($0.name)
        })
        return backfillCandidates(providers: providers, contacts: contacts.filter { $0.id != contact.id })
            .filter { !existing.contains(DoctorActivityResolver.identityKey($0.name)) }
    }

    static func wouldBackfillName(_ name: String, providers: [String], contacts: [DoctorContact]) -> Bool {
        let key = DoctorActivityResolver.identityKey(name)
        let spellings = providers.filter { DoctorActivityResolver.identityKey($0) == key }
        return !backfillCandidates(providers: spellings, contacts: contacts).isEmpty
    }

    static func backfillCandidates(providers: [String], contacts: [DoctorContact]) -> [BackfillCandidate] {
        let existing = Set(contacts.map { DoctorActivityResolver.identityKey($0.name) })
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

        var names: [String: BackfillCandidate] = [:]
        for provider in providers {
            let display = provider.trimmingCharacters(in: .whitespacesAndNewlines)
            if display.isEmpty { continue }
            let normalized = DoctorDailyReportService.doctorIdentityKey(display)
            guard !ignored.contains(normalized), !existing.contains(normalized) else { continue }
            let prior = names[normalized]
            names[normalized] = BackfillCandidate(
                name: prior.map { preferredDisplayName($0.name, display) } ?? display,
                caseCount: (prior?.caseCount ?? 0) + 1
            )
        }

        return names.values.filter { candidate in
            // An exact placeholder would take cases away from their current report route.
            !contacts.contains {
                DoctorDailyReportService.caseMatchesDoctor(providerName: candidate.name, doctor: $0, allDoctors: contacts)
            }
        }
        .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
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
