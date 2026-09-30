import Foundation

final class DoctorReportDeliverySettingsService: ObservableObject {
    static let shared = DoctorReportDeliverySettingsService()

    private static let fromAddressKey = "DoctorDailyReportFromAddress"
    static let includeCasePhotosKey = "DoctorDailyReportIncludeCasePhotos"
    static let defaultFromAddress = "noreply-clinic-case-manager@example.local"
    static let casePhotosPrivacyNote = "Attaches unsent receive and send photos from the last 14 days for doctors in that combined email. Every Bcc'd doctor and CC'd assistant receives every doctor's photos. Turn off to send reports without photos."

    @Published var fromAddress: String
    /// Attach case photos to the combined report. On unless the user turns it off.
    @Published private(set) var includeCasePhotos: Bool
    private let userDefaults: UserDefaults

    init(userDefaults: UserDefaults = .standard) {
        self.userDefaults = userDefaults
        let stored = userDefaults.string(forKey: Self.fromAddressKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        fromAddress = stored.isEmpty ? Self.defaultFromAddress : stored
        includeCasePhotos = userDefaults.object(forKey: Self.includeCasePhotosKey) as? Bool ?? true
    }

    func setIncludeCasePhotos(_ enabled: Bool) {
        includeCasePhotos = enabled
        userDefaults.set(enabled, forKey: Self.includeCasePhotosKey)
    }

    func saveSettings() {
        fromAddress = fromAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        if fromAddress.isEmpty {
            fromAddress = Self.defaultFromAddress
        }
        userDefaults.set(fromAddress, forKey: Self.fromAddressKey)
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
