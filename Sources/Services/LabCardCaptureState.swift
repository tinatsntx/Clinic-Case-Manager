import Foundation
import SwiftUI

/// Tracks whether a lab screen currently owns a photo picker, camera, or card
/// scan.
///
/// The lab queue aging reminder is an alert on the root lab screen. iOS only
/// allows one presentation per anchor, so an alert raised while the photo picker
/// is open tears the picker back down - the user sees it open and immediately
/// close. Screens that present a picker mark capture as active so the reminder
/// waits its turn instead.
@MainActor
final class LabCardCaptureState: ObservableObject {
    static let shared = LabCardCaptureState()

    @Published private(set) var activeCaptureCount: Int = 0

    var isCapturing: Bool {
        activeCaptureCount > 0
    }

    private init() {}

    func beginCapture() {
        activeCaptureCount += 1
    }

    func endCapture() {
        activeCaptureCount = max(0, activeCaptureCount - 1)
    }

    /// Clears any stale counts when a capture screen goes away mid-flight.
    func resetCaptures() {
        activeCaptureCount = 0
    }
}
