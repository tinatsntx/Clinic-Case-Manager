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

    /// Auto-select among known open cases. Every candidate is already a
    /// distinct open case, so two in view are always left to the chips: a
    /// higher score is not proof of which card is being received.
    static func preferredKnownAutoCandidate(from ranked: [ReceiveBarcodeCandidate]) -> String? {
        guard ranked.count == 1 else { return nil }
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
    /// Open cases are keyed the way typing matches them (CN prefix, spaces and
    /// dashes ignored), so a case saved without "CN" or in an older format is
    /// still found. The returned value is the stored case number.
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
        var unmatched: Set<String> = []
        for raw in rawValues {
            for observed in ReceiveBarcodeNormalizer.observedCaseKeys(in: raw) {
                let resolved: (value: String, bonus: Int)?
                if index.containsCase(key: observed.key) {
                    // An exact received/closed case (or duplicate key) must
                    // never redirect the camera to another open family member.
                    resolved = index.storedByKey[observed.key].map { ($0, 1_000) }
                    if resolved == nil, observed.allowsFamilyMatch {
                        unmatched.insert("CN" + observed.key)
                    }
                } else if observed.allowsFamilyMatch, !observed.key.contains("-") {
                    resolved = index.uniqueStoredSuffix(forBaseKey: observed.key).map { ($0, 800) }
                    if !index.containsKnownSuffix(forBaseKey: observed.key) {
                        unmatched.insert("CN" + observed.key)
                    }
                } else {
                    resolved = observed.allowsFamilyMatch
                        ? index.uniqueStoredBase(forSuffixKey: observed.key).map { ($0, 800) }
                        : nil
                    if observed.allowsFamilyMatch { unmatched.insert("CN" + observed.key) }
                }

                guard let resolved else { continue }
                bestPriorityByValue[resolved.value] = max(
                    bestPriorityByValue[resolved.value] ?? Int.min,
                    observed.priority + resolved.bonus
                )
            }
        }

        let candidates = bestPriorityByValue
            .map { ReceiveBarcodeCandidate(value: $0.key, priority: $0.value) }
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
        candidate.priority >= 1_400
    }
}

/// Open cases keyed once per scanner session. Rebuilding this on every camera
/// update ran several regexes per open case many times a second.
struct ReceiveKnownCaseIndex {
    let storedByKey: [String: String]
    private let knownCountByKey: [String: Int]
    private let allCountByKey: [String: Int]

    /// `allCaseNumbers` includes closed/received rows for exact precedence and
    /// reverse-fallback ambiguity checks; only known open rows can be selected.
    init(knownCaseNumbers: [String], allCaseNumbers: [String]? = nil) {
        func counts(_ numbers: [String]) -> [String: Int] {
            var result: [String: Int] = [:]
            for number in numbers {
                guard let key = ReceiveBarcodeNormalizer.caseKey(number) else { continue }
                result[key, default: 0] += 1
            }
            return result
        }
        knownCountByKey = counts(knownCaseNumbers)
        allCountByKey = counts(allCaseNumbers ?? knownCaseNumbers)
        var storedByKey: [String: String] = [:]
        for stored in knownCaseNumbers {
            let trimmed = stored.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let key = ReceiveBarcodeNormalizer.caseKey(trimmed),
                  knownCountByKey[key] == 1, allCountByKey[key] == 1 else { continue }
            storedByKey[key] = trimmed
        }
        self.storedByKey = storedByKey
    }

    func containsCase(key: String) -> Bool { allCountByKey[key] != nil }

    func containsKnownSuffix(forBaseKey base: String) -> Bool {
        knownCountByKey.keys.contains { $0.hasPrefix(base + "-") }
    }

    func uniqueStoredSuffix(forBaseKey base: String) -> String? {
        let family = knownCountByKey.filter { $0.key.hasPrefix(base + "-") }
        guard family.values.reduce(0, +) == 1, let key = family.keys.first else { return nil }
        return storedByKey[key]
    }

    func containsBaseFamily(forSuffixKey key: String) -> Bool {
        guard let base = suffixBase(key) else { return false }
        return allCountByKey.keys.contains { $0 == base || $0.hasPrefix(base + "-") }
    }

    /// A complete labeled suffix may use a stored base only when that base is
    /// the sole row in the entire family. Never substitute a different suffix.
    func uniqueStoredBase(forSuffixKey key: String) -> String? {
        guard !containsCase(key: key), let base = suffixBase(key),
              allCountByKey.filter({ $0.key == base || $0.key.hasPrefix(base + "-") })
                .values.reduce(0, +) == 1 else { return nil }
        return storedByKey[base]
    }

    private func suffixBase(_ key: String) -> String? {
        guard key.contains("-"), CDLCaseSearchService.isReceiveCaseNumberBody(key) else { return nil }
        return key.split(separator: "-").first.map(String.init)
    }
}

struct ReceiveCameraScanReading: Equatable {
    var candidates: [ReceiveBarcodeCandidate]
    /// Labeled CN numbers in view that are not open (received, closed or
    /// unknown); empty whenever an open case is in view.
    var unmatchedCaseNumbers: [String]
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

    /// Case-number match key with the CN prefix, spaces and dash spacing
    /// removed: "CN 870254 - 1" and "870254-1" both key as "870254-1".
    /// Ignore saved underscores just as canonical Receive lookup does.
    static func caseKey(_ value: String) -> String? {
        var key = compactCaseCode(value.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression))
            .replacingOccurrences(of: "_", with: "")
        if key.hasPrefix("CN") { key.removeFirst(2) }
        while key.hasPrefix("-") { key.removeFirst() }
        guard key.contains(where: { $0.isASCII && $0.isNumber }) else { return nil }
        return key
    }

    /// Case-number keys visible in one camera item: every CN, plus bare
    /// 5+ digit numbers (optionally with a numeric suffix) and the whole
    /// payload. Callers must match these against known open cases only.
    /// Only a labeled CN may use a unique suffix/base fallback; a bare number must
    /// match an open case exactly and must not follow a DOC/DH/DC, ZIP,
    /// phone, SSN or date label.
    static func observedCaseKeys(in raw: String) -> [(key: String, priority: Int, allowsFamilyMatch: Bool)] {
        let upper = strippingAIMPrefix(from: raw.trimmingCharacters(in: .whitespacesAndNewlines)).uppercased()
        guard !upper.isEmpty else { return [] }
        var keys: [(key: String, priority: Int, allowsFamilyMatch: Bool)] = []
        for number in CDLDocumentIdentifierService.caseNumbers(in: upper) {
            guard let key = caseKey(number) else { continue }
            // Punctuation followed by digits is a misread continuation, not
            // a complete base or suffix ("CN870254.1", "CN870254-1.2").
            let numberPattern = key.split(separator: "-").map(String.init)
                .joined(separator: #"\s*[\-‐‑‒–—−]\s*"#)
            if upper.range(of: #"C\s*N\s*"# + numberPattern + #"\s*[.,:;/_]\s*[0-9]"#, options: .regularExpression) != nil {
                continue
            }
            keys.append((key: key, priority: 400 + (key.contains("-") ? 15 : 0), allowsFamilyMatch: true))
        }
        let dashed = upper.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression)
        if let regex = bareCaseNumberRegex {
            let source = dashed as NSString
            for match in regex.matches(in: dashed, range: NSRange(location: 0, length: source.length)) {
                let range = match.range(at: 1)
                let leadStart = max(0, range.location - 32)
                let lead = source.substring(with: NSRange(location: leadStart, length: range.location - leadStart))
                    .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                // Skip other labeled numbers, and digits that continue another
                // number after punctuation ("CN870254 / 935702").
                guard lead.range(of: otherIdentifierLabelPattern, options: .regularExpression) == nil,
                      lead.range(of: #"[0-9] ?[.,:;/_\-] ?$"#, options: .regularExpression) == nil,
                      let key = caseKey(source.substring(with: range)) else { continue }
                keys.append((key: key, priority: 330 + (key.contains("-") ? 15 : 0), allowsFamilyMatch: false))
            }
        }
        // The whole payload counts only when it is itself a case number, so
        // punctuation OCR misread ("CN870254.1") cannot fold into another case.
        if upper.range(of: #"^(?:CN)?[ \t\-]*[0-9]{4,}(?:\s*[\-‐‑‒–—−]\s*[0-9]{1,8})?$"#, options: .regularExpression) != nil,
           let whole = caseKey(upper) {
            keys.append((key: whole, priority: 330, allowsFamilyMatch: false))
        }
        return keys
    }

    // Compiled once; this runs on every camera update.
    private static let bareCaseNumberRegex = try? NSRegularExpression(
        pattern: #"(?<![A-Z0-9\-./,:;_])([0-9]{5,}(?:\s*-\s*[0-9]{1,8})?)(?![A-Z0-9]|\s*-|\s*[.,:;/_]\s*[0-9])"#
    )

    /// Labels of numbers on CDL paperwork that are not case numbers.
    private static let otherIdentifierLabelPattern =
        #"(?:\bD\s*[O0]\s*C|\bD\s*[HC]|\bZIP|\bPH(?:ONE)?|\bTEL|\bFAX|\bSSN|\bDOB|\bDOD|\bDATE|\bACCT|\bACCOUNT|\bINV(?:OICE)?)\W*$"#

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
