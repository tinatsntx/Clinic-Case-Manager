import Foundation
import ImageIO
import UIKit
import Vision

struct OCRLine: Equatable {
    let text: String
    let normalizedText: String
    let boundingBox: CGRect
    let confidence: Float
    let pass: OCRPass
    let sourceRegion: LabCardField?
}

enum OCRPass: Equatable {
    case accurateLanguageCorrected
    case accurateRaw
    case enhancedRaw
}

enum OcrParser {
    static func recognizeBarcodes(in image: UIImage) throws -> [String] {
        guard let cgImage = image.cgImage else { return [] }
        let handler = VNImageRequestHandler(
            cgImage: cgImage,
            orientation: CGImagePropertyOrientation(image.imageOrientation),
            options: [:]
        )
        return try recognizeBarcodes { request in
            try handler.perform([request])
            return (request.results ?? []).compactMap(\.payloadStringValue)
        }
    }

    /// Runs the default-revision detector, then the Revision1 compatibility detector, through `detect`.
    /// Internal seam so tests can stub Vision outcomes without real barcode images.
    static func recognizeBarcodes(detect: (VNDetectBarcodesRequest) throws -> [String]) throws -> [String] {
        let request = VNDetectBarcodesRequest()
        let compatibilityRequest = VNDetectBarcodesRequest()
        compatibilityRequest.revision = VNDetectBarcodesRequestRevision1
        // One successful barcode (often DOC) does not mean the CN was found.
        // Combine both detectors instead of stopping after the first payload, and
        // keep the compatibility pass when the default revision fails (e.g. Vision Code=9).
        var values: [String] = []
        var primaryError: Error?
        do {
            values += try detect(request)
        } catch {
            primaryError = error
        }
        do {
            values += try detect(compatibilityRequest)
        } catch {
            if let primaryError { throw primaryError }
        }
        return Array(Set(values)).sorted()
    }

    static func recognizeText(in image: UIImage) async throws -> String {
        try await recognizeDocument(in: image).text
    }

    static func recognizeDocument(in image: UIImage) async throws -> (text: String, lines: [OCRLine]) {
        // Run two passes: one language-corrected and one raw for IDs/codes.
        var lines = try await recognizeStructuredText(
            in: image,
            usesLanguageCorrection: true,
            minimumTextHeight: 0.02
        )
        lines += try await recognizeStructuredText(
            in: image,
            usesLanguageCorrection: false,
            minimumTextHeight: 0.008
        )

        // Normalize into reading order so field-to-value parsing stays aligned.
        lines.sort(by: sortLinesForReadingOrder)

        let deduped = dedupeLines(lines)

        return (deduped.joined(separator: "\n"), lines)
    }

    static func recognizeStructuredText(
        in image: UIImage,
        regionOfInterest: CGRect? = nil,
        customWords: [String] = [],
        preservedShortTokens: Set<String> = [],
        usesLanguageCorrection: Bool,
        minimumTextHeight: Float,
        pass: OCRPass? = nil
    ) async throws -> [OCRLine] {
        guard let cgImage = image.cgImage else {
            throw NSError(
                domain: "OCR",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "Invalid image"]
            )
        }

        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        let resolvedPass = pass ?? (usesLanguageCorrection ? .accurateLanguageCorrected : .accurateRaw)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = usesLanguageCorrection
        request.minimumTextHeight = minimumTextHeight
        request.recognitionLanguages = ["en-US"]
        if let regionOfInterest {
            request.regionOfInterest = regionOfInterest
        }
        request.customWords = Array(Set(defaultCustomWords + customWords))

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
        try handler.perform([request])
        let observations = request.results ?? []
        return observations.compactMap { observation in
            guard let candidate = observation.topCandidates(1).first else { return nil }
            let normalizedText = normalizedOCRLine(candidate.string)
            guard isUsefulOCRLine(normalizedText, preservingShortTokens: preservedShortTokens) else { return nil }
            return OCRLine(
                text: candidate.string,
                normalizedText: normalizedText,
                boundingBox: observation.boundingBox,
                confidence: candidate.confidence,
                pass: resolvedPass,
                sourceRegion: nil
            )
        }
        .sorted(by: sortLinesForReadingOrder)
    }

    private static var defaultCustomWords: [String] {
        [
            "CDL", "DOC", "RPD", "vacuformed", "retainer", "shade",
            "mandibular", "maxillary", "implant", "occlusal",
            "Avadent", "Meharry", "porcelain", "zirconia", "occlusion"
        ]
    }

    private static func sortLinesForReadingOrder(_ lhs: OCRLine, _ rhs: OCRLine) -> Bool {
        let yDelta = abs(lhs.boundingBox.midY - rhs.boundingBox.midY)
        if yDelta > 0.012 {
            return lhs.boundingBox.midY > rhs.boundingBox.midY
        }
        let xDelta = abs(lhs.boundingBox.minX - rhs.boundingBox.minX)
        if xDelta > 0.006 {
            return lhs.boundingBox.minX < rhs.boundingBox.minX
        }
        return passPriority(lhs.pass) < passPriority(rhs.pass)
    }

    private static func passPriority(_ pass: OCRPass) -> Int {
        switch pass {
        case .accurateLanguageCorrected:
            return 0
        case .accurateRaw:
            return 1
        case .enhancedRaw:
            return 2
        }
    }

    private static func dedupeLines(_ lines: [OCRLine]) -> [String] {
        var order: [String] = []
        var bestByKey: [String: (text: String, score: Int)] = [:]

        for line in lines {
            let normalizedText = line.normalizedText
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

    static func isUsefulOCRLine(_ line: String, preservingShortTokens: Set<String> = []) -> Bool {
        guard !line.isEmpty else { return false }
        // Focused identifier OCR must keep a separately recognized CN prefix.
        // Other scans retain the existing short-fragment noise filter.
        if preservingShortTokens.contains(line.uppercased()) { return true }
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
