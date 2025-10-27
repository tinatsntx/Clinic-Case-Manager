import Foundation
import SwiftData

protocol AgentService {
    @MainActor
    func respond(to text: String, patients: [Patient], in context: ModelContext) async -> String
}

// Helper matchers
struct ParsedDate {
    let date: Date
    static func parseToken(_ token: String) -> Date? {
        let lower = token.lowercased()
        let cal = Calendar.current
        if lower == "tomorrow" {
            return cal.date(byAdding: .day, value: 1, to: Date())
        }
        // try YYYY-MM-DD or YYYY-MM-DDTHH:MM
        let comps = lower.split(separator: "T")
        if comps.count == 1 {
            let df = DateFormatter()
            df.locale = Locale(identifier: "en_US_POSIX")
            df.dateFormat = "yyyy-MM-dd"
            return df.date(from: String(comps[0]))
        } else {
            let df = DateFormatter()
            df.locale = Locale(identifier: "en_US_POSIX")
            df.dateFormat = "yyyy-MM-dd HH:mm"
            let joined = comps[0] + " " + comps[1].replacingOccurrences(of: ":", with: ":")
            return df.date(from: String(joined))
        }
    }
}

extension String {
    func capture(regex pattern: String, options: NSRegularExpression.Options = []) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: options) else { return nil }
        let ns = self as NSString
        guard let match = re.firstMatch(in: self, options: [], range: NSRange(location: 0, length: ns.length)) else { return nil }
        var groups: [String] = []
        for i in 1..<match.numberOfRanges {
            let r = match.range(at: i)
            if r.location != NSNotFound {
                groups.append(ns.substring(with: r))
            }
        }
        return groups
    }

    func firstMatch(_ names: [String]) -> String? {
        let lower = self.lowercased()
        for name in names {
            if lower.contains(name.lowercased()) { return name }
        }
        return nil
    }
}
