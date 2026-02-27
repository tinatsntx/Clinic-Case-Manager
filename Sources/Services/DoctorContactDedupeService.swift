import Foundation
import SwiftData

struct DoctorDuplicateSuggestion: Identifiable {
    let primary: DoctorContact
    let duplicate: DoctorContact
    let confidence: Double

    var id: String { "\(primary.id.uuidString)-\(duplicate.id.uuidString)" }
}

enum DoctorContactDedupeService {
    static func suggestions(from contacts: [DoctorContact]) -> [DoctorDuplicateSuggestion] {
        guard contacts.count > 1 else { return [] }

        var results: [DoctorDuplicateSuggestion] = []
        for i in 0..<(contacts.count - 1) {
            for j in (i + 1)..<contacts.count {
                let lhs = contacts[i]
                let rhs = contacts[j]
                let score = similarityScore(lhs.name, rhs.name)
                guard score >= 0.86 else { continue }
                let pair = orderedPair(lhs, rhs)
                results.append(
                    DoctorDuplicateSuggestion(
                        primary: pair.primary,
                        duplicate: pair.duplicate,
                        confidence: score
                    )
                )
            }
        }

        return results.sorted { lhs, rhs in
            if lhs.confidence == rhs.confidence {
                return lhs.primary.name.localizedCaseInsensitiveCompare(rhs.primary.name) == .orderedAscending
            }
            return lhs.confidence > rhs.confidence
        }
    }

    static func merge(
        primary: DoctorContact,
        duplicate: DoctorContact,
        in context: ModelContext
    ) throws {
        let mergedTo = mergeEmailLists(primary.emailTo, duplicate.emailTo)
        let mergedCC = mergeEmailLists(primary.emailCC, duplicate.emailCC)
        let mergedPhone = preferredValue(primary.phone, duplicate.phone)
        let mergedTimezone = preferredValue(primary.preferredTimezone, duplicate.preferredTimezone)

        primary.emailTo = mergedTo
        primary.emailCC = mergedCC.isEmpty ? nil : mergedCC
        primary.phone = mergedPhone
        primary.preferredTimezone = mergedTimezone
        primary.sendDailyReport = primary.sendDailyReport || duplicate.sendDailyReport
        primary.updatedAt = .now

        let logs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())
        for log in logs where log.doctorID == duplicate.id {
            log.doctorID = primary.id
            log.doctorName = primary.name
        }

        context.delete(duplicate)
        try context.save()
    }

    private static func orderedPair(_ lhs: DoctorContact, _ rhs: DoctorContact) -> (primary: DoctorContact, duplicate: DoctorContact) {
        let lhsHasEmail = !DoctorDailyReportService.parseEmailList(lhs.emailTo).isEmpty
        let rhsHasEmail = !DoctorDailyReportService.parseEmailList(rhs.emailTo).isEmpty
        if lhsHasEmail != rhsHasEmail {
            return lhsHasEmail ? (lhs, rhs) : (rhs, lhs)
        }
        if lhs.updatedAt != rhs.updatedAt {
            return lhs.updatedAt >= rhs.updatedAt ? (lhs, rhs) : (rhs, lhs)
        }
        return lhs.name.localizedCaseInsensitiveCompare(rhs.name) == .orderedAscending ? (lhs, rhs) : (rhs, lhs)
    }

    private static func preferredValue(_ lhs: String?, _ rhs: String?) -> String? {
        let left = lhs?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let right = rhs?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !left.isEmpty { return left }
        return right.isEmpty ? nil : right
    }

    private static func mergeEmailLists(_ lhs: String?, _ rhs: String?) -> String {
        let values = DoctorDailyReportService.parseEmailList(lhs) + DoctorDailyReportService.parseEmailList(rhs)
        var seen: Set<String> = []
        var merged: [String] = []
        for value in values {
            let normalized = value.lowercased()
            if seen.insert(normalized).inserted {
                merged.append(value)
            }
        }
        return merged.joined(separator: ",")
    }

    private static func similarityScore(_ lhs: String, _ rhs: String) -> Double {
        let left = canonicalDoctorName(lhs)
        let right = canonicalDoctorName(rhs)
        guard !left.isEmpty, !right.isEmpty else { return 0 }
        if left == right { return 1.0 }

        let editDistance = levenshtein(left, right)
        let length = max(left.count, right.count)
        let editScore = length == 0 ? 1.0 : (1.0 - (Double(editDistance) / Double(length)))
        let tokenScore = tokenJaccard(left, right)
        return max(editScore, tokenScore)
    }

    private static func canonicalDoctorName(_ raw: String) -> String {
        let cleaned = raw
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.isEmpty { return "" }

        let tokens = cleaned
            .split(separator: " ")
            .map(String.init)
            .filter { token in
                let dropped = ["DR", "DOCTOR", "PROVIDER", "DDS", "DMD", "MD", "PHD"]
                return !dropped.contains(token)
            }
        return tokens.joined(separator: " ")
    }

    private static func tokenJaccard(_ lhs: String, _ rhs: String) -> Double {
        let left = Set(lhs.split(separator: " ").map(String.init))
        let right = Set(rhs.split(separator: " ").map(String.init))
        guard !left.isEmpty, !right.isEmpty else { return 0 }
        let intersection = left.intersection(right).count
        let union = left.union(right).count
        return union == 0 ? 0 : Double(intersection) / Double(union)
    }

    private static func levenshtein(_ lhs: String, _ rhs: String) -> Int {
        let a = Array(lhs)
        let b = Array(rhs)
        if a.isEmpty { return b.count }
        if b.isEmpty { return a.count }

        var previous = Array(0...b.count)
        for i in 1...a.count {
            var current = [i] + Array(repeating: 0, count: b.count)
            for j in 1...b.count {
                let cost = a[i - 1] == b[j - 1] ? 0 : 1
                current[j] = min(
                    previous[j] + 1,
                    current[j - 1] + 1,
                    previous[j - 1] + cost
                )
            }
            previous = current
        }
        return previous[b.count]
    }
}
