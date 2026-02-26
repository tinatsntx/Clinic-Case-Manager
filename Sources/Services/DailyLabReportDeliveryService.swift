import Foundation

final class DailyLabReportDeliveryService: ObservableObject {
    static let shared = DailyLabReportDeliveryService()

    private static let recipientEmailKey = "DailyLabReportRecipientEmail"
    static let defaultRecipientEmail = "tina.whatley1@va.gov"

    @Published var recipientEmail: String

    private init() {
        let stored = UserDefaults.standard.string(forKey: Self.recipientEmailKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        recipientEmail = stored.isEmpty ? Self.defaultRecipientEmail : stored
    }

    func saveSettings() {
        recipientEmail = recipientEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        if recipientEmail.isEmpty {
            recipientEmail = Self.defaultRecipientEmail
        }
        UserDefaults.standard.set(recipientEmail, forKey: Self.recipientEmailKey)
    }

    func resolvedRecipientEmail() -> String {
        let trimmed = recipientEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return Self.defaultRecipientEmail
        }
        return trimmed
    }
}
