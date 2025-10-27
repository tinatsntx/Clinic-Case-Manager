import Foundation

enum FileProtection {
    static func apply() {
        // Apply file protection to the Documents directory as a basic example.
        // Note: SwiftData's storage location is managed by the system; production apps
        // should use a dedicated encrypted store if required by policy.
        let fm = FileManager.default
        guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        do {
            try fm.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: docs.path)
        } catch {
            print("File protection set failed: \(error)")
        }
    }
}
