@main
enum BackupStagingCheck {
    static func main() throws {
        try BackupRestoreImageScenarios.missingImageKeepsOriginals()
        try BackupRestoreImageScenarios.failedWriteRemovesPartialFile()
        try BackupRestoreImageScenarios.failedSaveKeepsOriginals()
        try BackupRestoreImageScenarios.successfulSaveMapsSharedReferencesOnce()
        try BackupRestoreImageScenarios.rejectsUnsafeFilenamesBeforeIO()
        try BackupRestoreImageScenarios.rejectsDestinationCollision()
        print("Passed 6 backup image staging scenarios")
    }
}
