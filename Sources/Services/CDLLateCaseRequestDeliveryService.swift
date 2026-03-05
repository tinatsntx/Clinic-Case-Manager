import Foundation

final class CDLLateCaseRequestDeliveryService: ObservableObject {
    static let shared = CDLLateCaseRequestDeliveryService()

    private static let cdlToKey = "CDLLateCaseRequestToEmails"
    private static let cdlCCKey = "CDLLateCaseRequestCCEmails"
    private static let reviewCopyKey = "CDLLateCaseRequestReviewCopyEmail"

    static let defaultReviewCopyEmail = DailyLabReportDeliveryService.defaultRecipientEmail

    @Published var cdlToEmails: String
    @Published var cdlCCEmails: String
    @Published var reviewCopyEmail: String

    private init() {
        let defaults = UserDefaults.standard
        cdlToEmails = defaults.string(forKey: Self.cdlToKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        cdlCCEmails = defaults.string(forKey: Self.cdlCCKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let storedCopy = defaults.string(forKey: Self.reviewCopyKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        reviewCopyEmail = storedCopy.isEmpty ? Self.defaultReviewCopyEmail : storedCopy
    }

    func saveSettings() {
        cdlToEmails = cdlToEmails.trimmingCharacters(in: .whitespacesAndNewlines)
        cdlCCEmails = cdlCCEmails.trimmingCharacters(in: .whitespacesAndNewlines)
        reviewCopyEmail = reviewCopyEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        if reviewCopyEmail.isEmpty {
            reviewCopyEmail = Self.defaultReviewCopyEmail
        }

        let defaults = UserDefaults.standard
        defaults.set(cdlToEmails, forKey: Self.cdlToKey)
        defaults.set(cdlCCEmails, forKey: Self.cdlCCKey)
        defaults.set(reviewCopyEmail, forKey: Self.reviewCopyKey)
    }

    func resolvedToRecipients() -> [String] {
        let to = DoctorDailyReportService.parseEmailList(cdlToEmails)
        if !to.isEmpty {
            return to
        }
        return [resolvedReviewCopyEmail()]
    }

    func resolvedCCRecipients() -> [String] {
        var set = Set(DoctorDailyReportService.parseEmailList(cdlCCEmails))
        set.insert(resolvedReviewCopyEmail())
        return Array(set).sorted()
    }

    func resolvedReviewCopyEmail() -> String {
        let trimmed = reviewCopyEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        if DoctorDailyReportService.isLikelyEmail(trimmed) {
            return trimmed
        }
        return Self.defaultReviewCopyEmail
    }
}

