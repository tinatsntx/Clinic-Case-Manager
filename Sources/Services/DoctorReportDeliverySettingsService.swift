import Foundation

final class DoctorReportDeliverySettingsService: ObservableObject {
    static let shared = DoctorReportDeliverySettingsService()

    private static let fromAddressKey = "DoctorDailyReportFromAddress"
    static let includeCasePhotosKey = "DoctorDailyReportIncludeCasePhotos"
    private static let casePhotosFirstEnabledAtKey = "DoctorDailyReportCasePhotosFirstEnabledAt"
    static let defaultFromAddress = "noreply-clinic-case-manager@example.local"
    static let casePhotosPrivacyNote = "Attaches receive and send photos saved after this was first turned on, for doctors in that combined email. Every Bcc'd doctor and CC'd assistant receives every doctor's photos."

    @Published var fromAddress: String
    /// Attach new case photos to the combined report. Off until the owner turns it on.
    @Published private(set) var includeCasePhotos: Bool
    /// When photos were first turned on. Photos recorded before that day are
    /// never sent, and turning the setting off and on again does not move it.
    @Published private(set) var casePhotosFirstEnabledAt: Date?
    private let userDefaults: UserDefaults

    init(userDefaults: UserDefaults = .standard) {
        self.userDefaults = userDefaults
        let stored = userDefaults.string(forKey: Self.fromAddressKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        fromAddress = stored.isEmpty ? Self.defaultFromAddress : stored
        includeCasePhotos = userDefaults.bool(forKey: Self.includeCasePhotosKey)
        casePhotosFirstEnabledAt = userDefaults.object(forKey: Self.casePhotosFirstEnabledAtKey) as? Date
    }

    func setIncludeCasePhotos(_ enabled: Bool, now: Date = .now) {
        includeCasePhotos = enabled
        userDefaults.set(enabled, forKey: Self.includeCasePhotosKey)
        if enabled, casePhotosFirstEnabledAt == nil {
            casePhotosFirstEnabledAt = now
            userDefaults.set(now, forKey: Self.casePhotosFirstEnabledAtKey)
        }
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
