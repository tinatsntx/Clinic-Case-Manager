import Foundation
import SwiftData

@Model
final class DoctorContact: Identifiable {
    @Attribute(.unique) var id: UUID
    var name: String
    var emailTo: String
    var emailCC: String?
    var phone: String?
    var sendDailyReport: Bool
    var preferredTimezone: String?
    var createdAt: Date
    var updatedAt: Date
    var practice: String?
    var clinicAuthorityScope: String?
    var clinicAuthorityVersion: Int?
    var clinicAuthorityFingerprint: String?
    var clinicAuthorityName: String?
    var clinicAuthorityValues: Data?
    var clinicReviewReason: String?
    var clinicKeptOnPhoneScope: String?
    var linkedLocalPanColor: String?

    static let removedByClinicReason: String = "Removed by the clinic — review"

    var isPendingClinicRemoval: Bool {
        clinicReviewReason == Self.removedByClinicReason ||
            clinicReviewReason == "Clinic contact removed. Local changes need review"
    }

    var dailyReportEnabled: Bool {
        sendDailyReport && !isPendingClinicRemoval
    }

    init(
        id: UUID = UUID(),
        name: String,
        emailTo: String,
        emailCC: String? = nil,
        phone: String? = nil,
        sendDailyReport: Bool = true,
        preferredTimezone: String? = "America/Chicago",
        createdAt: Date = .now,
        updatedAt: Date = .now
    ) {
        self.id = id
        self.name = name
        self.emailTo = emailTo
        self.emailCC = emailCC
        self.phone = phone
        self.sendDailyReport = sendDailyReport
        self.preferredTimezone = preferredTimezone
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

    var normalizedName: String {
        DoctorDailyReportService.normalizedDoctorName(name)
    }

    var preferredTimeZoneValue: TimeZone {
        if let preferredTimezone,
           let timeZone = TimeZone(identifier: preferredTimezone.trimmingCharacters(in: .whitespacesAndNewlines)),
           !preferredTimezone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return timeZone
        }
        return DoctorDailyReportService.defaultTimeZone
    }
}

@Model
final class DoctorDailyReportLog: Identifiable {
    @Attribute(.unique) var id: UUID
    var doctorID: UUID
    var doctorName: String
    var reportDate: Date
    var sentAt: Date
    var sentTo: String
    var status: String
    var errorMessage: String?

    init(
        id: UUID = UUID(),
        doctorID: UUID,
        doctorName: String,
        reportDate: Date,
        sentAt: Date = .now,
        sentTo: String,
        status: String,
        errorMessage: String? = nil
    ) {
        self.id = id
        self.doctorID = doctorID
        self.doctorName = doctorName
        self.reportDate = reportDate
        self.sentAt = sentAt
        self.sentTo = sentTo
        self.status = status
        self.errorMessage = errorMessage
    }
}
