import Foundation

struct ReceiveBarcodeCandidate: Equatable {
    let value: String
    let priority: Int
    var matchingRecordCount: Int = 1
    var isUniqueOpenExactMatch: Bool = false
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

    /// A single candidate still needs an exact reading and a unique record.
    static func preferredKnownAutoCandidate(from ranked: [ReceiveBarcodeCandidate]) -> String? {
        guard ranked.count == 1, ranked[0].matchingRecordCount == 1,
              ranked[0].isUniqueOpenExactMatch else { return nil }
        return ranked.first?.value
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
    /// Uses the same base lookup key as typing, retaining full stored IDs
    /// and every matching open record for an explicit choice when ambiguous.
    static func rankedKnownCandidates(
        from rawValues: [String],
        knownCaseNumbers: [String]
    ) -> [ReceiveBarcodeCandidate] {
        reading(from: rawValues, index: ReceiveKnownCaseIndex(knownCaseNumbers: knownCaseNumbers)).candidates
    }

    /// One pass over a camera update: the open cases it can select, and the
    /// labeled CN numbers that match no open case. Those are reported only
    /// when no open case is in view, so the scanner can say why it is waiting.
    static func reading(from rawValues: [String], index: ReceiveKnownCaseIndex) -> ReceiveCameraScanReading {
        var bestPriorityByValue: [String: Int] = [:]
        var recordCountByValue: [String: Int] = [:]
        // Conflicting reads in the same family still require a choice.
        var choiceOnlyValues: Set<String> = []
        var unmatched: Set<String> = []
        for raw in rawValues {
            for observed in ReceiveBarcodeNormalizer.observedCaseKeys(in: raw) {
                guard let lookupKey = CDLCaseSearchService.receiveLookupKey(observed.key) else { continue }
                let stored = index.openByLookupKey[lookupKey] ?? []
                if stored.isEmpty, observed.isLabeled { unmatched.insert("CN" + observed.key) }
                for value in Set(stored) {
                    let storedKey = ReceiveBarcodeNormalizer.caseKey(value)
                    let bonus = storedKey == observed.key ? 1_000 : 800
                    bestPriorityByValue[value] = max(
                        bestPriorityByValue[value] ?? Int.min, observed.priority + bonus
                    )
                    recordCountByValue[value] = stored.filter { $0 == value }.count
                    if observed.isChoiceOnly || !index.isUniqueOpenExactMatch(storedKey: storedKey, observedKey: observed.key) {
                        choiceOnlyValues.insert(value)
                    }
                }
            }
        }

        let candidates = bestPriorityByValue
            .map {
                ReceiveBarcodeCandidate(
                    value: $0.key,
                    priority: $0.value,
                    matchingRecordCount: recordCountByValue[$0.key] ?? 1,
                    isUniqueOpenExactMatch: !choiceOnlyValues.contains($0.key)
                )
            }
            .sorted { lhs, rhs in
                if lhs.priority == rhs.priority { return lhs.value < rhs.value }
                return lhs.priority > rhs.priority
            }
        return ReceiveCameraScanReading(
            candidates: candidates,
            unmatchedCaseNumbers: candidates.isEmpty ? unmatched.sorted() : []
        )
    }

    /// An exact match of a labeled CN number (not a bare number or a suffix
    /// family guess) can be selected on less repeated evidence.
    static func isExactLabeledMatch(_ candidate: ReceiveBarcodeCandidate) -> Bool {
        candidate.isUniqueOpenExactMatch && candidate.priority >= 1_400
    }
}

/// Family choices come from open cases. Full-key counts include closed and
/// received rows so an exact number shared with any other row needs a choice.
struct ReceiveKnownCaseIndex {
    let openByLookupKey: [String: [String]]
    private let recordCountByFullKey: [String: Int]

    init(knownCaseNumbers: [String]) {
        self.init(records: knownCaseNumbers.map { ($0, true) })
    }

    init(rows: [CDLCaseLog]) {
        self.init(records: rows.compactMap { row in
            guard let number = row.docCaseId else { return nil }
            return (number, CDLCaseWorkflowService.isAwaitingCDLReturn(row))
        })
    }

    private init(records: [(number: String, isOpen: Bool)]) {
        var openByLookupKey: [String: [String]] = [:]
        var recordCountByFullKey: [String: Int] = [:]
        for (stored, isOpen) in records {
            let trimmed = stored.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let fullKey = ReceiveBarcodeNormalizer.caseKey(trimmed) else { continue }
            recordCountByFullKey[fullKey, default: 0] += 1
            if isOpen, let lookupKey = CDLCaseSearchService.receiveLookupKey(trimmed) {
                openByLookupKey[lookupKey, default: []].append(trimmed)
            }
        }
        self.openByLookupKey = openByLookupKey
        self.recordCountByFullKey = recordCountByFullKey
    }

    /// The caller supplies the open choice's key and the original full key.
    func isUniqueOpenExactMatch(storedKey: String?, observedKey: String) -> Bool {
        storedKey == observedKey && recordCountByFullKey[observedKey] == 1
    }

    static func automaticMatch(query: String, openMatches: [CDLCaseLog], rows: [CDLCaseLog]) -> CDLCaseLog? {
        let observations = ReceiveBarcodeNormalizer.observedCaseKeys(in: query)
        guard openMatches.count == 1, let row = openMatches.first,
              observations.count == 1, let observation = observations.first, !observation.isChoiceOnly,
              ReceiveKnownCaseIndex(rows: rows).isUniqueOpenExactMatch(
                storedKey: ReceiveBarcodeNormalizer.caseKey(row.docCaseId), observedKey: observation.key
              )
        else { return nil }
        return row
    }
}

struct ReceiveCameraScanReading: Equatable {
    var candidates: [ReceiveBarcodeCandidate]
    /// Labeled CN numbers in view that are not open (received, closed or
    /// unknown); empty whenever an open case is in view.
    var unmatchedCaseNumbers: [String]
}

struct ReceiveCaseObservation {
    let key: String
    let priority: Int
    let isLabeled: Bool
    let isChoiceOnly: Bool
}

enum ReceiveBarcodeNormalizer {
    static func normalizedScannedInput(_ raw: String, allowNumericFallback: Bool = false) -> String {
        candidate(from: raw, allowNumericFallback: allowNumericFallback)?.value ?? ""
    }

    static func candidate(from raw: String, allowNumericFallback: Bool = false) -> ReceiveBarcodeCandidate? {
        let observations = observedCaseKeys(in: raw)
        guard observations.count == 1, let observation = observations.first,
              observation.isLabeled, !observation.isChoiceOnly else { return nil }
        return ReceiveBarcodeCandidate(value: "CN" + observation.key, priority: observation.priority)
    }

    /// Hardware still requires a CN label. Keep the original text when a
    /// compact case number would discard evidence needed at the Receive gate.
    static func recognizedInput(_ raw: String) -> String? {
        let observations = observedCaseKeys(in: raw)
        guard let first = observations.first, first.isLabeled else { return nil }
        if observations.count == 1, !first.isChoiceOnly { return "CN" + first.key }
        return raw.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Full key for a stored case number, including any numeric suffix.
    static func caseKey(_ value: String?) -> String? {
        CDLCaseSearchService.receiveCaseNumber(value)
    }

    /// Shared by camera, hardware and typed Return. Extract contiguous digit
    /// groups for the base and suffix. Adjacent fragments stay outside the key
    /// and make it safe only to show the matching open cases for confirmation.
    static func observedCaseKeys(in raw: String) -> [ReceiveCaseObservation] {
        let upper = strippingAIMPrefix(from: raw.trimmingCharacters(in: .whitespacesAndNewlines)).uppercased()
        let text = upper.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression)
        let source = text as NSString
        let fullRange = NSRange(location: 0, length: source.length)
        let labeled = labeledCaseNumberRegex?.matches(in: text, range: fullRange) ?? []
        let isLabeled = !labeled.isEmpty
        // On a line with a CN token, other numbers can be dates or pieces of
        // that token. Explicit CN labels still produce separate choices.
        let matches = isLabeled ? labeled : bareCaseNumberRegex?.matches(in: text, range: fullRange) ?? []
        let tokenCount = matches.filter { $0.range(at: 1).location != NSNotFound }.count
        return matches.compactMap { match in
            let range = match.range(at: 1)
            guard range.location != NSNotFound,
                  let key = caseKey(source.substring(with: range)) else { return nil }
            let lead = source.substring(to: match.range.location)
            let tail = source.substring(from: NSMaxRange(match.range))
            if !isLabeled,
               lead.range(of: otherIdentifierLabelPattern, options: .regularExpression) != nil
                || lead.range(of: #"[0-9]\s*[.,:;/_\-]\s*$"#, options: .regularExpression) != nil {
                return nil
            }
            // A misread punctuation suffix such as CN870254.1 is not a base CN.
            let punctuationSuffix = tail.range(of: #"^\s*[.,:;/]\s*[0-9]"#, options: .regularExpression) != nil
            if !key.contains("-"), punctuationSuffix { return nil }
            let adjacentDigits = tail.range(of: #"^(?:\s+|\s*[#_]+\s*)\p{Nd}"#, options: .regularExpression) != nil
                || lead.range(of: #"\p{Nd}(?:\s+|\s*[#_]+\s*)$"#, options: .regularExpression) != nil
            // A bare number embedded in other text can still help locate a
            // case, but only a standalone bare number identifies it exactly.
            let embeddedBareNumber = !isLabeled && match.range != fullRange
            return ReceiveCaseObservation(
                key: key,
                priority: (isLabeled ? 400 : 330) + (key.contains("-") ? 15 : 0),
                isLabeled: isLabeled,
                isChoiceOnly: tokenCount > 1 || adjacentDigits || punctuationSuffix || embeddedBareNumber
            )
        }
    }

    private static let caseNumberEnding = #"(?:\s*-\s*[0-9]+)?(?![\p{L}\p{N}\p{M}]|[ \t]*-|\s*-\s*(?:[0-9]|[A-Z0-9]{1,3}(?![A-Z0-9])))"#
    private static let labeledCaseNumberRegex = try? NSRegularExpression(
        pattern: #"\bC[ \t]*N\s*[-#_]?\s*([0-9]{3,}\#(caseNumberEnding))"#
    )
    // Short bare keys are supported at the start of a query. Elsewhere retain
    // the camera's minimum of five digits and consume unmatched dashed groups
    // so a number after the dash cannot be read as a separate bare case.
    private static let bareCaseNumberRegex = try? NSRegularExpression(
        pattern: #"(?<![\p{L}\p{N}\p{M}\-./,:;_])((?:^#?\s*[0-9]{3,}|[0-9]{5,})\#(caseNumberEnding))|[0-9]+\s*-\s*[0-9]+"#
    )

    /// Labels of numbers on CDL paperwork that are not case numbers.
    private static let otherIdentifierLabelPattern =
        #"(?:\bC[ \t]*N|\bD\s*[O0]\s*C|\bD\s*[HC]|\bZIP|\bPH(?:ONE)?|\bTEL|\bFAX|\bSSN|\bDOB|\bDOD|\bDATE|\bACCT|\bACCOUNT|\bINV(?:OICE)?)\W*$"#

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
            || (!manualInputObserved && lastKeyAt == nil && ReceiveBarcodeNormalizer.recognizedInput(text) != nil) {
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
        guard let value = ReceiveBarcodeNormalizer.recognizedInput(text) else {
            return .unknownBarcode(diagnostics: diagnostics)
        }
        if value == lastProcessedValue, now - lastProcessedAt <= config.duplicateWindow {
            return .duplicate(value: value, diagnostics: diagnostics)
        }
        lastProcessedValue = value
        lastProcessedAt = now
        return .recognized(value: value, diagnostics: diagnostics)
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
        value.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
