import CoreGraphics
import Foundation
import UIKit

enum LabCardField: String, Hashable, Codable {
    case patientName
    case patientIdentifier
    case dentist
    case category
    case fullCard
}

struct LabCardFieldEvidence: Equatable {
    let field: LabCardField
    let rawText: String
    let lines: [OCRLine]
    let confidence: Float
    var source: Source = .labeled

    enum Source: String, Codable { case labeled, unlabeledRegion }
}

enum LabCardFieldExtractor {
    static func extractEvidence(
        from normalizedImage: LabCardNormalizedImage,
        patients: [Patient],
        knownDoctors: [String]
    ) async -> [LabCardFieldEvidence] {
        var evidence: [LabCardFieldEvidence] = []
        let fullCardWords = doctorCustomWords(from: knownDoctors)

        if let fullLines = try? await OcrParser.recognizeStructuredText(
            in: normalizedImage.cardImage,
            customWords: fullCardWords,
            usesLanguageCorrection: false,
            minimumTextHeight: 0.012
        ) {
            evidence += extractEvidence(from: fullLines)
            evidence.append(evidenceItem(field: .fullCard, rawText: joinedText(fullLines), lines: fullLines))
        }

        // Template coordinates are meaningful only after a card was found.
        let templateFields: [LabCardField] = normalizedImage.metadata.rectangleDetected
            ? [.patientName, .patientIdentifier, .dentist, .category] : []
        for field in templateFields {
            if let fieldEvidence = await templateEvidence(
                field: field,
                image: normalizedImage.cardImage,
                enhancedImage: normalizedImage.enhancedImage,
                patients: patients,
                knownDoctors: knownDoctors,
                allowUnlabeledName: !evidence.contains { $0.field == .patientName }
            ) {
                evidence.append(fieldEvidence)
            }
        }

        return mergedEvidence(evidence)
    }

    private static func templateEvidence(
        field: LabCardField,
        image: UIImage,
        enhancedImage: UIImage,
        patients: [Patient],
        knownDoctors: [String],
        allowUnlabeledName: Bool
    ) async -> LabCardFieldEvidence? {
        let config = ocrConfig(for: field, patients: patients, knownDoctors: knownDoctors)
        var lines: [OCRLine] = []

        if let recognized = try? await OcrParser.recognizeStructuredText(
            in: image,
            regionOfInterest: config.region,
            customWords: config.customWords,
            usesLanguageCorrection: config.usesLanguageCorrection,
            minimumTextHeight: config.minimumTextHeight
        ) {
            lines += recognized.map { $0.withSourceRegion(field) }
        }

        if let enhanced = try? await OcrParser.recognizeStructuredText(
            in: enhancedImage,
            regionOfInterest: config.region,
            customWords: config.customWords,
            usesLanguageCorrection: config.usesLanguageCorrection,
            minimumTextHeight: config.minimumTextHeight,
            pass: .enhancedRaw
        ) {
            lines += enhanced.map { $0.withSourceRegion(field) }
        }

        let deduped = dedupe(lines)
        guard !deduped.isEmpty else { return nil }
        if field == .patientName || field == .patientIdentifier {
            if let labeled = extractEvidence(from: deduped).first(where: { $0.field == field }) {
                return labeled
            }
            return field == .patientName && allowUnlabeledName
                ? unlabeledPatientNameEvidence(from: deduped) : nil
        }
        let rawText = joinedText(deduped)
        if field == .category, rawText.range(of: #"[0-9]"#, options: .regularExpression) == nil {
            return nil
        }
        return evidenceItem(field: field, rawText: rawText, lines: deduped)
    }

    /// Only the rectified name region may supply an unlabeled name. It cannot
    /// borrow an identifier or a saved patient from unrelated card text.
    static func unlabeledPatientNameEvidence(from lines: [OCRLine]) -> LabCardFieldEvidence? {
        let candidates = dedupe(lines).filter { line in
            let text = line.normalizedText.uppercased()
            let tokens = text.split(whereSeparator: { !$0.isLetter }).map(String.init)
            return !text.contains(where: \.isNumber)
                && (tokens.count >= 2 || text.contains(","))
                && tokens.allSatisfy { !LabCardSemanticResolver.blockedPatientNameWords.contains($0) }
        }
        guard candidates.count == 1, let line = candidates.first else { return nil }
        var item = evidenceItem(field: .patientName, rawText: line.normalizedText, lines: [line.withSourceRegion(.patientName)])
        item.source = .unlabeledRegion
        return item
    }

    static func extractEvidence(from lines: [OCRLine]) -> [LabCardFieldEvidence] {
        var evidence: [LabCardFieldEvidence] = []
        // Vision observations can contain multiple logical lines. Keep each
        // fragment attached to its original observation before filtering so a
        // newline cannot shift the following fields onto another rectangle.
        let logicalLines = lines.sorted(by: readingOrder).flatMap { line in
            line.normalizedText.components(separatedBy: .newlines).map { text in
                (source: line, text: text)
            }
        }
        let identityLines = patientLinesExcludingTreatment(logicalLines.map { $0.text })

        for index in logicalLines.indices {
            let line = logicalLines[index].source
            let normalized = normalizedSearchText(identityLines[index])
            let nextText = index + 1 < identityLines.count ? normalizedSearchText(identityLines[index + 1]) : nil

            if let raw = value(after: patientNameLabels, in: normalized)
                ?? nextValue(when: isPatientNameLabel(normalized), nextText: nextText) {
                evidence.append(evidenceItem(field: .patientName, rawText: stopAtKnownField(raw), lines: [line.withSourceRegion(.patientName)]))
            }

            if !startsWithPatientNameLabel(normalized),
               let raw = value(after: patientIdentifierLabels, in: normalized)
                ?? nextValue(when: isPatientIdentifierLabel(normalized), nextText: nextText) {
                evidence.append(evidenceItem(field: .patientIdentifier, rawText: stopAtKnownField(raw), lines: [line.withSourceRegion(.patientIdentifier)]))
            }

            if let raw = value(after: dentistLabels, in: normalized)
                ?? nextValue(when: isLabelOnly(normalized, labels: dentistLabels), nextText: nextText) {
                evidence.append(evidenceItem(field: .dentist, rawText: stopAtKnownField(raw), lines: [line.withSourceRegion(.dentist)]))
            }

            if let raw = value(after: categoryLabels, in: normalized)
                ?? nextValue(when: isLabelOnly(normalized, labels: categoryLabels), nextText: nextText) {
                evidence.append(evidenceItem(field: .category, rawText: stopAtKnownField(raw), lines: [line.withSourceRegion(.category)]))
            }
        }

        return evidence
    }

    /// Treatment instructions can contain names and four-digit numbers. Keep
    /// their section out of identity matching until an explicit field resumes.
    static func patientTextExcludingTreatment(_ text: String) -> String {
        patientLinesExcludingTreatment(text.components(separatedBy: .newlines)).joined(separator: "\n")
    }

    /// Mapping preserves one output per logical line, including blank lines.
    private static func patientLinesExcludingTreatment(_ lines: [String]) -> [String] {
        var inTreatment = false
        return lines.map { line in
            let normalized = normalizedSearchText(line)
            if (patientNameLabels + patientIdentifierLabels + dentistLabels + categoryLabels).contains(where: {
                normalized == $0 || normalized.hasPrefix($0 + " ")
            }) { inTreatment = false }
            if let marker = line.range(
                of: #"\b(?:TREATMENT(?:\s+PLAN)?|(?:LAB\s+)?PROCEDURES?|WORK\s+REQUESTED|RX\s+INSTRUCTIONS|INSTRUCTIONS|APPLIANCE)\b"#,
                options: [.regularExpression, .caseInsensitive]
            ) {
                let prefix = inTreatment ? "" : String(line[..<marker.lowerBound])
                inTreatment = true
                return prefix
            }
            return inTreatment ? "" : line
        }
    }

    private static var patientNameLabels: [String] {
        [
            "PATIENT S NAME",
            "PATIENTS NAME",
            "PATIENT NAME",
            "PT NAME"
        ]
    }

    private static var patientIdentifierLabels: [String] {
        [
            "PATIENT",
            "SSN",
            "DOD ID",
            "DODID",
            "DOD",
            "LAST 4",
            "LAST4"
        ]
    }

    private static var dentistLabels: [String] {
        ["DENTIST", "DOCTOR", "PROVIDER"]
    }

    private static var categoryLabels: [String] {
        ["CATEGORY"]
    }

    static func ocrConfig(
        for field: LabCardField,
        patients: [Patient],
        knownDoctors: [String]
    ) -> (region: CGRect, customWords: [String], usesLanguageCorrection: Bool, minimumTextHeight: Float) {
        switch field {
        case .patientName:
            return (
                CGRect(x: 0.01, y: 0.64, width: 0.94, height: 0.33),
                [],
                false,
                0.012
            )
        case .patientIdentifier:
            return (
                CGRect(x: 0.01, y: 0.60, width: 0.60, height: 0.25),
                [],
                false,
                0.009
            )
        case .dentist:
            return (
                CGRect(x: 0.04, y: 0.02, width: 0.28, height: 0.20),
                doctorCustomWords(from: knownDoctors),
                true,
                0.012
            )
        case .category:
            return (
                CGRect(x: 0.24, y: 0.62, width: 0.22, height: 0.22),
                [],
                false,
                0.009
            )
        case .fullCard:
            return (CGRect(x: 0, y: 0, width: 1, height: 1), [], true, 0.012)
        }
    }

    private static func customWords(patients: [Patient], knownDoctors: [String]) -> [String] {
        Array(Set(patientNameCustomWords(from: patients) + doctorCustomWords(from: knownDoctors)))
    }

    private static func patientNameCustomWords(from patients: [Patient]) -> [String] {
        patients.flatMap { patient in
            [
                patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines),
                patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
            ]
        }
        .filter { !$0.isEmpty }
    }

    private static func doctorCustomWords(from knownDoctors: [String]) -> [String] {
        knownDoctors.flatMap { doctor in
            let normalized = doctor.trimmingCharacters(in: .whitespacesAndNewlines)
            return [normalized] + normalized.split(separator: " ").map(String.init)
        }
        .filter { !$0.isEmpty }
    }

    private static func mergedEvidence(_ evidence: [LabCardFieldEvidence]) -> [LabCardFieldEvidence] {
        var byField: [LabCardField: LabCardFieldEvidence] = [:]
        var orderedFields: [LabCardField] = []

        for item in evidence where !item.rawText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            if byField[item.field] == nil {
                orderedFields.append(item.field)
                byField[item.field] = item
            } else if let existing = byField[item.field] {
                let combinedLines = dedupe(existing.lines + item.lines)
                let combinedText = joinedUniqueTexts([existing.rawText, item.rawText])
                byField[item.field] = evidenceItem(field: item.field, rawText: combinedText, lines: combinedLines)
            }
        }

        return orderedFields.compactMap { byField[$0] }
    }

    private static func evidenceItem(
        field: LabCardField,
        rawText: String,
        lines: [OCRLine]
    ) -> LabCardFieldEvidence {
        let trimmed = rawText
            .replacingOccurrences(of: #"[ \t]+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let confidence: Float
        if lines.isEmpty {
            confidence = 0.75
        } else {
            confidence = lines.map(\.confidence).reduce(0, +) / Float(lines.count)
        }
        return LabCardFieldEvidence(field: field, rawText: trimmed, lines: lines, confidence: confidence)
    }

    private static func dedupe(_ lines: [OCRLine]) -> [OCRLine] {
        var output: [OCRLine] = []
        var seen: Set<String> = []
        for line in lines.sorted(by: readingOrder) {
            let key = normalizedSearchText(line.normalizedText)
            guard !key.isEmpty, seen.insert(key).inserted else { continue }
            output.append(line)
        }
        return output
    }

    private static func joinedText(_ lines: [OCRLine]) -> String {
        joinedUniqueTexts(lines.map(\.normalizedText))
    }

    private static func joinedUniqueTexts(_ values: [String]) -> String {
        var output: [String] = []
        var seen: Set<String> = []
        for value in values {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = normalizedSearchText(trimmed)
            guard !trimmed.isEmpty, seen.insert(key).inserted else { continue }
            output.append(trimmed)
        }
        return output.joined(separator: "\n")
    }

    private static func readingOrder(_ lhs: OCRLine, _ rhs: OCRLine) -> Bool {
        let yDelta = abs(lhs.boundingBox.midY - rhs.boundingBox.midY)
        if yDelta > 0.012 {
            return lhs.boundingBox.midY > rhs.boundingBox.midY
        }
        return lhs.boundingBox.minX < rhs.boundingBox.minX
    }

    private static func nextLineText(after index: Int, in lines: [OCRLine]) -> String? {
        guard index < lines.index(before: lines.endIndex) else { return nil }
        return normalizedSearchText(lines[index + 1].normalizedText)
    }

    private static func nextValue(when condition: Bool, nextText: String?) -> String? {
        guard condition, let nextText, !nextText.isEmpty else { return nil }
        guard !(patientNameLabels + patientIdentifierLabels + dentistLabels + categoryLabels).contains(where: {
            nextText == $0 || nextText.hasPrefix($0 + " ")
        }) else { return nil }
        return nextText
    }

    private static func value(after labels: [String], in text: String) -> String? {
        for label in labels.sorted(by: { $0.count > $1.count }) {
            guard let range = text.range(of: label) else { continue }
            let suffix = text[range.upperBound...]
                .replacingOccurrences(of: #"^[:#\-\s]+"#, with: "", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !suffix.isEmpty, !isLayoutOnlyValue(suffix) {
                return suffix
            }
        }
        return nil
    }

    private static func isLabelOnly(_ text: String, labels: [String]) -> Bool {
        labels.contains(text)
    }

    private static func isPatientNameLabel(_ text: String) -> Bool {
        if isLabelOnly(text, labels: patientNameLabels) {
            return true
        }
        for label in patientNameLabels where text.hasPrefix(label + " ") {
            let suffix = String(text.dropFirst(label.count))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if isLayoutOnlyValue(suffix) {
                return true
            }
        }
        return false
    }

    private static func isPatientIdentifierLabel(_ text: String) -> Bool {
        if startsWithPatientNameLabel(text) {
            return false
        }
        if isLabelOnly(text, labels: patientIdentifierLabels) {
            return true
        }
        guard text.hasPrefix("PATIENT ") else { return false }
        let suffix = String(text.dropFirst("PATIENT".count))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return suffix.range(of: #"[0-9]"#, options: .regularExpression) != nil
    }

    private static func startsWithPatientNameLabel(_ text: String) -> Bool {
        patientNameLabels.contains { text == $0 || text.hasPrefix($0 + " ") }
    }

    private static func isLayoutOnlyValue(_ value: String) -> Bool {
        let tokens = normalizedSearchText(value).split(separator: " ").map(String.init)
        guard !tokens.isEmpty else { return true }
        let layoutTokens: Set<String> = ["LAST", "FIRST", "MIDDLE", "MI"]
        return tokens.allSatisfy { layoutTokens.contains($0) }
    }

    private static func stopAtKnownField(_ value: String) -> String {
        value
            .replacingOccurrences(
                of: #"\b(?:SSN|DOD ID|DODID|DOD|LAST 4|LAST4|DENTIST|DOCTOR|PROVIDER|CATEGORY|COLOR CODE|MOLD|DATE|TIME|TECH)\b.*$"#,
                with: "",
                options: [.regularExpression, .caseInsensitive]
            )
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedSearchText(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

private extension OCRLine {
    func withSourceRegion(_ field: LabCardField) -> OCRLine {
        OCRLine(
            text: text,
            normalizedText: normalizedText,
            boundingBox: boundingBox,
            confidence: confidence,
            pass: pass,
            sourceRegion: field
        )
    }
}
