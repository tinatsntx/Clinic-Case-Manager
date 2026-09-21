import XCTest
@testable import ClinicCaseManagerAgent

final class ImportWorkRevisionGateTests: XCTestCase {
    func testDelayedEarlierImportAndResetCannotApplyToLatestDraft() {
        var gate = ImportWorkRevisionGate()
        var appliedValues: [String] = []
        var activeCleanupCount = 0

        func complete(_ revision: UUID, value: String) {
            guard gate.isCurrent(revision) else { return }
            appliedValues.append(value)
        }

        func cleanup(_ revision: UUID) {
            guard gate.isCurrent(revision) else { return }
            activeCleanupCount += 1
        }

        let firstImport = gate.current
        let secondImport = gate.beginNewRevision()
        complete(secondImport, value: "second draft")
        cleanup(secondImport)
        complete(firstImport, value: "stale first draft")
        cleanup(firstImport)

        XCTAssertEqual(appliedValues, ["second draft"], "A delayed first OCR or AI completion must not replace the newest draft.")
        XCTAssertEqual(activeCleanupCount, 1, "A stale task must not clear the current task's activity state.")

        _ = gate.beginNewRevision()
        complete(secondImport, value: "stale second draft")
        cleanup(secondImport)

        XCTAssertEqual(appliedValues, ["second draft"], "Reset must prevent an old completion from repopulating the cleared draft.")
        XCTAssertEqual(activeCleanupCount, 1, "Reset must prevent old cleanup from changing the current activity state.")
    }
}
