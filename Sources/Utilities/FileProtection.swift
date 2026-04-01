import Foundation
import os

enum FileProtection {
    private static let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "FileProtection")

    static func apply() {
        // Apply file protection to the Documents directory as a basic example.
        // Note: SwiftData's storage location is managed by the system; production apps
        // should use a dedicated encrypted store if required by policy.
        let fm = FileManager.default
        guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        do {
            try fm.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: docs.path)
        } catch {
            logger.error("File protection set failed: \(error, privacy: .public)")
        }
    }
}
