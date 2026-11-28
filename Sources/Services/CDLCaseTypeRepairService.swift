import Foundation
import UIKit

struct CDLCaseTypeRepairSummary: Equatable {
    let checkedRows: Int
    let repairedRows: Int
    let flaggedRows: Int

    var changedRows: Int {
        repairedRows + flaggedRows
    }
}

enum CDLCaseTypeRepairService {
    static func repairInvalidCaseTypes(
        in rows: [CDLCaseLog],
        didChange: (CDLCaseLog) -> Void = { _ in }
    ) -> CDLCaseTypeRepairSummary {
        var checkedRows = 0
        var repairedRows = 0
        var flaggedRows = 0

        for row in rows {
            guard CDLCaseClassificationService.normalizedCaseType(row.caseType) == nil else { continue }
            checkedRows += 1

            let parsed = parsedStoredOCR(for: row)
            let parsedProduct = CDLCaseClassificationService.normalizedProduct(parsed?.product)
            let currentProduct = CDLCaseClassificationService.normalizedProduct(row.product)
            let repairedCaseType =
                CDLCaseClassificationService.normalizedCaseType(parsed?.caseType)
                ?? CDLCaseClassificationService.derivedCaseType(fromProduct: parsedProduct)
                ?? CDLCaseClassificationService.derivedCaseType(fromProduct: currentProduct)

            guard let repairedCaseType else {
                if !row.needsReview {
                    row.needsReview = true
                    row.updatedAt = Date()
                    flaggedRows += 1
                    didChange(row)
                }
                continue
            }

            row.caseType = repairedCaseType
            if currentProduct == nil, let parsedProduct {
                row.product = parsedProduct
            }
            CDLCaseQualityService.applyReviewFlag(to: row)
            row.updatedAt = Date()
            repairedRows += 1
            didChange(row)
        }

        return CDLCaseTypeRepairSummary(
            checkedRows: checkedRows,
            repairedRows: repairedRows,
            flaggedRows: flaggedRows
        )
    }

    @MainActor
    static func repairInvalidCaseTypesUsingStoredEvidence(
        in rows: [CDLCaseLog],
        canEdit: () -> Bool = { true },
        didChange: (CDLCaseLog) -> Void = { _ in }
    ) async -> CDLCaseTypeRepairSummary {
        guard canEdit() else { return CDLCaseTypeRepairSummary(checkedRows: 0, repairedRows: 0, flaggedRows: 0) }
        var summary = repairInvalidCaseTypes(in: rows, didChange: didChange)
        let remainingRows = rows.filter { CDLCaseClassificationService.normalizedCaseType($0.caseType) == nil }

        for row in remainingRows {
            guard canEdit() else { break }
            let parsed = await parsedStoredCasePhotos(for: row)
            guard canEdit() else { break }
            guard let parsed, CDLCaseClassificationService.normalizedCaseType(row.caseType) == nil else { continue }
            let parsedProduct = CDLCaseClassificationService.normalizedProduct(parsed.product)
            let currentProduct = CDLCaseClassificationService.normalizedProduct(row.product)
            let repairedCaseType =
                CDLCaseClassificationService.normalizedCaseType(parsed.caseType)
                ?? CDLCaseClassificationService.derivedCaseType(fromProduct: parsedProduct)
                ?? CDLCaseClassificationService.derivedCaseType(fromProduct: currentProduct)

            guard let repairedCaseType else { continue }
            row.caseType = repairedCaseType
            if currentProduct == nil, let parsedProduct {
                row.product = parsedProduct
            }
            CDLCaseQualityService.applyReviewFlag(to: row)
            row.updatedAt = Date()
            didChange(row)
            summary = CDLCaseTypeRepairSummary(
                checkedRows: summary.checkedRows,
                repairedRows: summary.repairedRows + 1,
                flaggedRows: summary.flaggedRows
            )
        }

        return summary
    }

    private static func parsedStoredOCR(for row: CDLCaseLog) -> CDLParseResult? {
        let storedText = [
            row.rxInstructionsRaw,
            row.chartingNotesRaw
        ]
            .compactMap { value -> String? in
                let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                return trimmed.isEmpty ? nil : trimmed
            }
            .joined(separator: "\n\n")

        guard !storedText.isEmpty else { return nil }
        return CDLFreeTextParser.parse(text: storedText)
    }

    private static func parsedStoredCasePhotos(for row: CDLCaseLog) async -> CDLParseResult? {
        let filenames = row.attachments ?? []
        guard !filenames.isEmpty else { return nil }

        var recognizedPages: [String] = []
        for filename in filenames.prefix(3) {
            guard let image = ImageStorageService.shared.load(filename: filename),
                  let text = try? await OcrParser.recognizeText(in: image) else {
                continue
            }
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                recognizedPages.append(trimmed)
            }
        }

        guard !recognizedPages.isEmpty else { return nil }
        return CDLFreeTextParser.parse(text: recognizedPages.joined(separator: "\n\n--- PHOTO BREAK ---\n\n"))
    }
}
