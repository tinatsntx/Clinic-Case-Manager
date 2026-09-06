import XCTest

final class BackupRestoreImageStagerTests: XCTestCase {
    func testMissingImageKeepsOriginals() throws { try BackupRestoreImageScenarios.missingImageKeepsOriginals() }
    func testFailedWriteRemovesPartialFile() throws { try BackupRestoreImageScenarios.failedWriteRemovesPartialFile() }
    func testFailedSaveKeepsOriginals() throws { try BackupRestoreImageScenarios.failedSaveKeepsOriginals() }
    func testSuccessfulSaveMapsSharedReferencesOnce() throws { try BackupRestoreImageScenarios.successfulSaveMapsSharedReferencesOnce() }
    func testRejectsUnsafeFilenamesBeforeIO() throws { try BackupRestoreImageScenarios.rejectsUnsafeFilenamesBeforeIO() }
    func testRejectsDestinationCollision() throws { try BackupRestoreImageScenarios.rejectsDestinationCollision() }
}
