import Foundation

extension String {
    var isLikelyEmail: Bool {
        let trimmed = self.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        let pattern = #"^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$"#
        let range = NSRange(location: 0, length: trimmed.utf16.count)
        let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
        return regex?.firstMatch(in: trimmed, options: [], range: range) != nil
    }
}
