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
            let candidates = backfillCandidates(providers: rows.map(\.provider), contactNames: contacts.map(\.name))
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
        newlyExposedBackfillCandidates(
            providers: providers, before: contacts.map(\.name),
            after: contacts.filter { $0.id != contact.id }.map(\.name)
        )
    }

    static func newlyExposedBackfillCandidates(
        providers: [String], before: [String], after: [String]
    ) -> [BackfillCandidate] {
        let existing = Set(backfillCandidates(providers: providers, contactNames: before).map {
            DoctorActivityResolver.identityKey($0.name)
        })
        return backfillCandidates(providers: providers, contactNames: after)
            .filter { !existing.contains(DoctorActivityResolver.identityKey($0.name)) }
    }

    static func backfillCandidates(providers: [String], contactNames: [String]) -> [BackfillCandidate] {
        let existing = Set(contactNames.map(DoctorActivityResolver.identityKey))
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
            DoctorDailyReportService.routedDoctorIdentityKey(providerName: candidate.name, doctorNames: contactNames) == nil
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
