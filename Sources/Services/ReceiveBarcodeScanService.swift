import Foundation

struct ReceiveCaseChoice: Equatable, Identifiable {
    let id: UUID
    let value: String
}

struct ReceiveBarcodeCandidate: Equatable {
    let choice: ReceiveCaseChoice
    let priority: Int
    let automaticInput: String?

    var value: String { choice.value }
}

enum ReceiveCameraScanSelector {
    /// The sheet rechecks the original reading against the current rows.
    static func preferredKnownAutoCandidate(from ranked: [ReceiveBarcodeCandidate]) -> String? {
        guard ranked.count == 1 else { return nil }
        return ranked[0].automaticInput
    }

    static func rankedKnownCandidates(
        from rawValues: [String],
        knownCaseNumbers: [String]
    ) -> [ReceiveBarcodeCandidate] {
        reading(from: rawValues, index: ReceiveKnownCaseIndex(knownCaseNumbers: knownCaseNumbers)).candidates
    }

    /// Retain every matching open record for an explicit choice. Conflicting
    /// readings in the same family also require a choice.
    static func reading(from rawValues: [String], index: ReceiveKnownCaseIndex) -> ReceiveCameraScanReading {
        var candidatesByID: [UUID: ReceiveBarcodeCandidate] = [:]
        var unmatched: Set<String> = []
        for raw in rawValues {
            let strictKey = ReceiveBarcodeNormalizer.strictCaseKey(raw)
            for observed in ReceiveBarcodeNormalizer.observedCaseKeys(in: raw) {
                guard let lookupKey = CDLCaseSearchService.receiveLookupKey(observed.key) else { continue }
                let records = index.openByLookupKey[lookupKey] ?? []
                if records.isEmpty, observed.isLabeled { unmatched.insert("CN" + observed.key) }
                for record in records {
                    let id = record.choice.id
                    let priority = observed.priority + (record.fullKey == observed.key ? 1_000 : 800)
                    let isExact = index.isUniqueOpenExactMatch(storedKey: record.strictKey, observedKey: strictKey)
                    let previous = candidatesByID[id]
                    let automaticInput: String?
                    if !isExact || (previous.map { $0.automaticInput == nil } ?? false) {
                        automaticInput = nil
                    } else if let previous, previous.priority >= priority {
                        automaticInput = previous.automaticInput
                    } else {
                        automaticInput = raw
                    }
                    candidatesByID[id] = ReceiveBarcodeCandidate(
                        choice: record.choice,
                        priority: max(previous?.priority ?? Int.min, priority),
                        automaticInput: automaticInput
                    )
                }
            }
        }

        let candidates = candidatesByID.values.sorted { lhs, rhs in
            if lhs.priority != rhs.priority { return lhs.priority > rhs.priority }
            if lhs.value != rhs.value { return lhs.value < rhs.value }
            return lhs.choice.id.uuidString < rhs.choice.id.uuidString
        }
        return ReceiveCameraScanReading(
            candidates: candidates,
            unmatchedCaseNumbers: candidates.isEmpty ? unmatched.sorted() : []
        )
    }

    /// Labeled exact readings can be selected on less repeated evidence.
    static func isExactLabeledMatch(_ candidate: ReceiveBarcodeCandidate) -> Bool {
        candidate.automaticInput != nil && candidate.priority >= 1_400
    }
}

/// Family choices come from open cases. Full-key counts include closed and
/// received rows so an exact number shared with any other row needs a choice.
struct ReceiveKnownCaseIndex {
    struct Record {
        let choice: ReceiveCaseChoice
        let fullKey: String
        let strictKey: String?
    }

    let openByLookupKey: [String: [Record]]
    private let recordCountByFullKey: [String: Int]

    init(knownCaseNumbers: [String]) {
        self.init(records: knownCaseNumbers.map { (ReceiveCaseChoice(id: UUID(), value: $0), true) })
    }

    init(rows: [CDLCaseLog]) {
        self.init(records: rows.compactMap { row in
            guard let number = row.docCaseId else { return nil }
            return (ReceiveCaseChoice(id: row.id, value: number), CDLCaseWorkflowService.isAwaitingCDLReturn(row))
        })
    }

    private init(records: [(choice: ReceiveCaseChoice, isOpen: Bool)]) {
        var openByLookupKey: [String: [Record]] = [:]
        var recordCountByFullKey: [String: Int] = [:]
        for (choice, isOpen) in records {
            let strictKey = ReceiveBarcodeNormalizer.strictCaseKey(choice.value)
            guard let fullKey = strictKey ?? CDLCaseSearchService.receiveCaseNumber(choice.value) else { continue }
            recordCountByFullKey[fullKey, default: 0] += 1
            if isOpen, let lookupKey = CDLCaseSearchService.receiveLookupKey(fullKey) {
                openByLookupKey[lookupKey, default: []].append(Record(choice: choice, fullKey: fullKey, strictKey: strictKey))
            }
        }
        self.openByLookupKey = openByLookupKey
        self.recordCountByFullKey = recordCountByFullKey
    }

    func isUniqueOpenExactMatch(storedKey: String?, observedKey: String?) -> Bool {
        guard let observedKey else { return false }
        return storedKey == observedKey && recordCountByFullKey[observedKey] == 1
    }

    static func automaticMatch(query: String, openMatches: [CDLCaseLog], rows: [CDLCaseLog]) -> CDLCaseLog? {
        guard let observedKey = ReceiveBarcodeNormalizer.strictCaseKey(query),
              openMatches.count == 1, let row = openMatches.first,
              CDLCaseWorkflowService.isAwaitingCDLReturn(row),
              let storedKey = ReceiveBarcodeNormalizer.strictCaseKey(row.docCaseId),
              ReceiveKnownCaseIndex(rows: rows).isUniqueOpenExactMatch(storedKey: storedKey, observedKey: observedKey)
        else { return nil }
        return row
    }

    static func duplicateNumberKey(_ value: String?) -> String? {
        if let key = ReceiveBarcodeNormalizer.strictCaseKey(value) ?? CDLCaseSearchService.receiveCaseNumber(value) {
            return key
        }
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? nil : trimmed.uppercased()
    }

    static func openRowsSharingNumber(with row: CDLCaseLog, among openRows: [CDLCaseLog]) -> [CDLCaseLog] {
        guard let key = duplicateNumberKey(row.docCaseId) else { return [] }
        return openRows.filter { duplicateNumberKey($0.docCaseId) == key }
    }

    static func openRowsSharingNumber(matching query: String, among openRows: [CDLCaseLog]) -> [CDLCaseLog] {
        guard let key = ReceiveBarcodeNormalizer.strictCaseKey(query) else { return [] }
        return openRows.filter { duplicateNumberKey($0.docCaseId) == key }
    }

    static func needsExplicitConfirmation(for row: CDLCaseLog, among openRows: [CDLCaseLog]) -> Bool {
        openRowsSharingNumber(with: row, among: openRows).contains { $0.id != row.id }
    }

    static func explicitMatch(rowID: UUID, rows: [CDLCaseLog]) -> CDLCaseLog? {
        rows.first { $0.id == rowID && CDLCaseWorkflowService.isAwaitingCDLReturn($0) }
    }
}

enum ReceiveSubmitDecision {
    struct Selection {
        enum Source: Equatable {
            case explicitRow
            case cameraChip
            case uniqueLookup
            case sharedNumberLookup
            case confirmLookup
        }

        let rowID: UUID
        let source: Source
    }

    enum Action: Equatable {
        case idle
        case submitLookup
        case unavailable
        case chooseRow
        case addPhoto
        case chooseComponent
        case addNote
        case receive(UUID)
    }

    static func action(
        selection: Selection?, lookupInput: String, openRows: [CDLCaseLog],
        hasPhoto: Bool, photoRequired: Bool, hasOutstandingComponents: Bool,
        disposition: CDLReceiveDisposition, note: String
    ) -> Action {
        guard let selection else {
            return lookupInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .idle : .submitLookup
        }
        guard let row = ReceiveKnownCaseIndex.explicitMatch(rowID: selection.rowID, rows: openRows) else {
            return .unavailable
        }
        if selection.source == .sharedNumberLookup || selection.source == .confirmLookup ||
            ReceiveKnownCaseIndex.needsExplicitConfirmation(for: row, among: openRows) {
            return .chooseRow
        }
        if photoRequired && !hasPhoto { return .addPhoto }
        if hasOutstandingComponents { return .chooseComponent }
        if disposition.requiresNote && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return .addNote
        }
        return .receive(selection.rowID)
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
}

enum ReceiveBarcodeNormalizer {
    // Match the document parser’s base length while limiting automatic suffixes.
    private static let strictCaseRegex = try? NSRegularExpression(
        pattern: #"\A(?:[Cc][Nn]-?)?([0-9]{4,}(?:-[0-9]{1,3})?)\z"#
    )

    /// The entire observation, or stored identifier, must be a single token.
    static func strictCaseKey(_ value: String?) -> String? {
        guard let value else { return nil }
        let token = strippingAIMPrefix(from: value.trimmingCharacters(in: .whitespacesAndNewlines))
        let source = token as NSString
        let range = NSRange(location: 0, length: source.length)
        guard let match = strictCaseRegex?.firstMatch(in: token, range: range) else { return nil }
        return source.substring(with: match.range(at: 1))
    }

    /// Preserve the reading for the Receive gate, including internal separators.
    static func recognizedInput(_ raw: String) -> String? {
        guard !observedCaseKeys(in: raw).isEmpty else { return nil }
        return raw.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Extract complete digit groups for family lookup and explicit choices.
    static func observedCaseKeys(in raw: String) -> [ReceiveCaseObservation] {
        let upper = strippingAIMPrefix(from: raw.trimmingCharacters(in: .whitespacesAndNewlines)).uppercased()
        let text = upper.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression)
        let source = text as NSString
        let fullRange = NSRange(location: 0, length: source.length)
        let labeled = labeledCaseNumberRegex?.matches(in: text, range: fullRange) ?? []
        let isLabeled = !labeled.isEmpty
        // Prefer CN labels for family lookup when a line mixes case numbers
        // with dates or other identifiers.
        let matches = isLabeled ? labeled : bareCaseNumberRegex?.matches(in: text, range: fullRange) ?? []
        return matches.compactMap { match in
            let range = match.range(at: 1)
            guard range.location != NSNotFound,
                  let key = CDLCaseSearchService.receiveCaseNumber(source.substring(with: range)) else { return nil }
            let lead = source.substring(to: match.range.location)
            if !isLabeled,
               lead.range(of: otherIdentifierLabelPattern, options: .regularExpression) != nil
                || lead.range(of: #"[0-9]\s*[.,:;/_\-]\s*$"#, options: .regularExpression) != nil {
                return nil
            }
            let tail = source.substring(from: NSMaxRange(match.range))
            // Keep punctuation suffixes such as CN870254.1 out of base lookup.
            if !key.contains("-"),
               tail.range(of: #"^\s*[.,:;/]\s*[0-9]"#, options: .regularExpression) != nil { return nil }
            return ReceiveCaseObservation(
                key: key,
                priority: (isLabeled ? 400 : 330) + (key.contains("-") ? 15 : 0),
                isLabeled: isLabeled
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

    private static func strippingAIMPrefix(from value: String) -> String {
        value.replacingOccurrences(of: #"\A\][A-Za-z][0-9]"#, with: "", options: .regularExpression)
    }
}

/// Defaults match keyboard-wedge scanners: fast key gaps, sub-100ms idle flush,
/// and a short duplicate window for accidental repeated suffix events.
struct ReceiveScanCaptureConfig: Equatable {
    var rapidInterKeyThreshold: TimeInterval = 0.05
    var idleFinalizeThreshold: TimeInterval = 0.09
    var minimumLength: Int = 5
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
    private var lastProcessedKey: String = ""
    private var lastProcessedAt: TimeInterval = .leastNormalMagnitude

    mutating func reset() {
        manualInputObserved = false
        lastKeyAt = nil
        interKeySamples = []
        burstCharacterCount = 0
        burstHasMultiCharacterAppend = false
        lastObservedText = ""
    }

    mutating func handleTextChange(previous: String, current: String, now: TimeInterval) -> ReceiveScanCaptureEvent {
        let previousSanitized = sanitizeRawText(previous)
        let currentSanitized = sanitizeRawText(current)
        let hasSuffix = Self.containsTerminator(current)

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
        // A submit without observed keystrokes also covers scanner suffix callbacks.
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
        let key = ReceiveBarcodeNormalizer.strictCaseKey(value) ?? value
        if key == lastProcessedKey, now - lastProcessedAt <= config.duplicateWindow {
            return .duplicate(value: value, diagnostics: diagnostics)
        }
        lastProcessedKey = key
        lastProcessedAt = now
        return .recognized(value: value, diagnostics: diagnostics)
    }

    private func averageInterKeyMs() -> Int? {
        guard !interKeySamples.isEmpty else { return nil }
        let average = interKeySamples.reduce(0, +) / Double(interKeySamples.count)
        return Int((average * 1000).rounded())
    }

    static func containsTerminator(_ value: String) -> Bool {
        value.unicodeScalars.contains { $0.value == 10 || $0.value == 13 || $0.value == 9 }
    }

    private func sanitizeRawText(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
