import Foundation

final class DoctorReportDeliverySettingsService: ObservableObject {
    static let shared = DoctorReportDeliverySettingsService()

    private static let fromAddressKey = "DoctorDailyReportFromAddress"
    static let defaultFromAddress = "noreply-clinic-case-manager@example.local"

    @Published var fromAddress: String

    private init() {
        let stored = UserDefaults.standard.string(forKey: Self.fromAddressKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        fromAddress = stored.isEmpty ? Self.defaultFromAddress : stored
    }

    func saveSettings() {
        fromAddress = fromAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        if fromAddress.isEmpty {
            fromAddress = Self.defaultFromAddress
        }
        UserDefaults.standard.set(fromAddress, forKey: Self.fromAddressKey)
    }

    func resolvedFromAddress() -> String {
        let trimmed = fromAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return Self.defaultFromAddress
        }
        return trimmed
    }

    func resolvedSelfRecipientAddress() -> String? {
        let trimmed = fromAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.isLikelyEmail else { return nil }
        guard trimmed != Self.defaultFromAddress else { return nil }
        return trimmed
    }
}
