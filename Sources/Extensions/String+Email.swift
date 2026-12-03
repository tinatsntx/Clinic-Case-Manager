import Foundation

extension String {
    private static let likelyEmailRegex = try? NSRegularExpression(
        pattern: #"^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$"#,
        options: [.caseInsensitive]
    )

    var isLikelyEmail: Bool {
        let trimmed = self.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.contains("@") else { return false }
        let range = NSRange(location: 0, length: trimmed.utf16.count)
        return Self.likelyEmailRegex?.firstMatch(in: trimmed, options: [], range: range) != nil
    }
}
