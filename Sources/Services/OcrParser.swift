import Foundation
import ImageIO
import UIKit
import Vision

enum OcrParser {
    private struct RecognizedLine {
        let text: String
        let boundingBox: CGRect
        let passPriority: Int
    }

    static func recognizeText(in image: UIImage) async throws -> String {
        guard let cgImage = image.cgImage else {
            throw NSError(
                domain: "OCR",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "Invalid image"]
            )
        }

        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        var lines: [RecognizedLine] = []

        // Run two passes: one language-corrected and one raw for IDs/codes.
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: true,
            minimumTextHeight: 0.02,
            passPriority: 0
        )
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: false,
            minimumTextHeight: 0.008,
            passPriority: 1
        )

        // Normalize into reading order so field-to-value parsing stays aligned.
        lines.sort { lhs, rhs in
            let yDelta = abs(lhs.boundingBox.midY - rhs.boundingBox.midY)
            if yDelta > 0.012 {
                return lhs.boundingBox.midY > rhs.boundingBox.midY
            }
            let xDelta = abs(lhs.boundingBox.minX - rhs.boundingBox.minX)
            if xDelta > 0.006 {
                return lhs.boundingBox.minX < rhs.boundingBox.minX
            }
            return lhs.passPriority < rhs.passPriority
        }

        let deduped = dedupeLines(lines)

        return deduped.joined(separator: "\n")
    }

    private static func recognizeLines(
        cgImage: CGImage,
        orientation: CGImagePropertyOrientation,
        usesLanguageCorrection: Bool,
        minimumTextHeight: Float,
        passPriority: Int
    ) throws -> [RecognizedLine] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = usesLanguageCorrection
        request.minimumTextHeight = minimumTextHeight
        request.recognitionLanguages = ["en-US"]
        request.customWords = [
            "CDL", "DOC", "RPD", "vacuformed", "retainer", "shade",
            "mandibular", "maxillary", "implant", "occlusal",
            "Avadent", "Meharry", "porcelain", "zirconia", "occlusion"
        ]

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
        try handler.perform([request])
        let observations = request.results ?? []
        return observations.compactMap { observation in
            guard let text = observation.topCandidates(1).first?.string else { return nil }
            return RecognizedLine(text: text, boundingBox: observation.boundingBox, passPriority: passPriority)
        }
    }

    private static func dedupeLines(_ lines: [RecognizedLine]) -> [String] {
        var order: [String] = []
        var bestByKey: [String: (text: String, score: Int)] = [:]

        for line in lines {
            let normalizedText = normalizedOCRLine(line.text)
            guard isUsefulOCRLine(normalizedText) else { continue }
            let key = dedupeKey(for: normalizedText)
            guard !key.isEmpty else { continue }
            let score = lineQualityScore(normalizedText)

            if let existing = bestByKey[key] {
                if score > existing.score {
                    bestByKey[key] = (normalizedText, score)
                }
            } else {
                order.append(key)
                bestByKey[key] = (normalizedText, score)
            }
        }

        return order.compactMap { bestByKey[$0]?.text }
    }

    private static func normalizedOCRLine(_ line: String) -> String {
        line
            .replacingOccurrences(of: "\u{2013}", with: "-")
            .replacingOccurrences(of: "\u{2014}", with: "-")
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func dedupeKey(for line: String) -> String {
        line
            .lowercased()
            .replacingOccurrences(of: #"[^\p{L}\p{N}]"#, with: "", options: .regularExpression)
    }

    private static func isUsefulOCRLine(_ line: String) -> Bool {
        guard !line.isEmpty else { return false }
        if line.count == 1 {
            return line.contains(where: \.isNumber)
        }
        // Drop obvious OCR noise fragments.
        if line.count <= 2, !line.contains(where: \.isNumber) {
            return false
        }
        return true
    }

    private static func lineQualityScore(_ line: String) -> Int {
        let alnumCount = line.filter { $0.isLetter || $0.isNumber }.count
        let punctuationBonus = line.contains(":") ? 4 : 0
        let tokenBonus = min(line.split(separator: " ").count, 12)
        return alnumCount + punctuationBonus + tokenBonus
    }
}

private extension CGImagePropertyOrientation {
    init(_ orientation: UIImage.Orientation) {
        switch orientation {
        case .up: self = .up
        case .down: self = .down
        case .left: self = .left
        case .right: self = .right
        case .upMirrored: self = .upMirrored
        case .downMirrored: self = .downMirrored
        case .leftMirrored: self = .leftMirrored
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}
