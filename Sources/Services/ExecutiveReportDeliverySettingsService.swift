import Foundation

final class ExecutiveReportDeliverySettingsService: ObservableObject {
    static let shared = ExecutiveReportDeliverySettingsService()

    private static let extraRecipientsKey = "ExecutiveReportExtraRecipients"

    @Published var extraRecipientsText: String

    private init() {
        extraRecipientsText = UserDefaults.standard.string(forKey: Self.extraRecipientsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }

    func saveSettings() {
        extraRecipientsText = Self.normalizedEmailList(extraRecipientsText).joined(separator: ",")
        UserDefaults.standard.set(extraRecipientsText, forKey: Self.extraRecipientsKey)
    }

    func resolvedExtraRecipients() -> [String] {
        Self.normalizedEmailList(extraRecipientsText)
    }

    static func resolvedRecipients(
        doctors: [DoctorContact], extraRecipientsText: String, isExcluded: (DoctorContact) -> Bool
    ) -> [String] {
        let doctorRecipients = doctors.filter { !$0.isPendingClinicRemoval && !isExcluded($0) }.flatMap { doctor in
            DoctorDailyReportService.parseEmailList(doctor.emailTo)
        }
        return dedupedEmails(doctorRecipients + normalizedEmailList(extraRecipientsText))
    }

    static func normalizedEmailList(_ value: String?) -> [String] {
        splitEmailTokens(value).filter(\.isLikelyEmail)
    }

    static func invalidEmailTokens(_ value: String?) -> [String] {
        splitEmailTokens(value).filter { !$0.isLikelyEmail }
    }

    private static func splitEmailTokens(_ value: String?) -> [String] {
        (value ?? "")
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    private static func dedupedEmails(_ emails: [String]) -> [String] {
        var seen: Set<String> = []
        var result: [String] = []
        for email in emails {
            let key = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !key.isEmpty, !seen.contains(key) else { continue }
            seen.insert(key)
            result.append(email)
        }
        return result
    }
}
