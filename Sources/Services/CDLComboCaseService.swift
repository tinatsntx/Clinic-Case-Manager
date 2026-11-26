import Foundation

/// Where one part of a linked combo stands. Derived from the parts' receive
/// dates, so every part flips to ready for bench the moment the last part is
/// received, and a part sent back for a remake puts the others back on hold.
enum CDLComboHoldState: Equatable {
    /// This part is still at the lab. `back` parts of `total` are received.
    case awaitingPart(back: Int, total: Int)
    /// This part is received but another part is not: keep it in the
    /// doctor's cabinet, not on the bench.
    case inCabinet(back: Int, total: Int)
    /// Every part is received; all of them can go to the doctor's bench.
    case readyForBench(total: Int)

    var isInCabinet: Bool {
        if case .inCabinet = self { return true }
        return false
    }

    var badgeText: String {
        switch self {
        case let .awaitingPart(back, total):
            return back > 0 ? "Combo: \(back) of \(total) back" : "Combo part"
        case let .inCabinet(back, total):
            return "In cabinet: \(back) of \(total)"
        case .readyForBench:
            return "Combo: ready for bench"
        }
    }

    var detailText: String {
        switch self {
        case let .awaitingPart(back, total):
            if back == 0 {
                return "Linked combo of \(total) cases. No part has come back yet."
            }
            return "\(back) of \(total) parts are back and waiting in the doctor's cabinet for this part."
        case let .inCabinet(back, total):
            return "\(back) of \(total) parts received. Keep this case in the doctor's cabinet, not on the bench, until every part is received."
        case let .readyForBench(total):
            return "All \(total) parts received. They can all go to the doctor's bench."
        }
    }
}

/// A set of unlinked cases that look like one combo: same patient, same ship day.
struct CDLComboSuggestion: Identifiable, Equatable {
    let rowIDs: [UUID]

    var id: String { CDLComboCaseService.suggestionKey(for: rowIDs) }
}

/// What the doctor notice adds to one case line.
struct CDLComboReportAnnotation: Equatable {
    /// Replaces the line's status when set.
    let status: String?
    let summary: String
}

/// Groups case rows by combo once, so list and report builds don't rescan
/// every row for every row.
struct CDLComboIndex {
    private let membersByGroup: [String: [CDLCaseLog]]

    init(rows: [CDLCaseLog]) {
        var grouped: [String: [CDLCaseLog]] = [:]
        var seen: Set<UUID> = []
        for row in rows {
            guard let groupID = CDLComboCaseService.groupID(of: row), !seen.contains(row.id) else { continue }
            seen.insert(row.id)
            grouped[groupID, default: []].append(row)
        }
        membersByGroup = grouped
            .filter { $0.value.count >= 2 }
            .mapValues { CDLComboCaseService.sortedParts($0) }
    }

    /// Every part of this row's combo, this row included. Empty when the row
    /// is not part of a combo of two or more surviving cases.
    func members(of row: CDLCaseLog) -> [CDLCaseLog] {
        guard let groupID = CDLComboCaseService.groupID(of: row) else { return [] }
        return membersByGroup[groupID] ?? []
    }

    func partners(of row: CDLCaseLog) -> [CDLCaseLog] {
        members(of: row).filter { $0.id != row.id }
    }

    var isEmpty: Bool { membersByGroup.isEmpty }
}

enum CDLComboCaseService {
    static let dismissedSuggestionsDefaultsKey = "cdl.combo.dismissedSuggestions"

    // MARK: Identity

    static func groupID(of row: CDLCaseLog) -> String? {
        CDLCaseLog.trimmedValue(row.comboGroupId)
    }

    static func normalizedPatientKey(_ row: CDLCaseLog) -> String? {
        let collapsed = row.patientId
            .uppercased()
            .split(whereSeparator: { $0.isWhitespace })
            .joined(separator: " ")
        return collapsed.isEmpty ? nil : collapsed
    }

    static func shipDay(for row: CDLCaseLog, calendar: Calendar = .current) -> Date? {
        (row.shipDate ?? row.sentToCdlAt).map { calendar.startOfDay(for: $0) }
    }

    /// Case number for messages; never the patient.
    static func caseLabel(_ row: CDLCaseLog) -> String {
        CDLCaseLog.trimmedValue(row.docCaseId) ?? "the other case"
    }

    static func sortedParts(_ rows: [CDLCaseLog]) -> [CDLCaseLog] {
        rows.sorted { lhs, rhs in
            let lhsLabel = CDLCaseLog.trimmedValue(lhs.docCaseId) ?? ""
            let rhsLabel = CDLCaseLog.trimmedValue(rhs.docCaseId) ?? ""
            if lhsLabel != rhsLabel { return lhsLabel < rhsLabel }
            return lhs.id.uuidString < rhs.id.uuidString
        }
    }

    // MARK: Suggestions

    /// Unlinked cases still waiting on the lab, for the same patient, shipped
    /// the same day. Each group of two or more is offered once; a group Tina
    /// answered "Not a combo" for is not offered again.
    static func suggestedGroups(
        in rows: [CDLCaseLog],
        dismissedKeys: Set<String> = [],
        calendar: Calendar = .current
    ) -> [CDLComboSuggestion] {
        var buckets: [String: [UUID]] = [:]
        var seen: Set<UUID> = []
        for row in rows where isAwaitingReturn(row) && groupID(of: row) == nil {
            guard !seen.contains(row.id),
                  let patient = normalizedPatientKey(row),
                  let day = shipDay(for: row, calendar: calendar) else { continue }
            seen.insert(row.id)
            let key = "\(patient)|\(Int(day.timeIntervalSinceReferenceDate))"
            buckets[key, default: []].append(row.id)
        }
        return buckets.values
            .filter { $0.count >= 2 }
            .map { ids in CDLComboSuggestion(rowIDs: ids.sorted { lhs, rhs in lhs.uuidString < rhs.uuidString }) }
            .filter { !dismissedKeys.contains($0.id) }
            .sorted { $0.id < $1.id }
    }

    static func suggestionKey(for rowIDs: [UUID]) -> String {
        rowIDs.map(\.uuidString).sorted().joined(separator: "|")
    }

    static func dismissedSuggestionKeys(defaults: UserDefaults = .standard) -> Set<String> {
        Set(defaults.stringArray(forKey: dismissedSuggestionsDefaultsKey) ?? [])
    }

    static func dismiss(_ suggestion: CDLComboSuggestion, defaults: UserDefaults = .standard) {
        var keys = dismissedSuggestionKeys(defaults: defaults)
        keys.insert(suggestion.id)
        defaults.set(Array(keys).sorted(), forKey: dismissedSuggestionsDefaultsKey)
    }

    /// Other cases for the same patient that could be linked to this one by
    /// hand: not already in its combo, and still at the lab or received in
    /// the last 30 days (the first part may already be back when Tina
    /// realizes it was a combo).
    static func manualLinkCandidates(
        for row: CDLCaseLog,
        in rows: [CDLCaseLog],
        referenceDate: Date = Date()
    ) -> [CDLCaseLog] {
        guard let patient = normalizedPatientKey(row) else { return [] }
        let ownGroup = groupID(of: row)
        let cutoff = referenceDate.addingTimeInterval(-30 * 24 * 60 * 60)
        let candidates = rows.filter { other in
            guard other.id != row.id, normalizedPatientKey(other) == patient else { return false }
            if let ownGroup, groupID(of: other) == ownGroup { return false }
            if isAwaitingReturn(other) { return true }
            guard let receivedAt = other.receivedFromCdlAt else { return false }
            return receivedAt >= cutoff
        }
        return sortedParts(candidates)
    }

    // MARK: Linking

    /// Puts every given row (and any combo one of them already belongs to)
    /// into one combo. Returns every row whose link changed.
    @discardableResult
    static func link(_ rowsToLink: [CDLCaseLog], allRows: [CDLCaseLog]) -> [CDLCaseLog] {
        var unique: [CDLCaseLog] = []
        var seen: Set<UUID> = []
        for row in rowsToLink where !seen.contains(row.id) {
            seen.insert(row.id)
            unique.append(row)
        }
        guard unique.count >= 2 else { return [] }

        let existingGroups = unique.compactMap(groupID(of:))
        let target = existingGroups.sorted().first ?? UUID().uuidString
        let merging = Set(existingGroups)

        var changed: [CDLCaseLog] = []
        var changedIDs: Set<UUID> = []
        func assign(_ row: CDLCaseLog) {
            guard groupID(of: row) != target, !changedIDs.contains(row.id) else { return }
            row.comboGroupId = target
            changed.append(row)
            changedIDs.insert(row.id)
        }
        for row in allRows {
            if let current = groupID(of: row), merging.contains(current) {
                assign(row)
            }
        }
        unique.forEach(assign)
        return changed
    }

    /// Takes this row out of its combo. A combo left with one case stops
    /// being a combo, so that last case is unlinked too. Returns every row
    /// whose link changed.
    @discardableResult
    static func unlink(_ row: CDLCaseLog, allRows: [CDLCaseLog]) -> [CDLCaseLog] {
        guard let current = groupID(of: row) else { return [] }
        row.comboGroupId = nil
        var changed = [row]
        let remaining = allRows.filter { $0.id != row.id && groupID(of: $0) == current }
        if remaining.count == 1, let last = remaining.first {
            last.comboGroupId = nil
            changed.append(last)
        }
        return changed
    }

    // MARK: Hold and release

    /// Nil when the row is not part of a combo. With `asOf`, a part counts as
    /// back only if it was received by then (used for a given report day).
    static func holdState(
        for row: CDLCaseLog,
        index: CDLComboIndex,
        asOf: Date? = nil
    ) -> CDLComboHoldState? {
        let members = index.members(of: row)
        guard members.count >= 2 else { return nil }
        let back = members.filter { isBack($0, asOf: asOf) }.count
        let total = members.count
        if back == total { return .readyForBench(total: total) }
        if isBack(row, asOf: asOf) { return .inCabinet(back: back, total: total) }
        return .awaitingPart(back: back, total: total)
    }

    static func holdState(for row: CDLCaseLog, in rows: [CDLCaseLog]) -> CDLComboHoldState? {
        holdState(for: row, index: CDLComboIndex(rows: rows + [row]))
    }

    static func holdStates(in rows: [CDLCaseLog]) -> [UUID: CDLComboHoldState] {
        let index = CDLComboIndex(rows: rows)
        guard !index.isEmpty else { return [:] }
        var states: [UUID: CDLComboHoldState] = [:]
        for row in rows {
            if let state = holdState(for: row, index: index) {
                states[row.id] = state
            }
        }
        return states
    }

    /// Added to the receive confirmation so Tina knows where the case goes.
    static func receiveGuidance(for row: CDLCaseLog, in rows: [CDLCaseLog]) -> String? {
        let index = CDLComboIndex(rows: rows + [row])
        guard let state = holdState(for: row, index: index) else { return nil }
        switch state {
        case let .inCabinet(back, total):
            let waiting = index.partners(of: row)
                .filter { !isBack($0, asOf: nil) }
                .map(caseLabel)
                .joined(separator: ", ")
            return "Combo case: part \(back) of \(total) received. Put it in the doctor's cabinet, not on the bench. Still waiting on \(waiting)."
        case let .readyForBench(total):
            return "Combo case complete: all \(total) parts received. They can all go to the doctor's bench now."
        case .awaitingPart:
            return nil
        }
    }

    // MARK: Doctor notice

    /// The line a case gets in the daily doctor notice for the report day
    /// ending at `asOf`. Nil when the case is not in a combo, or when it is
    /// still at the lab and no other part is back yet.
    static func reportAnnotation(
        for row: CDLCaseLog,
        index: CDLComboIndex,
        asOf: Date
    ) -> CDLComboReportAnnotation? {
        guard let state = holdState(for: row, index: index, asOf: asOf) else { return nil }
        switch state {
        case let .readyForBench(total):
            return CDLComboReportAnnotation(
                status: "COMBO COMPLETE",
                summary: "Combo complete: all \(total) parts received, ready for the bench"
            )
        case let .inCabinet(back, total):
            let waiting = index.partners(of: row)
                .filter { !isBack($0, asOf: asOf) }
                .map(caseLabel)
                .joined(separator: ", ")
            return CDLComboReportAnnotation(
                status: "PART \(back) OF \(total) RECEIVED",
                summary: "Combo part \(back) of \(total) received; in your cabinet, waiting on \(remainingPhrase(back: back, total: total)) (\(waiting))"
            )
        case let .awaitingPart(back, total):
            guard back > 0 else { return nil }
            return CDLComboReportAnnotation(
                status: nil,
                summary: "Combo: \(back) of \(total) parts back, waiting on this part"
            )
        }
    }

    // MARK: Helpers

    static func isAwaitingReturn(_ row: CDLCaseLog) -> Bool {
        row.receivedFromCdlAt == nil && row.normalizedStatus != "completed"
    }

    private static func isBack(_ row: CDLCaseLog, asOf: Date?) -> Bool {
        guard let receivedAt = row.receivedFromCdlAt else { return false }
        guard let asOf else { return true }
        return receivedAt <= asOf
    }

    private static func remainingPhrase(back: Int, total: Int) -> String {
        let remaining = total - back
        if remaining == 1 {
            return total == 2 ? "the second part" : "the last part"
        }
        return "\(remaining) more parts"
    }
}
