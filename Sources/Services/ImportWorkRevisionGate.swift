import Foundation

/// Keeps asynchronous import work tied to the image selection that started it.
/// A completion may update the importer only while its revision remains current.
struct ImportWorkRevisionGate: Equatable {
    private(set) var current = UUID()

    mutating func beginNewRevision() -> UUID {
        current = UUID()
        return current
    }

    func isCurrent(_ revision: UUID) -> Bool {
        current == revision
    }
}
