import Foundation
import UIKit

struct LabCaseCardScanResult: Equatable {
    let patientResolution: LabPatientResolution?
    let doctorName: String?
    let matchedKnownDoctor: Bool
    let confidence: Float
    let warnings: [String]
    let debugEvidence: [LabCardFieldEvidence]
    let usedStructuredScan: Bool
    let patientNameEvidence: String?
    let conflictingPatientReadings: [String]
    let patientReasonCodes: [String]
    var suggestedDoctor: String?
    var suggestedPatient: String?
    var diagnostics: LabCaseCardScanDiagnostics?

    init(
        patientResolution: LabPatientResolution?,
        doctorName: String?,
        matchedKnownDoctor: Bool,
        confidence: Float = 0.65,
        warnings: [String] = [],
        debugEvidence: [LabCardFieldEvidence] = [],
        usedStructuredScan: Bool = false,
        patientNameEvidence: String? = nil,
        conflictingPatientReadings: [String] = [],
        patientReasonCodes: [String] = [],
        diagnostics: LabCaseCardScanDiagnostics? = nil
    ) {
        self.patientResolution = patientResolution
        self.suggestedDoctor = matchedKnownDoctor ? nil : doctorName
        self.suggestedPatient = nil
        self.doctorName = matchedKnownDoctor ? doctorName : nil
        self.matchedKnownDoctor = matchedKnownDoctor
        self.confidence = confidence
        self.warnings = warnings
        self.debugEvidence = debugEvidence
        self.usedStructuredScan = usedStructuredScan
        self.patientNameEvidence = patientNameEvidence
        self.conflictingPatientReadings = conflictingPatientReadings
        self.patientReasonCodes = patientReasonCodes
        self.diagnostics = diagnostics
    }

    /// A fallback guess can only fill an unresolved, nonconflicting patient field.
    mutating func applySuggestions(doctor: String?, patient: String?) {
        suggestedDoctor = doctor ?? suggestedDoctor
        let ambiguousPatient = !conflictingPatientReadings.isEmpty
            || patientReasonCodes.contains(LabCardPatientReason.nameConflict)
            || patientReasonCodes.contains(LabCardPatientReason.storedMatchAmbiguous)
        suggestedPatient = patientResolution == nil && !ambiguousPatient ? patient : nil
    }
}

enum LabCaseCardScanProgress: Equatable {
    case readingText
    case matchingSavedData
    case checkingAIHandwriting

    var message: String {
        switch self {
        case .readingText:
            return "Reading case card text..."
        case .matchingSavedData:
            return "Matching patient and doctor..."
        case .checkingAIHandwriting:
            return "Using AI handwriting assist..."
        }
    }
}

enum LabCaseCardScanService {
    private struct ScoredCandidate {
        let sourceText: String
        let resolution: LabPatientResolution
        let score: Int
    }

    private struct DoctorResolution: Equatable {
        let recognizedText: String
        let matchedDoctorName: String?

        var fieldValue: String {
            matchedDoctorName ?? recognizedText
        }

        var matchedKnownDoctor: Bool {
            matchedDoctorName != nil
        }
    }

    private struct ScoredDoctorResolution {
        let resolution: DoctorResolution
        let score: Int
    }

    private struct LocalImageScan {
        let patientResolution: LabPatientResolution?
        let doctorResolution: DoctorResolution?
        let ocrText: String
        let image: UIImage
        var conflictingReadings: [String] = []
        var matchedRecordIDs: [UUID] = []
    }

    private struct AIEnhancedScanOutcome {
        let patientResolution: LabPatientResolution?
        let doctorResolution: DoctorResolution?
        let warning: String?
        var verifiedPatientIdentity: Bool = false
        var assistStatus: String = "ok"
        var readAINameOnly: Bool = false
        var suggestedDoctor: String? = nil
        var suggestedPatient: String? = nil
        var conflictingReadings: [String] = []
    }

    private struct PatientLast4Candidate: Equatable {
        let value: String
        let priority: Int
    }

    private struct PatientNameCandidate: Equatable {
        let value: String
        let priority: Int
        var allowsNameOnly: Bool = true
    }

    static func scanResult(
        from image: UIImage,
        patients: [Patient],
        knownDoctors: [String],
        progress: (@MainActor (LabCaseCardScanProgress) -> Void)? = nil
    ) async throws -> LabCaseCardScanResult {
        await publishProgress(.readingText, progress: progress)
        let normalizedImage = await LabCardImageNormalizer.normalize(image)
        let fieldEvidence = await LabCardFieldExtractor.extractEvidence(
            from: normalizedImage,
            patients: patients,
            knownDoctors: knownDoctors
        )
        await publishProgress(.matchingSavedData, progress: progress)
        let structured = LabCardSemanticResolver.resolve(
            evidence: fieldEvidence,
            patients: patients,
            knownDoctors: knownDoctors
        )

        let local = try await bestLocalImageScan(
            from: normalizedImage.cardImage,
            imageIsCardRectified: normalizedImage.metadata.rectangleDetected,
            patients: patients,
            knownDoctors: knownDoctors
        )

        if shouldAttemptAIEnhancement(
            localPatientResolution: local.patientResolution,
            localDoctorResolution: local.doctorResolution
        ) {
            await publishProgress(.checkingAIHandwriting, progress: progress)
        }

        let aiOutcome = await aiEnhancedScanResult(
            ocrText: local.ocrText,
            image: normalizedImage.cardImage,
            imageIsCardRectified: normalizedImage.metadata.rectangleDetected,
            patients: patients,
            knownDoctors: knownDoctors,
            localPatientResolution: local.patientResolution,
            localDoctorResolution: local.doctorResolution
        )
        let fallback = (
            patientResolution: aiOutcome?.patientResolution ?? local.patientResolution,
            doctorResolution: aiOutcome?.doctorResolution ?? local.doctorResolution
        )
        let panObservation = await Task.detached(priority: .userInitiated) {
            LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: normalizedImage.metadata.cardBounds)
        }.value
        func withDiagnostics(_ result: LabCaseCardScanResult) -> LabCaseCardScanResult {
            var result = result
            result.applySuggestions(doctor: aiOutcome?.suggestedDoctor, patient: aiOutcome?.suggestedPatient)
            result.diagnostics = LabCaseCardScanDiagnostics.make(normalized: normalizedImage, result: result, panColor: panObservation, aiAssist: aiOutcome?.assistStatus ?? "not configured")
            return result
        }
        let conflict = Array(Set(local.conflictingReadings + (aiOutcome?.conflictingReadings ?? []) + patientReadingConflict([structured.patientResolution, local.patientResolution, aiOutcome?.patientResolution]))).sorted()
        let savedRecordIDs = Set(local.matchedRecordIDs + [structured.patientResolution, aiOutcome?.patientResolution].compactMap { $0?.matchedExistingPatient == true ? $0?.patientRecordID : nil })
        let storedConflict = savedRecordIDs.count > 1 || !conflict.isEmpty
            || structured.patientReasonCodes.contains(LabCardPatientReason.nameConflict)
        let aiWarnings = (aiOutcome?.warning.map { [$0] } ?? []) + conflictWarning(conflict)
        let reasons = structured.patientReasonCodes
            + (conflict.isEmpty ? [] : [LabCardPatientReason.nameConflict])
            + (aiOutcome?.readAINameOnly == true ? [LabCardPatientReason.aiNameOnly] : [])
            + (storedConflict ? [LabCardPatientReason.storedMatchAmbiguous] : [])

        if structured.patientResolution != nil || structured.doctorName != nil {
            let candidatePatientResolution = storedConflict ? nil : aiOutcome?.verifiedPatientIdentity == true
                ? aiOutcome?.patientResolution
                : preferredPatientResolution([structured.patientResolution, fallback.patientResolution])
            let mergedPatientResolution = patientResolutionAvoidingKnownDoctor(
                candidatePatientResolution,
                knownDoctors: knownDoctors
            )
            let mergedDoctorResolution =
                structuredDoctorResolution(
                    doctorName: structured.doctorName,
                    matchedKnownDoctor: structured.matchedKnownDoctor
                )
                ?? fallback.doctorResolution
            let usedFallback =
                mergedPatientResolution == fallback.patientResolution && fallback.patientResolution != nil
                    || structured.doctorName == nil && fallback.doctorResolution != nil

            return withDiagnostics(LabCaseCardScanResult(
                patientResolution: mergedPatientResolution,
                doctorName: mergedDoctorResolution?.fieldValue,
                matchedKnownDoctor: mergedDoctorResolution?.matchedKnownDoctor ?? false,
                confidence: usedFallback ? min(structured.confidence, 0.65) : structured.confidence,
                warnings: resolvedStructuredWarnings(
                    structured.warnings,
                    hasPatient: mergedPatientResolution != nil,
                    hasDoctor: mergedDoctorResolution != nil
                ) + aiWarnings,
                debugEvidence: structured.debugEvidence,
                usedStructuredScan: true,
                patientNameEvidence: structured.debugEvidence.first { $0.field == .patientName }?.rawText,
                conflictingPatientReadings: Array(Set(structured.conflictingPatientReadings + conflict)).sorted(),
                patientReasonCodes: reasons
            ))
        }

        return withDiagnostics(makeScanResult(
            patientResolution: patientResolutionAvoidingKnownDoctor(
                storedConflict ? nil : fallback.patientResolution,
                knownDoctors: knownDoctors
            ),
            doctorResolution: fallback.doctorResolution,
            warnings: resolvedStructuredWarnings(
                structured.warnings,
                hasPatient: !storedConflict && patientResolutionAvoidingKnownDoctor(fallback.patientResolution, knownDoctors: knownDoctors) != nil,
                hasDoctor: fallback.doctorResolution != nil
            ) + aiWarnings,
            debugEvidence: structured.debugEvidence,
            patientReasonCodes: reasons,
            conflictingPatientReadings: structured.conflictingPatientReadings + conflict
        ))
    }

    static func scanResult(
        from ocrText: String,
        patients: [Patient],
        knownDoctors: [String]
    ) -> LabCaseCardScanResult {
        let lines = ocrText.components(separatedBy: .newlines).map {
            OCRLine(text: $0, normalizedText: $0, boundingBox: .zero, confidence: 1, pass: .accurateRaw, sourceRegion: nil)
        }
        let evidence = LabCardFieldExtractor.extractEvidence(from: lines)
        let structured = LabCardSemanticResolver.resolve(evidence: evidence, patients: patients, knownDoctors: knownDoctors)
        let local = seededScanResult(from: ocrText, patients: patients, knownDoctors: knownDoctors)
        let conflict = Array(Set(local.conflictingReadings + patientReadingConflict([structured.patientResolution, local.patientResolution]))).sorted()
        let ambiguous = !conflict.isEmpty || Set(local.matchedRecordIDs).count > 1
            || structured.patientReasonCodes.contains(LabCardPatientReason.nameConflict)
            || structured.patientReasonCodes.contains(LabCardPatientReason.storedMatchAmbiguous) && structured.patientResolution == nil
        let patient = patientResolutionAvoidingKnownDoctor(
            ambiguous ? nil : local.patientResolution,
            knownDoctors: knownDoctors
        )
        let doctor = local.doctorResolution
        return LabCaseCardScanResult(
            patientResolution: patient, doctorName: doctor?.fieldValue, matchedKnownDoctor: doctor?.matchedKnownDoctor ?? false,
            warnings: resolvedStructuredWarnings(structured.warnings, hasPatient: patient != nil, hasDoctor: doctor != nil) + conflictWarning(conflict),
            debugEvidence: evidence, usedStructuredScan: !evidence.isEmpty,
            patientNameEvidence: evidence.first { $0.field == .patientName }?.rawText,
            conflictingPatientReadings: structured.conflictingPatientReadings + conflict,
            patientReasonCodes: structured.patientReasonCodes + (conflict.isEmpty ? [] : [LabCardPatientReason.nameConflict]) + (Set(local.matchedRecordIDs).count > 1 ? [LabCardPatientReason.storedMatchAmbiguous] : [])
        )
    }

    static func patientResolution(from image: UIImage, patients: [Patient]) async throws -> LabPatientResolution? {
        let result = try await scanResult(from: image, patients: patients, knownDoctors: [])
        return result.patientResolution
    }

    static func patientResolution(from ocrText: String, patients: [Patient]) -> LabPatientResolution? {
        let ocrText = LabCardFieldExtractor.patientTextExcludingTreatment(ocrText)
        let candidates = candidateInputs(from: ocrText)
        let existingPatient = existingPatientResolution(from: ocrText, patients: patients)
        var scored = candidates.compactMap { candidate -> ScoredCandidate? in
            guard let resolution = LabPatientLinkService.resolve(input: candidate, patients: patients) else {
                return nil
            }
            guard resolution.canonicalPatientID != nil
                || resolution.matchedExistingPatient
                || looksLikePatientDisplayKey(resolution.patientDisplayKey)
                || nameOnlyDraft(from: resolution) != nil else {
                return nil
            }
            guard !isBlockedPatientResolution(resolution) else { return nil }
            return ScoredCandidate(
                sourceText: candidate,
                resolution: resolution,
                score: score(for: resolution, sourceText: candidate)
            )
        }

        if scored.contains(where: { $0.resolution.canonicalPatientID != nil }) {
            scored.removeAll { $0.resolution.canonicalPatientID == nil }
        }
        let identities = Set(scored.map { preferredPatientFieldValue(from: $0.resolution) })
        guard identities.count <= 1 else { return nil }
        if let bestResolution = scored
            .sorted(by: sortPatientCandidates)
            .first?
            .resolution {
            if !bestResolution.matchedExistingPatient, let existingPatient {
                return existingPatient
            }
            return bestResolution
        }

        if let partialResolution = partialPatientIdentifierResolution(from: ocrText) {
            return partialResolution
        }

        return existingPatient
    }

    static func preferredPatientFieldValue(from resolution: LabPatientResolution) -> String {
        resolution.canonicalPatientID ?? nameOnlyDraft(from: resolution) ?? resolution.patientDisplayKey
    }

    /// A doctor line can be pulled into the adjacent patient-name region by
    /// OCR. Never create an unlinked patient from a known provider's name.
    /// A saved patient match remains valid because it has independent record
    /// evidence and may legitimately share a provider's name.
    static func patientResolutionAvoidingKnownDoctor(
        _ resolution: LabPatientResolution?,
        knownDoctors: [String]
    ) -> LabPatientResolution? {
        guard let resolution, !resolution.matchedExistingPatient else { return resolution }
        let value = preferredPatientFieldValue(from: resolution).uppercased()
        guard let match = firstMatchGroups(
            in: value,
            pattern: #"^([A-Z][A-Z'\-]+),?\s+([A-Z])"#
        ), match.count == 2 else { return resolution }
        let patientLast = match[0]
        let patientInitial = match[1]

        for doctor in knownDoctors {
            let tokens = doctor.uppercased()
                .replacingOccurrences(of: #"[^A-Z'\-\s]"#, with: " ", options: .regularExpression)
                .split(whereSeparator: \.isWhitespace)
                .map(String.init)
                .filter { !["DR", "DDS", "DMD", "MD"].contains($0) }
            guard tokens.count >= 2 else { continue }
            let firstNameShape = patientLast == tokens[0] && patientInitial == String(tokens[1].prefix(1))
            let lastNameShape = patientLast == tokens[tokens.count - 1] && patientInitial == String(tokens[0].prefix(1))
            if firstNameShape || lastNameShape { return nil }
        }
        return resolution
    }

    static func nameOnlyDraft(from resolution: LabPatientResolution) -> String? {
        guard resolution.canonicalPatientID == nil,
              let parts = firstMatchGroups(in: resolution.patientDisplayKey, pattern: #"^([A-Z][A-Z'\-]+) ([A-Z])$"#), parts.count == 2 else { return nil }
        return "\(parts[0]), \(parts[1])????"
    }

    static func debugSummary(for result: LabCaseCardScanResult) -> String? {
        guard !result.debugEvidence.isEmpty else { return nil }

        var parts: [String] = []
        let fields = Set(result.debugEvidence.map(\.field))
        if fields.contains(.patientName) || fields.contains(.patientIdentifier) {
            var patientSources: [String] = []
            if fields.contains(.patientName) {
                patientSources.append("Patient Name")
            }
            if fields.contains(.patientIdentifier) {
                patientSources.append("Patient ID")
            }
            if !patientSources.isEmpty {
                parts.append("Patient source: \(patientSources.joined(separator: " + "))")
            }
        }
        if fields.contains(.dentist) {
            parts.append("Doctor source: Dentist")
        }
        if let category = result.debugEvidence.first(where: { $0.field == .category })?.rawText,
           !category.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            parts.append("Ignored Category: \(String(category.prefix(32)))")
        }

        return parts.isEmpty ? nil : parts.joined(separator: " ")
    }

    private static func seededScanResult(
        from ocrText: String,
        patients: [Patient],
        knownDoctors: [String]
    ) -> (patientResolution: LabPatientResolution?, doctorResolution: DoctorResolution?, conflictingReadings: [String], matchedRecordIDs: [UUID]) {
        let heuristic = heuristicScanResult(from: ocrText, patients: patients, knownDoctors: knownDoctors)
        let parser = parserScanResult(from: ocrText, patients: patients, knownDoctors: knownDoctors)

        let readings = [heuristic.patientResolution, parser.patientResolution]
        return (
            patientResolution: preferredPatientResolution([
                heuristic.patientResolution,
                parser.patientResolution
            ]),
            doctorResolution: preferredDoctorResolution([
                heuristic.doctorResolution,
                parser.doctorResolution
            ]),
            conflictingReadings: patientReadingConflict(readings),
            matchedRecordIDs: readings.compactMap { $0?.matchedExistingPatient == true ? $0?.patientRecordID : nil }
        )
    }

    private static func heuristicScanResult(
        from ocrText: String,
        patients: [Patient],
        knownDoctors: [String]
    ) -> (patientResolution: LabPatientResolution?, doctorResolution: DoctorResolution?) {
        (
            patientResolution: patientResolution(from: ocrText, patients: patients),
            doctorResolution: doctorResolution(from: ocrText, knownDoctors: knownDoctors)
        )
    }

    private static func parserScanResult(
        from ocrText: String,
        patients: [Patient],
        knownDoctors: [String]
    ) -> (patientResolution: LabPatientResolution?, doctorResolution: DoctorResolution?) {
        let parsed = CDLFreeTextParser.parse(text: ocrText)
        let patientParsed = CDLFreeTextParser.parse(text: LabCardFieldExtractor.patientTextExcludingTreatment(ocrText))
        return (
            patientResolution: parserPatientResolution(from: patientParsed, patients: patients),
            doctorResolution: parserDoctorResolution(from: parsed, knownDoctors: knownDoctors)
        )
    }

    private static func bestLocalImageScan(
        from image: UIImage,
        imageIsCardRectified: Bool,
        patients: [Patient],
        knownDoctors: [String]
    ) async throws -> LocalImageScan {
        var best = try await localImageScan(from: image, patients: patients, knownDoctors: knownDoctors)
        guard best.patientResolution == nil || best.doctorResolution == nil else { return best }

        var imageCandidates: [UIImage] = []
        if let focusedImage = LabCaseCardImagePrepService.focusedCardCrop(
            from: image,
            imageIsCardRectified: imageIsCardRectified
        ) {
            imageCandidates.append(focusedImage)
        }
        imageCandidates += rotatedCardImageCandidates(from: image)

        for candidateImage in imageCandidates {
            guard let candidate = try? await localImageScan(
                from: candidateImage,
                patients: patients,
                knownDoctors: knownDoctors
            ) else {
                continue
            }

            best = mergedLocalImageScan(best, candidate)
            if best.patientResolution != nil, best.doctorResolution != nil {
                break
            }
        }

        return best
    }

    private static func localImageScan(
        from image: UIImage,
        patients: [Patient],
        knownDoctors: [String]
    ) async throws -> LocalImageScan {
        let text = try await OcrParser.recognizeText(in: image)
        let local = seededScanResult(from: text, patients: patients, knownDoctors: knownDoctors)
        return LocalImageScan(
            patientResolution: local.patientResolution,
            doctorResolution: local.doctorResolution,
            ocrText: text,
            image: image,
            conflictingReadings: local.conflictingReadings,
            matchedRecordIDs: local.matchedRecordIDs
        )
    }

    private static func mergedLocalImageScan(_ lhs: LocalImageScan, _ rhs: LocalImageScan) -> LocalImageScan {
        let patientResolution = preferredPatientResolution([
            lhs.patientResolution,
            rhs.patientResolution
        ])
        let doctorResolution = preferredDoctorResolution([
            lhs.doctorResolution,
            rhs.doctorResolution
        ])
        let carrier = localImageScanQualityScore(rhs) > localImageScanQualityScore(lhs) ? rhs : lhs

        return LocalImageScan(
            patientResolution: patientResolution,
            doctorResolution: doctorResolution,
            ocrText: carrier.ocrText,
            image: carrier.image,
            conflictingReadings: Array(Set(lhs.conflictingReadings + rhs.conflictingReadings + patientReadingConflict([lhs.patientResolution, rhs.patientResolution]))).sorted(),
            matchedRecordIDs: Array(Set(lhs.matchedRecordIDs + rhs.matchedRecordIDs))
        )
    }

    private static func localImageScanQualityScore(_ scan: LocalImageScan) -> Int {
        var score = 0
        if let patientResolution = scan.patientResolution {
            score += 500 + patientResolutionQualityScore(patientResolution)
        }
        if let doctorResolution = scan.doctorResolution {
            score += 250 + doctorResolutionQualityScore(doctorResolution)
        }
        return score
    }

    private static func rotatedCardImageCandidates(from image: UIImage) -> [UIImage] {
        [
            image.labCardImageRotated(by: .pi / 2),
            image.labCardImageRotated(by: -.pi / 2)
        ]
        .compactMap { $0 }
    }

    private static func makeScanResult(
        patientResolution: LabPatientResolution?,
        doctorResolution: DoctorResolution?,
        warnings: [String] = [],
        debugEvidence: [LabCardFieldEvidence] = [],
        patientReasonCodes: [String] = [],
        conflictingPatientReadings: [String] = []
    ) -> LabCaseCardScanResult {
        LabCaseCardScanResult(
            patientResolution: patientResolution,
            doctorName: doctorResolution?.fieldValue,
            matchedKnownDoctor: doctorResolution?.matchedKnownDoctor ?? false,
            warnings: warnings + (patientResolution.flatMap { nameOnlyDraft(from: $0) } != nil ? ["Patient name filled; confirm the last 4 digits."] : []),
            debugEvidence: debugEvidence,
            conflictingPatientReadings: conflictingPatientReadings,
            patientReasonCodes: patientReasonCodes
        )
    }

    private static func structuredDoctorResolution(
        doctorName: String?,
        matchedKnownDoctor: Bool
    ) -> DoctorResolution? {
        guard let doctorName else { return nil }
        return DoctorResolution(
            recognizedText: doctorName,
            matchedDoctorName: matchedKnownDoctor ? doctorName : nil
        )
    }

    private static func resolvedStructuredWarnings(
        _ warnings: [String],
        hasPatient: Bool,
        hasDoctor: Bool
    ) -> [String] {
        var output: [String] = []
        var seen: Set<String> = []
        for warning in warnings {
            if hasPatient, warning == "Patient needs confirmation." {
                continue
            }
            if hasDoctor, warning.localizedCaseInsensitiveContains("Doctor") {
                continue
            }
            guard seen.insert(warning).inserted else { continue }
            output.append(warning)
        }
        return output
    }

    private static func aiEnhancedScanResult(
        ocrText: String,
        image: UIImage,
        imageIsCardRectified: Bool,
        patients: [Patient],
        knownDoctors: [String],
        localPatientResolution: LabPatientResolution?,
        localDoctorResolution: DoctorResolution?
    ) async -> AIEnhancedScanOutcome? {
        let aiProxy = AIProxyClient.shared
        guard shouldAttemptAIEnhancement(
            localPatientResolution: localPatientResolution,
            localDoctorResolution: localDoctorResolution,
            aiProxy: aiProxy
        ) else {
            return AIEnhancedScanOutcome(
                patientResolution: localPatientResolution, doctorResolution: localDoctorResolution,
                warning: nil,
                assistStatus: aiAssistAvailabilityStatus(
                    enabled: aiProxy.fallbackEnabled,
                    hasEndpoint: !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                    endpointValid: aiProxy.endpointValidationMessage() == nil
                )
            )
        }

        let needsDoctor = localDoctorResolution?.matchedKnownDoctor != true

        // A saved-patient match is not proof that OCR read the right name.
        var requiredFields: [AIExtractionField] = [.patientID]
        if needsDoctor {
            requiredFields.append(.doctor)
        }

        let aiAssistImage = LabCaseCardImagePrepService.aiAssistImage(
            from: image,
            imageIsCardRectified: imageIsCardRectified
        ) ?? image
        let aiOCRText = await focusedAIOCRText(originalOCRText: ocrText, aiAssistImage: aiAssistImage)

        do {
            let result = try await aiProxy.extractFields(
                ocrText: aiOCRText,
                image: aiAssistImage,
                draftFields: AIExtractionDraftFields(
                    patientID: aiDraftPatientID(from: localPatientResolution),
                    doctor: localDoctorResolution?.fieldValue,
                    product: nil,
                    caseType: nil,
                    tooth: nil,
                    shade: nil
                ),
                requiredFields: requiredFields
            )

            let verifiedPatientResolution: LabPatientResolution?
            let mergedPatientIdentityHint = mergedAIPatientIdentityHint(
                aiHint: result.patientIdentityHint,
                aiLast4: result.patientLast4Hint,
                ocrText: aiOCRText
            )
            let aiLast4Resolution = LabPatientLinkService.partialIdentifierResolution(
                last4: mergedPatientIdentityHint?.last4 ?? result.patientLast4Hint
            )
            if let aiPatientID = normalizedAIValue(result.values[.patientID]) {
                verifiedPatientResolution =
                    validatedAIPatientResolution(
                        from: aiPatientID,
                        ocrText: aiOCRText,
                        patients: patients,
                        metadata: result.metadata[.patientID],
                        patientIdentityHint: mergedPatientIdentityHint
                    )
            } else if let aiPatientHint = mergedPatientIdentityHint {
                verifiedPatientResolution =
                    aiHintedPatientResolution(
                        from: aiPatientHint,
                        patients: patients,
                        metadata: result.patientIdentityMetadata
                    )
            } else {
                verifiedPatientResolution = nil
            }
            let resolvedPatientResolution = mergedAIPatientResolution(verified: verifiedPatientResolution, local: localPatientResolution, aiLast4: aiLast4Resolution)

            let resolvedDoctorResolution: DoctorResolution?
            if let aiDoctor = normalizedAIValue(result.values[.doctor]) {
                if let matched = doctorResolution(from: aiDoctor, knownDoctors: knownDoctors) {
                    resolvedDoctorResolution = matched
                } else if knownDoctors.isEmpty {
                    resolvedDoctorResolution = rawDoctorResolution(from: aiDoctor) ?? localDoctorResolution
                } else {
                    resolvedDoctorResolution = localDoctorResolution
                }
            } else {
                resolvedDoctorResolution = localDoctorResolution
            }

            return AIEnhancedScanOutcome(
                patientResolution: resolvedPatientResolution,
                doctorResolution: resolvedDoctorResolution,
                warning: verifiedPatientResolution?.canonicalPatientID != nil
                    && localPatientResolution?.canonicalPatientID != nil
                    && verifiedPatientResolution?.canonicalPatientID != localPatientResolution?.canonicalPatientID
                    ? "Handwriting and local OCR read different patient details. Check the patient field against the card before saving." : nil,
                verifiedPatientIdentity: verifiedPatientResolution?.canonicalPatientID != nil,
                readAINameOnly: verifiedPatientResolution.flatMap { nameOnlyDraft(from: $0) } != nil,
                suggestedDoctor: normalizedAIValue(result.values[.doctor]).flatMap {
                    doctorResolution(from: $0, knownDoctors: knownDoctors)?.matchedKnownDoctor == true ? nil : $0
                },
                suggestedPatient: aiPatientSuggestion(
                    value: result.values[.patientID], ocrText: aiOCRText, patients: patients,
                    metadata: result.metadata[.patientID], patientIdentityHint: mergedPatientIdentityHint
                ),
                conflictingReadings: patientReadingConflict([verifiedPatientResolution, localPatientResolution, aiLast4Resolution])
            )
        } catch {
            return AIEnhancedScanOutcome(
                patientResolution: localPatientResolution,
                doctorResolution: localDoctorResolution,
                warning: aiAssistWarning(for: error),
                assistStatus: "failed: " + aiAssistWarning(for: error)
            )
        }
    }

    static func aiAssistWarning(for error: Error) -> String {
        guard let proxyError = error as? AIProxyClientError else {
            return "AI handwriting assist was unavailable. Local OCR results are shown; retry or enter the fields manually."
        }

        switch proxyError {
        case .missingBearerToken:
            return "AI handwriting assist could not read its saved token. Unlock the phone and retry; if it remains missing, enter it once in Settings > AI OCR Assist."
        case .authenticationFailed, .badStatus(401), .badStatus(403),
             .badStatusWithMessage(401, _), .badStatusWithMessage(403, _):
            return "AI handwriting assist could not run because the bearer token was rejected. Update it in Settings > AI OCR Assist; Save now checks the connection."
        case .requestTimedOut:
            return "AI handwriting assist stopped at the 20-second limit. Local OCR results are shown; retry or enter the fields manually."
        case .missingEndpoint, .invalidEndpoint, .disabled:
            return "AI handwriting assist is not configured. Update Settings > AI OCR Assist, or enter the fields manually."
        case .networkUnavailable, .secureConnectionFailed, .insecureTransportBlocked:
            return "AI handwriting assist could not connect. Local OCR results are shown; check the network and AI settings."
        default:
            return "AI handwriting assist was unavailable. Local OCR results are shown; retry or enter the fields manually."
        }
    }

    static func aiAssistAvailabilityStatus(enabled: Bool, hasEndpoint: Bool, endpointValid: Bool) -> String {
        if !enabled { return "disabled in Settings" }
        if !hasEndpoint { return "not configured: missing endpoint" }
        if !endpointValid { return "not configured: invalid endpoint" }
        return "ready"
    }

    private static func focusedAIOCRText(originalOCRText: String, aiAssistImage: UIImage) async -> String {
        guard let assistOCRText = try? await OcrParser.recognizeText(in: aiAssistImage) else {
            return originalOCRText
        }

        let trimmedAssistOCRText = assistOCRText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedAssistOCRText.isEmpty,
              trimmedAssistOCRText != originalOCRText.trimmingCharacters(in: .whitespacesAndNewlines) else {
            return originalOCRText
        }

        return [
            "ORIGINAL OCR:",
            originalOCRText,
            "",
            "CARD FOCUS OCR FROM FULL/CARD/HEADER PANELS:",
            trimmedAssistOCRText
        ].joined(separator: "\n")
    }

    /// Re-read the image independently. Even a canonical local draft can be a
    /// plausible OCR mistake and must not anchor the handwriting check.
    static func aiDraftPatientID(from resolution: LabPatientResolution?) -> String? {
        nil
    }

    /// Vision often reads the labeled SSN/DoD last four while the vision model
    /// reads the handwritten name. Merge those complementary signals only when
    /// the local digits came from explicit patient-identifier context.
    static func mergedAIPatientIdentityHint(
        aiHint: PatientIdentityHint?,
        aiLast4: String?,
        ocrText: String
    ) -> PatientIdentityHint? {
        let normalizedAILast4 = String((aiLast4 ?? "").filter(\.isNumber).suffix(4))
        let localCandidates = explicitPatientLast4Candidates(
            from: LabCardFieldExtractor.patientTextExcludingTreatment(ocrText),
            includeUnlabeledLongIdentifiers: false
        )
        let localLast4 = localCandidates.count == 1 ? localCandidates.first : nil
        let last4 = normalizedAILast4.count == 4 ? normalizedAILast4 : localLast4

        guard let last4 else { return aiHint }
        let last4Hint = PatientIdentityHint(lastName: nil, firstInitial: nil, last4: last4)
        return last4Hint.merging(aiHint)
    }

    static func validatedAIPatientResolution(
        from aiPatientID: String,
        ocrText: String,
        patients: [Patient],
        metadata: AIExtractionFieldMetadata?,
        patientIdentityHint: PatientIdentityHint? = nil
    ) -> LabPatientResolution? {
        guard let resolution = patientResolution(from: aiPatientID, patients: patients),
              let canonicalPatientID = resolution.canonicalPatientID,
              !resolution.patientDisplayKey.contains("?") else {
            return nil
        }

        let hasVisibleEvidence = PatientIdentityEvidenceService.hasVisibleEvidence(
            for: canonicalPatientID,
            in: LabCardFieldExtractor.patientTextExcludingTreatment(ocrText),
            requireInitialEvidence: !resolution.matchedExistingPatient
        )
        let confidence = metadata?.confidence ?? 0.5
        let hasConfirmedAIIdentity =
            metadata?.source == .ai
            && confidence >= 0.85
            && patientIdentityHintMatches(patientIdentityHint, canonicalPatientID: canonicalPatientID)
        if resolution.matchedExistingPatient {
            return confidence >= 0.85 && (hasVisibleEvidence || hasConfirmedAIIdentity) ? resolution : nil
        }

        guard confidence >= 0.85,
              hasVisibleEvidence || hasConfirmedAIIdentity else {
            return nil
        }
        return resolution
    }

    static func aiPatientSuggestion(
        value: String?, ocrText: String, patients: [Patient],
        metadata: AIExtractionFieldMetadata?, patientIdentityHint: PatientIdentityHint? = nil
    ) -> String? {
        guard let value = normalizedAIValue(value),
              let candidate = patientResolution(from: value, patients: patients),
              candidate.canonicalPatientID != nil else { return nil }
        guard validatedAIPatientResolution(from: value, ocrText: ocrText, patients: patients,
            metadata: metadata, patientIdentityHint: patientIdentityHint) == nil else { return nil }
        return preferredPatientFieldValue(from: candidate)
    }

    private static func hasReliableLocalPatientResolution(_ resolution: LabPatientResolution?) -> Bool {
        guard let resolution else { return false }
        return resolution.matchedExistingPatient && resolution.canonicalPatientID != nil
    }

    private static func shouldAttemptAIEnhancement(
        localPatientResolution: LabPatientResolution?,
        localDoctorResolution: DoctorResolution?,
        aiProxy: AIProxyClient = .shared
    ) -> Bool {
        guard aiProxy.fallbackEnabled else { return false }
        guard aiProxy.endpointValidationMessage() == nil else { return false }
        return !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private static func parserPatientResolution(
        from parsed: CDLParseResult,
        patients: [Patient]
    ) -> LabPatientResolution? {
        let hint =
            PatientIdentityFormatter.hint(
                fromPatientID: parsed.patientId,
                patientFirstName: parsed.patientFirstName
            )
            ?? PatientIdentityFormatter.hint(
                fromLabel: parsed.label,
                patientFirstName: parsed.patientFirstName
            )

        let directCandidates = [parsed.patientId, parsed.label].compactMap { candidate -> LabPatientResolution? in
            guard let candidate = normalizedAIValue(candidate) else { return nil }
            let resolution = patientResolution(from: candidate, patients: patients)
                ?? LabPatientLinkService.resolve(input: candidate, patients: patients)
            guard let resolution, !isBlockedPatientResolution(resolution) else { return nil }
            return resolution
        }

        let hintedCandidate = hint.flatMap { hintedPatientResolution(from: $0, patients: patients) }
        return preferredPatientResolution(directCandidates.map { Optional($0) } + [hintedCandidate])
    }

    private static func parserDoctorResolution(
        from parsed: CDLParseResult,
        knownDoctors: [String]
    ) -> DoctorResolution? {
        guard let doctor = normalizedAIValue(parsed.doctor) else { return nil }
        if let matched = doctorResolution(from: doctor, knownDoctors: knownDoctors) {
            return matched
        }
        guard knownDoctors.isEmpty else { return nil }
        return rawDoctorResolution(from: doctor)
    }

    static func preferredPatientResolution(_ candidates: [LabPatientResolution?]) -> LabPatientResolution? {
        let resolved = candidates.compactMap { $0 }.filter { !isBlockedPatientResolution($0) }
        let storedIDs = Set(resolved.filter(\.matchedExistingPatient).compactMap(\.patientRecordID))
        guard storedIDs.count <= 1, patientReadingConflict(resolved.map { Optional($0) }).isEmpty else { return nil }
        // Strictly greater preserves caller priority on ties.
        return resolved.reduce(Optional<LabPatientResolution>.none) { best, candidate in
            guard let best else { return candidate }
            return patientResolutionQualityScore(candidate) > patientResolutionQualityScore(best) ? candidate : best
        }
    }

    static func patientReadingConflict(_ candidates: [LabPatientResolution?]) -> [String] {
        let resolved = candidates.compactMap { $0 }.filter { !isBlockedPatientResolution($0) }
        var conflicts: [String] = []
        for (index, candidate) in resolved.enumerated() {
            for prior in resolved.prefix(index) where !patientReadingsAgree(prior, candidate) {
                for reading in [prior, candidate].map({ preferredPatientFieldValue(from: $0) }) {
                    if !conflicts.contains(reading) { conflicts.append(reading) }
                }
            }
        }
        return conflicts
    }

    private static func patientReadingsAgree(_ prior: LabPatientResolution, _ candidate: LabPatientResolution) -> Bool {
        let priorValue = preferredPatientFieldValue(from: prior)
        let value = preferredPatientFieldValue(from: candidate)
        if priorValue == value { return true }
        if LabPatientLinkService.isPartialIdentifierResolution(prior) || LabPatientLinkService.isPartialIdentifierResolution(candidate) {
            // Name-only and digits-only readings have no overlapping claim.
            if nameOnlyDraft(from: prior) != nil || nameOnlyDraft(from: candidate) != nil { return true }
            let priorDigits = String(priorValue.filter(\.isNumber).suffix(4))
            let digits = String(value.filter(\.isNumber).suffix(4))
            return digits.count == 4 && priorDigits == digits
        }
        if nameOnlyDraft(from: prior) != nil || nameOnlyDraft(from: candidate) != nil {
            return priorValue.replacingOccurrences(of: #"[0-9]{4}|\?{4}"#, with: "", options: .regularExpression)
                == value.replacingOccurrences(of: #"[0-9]{4}|\?{4}"#, with: "", options: .regularExpression)
        }
        return false
    }

    private static func conflictWarning(_ readings: [String]) -> [String] {
        readings.isEmpty ? [] : ["Two different patient readings: \(readings.joined(separator: " and ")). Check the card before saving."]
    }

    static func mergedAIPatientResolution(verified: LabPatientResolution?, local: LabPatientResolution?, aiLast4: LabPatientResolution?) -> LabPatientResolution? {
        let savedIDs = Set([verified, local].compactMap { $0?.matchedExistingPatient == true ? $0?.patientRecordID : nil })
        if savedIDs.count > 1 || !patientReadingConflict([verified, local, aiLast4]).isEmpty { return nil }
        if verified?.canonicalPatientID != nil { return verified }
        return preferredPatientResolution([local, verified, aiLast4])
    }

    private static func patientResolutionQualityScore(_ resolution: LabPatientResolution) -> Int {
        var score = 0
        if resolution.matchedExistingPatient {
            score += 300
        }
        if resolution.canonicalPatientID != nil {
            score += 150
        }
        if looksLikePatientDisplayKey(resolution.patientDisplayKey) {
            score += 25
        }
        if resolution.patientDisplayKey.range(of: #"[0-9]{4}"#, options: .regularExpression) != nil {
            score += 20
        }
        if resolution.patientDisplayKey.contains("?") {
            score -= 20
        }
        return score
    }

    private static func hintedPatientResolution(
        from hint: PatientIdentityHint,
        patients: [Patient],
        includeStoredIdentifierWhenLast4Missing: Bool = false
    ) -> LabPatientResolution? {
        let expectedLastName = normalizedPatientNameToken(hint.lastName)
        let expectedInitial = hint.firstInitial?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let expectedLast4 = hint.last4?.trimmingCharacters(in: .whitespacesAndNewlines)

        guard let expectedLastName, !expectedLastName.isEmpty else { return nil }

        let matches = patients.filter { patient in
            guard let patientLastName = normalizedPatientNameToken(patient.lastName),
                  patientLastName == expectedLastName else {
                return false
            }

            if let expectedInitial {
                let patientInitial = String(
                    patient.firstName
                        .trimmingCharacters(in: .whitespacesAndNewlines)
                        .prefix(1)
                ).uppercased()
                guard patientInitial == expectedInitial else { return false }
            }

            if let expectedLast4, !expectedLast4.isEmpty {
                let patientLast4 = String(patient.last4.filter(\.isNumber).prefix(4))
                guard patientLast4 == expectedLast4 else { return false }
            }

            return true
        }

        guard matches.count == 1, let patient = matches.first else { return nil }
        let includeStoredIdentifier = (expectedLast4 ?? "").count == 4 || includeStoredIdentifierWhenLast4Missing
        return matchedPatientResolution(for: patient, includeStoredIdentifier: includeStoredIdentifier)
    }

    static func aiHintedPatientResolution(
        from hint: PatientIdentityHint,
        patients: [Patient],
        metadata: AIExtractionFieldMetadata?
    ) -> LabPatientResolution? {
        guard metadata?.source == .ai, let confidence = metadata?.confidence, confidence >= 0.85 else {
            return nil
        }

        if hint.last4 == nil {
            guard let lastName = hint.lastName, let initial = hint.firstInitial else { return nil }
            let draft = LabPatientLinkService.nameOnlyResolution(lastName: lastName, firstInitial: initial)
            return isBlockedPatientResolution(draft) ? nil : draft
        }

        if let matched = hintedPatientResolution(
            from: hint,
            patients: patients,
            includeStoredIdentifierWhenLast4Missing: false
        ) {
            return matched
        }

        guard (hint.last4 ?? "").count == 4,
              let draftValue = hint.draftFieldValue else {
            return nil
        }
        let resolution = LabPatientLinkService.resolve(input: draftValue, patients: patients)
        return resolution.flatMap { isBlockedPatientResolution($0) ? nil : $0 }
    }

    private static func matchedPatientResolution(
        for patient: Patient,
        includeStoredIdentifier: Bool = true
    ) -> LabPatientResolution {
        LabPatientResolution(
            patientRecordID: patient.id,
            patientDisplayKey: includeStoredIdentifier ? patient.displayLabel : visiblePatientDisplayKey(for: patient),
            canonicalPatientID: includeStoredIdentifier ? LabPatientLinkService.canonicalPatientID(for: patient) : nil,
            matchedExistingPatient: true
        )
    }

    private static func visiblePatientDisplayKey(for patient: Patient) -> String {
        let lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = patient.firstName
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .first
            .map { String($0).uppercased() } ?? ""
        let compact = [lastName, firstInitial].filter { !$0.isEmpty }.joined(separator: " ")
        if !compact.isEmpty {
            return compact
        }
        return patient.fullName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }

    private static func normalizedPatientNameToken(_ value: String?) -> String? {
        let normalized = (value ?? "")
            .uppercased()
            .replacingOccurrences(of: #"[^\p{L}]"#, with: "", options: .regularExpression)
        return normalized.isEmpty ? nil : normalized
    }

    private static func existingPatientResolution(from ocrText: String, patients: [Patient]) -> LabPatientResolution? {
        let normalizedText = patientNameSearchText(from: ocrText)
        guard !normalizedText.isEmpty else { return nil }

        let scored = patients.compactMap { patient -> (patient: Patient, score: Int)? in
            let score = patientMatchScore(patient, normalizedText: normalizedText)
            guard score > 0 else { return nil }
            return (patient, score)
        }
        .sorted { lhs, rhs in
            if lhs.score != rhs.score {
                return lhs.score > rhs.score
            }
            return lhs.patient.displayLabel < rhs.patient.displayLabel
        }

        guard let best = scored.first else { return nil }
        let runnerUpScore = scored.dropFirst().first?.score ?? 0
        guard best.score >= 100 || (best.score >= 85 && best.score >= runnerUpScore + 20) else {
            return nil
        }
        guard best.score > runnerUpScore else { return nil }
        let explicitLast4s = explicitPatientLast4Candidates(from: ocrText)
        if !explicitLast4s.isEmpty {
            let patientLast4 = String(best.patient.last4.filter(\.isNumber).prefix(4))
            guard explicitLast4s.contains(patientLast4) else {
                return nil
            }
        }

        return matchedPatientResolution(
            for: best.patient,
            includeStoredIdentifier: hasVisibleStoredIdentifierEvidence(
                for: best.patient,
                normalizedText: normalizedText,
                explicitLast4s: explicitLast4s
            )
        )
    }

    private static func patientNameSearchText(from ocrText: String) -> String {
        let lines = ocrText.components(separatedBy: .newlines)
            .map { normalizedCandidate($0) }.filter { !$0.isEmpty }
        var labeledNames: [String] = []
        var hasNameLabel = false
        for index in lines.indices {
            if let name = patientNameFromLabeledLine(lines[index]) {
                hasNameLabel = true
                if normalizedPatientNameField(name) != nil { labeledNames.append(name) }
            } else if isPatientNameLabel(lines[index]) {
                hasNameLabel = true
                if index + 1 < lines.count, normalizedPatientNameField(lines[index + 1]) != nil {
                    labeledNames.append(lines[index + 1])
                }
            }
        }
        if hasNameLabel { return normalizedPatientSearchText(labeledNames.joined(separator: "\n")) }
        // Unlabeled full-name fallback is limited to standalone name/ID lines.
        // A doctor's name elsewhere on the card cannot select a saved patient.
        let names = lines.enumerated().compactMap { index, line -> String? in
            if index > 0, ["DOCTOR", "DENTIST", "PROVIDER"].contains(normalizedPatientSearchText(lines[index - 1])) { return nil }
            let isID = patientPatterns.contains { !regexMatches(pattern: $0, in: line).isEmpty }
            return genericPatientNameFromCaseCardLine(line) != nil || isID ? line : nil
        }
        return normalizedPatientSearchText(names.joined(separator: "\n"))
    }

    private static func hasVisibleStoredIdentifierEvidence(
        for patient: Patient,
        normalizedText: String,
        explicitLast4s: Set<String>
    ) -> Bool {
        let displayLabel = normalizedPatientSearchText(patient.displayLabel)
        let lastName = normalizedPatientSearchText(patient.lastName)
        let firstInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
        let last4 = String(patient.last4.filter(\.isNumber).prefix(4))

        guard last4.count == 4 else { return false }
        if explicitLast4s.contains(last4) {
            return true
        }
        if !displayLabel.isEmpty, normalizedText.contains(displayLabel) {
            return true
        }
        if !lastName.isEmpty, !firstInitial.isEmpty {
            if normalizedText.contains("\(lastName) \(firstInitial)\(last4)")
                || normalizedText.contains("\(lastName) \(firstInitial) \(last4)") {
                return true
            }
        }
        if !lastName.isEmpty, normalizedText.contains("\(lastName) \(last4)") {
            return true
        }
        return false
    }

    private static func partialPatientIdentifierResolution(from ocrText: String) -> LabPatientResolution? {
        guard allowsPartialPatientIdentifierHint(from: ocrText) else { return nil }
        let candidates = explicitPatientLast4Candidates(from: ocrText, includeUnlabeledLongIdentifiers: false)
        guard candidates.count == 1, let last4 = candidates.first else { return nil }
        return LabPatientLinkService.partialIdentifierResolution(last4: last4)
    }

    private static func allowsPartialPatientIdentifierHint(from ocrText: String) -> Bool {
        let normalizedText = ocrText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = normalizedText
            .components(separatedBy: .newlines)
            .map { normalizedCandidate($0) }
            .filter { !$0.isEmpty }

        var hasLayoutOnlyPatientNameField = false
        var hasLabWorkDescriptor = false

        for line in lines {
            if patientNameFromLabeledLine(line) != nil {
                return false
            }
            if isPatientNameLabel(line) {
                hasLayoutOnlyPatientNameField = true
            }
            if isLabWorkDescriptorLine(line) {
                hasLabWorkDescriptor = true
            }
        }

        return hasLayoutOnlyPatientNameField && hasLabWorkDescriptor
    }

    private static func explicitPatientLast4Candidates(
        from ocrText: String,
        includeUnlabeledLongIdentifiers: Bool = true
    ) -> Set<String> {
        let normalizedText = ocrText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = normalizedText
            .components(separatedBy: .newlines)
            .map { normalizedCandidate($0) }
            .filter { !$0.isEmpty }

        var candidates: [PatientLast4Candidate] = []
        func append(_ value: String?, priority: Int) {
            guard let value else { return }
            let digits = String(value.filter(\.isNumber).suffix(4))
            guard digits.count == 4 else { return }
            let candidate = PatientLast4Candidate(value: digits, priority: priority)
            guard !candidates.contains(candidate) else { return }
            candidates.append(candidate)
        }

        for index in lines.indices {
            let line = lines[index]
            if let last4 = last4FromLabeledLine(line) {
                append(last4, priority: 30)
            } else if isPatientIdentifierLabel(line), index < lines.index(before: lines.endIndex) {
                append(lines[index + 1], priority: 30)
            } else if isPatientNameLabel(line), index < lines.index(before: lines.endIndex) {
                append(firstFourDigitToken(in: lines[index + 1]), priority: 20)
            } else if normalizedPatientSearchText(line).contains("PATIENT") {
                append(firstFourDigitToken(in: line), priority: 20)
            }

            if includeUnlabeledLongIdentifiers {
                for last4 in longPatientIdentifierLast4Candidates(in: line) {
                    append(last4, priority: 10)
                }
            }
        }

        guard let bestPriority = candidates.map(\.priority).max() else { return [] }
        return Set(candidates.filter { $0.priority == bestPriority }.map(\.value))
    }

    private static func firstFourDigitToken(in value: String) -> String? {
        firstMatchGroups(in: value, pattern: #"\b([0-9]{4})\b"#)?.first
    }

    private static func patientMatchScore(_ patient: Patient, normalizedText: String) -> Int {
        let displayLabel = normalizedPatientSearchText(patient.displayLabel)
        let fullName = normalizedPatientSearchText(patient.fullName)
        let reversedFullName = normalizedPatientSearchText("\(patient.lastName) \(patient.firstName)")
        let lastName = normalizedPatientSearchText(patient.lastName)
        let firstInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
        let last4 = patient.last4.filter(\.isNumber)

        func containsWords(_ value: String) -> Bool {
            !value.isEmpty && (" " + normalizedText + " ").contains(" " + value + " ")
        }
        if containsWords(displayLabel) {
            return 170
        }
        if containsWords(fullName) {
            return 130
        }
        if containsWords(reversedFullName) {
            return 125
        }
        if !lastName.isEmpty, !last4.isEmpty, containsWords("\(lastName) \(last4)") {
            return 110
        }
        if !lastName.isEmpty, !firstInitial.isEmpty, containsWords("\(lastName) \(firstInitial)") {
            return 90
        }
        return 0
    }

    private static func normalizedPatientSearchText(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func patientIdentityHintMatches(
        _ hint: PatientIdentityHint?,
        canonicalPatientID: String
    ) -> Bool {
        guard let hint,
              let canonicalHint = PatientIdentityFormatter.hint(fromPatientID: canonicalPatientID) else {
            return false
        }
        return canonicalHint.lastName == hint.lastName
            && canonicalHint.firstInitial == hint.firstInitial
            && canonicalHint.last4 == hint.last4
    }

    private static func sortPatientCandidates(_ lhs: ScoredCandidate, _ rhs: ScoredCandidate) -> Bool {
        if lhs.score != rhs.score {
            return lhs.score > rhs.score
        }
        if lhs.sourceText.count != rhs.sourceText.count {
            return lhs.sourceText.count < rhs.sourceText.count
        }
        return lhs.sourceText < rhs.sourceText
    }

    private static func doctorResolution(from ocrText: String, knownDoctors: [String]) -> DoctorResolution? {
        let candidates = doctorCandidateInputs(from: ocrText)
        var scored = candidates.compactMap { candidate -> ScoredDoctorResolution? in
            let matchedDoctorName = bestMatchingDoctor(for: candidate, knownDoctors: knownDoctors)
            let normalizedCandidate = normalizedDoctorCandidate(candidate) ?? normalizedDoctorSearchText(candidate)

            let resolution: DoctorResolution?
            if let matchedDoctorName {
                resolution = DoctorResolution(recognizedText: candidate, matchedDoctorName: matchedDoctorName)
            } else if knownDoctors.isEmpty, !normalizedCandidate.isEmpty {
                resolution = rawDoctorResolution(from: candidate)
            } else {
                resolution = nil
            }

            guard let resolution else { return nil }
            let score = matchedDoctorName == nil
                ? doctorRecognitionScore(for: resolution.fieldValue)
                : max(doctorRecognitionScore(for: candidate), 90)
            return ScoredDoctorResolution(resolution: resolution, score: score)
        }
        if let looseKnownDoctor = looseKnownDoctorResolution(from: ocrText, knownDoctors: knownDoctors) {
            scored.append(looseKnownDoctor)
        }

        return scored
            .sorted { lhs, rhs in
                if lhs.score != rhs.score {
                    return lhs.score > rhs.score
                }
                if lhs.resolution.matchedKnownDoctor != rhs.resolution.matchedKnownDoctor {
                    return lhs.resolution.matchedKnownDoctor && !rhs.resolution.matchedKnownDoctor
                }
                return lhs.resolution.fieldValue < rhs.resolution.fieldValue
            }
            .first?
            .resolution
    }

    private static func preferredDoctorResolution(
        _ candidates: [DoctorResolution?]
    ) -> DoctorResolution? {
        candidates
            .compactMap { $0 }
            .sorted(by: sortDoctorResolutions)
            .first
    }

    private static func sortDoctorResolutions(_ lhs: DoctorResolution, _ rhs: DoctorResolution) -> Bool {
        let lhsScore = doctorResolutionQualityScore(lhs)
        let rhsScore = doctorResolutionQualityScore(rhs)
        if lhsScore != rhsScore {
            return lhsScore > rhsScore
        }
        if lhs.fieldValue.count != rhs.fieldValue.count {
            return lhs.fieldValue.count < rhs.fieldValue.count
        }
        return lhs.fieldValue < rhs.fieldValue
    }

    private static func doctorResolutionQualityScore(_ resolution: DoctorResolution) -> Int {
        var score = doctorRecognitionScore(for: resolution.fieldValue)
        if resolution.matchedKnownDoctor {
            score += 200
        }
        if normalizedDoctorSearchText(resolution.fieldValue).hasPrefix("DR ") {
            score += 10
        }
        return score
    }

    private static func bestMatchingDoctor(for candidate: String, knownDoctors: [String]) -> String? {
        let trimmedCandidate = candidate.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedCandidate.isEmpty else { return nil }

        let scoredDoctors = knownDoctors.compactMap { doctorName -> (doctorName: String, key: String, score: Int)? in
            let trimmedDoctorName = doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = DoctorDailyReportService.doctorIdentityKey(trimmedDoctorName)
            guard !trimmedDoctorName.isEmpty, !key.isEmpty else { return nil }
            let score = max(
                DoctorDailyReportService.doctorMatchScore(trimmedCandidate, trimmedDoctorName),
                DoctorDailyReportService.doctorMatchScore(normalizedDoctorSearchText(trimmedCandidate), trimmedDoctorName)
            )
            guard score >= 60 else { return nil }
            return (trimmedDoctorName, key, score)
        }

        guard let bestScore = scoredDoctors.map(\.score).max() else { return nil }
        let bestMatches = scoredDoctors.filter { $0.score == bestScore }
        let bestKeys = Set(bestMatches.map(\.key))
        guard bestKeys.count == 1 else { return nil }
        return bestMatches.first?.doctorName
    }

    private static func looseKnownDoctorResolution(
        from ocrText: String,
        knownDoctors: [String]
    ) -> ScoredDoctorResolution? {
        guard !knownDoctors.isEmpty else { return nil }
        let lines = ocrText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        let scored = lines.compactMap { line -> ScoredDoctorResolution? in
            guard looksLikeLooseDoctorAlias(line),
                  let matchedDoctorName = looseKnownDoctorName(for: line, knownDoctors: knownDoctors) else {
                return nil
            }
            return ScoredDoctorResolution(
                resolution: DoctorResolution(recognizedText: line, matchedDoctorName: matchedDoctorName),
                score: max(doctorRecognitionScore(for: line), 95)
            )
        }

        return scored
            .sorted { lhs, rhs in
                if lhs.score != rhs.score { return lhs.score > rhs.score }
                return lhs.resolution.fieldValue < rhs.resolution.fieldValue
            }
            .first
    }

    private static func looseKnownDoctorName(for candidate: String, knownDoctors: [String]) -> String? {
        let normalized = normalizedDoctorSearchText(candidate)
        let tokens = normalized.split(separator: " ").map(String.init)
        guard !tokens.isEmpty else { return nil }

        let titleTokens: Set<String> = ["DR", "DOCTOR", "DENTIST", "PROVIDER"]
        if let firstToken = tokens.first, titleTokens.contains(firstToken) {
            return bestMatchingDoctor(for: candidate, knownDoctors: knownDoctors)
        }

        guard tokens.count == 1 else { return nil }
        let alias = tokens[0]
        let matches = knownDoctors.compactMap { doctorName -> (name: String, key: String)? in
            let key = DoctorDailyReportService.doctorIdentityKey(doctorName)
            guard key.split(separator: " ").last.map(String.init) == alias else { return nil }
            return (doctorName, key)
        }
        let uniqueKeys = Set(matches.map(\.key))
        guard uniqueKeys.count == 1 else { return nil }
        return matches.first?.name
    }

    private static func doctorCandidateInputs(from ocrText: String) -> [String] {
        let normalizedText = ocrText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        let lines = normalizedText
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        var ordered: [String] = []
        var seen: Set<String> = []

        func append(_ value: String?) {
            guard let value else { return }
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            let key = normalizedDoctorSearchText(trimmed)
            guard !key.isEmpty, seen.insert(key).inserted else { return }
            ordered.append(trimmed)
        }

        append(valueAfterDoctorLabel(in: lines))

        for line in lines {
            append(doctorFromLabeledLine(line))
        }

        append(doctorFromHonorific(in: lines))

        for match in regexMatches(
            pattern: #"(?i)\bDr\.?\s+[A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,3}\b"#,
            in: normalizedText
        ) {
            append(match)
        }

        return ordered
    }

    private static func valueAfterDoctorLabel(in lines: [String]) -> String? {
        for index in lines.indices {
            let currentLine = lines[index]
            let lowercased = currentLine.lowercased()
            let labelOnly = ["doctor", "provider", "dentist"].contains(lowercased)
            let labelPrefix = ["doctor", "provider", "dentist"].contains { label in
                lowercased.hasPrefix(label + ":") || lowercased.hasPrefix(label + " -")
            }

            guard labelOnly || labelPrefix else { continue }

            if let inline = doctorFromLabeledLine(currentLine) {
                return inline
            }

            guard index < lines.index(before: lines.endIndex) else { continue }
            let upperBound = min(index + 4, lines.count - 1)
            for nextIndex in (index + 1)...upperBound {
                let candidate = lines[nextIndex]
                let normalized = normalizedDoctorCandidate(candidate)
                if normalized != nil {
                    return normalized
                }
                if looksLikeDoctorFragment(candidate) {
                    return candidate
                }
            }
        }

        return nil
    }

    private static func doctorFromLabeledLine(_ line: String) -> String? {
        if let raw = firstMatchGroups(
            in: line,
            pattern: #"(?i)^\s*(?:(?:Doctor|Provider|Dentist)|(?:Prescribing|Attending)\s+(?:Doctor|Provider|Dentist))\s*[:\-]?\s*(.+)$"#
        )?.first {
            if let normalized = normalizedDoctorCandidate(raw) {
                return normalized
            }
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.count <= 4, looksLikeDoctorFragment(trimmed) {
                return trimmed
            }
            return nil
        }

        guard let embeddedRaw = firstMatchGroups(
            in: line,
            pattern: #"(?i)\b(?:Doctor|Provider|Dentist)\b\s*[:\-]?\s*([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,4}|[A-Za-z]{2,4})\s*$"#
        )?.first else {
            return nil
        }

        if let normalized = normalizedDoctorCandidate(embeddedRaw) {
            return normalized
        }
        let trimmed = embeddedRaw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count <= 4, looksLikeDoctorFragment(trimmed) {
            return trimmed
        }
        return nil
    }

    private static func doctorFromHonorific(in lines: [String]) -> String? {
        for line in lines {
            guard let rawName = firstMatchGroups(
                in: line,
                pattern: #"(?i)\bDr\.?\s+([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,3})\b"#
            )?.first else {
                continue
            }

            let candidate = "Dr \(rawName)"
            if let normalized = normalizedDoctorCandidate(candidate) {
                return normalized
            }
            return candidate
        }

        return nil
    }

    private static func normalizedDoctorCandidate(_ raw: String) -> String? {
        let compact = raw
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !compact.isEmpty else { return nil }

        let stopTokens: Set<String> = [
            "ENCLOSURES", "PATIENT", "SHIP", "DATE", "ESTIMATED", "ARRIVE", "REQUESTED", "RETURN",
            "DIGITAL", "CASE", "CLASS", "DOCUMENTS", "ATTACHED", "CHARTING", "NOTES",
            "PRODUCT", "TOOTH", "SHADE", "SIGNATURE", "LICENSE", "FROM", "TO",
            "DDS", "DMD", "MD", "DO", "NPI", "DEA"
        ]

        var tokens: [String] = []
        for token in compact.split(separator: " ") {
            let cleaned = String(token)
                .replacingOccurrences(of: #"[^\p{L}'\-]"#, with: "", options: .regularExpression)
            guard !cleaned.isEmpty else { continue }
            if stopTokens.contains(cleaned.uppercased()) {
                break
            }
            tokens.append(cleaned)
            if tokens.count >= 5 {
                break
            }
        }

        guard !tokens.isEmpty else { return nil }
        let candidate = tokens.joined(separator: " ")
        if tokens.count == 1 {
            return looksLikeDoctorFragment(candidate) ? candidate : nil
        }
        return isLikelyDoctorName(candidate) ? candidate : nil
    }

    private static func rawDoctorResolution(from rawValue: String) -> DoctorResolution? {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let normalized = normalizedDoctorCandidate(trimmed) ?? trimmed
        return DoctorResolution(recognizedText: normalized, matchedDoctorName: nil)
    }

    private static func doctorRecognitionScore(for value: String) -> Int {
        let normalized = normalizedDoctorSearchText(value)
        guard !normalized.isEmpty else { return 0 }

        let tokenCount = normalized.split(separator: " ").count
        let doctorPrefixBonus = normalized.hasPrefix("DR ") ? 20 : 0
        let baseScore = min(tokenCount * 20, 80)
        return baseScore + doctorPrefixBonus
    }

    private static func isLikelyDoctorName(_ value: String) -> Bool {
        let normalized = normalizedDoctorSearchText(value)
        guard !normalized.isEmpty else { return false }
        let tokens = normalized.split(separator: " ")
        guard !tokens.isEmpty else { return false }
        if tokens.count == 1 {
            return looksLikeDoctorFragment(String(tokens[0]))
        }
        return tokens.count <= 4
    }

    private static func looksLikeDoctorFragment(_ value: String) -> Bool {
        let normalized = normalizedDoctorSearchText(value)
        guard !normalized.isEmpty else { return false }
        let tokens = normalized.split(separator: " ")
        guard !tokens.isEmpty else { return false }
        return tokens.allSatisfy { token in
            let text = String(token)
            return text.count >= 2 && !text.allSatisfy(\.isNumber)
        }
    }

    private static func looksLikeLooseDoctorAlias(_ value: String) -> Bool {
        let normalized = normalizedDoctorSearchText(value)
        guard !normalized.isEmpty, normalized.count <= 36 else { return false }
        guard normalized.range(of: #"[0-9]"#, options: .regularExpression) == nil else { return false }
        let tokens = normalized.split(separator: " ").map(String.init)
        guard !tokens.isEmpty, tokens.count <= 3 else { return false }
        let blockedTokens: Set<String> = [
            "DENTAL", "LABORATORY", "CARD", "PATIENT", "PATIENTS", "NAME", "SSN", "DOD", "ID",
            "COMPLETE", "PARTIAL", "DENTURES", "FIXED", "PROSTHODONTICS", "LAB", "PROCEDURES",
            "DATE", "TIME", "TECH", "SHADE", "MOLD", "COLOR", "CODE"
        ]
        guard tokens.allSatisfy({ !blockedTokens.contains($0) }) else { return false }
        return looksLikeDoctorFragment(normalized)
    }

    private static func normalizedDoctorSearchText(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedAIValue(_ value: String?) -> String? {
        let normalized = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return normalized.isEmpty ? nil : normalized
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

        for candidate in patientFieldCandidateInputs(from: lines) {
            append(candidate)
        }

        // A name and ID from their labeled fields outrank incidental numeric
        // text elsewhere on the card. Do not rescan substrings of that text.
        if ordered.contains(where: { PatientIdentityFormatter.canonicalPatientID(from: $0) != nil }) {
            return ordered
        }

        for pattern in patientPatterns {
            for match in regexMatches(pattern: pattern, in: normalizedText) {
                append(match)
            }
        }

        return ordered
    }

    private static func patientFieldCandidateInputs(from lines: [String]) -> [String] {
        var ordered: [String] = []
        var seen: Set<String> = []
        var nameCandidates: [PatientNameCandidate] = []
        var last4Candidates: [PatientLast4Candidate] = []

        func append(_ value: String?) {
            guard let value else { return }
            let normalized = normalizedCandidate(value)
            guard !normalized.isEmpty, seen.insert(normalized).inserted else { return }
            ordered.append(normalized)
        }

        @discardableResult
        func appendName(_ value: String?, priority: Int) -> Bool {
            guard let value else { return false }
            let normalized = normalizedPatientNameField(value)
            guard let normalized else { return false }
            let candidate = PatientNameCandidate(value: normalized, priority: priority, allowsNameOnly: !value.contains(where: \.isNumber))
            guard !nameCandidates.contains(candidate) else { return false }
            nameCandidates.append(candidate)
            append(normalized)
            return true
        }

        func appendLast4(_ value: String?, priority: Int) {
            guard let value else { return }
            let digits = String(value.filter(\.isNumber).suffix(4))
            let candidate = PatientLast4Candidate(value: digits, priority: priority)
            guard digits.count == 4, !last4Candidates.contains(candidate) else { return }
            last4Candidates.append(candidate)
        }

        for index in lines.indices {
            let line = lines[index]
            let labeledName = patientNameFromLabeledLine(line)
            if let labeledName, PatientIdentityFormatter.canonicalPatientID(from: labeledName) != nil {
                append(labeledName)
            }
            let addedLabeledName = appendName(labeledName, priority: 40)
            if !addedLabeledName {
                if isPatientNameLabel(line), index < lines.index(before: lines.endIndex) {
                    appendName(lines[index + 1], priority: 40)
                } else if !(index > 0 && ["DOCTOR", "DENTIST", "PROVIDER"].contains(lines[index - 1])),
                          let name = genericPatientNameFromCaseCardLine(line) {
                    appendName(name, priority: 10)
                }
            }

            if let last4 = last4FromLabeledLine(line) {
                appendLast4(last4, priority: 30)
            } else if isPatientIdentifierLabel(line), index < lines.index(before: lines.endIndex) {
                appendLast4(lines[index + 1], priority: 30)
            }

            for last4 in longPatientIdentifierLast4Candidates(in: line) {
                appendLast4(last4, priority: 10)
            }
        }

        if let bestPriority = last4Candidates.map(\.priority).max() {
            last4Candidates = last4Candidates.filter { $0.priority == bestPriority }
        }
        if let bestPriority = nameCandidates.map(\.priority).max() {
            nameCandidates = nameCandidates.filter { $0.priority == bestPriority }
        }

        if last4Candidates.isEmpty {
            let canonical = ordered.filter { PatientIdentityFormatter.canonicalPatientID(from: $0) != nil }
            return canonical + nameCandidates.filter(\.allowsNameOnly).compactMap { candidate in
                PatientIdentityFormatter.hint(fromLabel: candidate.value + " ????")?.draftFieldValue
            }
        }

        for name in nameCandidates {
            for last4 in last4Candidates {
                append("\(name.value) \(last4.value)")
            }
        }

        return ordered
    }

    private static var patientPatterns: [String] {
        [
            #"(?im)^[ \t]*[A-Z][A-Z'\-]{1,}[ \t]*,[ \t]*[A-Z][ \t]*[0-9]{4}[ \t]*$"#,
            #"(?im)^[ \t]*[A-Z][A-Z'\-]{1,}[ \t]+[A-Z][0-9]{4}[ \t]*$"#,
            #"(?im)^[ \t]*[A-Z][A-Z'\-]{1,}[ \t]+[A-Z][ \t]+[0-9]{4}[ \t]*$"#,
            #"(?im)^[ \t]*[A-Z][A-Z'\-]{1,}[ \t]+[A-Z][A-Z'\-]{1,}[ \t]+[0-9]{4}[ \t]*$"#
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

    private static func patientNameFromLabeledLine(_ line: String) -> String? {
        guard let value = firstMatchGroups(
            in: line,
            pattern: #"(?i)\b(?:Patient(?:'s)?\s+Name|Patient|Pt\.?\s*Name)\b\s*[:\-]?\s*(.+)$"#
        )?.first else {
            return nil
        }
        return isLayoutOnlyPatientNameValue(value) ? nil : value
    }

    private static func last4FromLabeledLine(_ line: String) -> String? {
        firstMatchGroups(
            in: line,
            pattern: #"(?i)\b(?:SSN|DoD(?:\s+ID)?|DODID|Last\s*4|Last4|Patient(?:\s+ID)?)\b\s*[:#\-]?\s*(?:[\*\?]+\s*)?([0-9][0-9\s\-]{3,})\b"#
        )?.first
    }

    private static func longPatientIdentifierLast4Candidates(in value: String) -> [String] {
        guard !isBlockedLongIdentifierContext(value) else { return [] }

        let labelSuggestsPatientIdentifier = normalizedPatientSearchText(value).range(
            of: #"\b(?:DOD(?: ID)?|DODID|SSN|LAST 4|LAST4|PATIENT ID)\b"#,
            options: .regularExpression
        ) != nil

        return regexMatches(pattern: #"\b[0-9](?:[0-9\-\s]{6,}[0-9])\b"#, in: value).compactMap { match -> String? in
            let separatedIdentifier = match.contains("-")
                || match.range(of: #"[0-9]\s+[0-9]"#, options: .regularExpression) != nil
            let digits = String(match.filter(\.isNumber))
            let continuousLongIdentifier = digits.count >= 8
                && digits.count <= 12
                && match.range(of: #"^[0-9]+$"#, options: .regularExpression) != nil
            guard labelSuggestsPatientIdentifier || separatedIdentifier || continuousLongIdentifier else { return nil }
            guard match.range(
                of: #"\b(?:[0-9]{4}[\/\-][0-9]{1,2}[\/\-][0-9]{1,2}|[0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4})\b"#,
                options: .regularExpression
            ) == nil else {
                return nil
            }

            guard digits.count >= 8 else { return nil }
            return String(digits.suffix(4))
        }
    }

    private static func isBlockedLongIdentifierContext(_ value: String) -> Bool {
        let normalized = normalizedPatientSearchText(value)
        return normalized.range(
            of: #"\b(?:CATEGORY|COLOR CODE|SHADE|MOLD|DATE|TIME|TECH)\b"#,
            options: .regularExpression
        ) != nil
    }

    private static func isPatientNameLabel(_ line: String) -> Bool {
        let normalized = normalizedPatientSearchText(line)
        if ["PATIENT", "PATIENT NAME", "PATIENTS NAME", "PATIENT S NAME", "PT NAME"].contains(normalized) {
            return true
        }
        for label in ["PATIENT NAME", "PATIENTS NAME", "PATIENT S NAME", "PT NAME"] where normalized.hasPrefix(label + " ") {
            let suffix = String(normalized.dropFirst(label.count))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if isLayoutOnlyPatientNameValue(suffix) {
                return true
            }
        }
        return false
    }

    private static func isPatientIdentifierLabel(_ line: String) -> Bool {
        let normalized = normalizedPatientSearchText(line)
        return ["PATIENT", "SSN", "DOD", "DOD ID", "LAST 4", "LAST4"].contains(normalized)
    }

    private static func normalizedPatientNameField(_ value: String) -> String? {
        let stopPattern = #"(?i)\b(?:SSN|DoD(?:\s+ID)?|DODID|Last\s*4|Dentist|Doctor|Provider|Date|Ship|Estimated|Arrive|Requested|Return|Category|Color\s+Code|Shade)\b.*$"#
        let withoutTrailingFields = value
            .uppercased()
            .replacingOccurrences(of: stopPattern, with: "", options: .regularExpression)
            .replacingOccurrences(of: ",", with: " ")
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let tokens = withoutTrailingFields
            .split(separator: " ")
            .map { token in
                String(token).replacingOccurrences(of: #"[^A-Z'\-]"#, with: "", options: .regularExpression)
            }
            .filter { !$0.isEmpty }

        guard tokens.count >= 2 else { return nil }
        let nameParts = patientNameParts(from: tokens)
        let lastName = nameParts.lastName
        let firstToken = nameParts.firstToken
        guard lastName.count >= 2 else { return nil }
        let blockedLabelTokens = blockedPatientNameTokens.union(labWorkDescriptorTokens)
        guard !blockedLabelTokens.contains(lastName), !blockedLabelTokens.contains(firstToken) else {
            return nil
        }
        return "\(lastName) \(String(firstToken.prefix(1)))"
    }

    private static func patientNameParts(from tokens: [String]) -> (lastName: String, firstToken: String) {
        let compoundLastNamePrefixes: Set<String> = [
            "MC", "MAC", "VAN", "VON", "DE", "DEL", "DA", "DI", "LA", "LE", "ST"
        ]

        if tokens.count >= 3,
           let first = tokens.first,
           compoundLastNamePrefixes.contains(first),
           tokens[1].count >= 2 {
            return (first + tokens[1], tokens[2])
        }

        return (tokens[0], tokens[1])
    }

    private static func genericPatientNameFromCaseCardLine(_ line: String) -> String? {
        let normalized = normalizedCandidate(line)
        guard !normalized.isEmpty,
              normalized.range(of: #"[0-9]"#, options: .regularExpression) == nil else {
            return nil
        }
        guard normalized.range(
            of: #"(?i)\b(?:DR|DOCTOR|DENTIST|PROVIDER|TECH|DATE|TIME|SHADE|MOLD|COLOR|CODE|SSN|DOD|ID)\b"#,
            options: .regularExpression
        ) == nil else {
            return nil
        }
        guard normalized.contains(",") || normalized.split(separator: " ").count == 2 else {
            return nil
        }
        return normalizedPatientNameField(normalized.replacingOccurrences(of: ",", with: " "))
    }

    private static var blockedPatientNameTokens: Set<String> {
        [
            "PATIENT", "PATIENTS", "NAME", "LAST", "FIRST", "CASE", "PRODUCT", "TOOTH",
            "DENTAL", "LABORATORY", "CARD",
            "COMPLETE", "PARTIAL", "PARTIA", "DENTURES", "DENTURE", "FIXED", "PROSTHODONTICS",
            "PROSTHODONTIC", "APPLIANCE", "DESCRIPTION", "IMPLANT", "LAB", "PROCEDURES",
            "PROCEDURE", "DIAGNOSTIC", "CUSTOM", "TRAYS",
            "TRAY", "WORKING", "CASTS", "CAST", "ALTERED", "OCCLUSION", "RIMS", "RIM", "WAX",
            "ARTICULATION", "SET", "FINISHING", "POLISHING", "ACRYLIC", "SHADE", "MOLD", "COLOR",
            "CODE", "DATE", "TIME", "TECH", "SSN", "DOD", "ID", "MR", "MRS", "MS", "MISS",
            "DENTIST", "DOCTOR", "DR", "PROVIDER", "SHIP", "ESTIMATED", "ARRIVE", "ARRIVED",
            "REQUESTED", "RETURN", "VA", "CENTRAL", "FORM", "PRESCRIPTION", "ONLINE", "UPLOAD",
            "DEPARTMENT", "VETERANS", "AFFAIRS", "TOR", "CTOR", "JAN", "JANUARY", "FEB",
            "FEBRUARY", "MAR", "MARCH", "APR", "APRIL", "MAY", "JUN", "JUNE", "JUL", "JULY",
            "AUG", "AUGUST", "SEP", "SEPT", "SEPTEMBER", "OCT", "OCTOBER", "NOV", "NOVEMBER",
            "DEC", "DECEMBER"
        ]
    }

    private static var labWorkDescriptorTokens: Set<String> {
        [
            "DENTAL", "LABORATORY", "CARD",
            "COMPLETE", "PARTIAL", "PARTIA", "DENTURES", "DENTURE", "FIXED", "PROSTHODONTICS",
            "PROSTHODONTIC", "APPLIANCE", "DESCRIPTION", "IMPLANT", "LAB", "PROCEDURES",
            "PROCEDURE", "DIAGNOSTIC", "CUSTOM", "TRAYS", "TRAY", "WORKING", "CASTS",
            "CAST", "ALTERED", "OCCLUSION", "RIMS", "RIM", "WAX", "ARTICULATION",
            "SET", "FINISHING", "POLISHING", "ACRYLIC", "UPPER", "LOWER", "POUR", "UP"
        ]
    }

    private static func isLabWorkDescriptorLine(_ value: String) -> Bool {
        let tokens = normalizedPatientSearchText(value).split(separator: " ").map(String.init)
        guard !tokens.isEmpty else { return false }
        let descriptorCount = tokens.filter { labWorkDescriptorTokens.contains($0) }.count
        if descriptorCount >= 2 {
            return true
        }
        return tokens.contains { token in
            ["APPLIANCE", "DENTURE", "DENTURES", "PROSTHODONTICS", "PROSTHODONTIC"].contains(token)
        }
    }

    private static func isLayoutOnlyPatientNameValue(_ value: String) -> Bool {
        let tokens = normalizedPatientSearchText(value).split(separator: " ").map(String.init)
        guard !tokens.isEmpty else { return true }
        let layoutTokens: Set<String> = ["PATIENT", "PATIENTS", "NAME", "LAST", "FIRST", "MIDDLE", "MI"]
        return tokens.allSatisfy { layoutTokens.contains($0) }
    }

    private static func isBlockedPatientResolution(_ resolution: LabPatientResolution) -> Bool {
        let values = [
            resolution.canonicalPatientID,
            resolution.patientDisplayKey
        ].compactMap { $0 }

        return values.contains { value in
            let hint = PatientIdentityFormatter.hint(fromPatientID: value)
                ?? PatientIdentityFormatter.hint(fromLabel: value)
            let lastName = hint?.lastName
                ?? value.split(separator: " ").first.map(String.init)
            guard let normalizedLastName = normalizedPatientNameToken(lastName) else {
                return false
            }
            if !resolution.matchedExistingPatient, normalizedLastName.count < 3 {
                return true
            }
            return blockedPatientNameTokens.union(labWorkDescriptorTokens).contains(normalizedLastName)
        }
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

    private static func publishProgress(
        _ state: LabCaseCardScanProgress,
        progress: (@MainActor (LabCaseCardScanProgress) -> Void)?
    ) async {
        guard let progress else { return }
        await progress(state)
    }
}

private extension UIImage {
    func labCardImageRotated(by radians: CGFloat) -> UIImage? {
        guard size.width > 0, size.height > 0 else { return nil }

        let rect = CGRect(origin: .zero, size: size)
            .applying(CGAffineTransform(rotationAngle: radians))
        let rotatedSize = CGSize(width: abs(rect.width), height: abs(rect.height))
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = scale

        return UIGraphicsImageRenderer(size: rotatedSize, format: format).image { context in
            context.cgContext.translateBy(x: rotatedSize.width / 2, y: rotatedSize.height / 2)
            context.cgContext.rotate(by: radians)
            draw(in: CGRect(
                x: -size.width / 2,
                y: -size.height / 2,
                width: size.width,
                height: size.height
            ))
        }
    }
}
