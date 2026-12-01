import Foundation

enum LabDoctorRankingService {
    static func quickLogPickerChoices(in names: [String], activity: DoctorActivityResolver) -> [String] {
        names.filter { !activity.isInactive(providerName: $0) }
    }

    /// Preserve the roster's usage order and exact display values while searching.
    static func matchingDoctorNames(in names: [String], searchText: String) -> [String] {
        let terms = searchText.split(whereSeparator: { $0.isWhitespace })
        return names.filter { name in
            terms.allSatisfy { name.localizedStandardContains(String($0)) }
        }
    }

    private enum DisplaySource: Int {
        case panMapping = -1
        case preset = 0
        case cdl = 1
        case lab = 2
        case contact = 3
    }

    private struct RankedDoctor {
        let displayName: String
        let usageCount: Int
        let source: DisplaySource
        let discoveryIndex: Int
    }

    static func rankedDoctorNames(
        doctorContacts: [DoctorContact],
        labRows: [LabWorkLog],
        cdlRows: [CDLCaseLog],
        presets: [String],
        panColorMappings: [LabDoctorPanColorMapping] = []
    ) -> [String] {
        var rankedByKey: [String: RankedDoctor] = [:]
        var nextDiscoveryIndex = 0

        func noteDoctor(_ rawValue: String, usageIncrement: Int, source: DisplaySource) {
            let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = DoctorDailyReportService.doctorIdentityKey(trimmed)
            guard !trimmed.isEmpty, !key.isEmpty else { return }

            if let existing = rankedByKey[key] {
                let preferredName: String
                let preferredSource: DisplaySource
                if source.rawValue > existing.source.rawValue {
                    preferredName = trimmed
                    preferredSource = source
                } else {
                    preferredName = existing.displayName
                    preferredSource = existing.source
                }

                rankedByKey[key] = RankedDoctor(
                    displayName: preferredName,
                    usageCount: existing.usageCount + usageIncrement,
                    source: preferredSource,
                    discoveryIndex: existing.discoveryIndex
                )
            } else {
                rankedByKey[key] = RankedDoctor(
                    displayName: trimmed,
                    usageCount: usageIncrement,
                    source: source,
                    discoveryIndex: nextDiscoveryIndex
                )
                nextDiscoveryIndex += 1
            }
        }

        // Legacy/restored mappings can exist without a contact or previous case.
        // They must be selectable without falsifying this case's actual pan color.
        panColorMappings.compactMap(\.sanitized).forEach {
            noteDoctor($0.doctorName, usageIncrement: 0, source: .panMapping)
        }
        presets.forEach { noteDoctor($0, usageIncrement: 0, source: .preset) }
        doctorContacts.forEach { noteDoctor($0.name, usageIncrement: 0, source: .contact) }
        labRows.forEach { noteDoctor($0.doctorName, usageIncrement: 1, source: .lab) }
        cdlRows.forEach { noteDoctor($0.provider, usageIncrement: 1, source: .cdl) }

        return rankedByKey.values
            .sorted { lhs, rhs in
                if lhs.usageCount != rhs.usageCount {
                    return lhs.usageCount > rhs.usageCount
                }
                if lhs.source != rhs.source {
                    return lhs.source.rawValue > rhs.source.rawValue
                }
                let nameOrder = lhs.displayName.localizedCaseInsensitiveCompare(rhs.displayName)
                if nameOrder != .orderedSame {
                    return nameOrder == .orderedAscending
                }
                return lhs.discoveryIndex < rhs.discoveryIndex
            }
            .map(\.displayName)
    }
}
