import Foundation
import SwiftData

enum CDLPrivacyService {
    @discardableResult
    static func purgeStoredPHI(in context: ModelContext) -> Int {
        let rows = (try? context.fetch(FetchDescriptor<CDLCaseLog>())) ?? []
        var changed = 0
        for row in rows {
            if sanitizeCaseStorage(row) {
                changed += 1
            }
        }
        if changed > 0 {
            try? context.save()
        }
        return changed
    }

    @discardableResult
    static func sanitizeCaseStorage(_ row: CDLCaseLog) -> Bool {
        var changed = false

        if let attachments = row.attachments, !attachments.isEmpty {
            for filename in attachments {
                ImageStorageService.shared.delete(filename: filename)
            }
            row.attachments = nil
            changed = true
        }

        if row.rxInstructionsRaw != nil {
            row.rxInstructionsRaw = nil
            changed = true
        }

        if row.chartingNotesRaw != nil {
            row.chartingNotesRaw = nil
            changed = true
        }

        if let notes = row.notes, looksLikeOCRDump(notes) {
            row.notes = nil
            changed = true
        }

        return changed
    }

    private static func looksLikeOCRDump(_ value: String) -> Bool {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return false }

        if text.count > 500 {
            return true
        }

        let newlineCount = text.filter { $0 == "\n" }.count
        if newlineCount > 8 {
            return true
        }

        let lower = text.lowercased()
        let markers = [
            "dental laboratory",
            "patient's name",
            "estimated arrive",
            "charting notes",
            "enclosures",
            "requested return",
            "ship date"
        ]
        let hits = markers.filter { lower.contains($0) }.count
        return hits >= 2
    }
}

