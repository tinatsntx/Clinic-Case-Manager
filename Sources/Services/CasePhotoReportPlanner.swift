import Foundation

/// Limits for the case-photo PDF attached to the combined morning report.
///
/// The clinic's government mail delivered 5.1 MB and 9.5 MB test PDFs; the
/// larger one passed through an extra, slower check. Photos therefore share
/// a preferred size first and use the hard cap only on unusually busy days.
enum CasePhotoReportPolicy {
    /// Raw attachment cap. Mail's base64 encoding adds about 37% on the wire.
    static let maxAttachmentBytes = 10 * 1024 * 1024
    /// Target that normal mornings stay under, below the 5.1 MB test file.
    static let preferredAttachmentBytes = 4_800_000
    /// Room reserved for page text, captions, fonts and PDF structure.
    static let documentOverheadBytes = 250_000
    static let minPhotoBytes = 120_000
    static let maxPhotoBytes = 600_000
    /// Unsent photos older than this many calendar days before the report day
    /// stop being offered. For another window they are counted as expired so
    /// the dispatch screen can say so; after that they are no longer mentioned.
    static let windowDays = 14

    static var maxPhotoCount: Int {
        (maxAttachmentBytes - documentOverheadBytes) / minPhotoBytes
    }

    /// Bytes each photo may use when `photoCount` photos share one PDF, or nil
    /// when that many cannot fit under the hard cap at the minimum size.
    static func perPhotoByteBudget(photoCount: Int) -> Int? {
        guard photoCount > 0, photoCount <= maxPhotoCount else { return nil }
        let share = (preferredAttachmentBytes - documentOverheadBytes) / photoCount
        return min(maxPhotoBytes, max(minPhotoBytes, share))
    }
}

/// One photo chosen for the PDF, with the text its caption needs.
struct CasePhotoReportItem: Equatable, Identifiable {
    let caseID: UUID
    let filename: String
    let kind: CDLCasePhotoKind
    let recordedAt: Date
    let doctorName: String
    let caseNumber: String
    let patientInfo: String

    var id: String { filename }
}

enum CasePhotoWaitingReason: Equatable {
    /// The doctor has a working contact but no section in this send, for
    /// example because their report already went out today.
    case doctorNotInReport(doctorName: String)
    case doctorHasNoEmail(doctorName: String)
    case doctorInactive(doctorName: String)
    case doctorReportsOff(doctorName: String)
    case noMatchingDoctor(providerName: String)

    var summaryLabel: String {
        switch self {
        case .doctorNotInReport:
            return "doctor not in this report"
        case .doctorHasNoEmail:
            return "doctor has no report email"
        case .doctorInactive:
            return "inactive doctor"
        case .doctorReportsOff:
            return "doctor's daily report is off"
        case .noMatchingDoctor:
            return "no matching doctor contact"
        }
    }
}

/// A photo that will not ride along in this send and why.
struct CasePhotoWaitingItem: Equatable {
    let caseID: UUID
    let filename: String
    let recordedAt: Date
    let caseNumber: String
    let reason: CasePhotoWaitingReason
}

struct CasePhotoReportPlan: Equatable {
    let included: [CasePhotoReportItem]
    let waiting: [CasePhotoWaitingItem]
    /// Unsent photos that aged past `CasePhotoReportPolicy.windowDays` within
    /// the last window.
    let expiredCount: Int

    /// One-line status for the dispatch screen, so nothing is left out silently.
    var statusText: String {
        let readyNoun = included.count == 1 ? "photo" : "photos"
        var parts = ["Case photos: \(included.count) \(readyNoun) ready for this combined report."]
        if !waiting.isEmpty {
            var labelOrder: [String] = []
            var countsByLabel: [String: Int] = [:]
            for item in waiting {
                let label = item.reason.summaryLabel
                if countsByLabel[label] == nil {
                    labelOrder.append(label)
                }
                countsByLabel[label, default: 0] += 1
            }
            let detail = labelOrder
                .map { "\(countsByLabel[$0] ?? 0) \($0)" }
                .joined(separator: ", ")
            parts.append("\(waiting.count) waiting: \(detail).")
        }
        if expiredCount > 0 {
            let expiredNoun = expiredCount == 1 ? "photo" : "photos"
            parts.append("\(expiredCount) unsent \(expiredNoun) passed the \(CasePhotoReportPolicy.windowDays)-day limit and will not be sent.")
        }
        return parts.joined(separator: " ")
    }
}

/// Chooses which recorded case photos go out with a combined report.
///
/// It never changes who receives the report: photos are included only for
/// doctors already in this send. Everything else waits with a reason.
enum CasePhotoReportPlanner {
    /// - Parameters:
    ///   - reportDoctors: The doctors whose sections are in this send.
    ///   - allDoctors: Every doctor contact, used for case matching exactly as
    ///     the report does.
    ///   - includeReportedOnReportDay: Re-offers photos already sent on the
    ///     report day, for resends after a bounced or incomplete email.
    static func plan(
        cases: [CDLCaseLog],
        reportDoctors: [DoctorContact],
        allDoctors: [DoctorContact],
        reportDate: Date,
        includeReportedOnReportDay: Bool,
        doctorActivity: DoctorActivityResolver,
        timeZone: TimeZone = DoctorDailyReportService.defaultTimeZone
    ) -> CasePhotoReportPlan {
        let reportDay = DoctorDailyReportService.dayInterval(for: reportDate, timeZone: timeZone)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let windowStart = calendar.date(
            byAdding: .day,
            value: -CasePhotoReportPolicy.windowDays,
            to: reportDay.start
        ) ?? reportDay.start
        let expiredReportingStart = calendar.date(
            byAdding: .day,
            value: -CasePhotoReportPolicy.windowDays,
            to: windowStart
        ) ?? windowStart

        let comparisonDoctors = allDoctors.isEmpty ? reportDoctors : allDoctors
        let reportDoctorOrder = Dictionary(
            reportDoctors.enumerated().map { (DoctorDailyReportService.doctorIdentityKey($0.element.name), $0.offset) },
            uniquingKeysWith: { first, _ in first }
        )
        let reportDoctorsByKey = Dictionary(
            reportDoctors.map { (DoctorDailyReportService.doctorIdentityKey($0.name), $0) },
            uniquingKeysWith: { first, _ in first }
        )

        var included: [CasePhotoReportItem] = []
        var waiting: [CasePhotoWaitingItem] = []
        var expiredCount = 0
        var matchedDoctorKeyByProvider: [String: String?] = [:]

        for row in cases {
            let records = CDLCasePhotoRecordService.records(for: row)
            guard !records.isEmpty else { continue }
            let attachedFilenames = Set(row.attachments ?? [])

            var candidates: [(record: CDLCasePhotoRecord, kind: CDLCasePhotoKind)] = []
            for record in records {
                guard let kind = record.photoKind, kind != .detail,
                      attachedFilenames.contains(record.filename),
                      record.skippedAt == nil,
                      record.recordedAt < reportDay.end else { continue }
                if let reportedAt = record.reportedAt {
                    guard includeReportedOnReportDay,
                          reportedAt >= reportDay.start,
                          reportedAt < reportDay.end else { continue }
                }
                guard record.recordedAt >= windowStart else {
                    if record.reportedAt == nil, record.recordedAt >= expiredReportingStart {
                        expiredCount += 1
                    }
                    continue
                }
                candidates.append((record, kind))
            }
            guard !candidates.isEmpty else { continue }

            let caseNumber = DoctorDailyReportService.caseNumber(row)
            let matchedKey: String?
            if let cached = matchedDoctorKeyByProvider[row.provider] {
                matchedKey = cached
            } else {
                matchedKey = matchedDoctorKey(for: row.provider, among: comparisonDoctors)
                matchedDoctorKeyByProvider[row.provider] = matchedKey
            }

            guard let doctorKey = matchedKey, let reportDoctor = reportDoctorsByKey[doctorKey],
                  !doctorActivity.isInactive(providerName: row.provider) else {
                let reason = waitingReason(doctorKey: matchedKey, providerName: row.provider, among: comparisonDoctors,
                                           doctorActivity: doctorActivity)
                waiting += candidates.map {
                    CasePhotoWaitingItem(
                        caseID: row.id,
                        filename: $0.record.filename,
                        recordedAt: $0.record.recordedAt,
                        caseNumber: caseNumber,
                        reason: reason
                    )
                }
                continue
            }

            let patientInfo = DoctorDailyReportService.patientInfo(row)
            included += candidates.map {
                CasePhotoReportItem(
                    caseID: row.id,
                    filename: $0.record.filename,
                    kind: $0.kind,
                    recordedAt: $0.record.recordedAt,
                    doctorName: reportDoctor.name,
                    caseNumber: caseNumber,
                    patientInfo: patientInfo
                )
            }
        }

        let orderedIncluded = included.sorted { lhs, rhs in
            let lhsDoctor = reportDoctorOrder[DoctorDailyReportService.doctorIdentityKey(lhs.doctorName)] ?? Int.max
            let rhsDoctor = reportDoctorOrder[DoctorDailyReportService.doctorIdentityKey(rhs.doctorName)] ?? Int.max
            if lhsDoctor != rhsDoctor {
                return lhsDoctor < rhsDoctor
            }
            let caseOrder = lhs.caseNumber.localizedStandardCompare(rhs.caseNumber)
            if caseOrder != .orderedSame {
                return caseOrder == .orderedAscending
            }
            if lhs.recordedAt != rhs.recordedAt {
                return lhs.recordedAt < rhs.recordedAt
            }
            return lhs.filename < rhs.filename
        }

        return CasePhotoReportPlan(
            included: orderedIncluded,
            waiting: waiting.sorted { $0.recordedAt < $1.recordedAt },
            expiredCount: expiredCount
        )
    }

    /// The `limit` oldest items, kept in their original display order.
    static func oldestItems(_ items: [CasePhotoReportItem], limit: Int) -> [CasePhotoReportItem] {
        guard limit < items.count else { return items }
        let keep = Set(
            items
                .sorted { ($0.recordedAt, $0.filename) < ($1.recordedAt, $1.filename) }
                .prefix(max(0, limit))
                .map(\.filename)
        )
        return items.filter { keep.contains($0.filename) }
    }

    /// Returns the IDs of cases whose photos were marked by this report.
    /// Leaves their sync timestamps and change ledger alone.
    static func stampReported(_ items: [CasePhotoReportItem], in rows: [CDLCaseLog], at date: Date) -> [UUID] {
        let filenamesByCase = Dictionary(grouping: items, by: \.caseID).mapValues { Set($0.map(\.filename)) }
        return rows.compactMap { row in
            guard let filenames = filenamesByCase[row.id],
                  CDLCasePhotoRecordService.stampReported(filenames: filenames, at: date, on: row) > 0 else { return nil }
            return row.id
        }
    }

    private static func matchedDoctorKey(for providerName: String, among doctors: [DoctorContact]) -> String? {
        doctors
            .first { DoctorDailyReportService.caseMatchesDoctor(providerName: providerName, doctor: $0, allDoctors: doctors) }
            .map { DoctorDailyReportService.doctorIdentityKey($0.name) }
    }

    private static func waitingReason(
        doctorKey: String?,
        providerName: String,
        among doctors: [DoctorContact],
        doctorActivity: DoctorActivityResolver
    ) -> CasePhotoWaitingReason {
        if doctorActivity.isInactive(providerName: providerName) {
            let contact = doctors.first {
                DoctorDailyReportService.doctorIdentityKey($0.name) == doctorKey && doctorActivity.isInactive($0)
            }
            return .doctorInactive(doctorName: contact?.name ?? providerName)
        }
        guard let doctorKey else {
            return .noMatchingDoctor(providerName: providerName)
        }
        let contacts = doctors.filter { DoctorDailyReportService.doctorIdentityKey($0.name) == doctorKey }
        let displayName = contacts.first?.name ?? providerName
        guard contacts.contains(where: \.dailyReportEnabled) else {
            return .doctorReportsOff(doctorName: displayName)
        }
        guard contacts.contains(where: { !DoctorDailyReportService.parseEmailList($0.emailTo).isEmpty }) else {
            return .doctorHasNoEmail(doctorName: displayName)
        }
        return .doctorNotInReport(doctorName: displayName)
    }
}
