import Foundation

struct ReceiveCameraScanSnapshot: Equatable {
    var candidates: [ReceiveBarcodeCandidate] = []
    var autoCandidate: String?
}

/// Build once per open-case list, not on every geometry update from VisionKit.
struct ReceiveCameraCaseIndex {
    private let knownValues: Set<String>

    init(knownCaseNumbers: [String]) {
        knownValues = Set(knownCaseNumbers.compactMap(CDLDocumentIdentifierService.normalizedCaseNumber))
    }

    func snapshot(rawValues: [String]) -> ReceiveCameraScanSnapshot {
        let observed = Set(rawValues.flatMap { ReceiveBarcodeNormalizer.caseNumbers(in: $0) })
        var priorities: [String: Int] = [:]
        var hasUnresolvedCase = false
        for value in observed {
            let resolved: String?
            let exact = knownValues.contains(value)
            if exact {
                resolved = value
            } else if !value.contains("-") {
                let family = knownValues.filter { $0.hasPrefix(value + "-") }
                resolved = family.count == 1 ? family.first : nil
            } else {
                resolved = nil
            }
            guard let resolved else {
                hasUnresolvedCase = true
                continue
            }
            priorities[resolved] = max(priorities[resolved] ?? 0, (exact ? 1_400 : 1_200) + (value.contains("-") ? 15 : 0))
        }
        let candidates = priorities.map { ReceiveBarcodeCandidate(value: $0.key, priority: $0.value) }
            .sorted { $0.priority == $1.priority ? $0.value < $1.value : $0.priority > $1.priority }
        return ReceiveCameraScanSnapshot(
            candidates: candidates,
            autoCandidate: hasUnresolvedCase ? nil : ReceiveCameraScanSelector.preferredAutoCandidate(from: candidates)
        )
    }
}

/// A stable current recognition can settle without waiting for camera movement.
/// Delegate callbacks report geometry changes too; they are not independent OCR
/// confidence samples. A changed/removed/ambiguous result restarts the dwell.
struct ReceiveCameraScanState {
    static let settleInterval: TimeInterval = 0.35
    private(set) var isActive = true
    private(set) var isClosed = false
    private(set) var didSelect = false
    private(set) var revision: UInt64 = 0
    private(set) var snapshot = ReceiveCameraScanSnapshot()
    private var pendingSince: TimeInterval?

    var selectionDeadline: TimeInterval? {
        guard isActive, !didSelect else { return nil }
        return pendingSince.map { $0 + Self.settleInterval }
    }

    mutating func observe(_ next: ReceiveCameraScanSnapshot, now: TimeInterval) {
        guard isActive, !didSelect else { return }
        if next != snapshot { revision &+= 1 }
        if next.autoCandidate != snapshot.autoCandidate {
            pendingSince = next.autoCandidate == nil ? nil : now
        }
        snapshot = next
    }

    mutating func selectIfStable(now: TimeInterval) -> String? {
        guard let deadline = selectionDeadline, now >= deadline,
              let value = snapshot.autoCandidate else { return nil }
        return select(value)
    }

    mutating func select(_ value: String, revision expectedRevision: UInt64? = nil) -> String? {
        if let expectedRevision, expectedRevision != revision { return nil }
        guard isActive, !didSelect, snapshot.candidates.contains(where: { $0.value == value }) else { return nil }
        didSelect = true
        pendingSince = nil
        return value
    }

    mutating func suspend() {
        isActive = false
        revision &+= 1
        pendingSince = nil
        snapshot = ReceiveCameraScanSnapshot()
    }

    mutating func resume() {
        guard !isClosed, !didSelect else { return }
        isActive = true
    }

    mutating func invalidate() {
        suspend()
        isClosed = true
    }
}

enum ReceiveCameraScanRegion {
    static func contains(corners: [CGPoint], in region: CGRect) -> Bool {
        corners.count == 4 && !region.isEmpty && corners.allSatisfy { region.contains($0) }
    }

    /// View coordinates, shared by the visible guide and VisionKit ROI.
    static func rect(in bounds: CGRect) -> CGRect {
        guard bounds.width > 0, bounds.height > 0 else { return .zero }
        let width = max(0, bounds.width - 44)
        let height = min(bounds.height, min(180, max(120, bounds.height * 0.26)))
        return CGRect(x: bounds.midX - width / 2, y: bounds.midY - height / 2, width: width, height: height)
    }
}
