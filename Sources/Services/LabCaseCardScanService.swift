import Foundation
import UIKit

enum LabCaseCardScanService {
    static func patientResolution(from image: UIImage, patients: [Patient]) async throws -> LabPatientResolution? {
        let text = try await OcrParser.recognizeText(in: image)
        return patientResolution(from: text, patients: patients)
    }

    static func patientResolution(from ocrText: String, patients: [Patient]) -> LabPatientResolution? {
        let candidates = candidateInputs(from: ocrText)
        let scored = candidates.compactMap { candidate -> ScoredCandidate? in
            guard let resolution = LabPatientLinkService.resolve(input: candidate, patients: patients) else {
                return nil
            }
            guard resolution.canonicalPatientID != nil || resolution.matchedExistingPatient || looksLikePatientDisplayKey(resolution.patientDisplayKey) else {
                return nil
            }
            return ScoredCandidate(
                sourceText: candidate,
                resolution: resolution,
                score: score(for: resolution, sourceText: candidate)
            )
        }

        return scored
            .sorted { lhs, rhs in
                if lhs.score != rhs.score {
                    return lhs.score > rhs.score
                }
                if lhs.sourceText.count != rhs.sourceText.count {
                    return lhs.sourceText.count < rhs.sourceText.count
                }
                return lhs.sourceText < rhs.sourceText
            }
            .first?
            .resolution
    }

    private struct ScoredCandidate {
        let sourceText: String
        let resolution: LabPatientResolution
        let score: Int
    }

    private static func candidateInputs(from ocrText: String) -> [String] {
        let normalizedText = ocrText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = normalizedText
            .components(separatedBy: .newlines)
            .map { normalizedCandidate($0) }
            .filter { !$0.isEmpty }

        var ordered: [String] = []
        var seen: Set<String> = []

        func append(_ value: String) {
            let normalized = normalizedCandidate(value)
            guard !normalized.isEmpty else { return }
            guard seen.insert(normalized).inserted else { return }
            ordered.append(normalized)
        }

        for pattern in patientPatterns {
            for match in regexMatches(pattern: pattern, in: normalizedText) {
                append(match)
            }
        }

        for line in lines {
            append(line)
        }

        for index in lines.indices {
            guard index < lines.index(before: lines.endIndex) else { break }
            append("\(lines[index]) \(lines[index + 1])")
        }

        append(lines.joined(separator: " "))
        return ordered
    }

    private static var patientPatterns: [String] {
        [
            #"(?i)[A-Z][A-Z'\-]{1,}\s*,\s*[A-Z]\s*[0-9]{4}"#,
            #"(?i)[A-Z][A-Z'\-]{1,}\s+([A-Z])\s+[0-9]{4}"#,
            #"(?i)[A-Z][A-Z'\-]{1,}\s+[A-Z][A-Z'\-]{1,}\s+[0-9]{4}"#
        ]
    }

    private static func regexMatches(pattern: String, in text: String) -> [String] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let nsText = text as NSString
        let matches = regex.matches(in: text, options: [], range: NSRange(location: 0, length: nsText.length))
        return matches.compactMap { match in
            guard match.range.location != NSNotFound else { return nil }
            return nsText.substring(with: match.range)
        }
    }

    private static func normalizedCandidate(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: "|", with: " ")
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func looksLikePatientDisplayKey(_ value: String) -> Bool {
        value.range(
            of: #"(?i)^[A-Z][A-Z'\-]{1,}\s+[A-Z]\s+[0-9]{4}$"#,
            options: .regularExpression
        ) != nil
    }

    private static func score(for resolution: LabPatientResolution, sourceText: String) -> Int {
        var value = 0
        if resolution.matchedExistingPatient {
            value += 200
        }
        if resolution.canonicalPatientID != nil {
            value += 120
        }
        if sourceText.contains(",") {
            value += 15
        }
        if sourceText.range(of: #"[0-9]{4}"#, options: .regularExpression) != nil {
            value += 12
        }
        if sourceText.count <= 24 {
            value += 8
        }
        if sourceText == resolution.patientDisplayKey {
            value += 6
        }
        return value
    }
}
