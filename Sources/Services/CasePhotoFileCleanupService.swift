import Foundation
import SwiftData

/// Removes photo files once no saved record points at them.
///
/// Call it only after the delete that dropped the reference has been saved.
/// Restores and older builds can share one file between records, so a file
/// another case or lab entry still lists is always kept.
enum CasePhotoFileCleanupService {
    static func photoFilenames(of row: CDLCaseLog) -> [String] {
        (row.attachments ?? []) + (row.handoffProofAttachments ?? [])
    }

    @discardableResult
    static func deleteFilesNoLongerReferenced(
        _ filenames: [String],
        in context: ModelContext,
        delete: (String) -> Void = { ImageStorageService.shared.delete(filename: $0) }
    ) -> Int {
        let candidates = Set(filenames)
        guard !candidates.isEmpty,
              let cases = try? context.fetch(FetchDescriptor<CDLCaseLog>()),
              let labRows = try? context.fetch(FetchDescriptor<LabWorkLog>()) else { return 0 }

        var referenced = Set<String>()
        for row in cases {
            referenced.formUnion(photoFilenames(of: row))
        }
        for labRow in labRows {
            if let cardPhoto = labRow.cardPhotoRelativePath {
                referenced.insert(cardPhoto)
            }
        }

        let orphaned = candidates.subtracting(referenced)
        for filename in orphaned.sorted() {
            delete(filename)
        }
        return orphaned.count
    }
}
