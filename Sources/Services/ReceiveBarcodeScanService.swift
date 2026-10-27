import Foundation

struct ReceiveBarcodeCandidate: Equatable {
    let value: String
    let priority: Int
}

enum ReceiveCameraScanSelector {
    static func rankedCandidates(from rawValues: [String]) -> [ReceiveBarcodeCandidate] {
        var bestPriorityByValue: [String: Int] = [:]
        for raw in rawValues {
            guard let candidate = ReceiveBarcodeNormalizer.candidate(from: raw) else {
                continue
            }
            let existing = bestPriorityByValue[candidate.value] ?? Int.min
            if candidate.priority > existing {
                bestPriorityByValue[candidate.value] = candidate.priority
            }
        }

        return bestPriorityByValue
            .map { ReceiveBarcodeCandidate(value: $0.key, priority: $0.value) }
            .sorted { lhs, rhs in
                if lhs.priority == rhs.priority {
                    return lhs.value < rhs.value
                }
                return lhs.priority > rhs.priority
            }
    }

    static func preferredAutoCandidate(from ranked: [ReceiveBarcodeCandidate]) -> String? {
        let pool: [ReceiveBarcodeCandidate]
        if ranked.contains(where: { $0.value.hasPrefix("CN") }) {
            // When a CN case barcode is visible, prefer only CN candidates for auto-select.
            pool = ranked.filter { $0.value.hasPrefix("CN") }
        } else {
            pool = ranked
        }

        guard let best = pool.first else { return nil }
        guard pool.count > 1 else { return best.value }

        let second = pool[1]
        // Auto-select only when confidence is meaningfully higher than the next candidate.
        if best.priority >= 350, best.priority > second.priority {
            return best.value
        }
        if best.priority - second.priority >= 120 {
            return best.value
        }
        return nil
    }

    /// Camera OCR is allowed to return only a case that is already open in the
    /// receive list. This prevents a clean-looking DH/DC number, a truncated CN
    /// number, or one wrong digit from dismissing the scanner as a failed lookup.
    static func rankedKnownCandidates(
        from rawValues: [String],
        knownCaseNumbers: [String]
    ) -> [ReceiveBarcodeCandidate] {
        let knownValues = Set(
            knownCaseNumbers.compactMap {
                ReceiveBarcodeNormalizer.candidate(from: $0)?.value
            }
        )
        guard !knownValues.isEmpty else { return [] }

        var bestPriorityByValue: [String: Int] = [:]
        for observed in rankedCandidates(from: rawValues) {
            let resolved: (value: String, bonus: Int)?
            if knownValues.contains(observed.value) {
                resolved = (observed.value, 1_000)
            } else if !observed.value.contains("-") {
                let familyMatches = knownValues.filter { $0.hasPrefix(observed.value + "-") }
                resolved = familyMatches.count == 1
                    ? (familyMatches.first!, 800)
                    : nil
            } else {
                resolved = nil
            }

            guard let resolved else { continue }
            bestPriorityByValue[resolved.value] = max(
                bestPriorityByValue[resolved.value] ?? Int.min,
                observed.priority + resolved.bonus
            )
        }

        return bestPriorityByValue
            .map { ReceiveBarcodeCandidate(value: $0.key, priority: $0.value) }
            .sorted { lhs, rhs in
                if lhs.priority == rhs.priority { return lhs.value < rhs.value }
                return lhs.priority > rhs.priority
            }
    }
}

enum ReceiveBarcodeNormalizer {
    static func normalizedScannedInput(_ raw: String, allowNumericFallback: Bool = false) -> String {
        candidate(from: raw, allowNumericFallback: allowNumericFallback)?.value ?? ""
    }

    static func candidate(from raw: String, allowNumericFallback: Bool = false) -> ReceiveBarcodeCandidate? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let upper = strippingAIMPrefix(from: trimmed).uppercased()

        if let caseNumber = CDLDocumentIdentifierService.caseNumber(in: upper) {
            let hyphenBonus = caseNumber.contains("-") ? 15 : 0
            return ReceiveBarcodeCandidate(value: caseNumber, priority: 400 + hyphenBonus)
        }

        // Receive lookup is CN-only; accepting bare numbers creates false case IDs.
        return nil
    }

    static func compactCaseCode(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"\s*-\s*"#, with: "-", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[^\w\-]"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func strippingAIMPrefix(from value: String) -> String {
        value.replacingOccurrences(of: #"^\][A-Z0-9]{2}"#, with: "", options: .regularExpression)
    }

    private static func firstMatchGroups(in text: String, pattern: String) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = text as NSString
        guard let match = re.firstMatch(in: text, options: [], range: NSRange(location: 0, length: ns.length)) else {
            return nil
        }
        var groups: [String] = []
        for idx in 1..<match.numberOfRanges {
            let range = match.range(at: idx)
            if range.location != NSNotFound {
                groups.append(ns.substring(with: range))
            }
        }
        return groups
    }
}

/// Defaults match keyboard-wedge scanners: fast key gaps, sub-100ms idle flush,
/// and a short duplicate window for accidental repeated suffix events.
struct ReceiveScanCaptureConfig: Equatable {
    var rapidInterKeyThreshold: TimeInterval = 0.05
    var idleFinalizeThreshold: TimeInterval = 0.09
    var minimumLength: Int = 6
    var duplicateWindow: TimeInterval = 0.75
}

struct ReceiveScanDiagnostics: Equatable {
    let length: Int
    let avgInterKeyMs: Int?
    let reason: String
}

enum ReceiveScanCaptureEvent: Equatable {
    case none
    case pending
    case typedSubmit(value: String)
    case recognized(value: String, diagnostics: ReceiveScanDiagnostics)
    case duplicate(value: String, diagnostics: ReceiveScanDiagnostics)
    case unknownBarcode(diagnostics: ReceiveScanDiagnostics)
}

struct ReceiveKeyboardScanCapture {
    var config: ReceiveScanCaptureConfig = .init()

    private var manualInputObserved = false
    private var lastKeyAt: TimeInterval?
    private var interKeySamples: [TimeInterval] = []
    private var burstCharacterCount: Int = 0
    private var burstHasMultiCharacterAppend: Bool = false
    private var lastObservedText: String = ""
    private var lastProcessedValue: String = ""
    private var lastProcessedAt: TimeInterval = .leastNormalMagnitude

    mutating func reset() {
        manualInputObserved = false
        lastKeyAt = nil
        interKeySamples = []
        burstCharacterCount = 0
        burstHasMultiCharacterAppend = false
        lastObservedText = ""
    }

    mutating func handleTextChange(previous: String, current: String, now: TimeInterval, typedLookupSelection: Bool = false) -> ReceiveScanCaptureEvent {
        if typedLookupSelection {
            reset()
            manualInputObserved = true
            return .none
        }
        let previousSanitized = sanitizeRawText(previous)
        let currentSanitized = sanitizeRawText(current)
        let hasSuffix = hasSubmitSuffix(in: current)

        guard !currentSanitized.isEmpty else {
            reset()
            return .none
        }

        if hasSuffix {
            return processDetection(for: currentSanitized, reason: "suffix", now: now)
        }

        let appendCount: Int
        if currentSanitized.hasPrefix(previousSanitized) {
            appendCount = max(0, currentSanitized.count - previousSanitized.count)
        } else {
            appendCount = currentSanitized.count
            reset()
        }

        guard appendCount > 0 else { return .none }

        if let lastKeyAt {
            let delta = now - lastKeyAt
            if delta <= config.rapidInterKeyThreshold {
                interKeySamples.append(delta)
                burstCharacterCount += appendCount
                burstHasMultiCharacterAppend = burstHasMultiCharacterAppend || appendCount > 1
            } else {
                beginNewBurst(appendCount: appendCount)
            }
        } else {
            beginNewBurst(appendCount: appendCount)
        }

        self.lastKeyAt = now
        self.lastObservedText = currentSanitized
        manualInputObserved = !looksLikeScanBurst(textLength: currentSanitized.count)
        return .pending
    }

    mutating func handleSubmit(current: String, now: TimeInterval) -> ReceiveScanCaptureEvent {
        let text = sanitizeRawText(current)
        // A CN-only submit without observed keystrokes also covers scanner suffix callbacks.
        if looksLikeScanBurst(textLength: text.count)
            || (!manualInputObserved && lastKeyAt == nil && !ReceiveBarcodeNormalizer.normalizedScannedInput(text).isEmpty) {
            return processDetection(for: text, reason: "submit", now: now)
        }
        reset()
        manualInputObserved = true
        return .typedSubmit(value: text)
    }

    mutating func finalizeAfterIdle(current: String, now: TimeInterval) -> ReceiveScanCaptureEvent {
        guard let lastKeyAt else { return .none }
        guard now - lastKeyAt >= config.idleFinalizeThreshold else { return .none }

        let sanitized = sanitizeRawText(current)
        guard !sanitized.isEmpty else {
            reset()
            return .none
        }
        guard sanitized == lastObservedText else { return .none }
        guard looksLikeScanBurst(textLength: sanitized.count) else {
            reset()
            manualInputObserved = true
            return .none
        }
        return processDetection(for: sanitized, reason: "timing", now: now)
    }

    private mutating func beginNewBurst(appendCount: Int) {
        interKeySamples = []
        burstCharacterCount = appendCount
        burstHasMultiCharacterAppend = appendCount > 1
    }

    private func looksLikeScanBurst(textLength: Int) -> Bool {
        guard textLength >= config.minimumLength else { return false }
        if burstHasMultiCharacterAppend, burstCharacterCount >= config.minimumLength {
            return true
        }
        guard !interKeySamples.isEmpty else { return false }
        let average = interKeySamples.reduce(0, +) / Double(interKeySamples.count)
        return average <= config.rapidInterKeyThreshold
    }

    private mutating func processDetection(for text: String, reason: String, now: TimeInterval) -> ReceiveScanCaptureEvent {
        let diagnostics = ReceiveScanDiagnostics(
            length: text.count,
            avgInterKeyMs: averageInterKeyMs(),
            reason: reason
        )
        defer { reset() }
        let normalized = ReceiveBarcodeNormalizer.normalizedScannedInput(text)
        guard !normalized.isEmpty else {
            return .unknownBarcode(diagnostics: diagnostics)
        }
        if normalized == lastProcessedValue, now - lastProcessedAt <= config.duplicateWindow {
            return .duplicate(value: normalized, diagnostics: diagnostics)
        }
        lastProcessedValue = normalized
        lastProcessedAt = now
        return .recognized(value: normalized, diagnostics: diagnostics)
    }

    private func averageInterKeyMs() -> Int? {
        guard !interKeySamples.isEmpty else { return nil }
        let average = interKeySamples.reduce(0, +) / Double(interKeySamples.count)
        return Int((average * 1000).rounded())
    }

    private func hasSubmitSuffix(in value: String) -> Bool {
        value.contains("\n") || value.contains("\r") || value.contains("\t")
    }

    private func sanitizeRawText(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "")
            .replacingOccurrences(of: "\t", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
