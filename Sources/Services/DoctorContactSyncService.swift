import Foundation
import SwiftData

enum DoctorContactSyncService {
    static func backfillFromCases(
        in context: ModelContext, clinic: ClinicSettingsCache = .shared, activityStore: DoctorActivityStore = .shared
    ) -> Int {
        // Case-derived placeholders must not recreate contacts the clinic removed.
        guard !clinic.state.hasContactAuthority else { return 0 }
        do {
            let rows = try context.fetch(FetchDescriptor<CDLCaseLog>())
            let contacts = try context.fetch(FetchDescriptor<DoctorContact>())

            let candidates = backfillCandidates(
                providers: rows.map(\.provider), contactNames: contacts.map(\.name),
                excluding: activityStore.backfillSuppressedKeys
            )
            guard !candidates.isEmpty else { return 0 }
            let mutation = try activityStore.captureContactMutation(contacts: contacts, in: context, cdlRows: rows)
            let added = candidates.map { candidate in
                DoctorContact(name: candidate.name, emailTo: "", sendDailyReport: true, preferredTimezone: "America/Chicago")
            }
            for contact in added { context.insert(contact) }
            do {
                try context.save()
            } catch {
                for contact in added { context.delete(contact) }
                throw error
            }
            activityStore.preserveContactMutation(mutation, contacts: contacts + added)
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
        _ contact: DoctorContact, providers: [String], contacts: [DoctorContact], excluding: Set<String> = []
    ) -> [BackfillCandidate] {
        let existing = Set(backfillCandidates(providers: providers, contactNames: contacts.map(\.name), excluding: excluding)
            .map { DoctorActivityResolver.identityKey($0.name) })
        let remaining = contacts.filter { $0.id != contact.id }.map(\.name)
        return backfillCandidates(providers: providers, contactNames: remaining, excluding: excluding)
            .filter { !existing.contains(DoctorActivityResolver.identityKey($0.name)) }
    }

    static func backfillCandidates(
        providers: [String], contactNames: [String], excluding: Set<String> = []
    ) -> [BackfillCandidate] {
        let existing = Set(contactNames.map(DoctorActivityResolver.identityKey)).union(excluding)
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
