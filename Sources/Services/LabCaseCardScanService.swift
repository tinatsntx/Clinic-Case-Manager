import Foundation
import UIKit

enum LabCaseCardScanService {
    static func patientResolution(from image: UIImage, patients: [Patient]) async throws -> LabPatientResolution? {
        let text = try await OcrParser.recognizeText(in: image)
        let localResolution = patientResolution(from: text, patients: patients)

        if let aiResolution = await aiEnhancedPatientResolution(
            ocrText: text,
            image: image,
            patients: patients,
            localResolution: localResolution
        ) {
            return aiResolution
        }

        return localResolution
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

    static func preferredPatientFieldValue(from resolution: LabPatientResolution) -> String {
        resolution.canonicalPatientID ?? resolution.patientDisplayKey
    }

    private struct ScoredCandidate {
        let sourceText: String
        let resolution: LabPatientResolution
        let score: Int
    }

    private static func aiEnhancedPatientResolution(
        ocrText: String,
        image: UIImage,
        patients: [Patient],
        localResolution: LabPatientResolution?
    ) async -> LabPatientResolution? {
        if let localResolution,
           localResolution.matchedExistingPatient,
           localResolution.canonicalPatientID != nil {
            return localResolution
        }

        let aiProxy = AIProxyClient.shared
        guard aiProxy.fallbackEnabled else { return nil }
        guard aiProxy.endpointValidationMessage() == nil else { return nil }
        guard !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }

        do {
            let result = try await aiProxy.extractFields(
                ocrText: ocrText,
                image: image,
                draftFields: AIExtractionDraftFields(
                    patientID: localResolution.flatMap(preferredPatientFieldValue(from:)),
                    doctor: nil,
                    product: nil,
                    caseType: nil,
                    tooth: nil,
                    shade: nil
                ),
                requiredFields: [.patientID]
            )

            let aiPatientID = (result.values[.patientID] ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !aiPatientID.isEmpty else { return nil }

            return patientCandidates(from: aiPatientID)
                .compactMap { patientResolution(from: $0, patients: patients) }
                .sorted { lhs, rhs in
                    score(for: lhs, sourceText: preferredPatientFieldValue(from: lhs))
                        > score(for: rhs, sourceText: preferredPatientFieldValue(from: rhs))
                }
                .first
                ?? localResolution
        } catch {
            return nil
        }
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
            #"(?i)[A-Z][A-Z'\-]{1,}\s+[A-Z][0-9]{4}"#,
            #"(?i)[A-Z][A-Z'\-]{1,}\s+([A-Z])\s+[0-9]{4}"#,
            #"(?i)[A-Z][A-Z'\-]{1,}\s+[A-Z][A-Z'\-]{1,}\s+[0-9]{4}"#
        ]
    }

    private static func patientCandidates(from rawValue: String) -> [String] {
        let normalized = normalizedCandidate(rawValue)
        guard !normalized.isEmpty else { return [] }

        var ordered: [String] = []
        var seen: Set<String> = []

        func append(_ value: String?) {
            guard let value else { return }
            let normalizedValue = normalizedCandidate(value)
            guard !normalizedValue.isEmpty else { return }
            guard seen.insert(normalizedValue).inserted else { return }
            ordered.append(normalizedValue)
        }

        append(rawValue)
        append(normalized)
        append(normalized.replacingOccurrences(of: ",", with: " "))

        if let canonical = PatientIdentityFormatter.canonicalPatientID(from: normalized) {
            append(canonical)
            append(PatientIdentityFormatter.label(from: canonical))
        }

        if let pieces = firstMatchGroups(
            in: normalized,
            pattern: #"(?i)^([A-Z][A-Z'\-]{1,})\s+([A-Z])([0-9]{4})$"#
        ), pieces.count >= 3 {
            append("\(pieces[0]), \(pieces[1])\(pieces[2])")
            append("\(pieces[0]) \(pieces[1]) \(pieces[2])")
        }

        if let pieces = firstMatchGroups(
            in: normalized,
            pattern: #"(?i)^([A-Z][A-Z'\-]{1,})\s+([A-Z][A-Z'\-]{1,})\s+([0-9]{4})$"#
        ), pieces.count >= 3 {
            append("\(pieces[0]), \(pieces[1]) \(pieces[2])")
            append("\(pieces[0]), \(String(pieces[1].prefix(1)))\(pieces[2])")
        }

        return ordered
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

    private static func firstMatchGroups(in text: String, pattern: String) -> [String]? {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let nsText = text as NSString
        guard let match = regex.firstMatch(in: text, options: [], range: NSRange(location: 0, length: nsText.length)) else {
            return nil
        }

        var groups: [String] = []
        for index in 1..<match.numberOfRanges {
            let range = match.range(at: index)
            guard range.location != NSNotFound else { continue }
            groups.append(nsText.substring(with: range))
        }
        return groups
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
