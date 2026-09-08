import SwiftUI
import UIKit

enum ClinicVAColor {
    static let navy = Color(hex: 0x162E51)
    static let primaryBlue = Color(uiColor: uiPrimaryBlue)
    static let digitalBlue = Color(uiColor: UIColor(light: 0x0076D6, dark: 0x80C7FF))
    static let healthAccent = Color(uiColor: UIColor(light: 0x3F57A6, dark: 0xADBFFF))

    static let background = Color(uiColor: uiBackground)
    static let card = Color(uiColor: uiCard)
    static let text = Color(uiColor: uiText)
    static let secondaryText = Color(uiColor: uiSecondaryText)
    static let divider = Color(uiColor: uiDivider)
    static let selectedField = Color(uiColor: UIColor(light: 0xEAF2FA, dark: 0x1E334A))
    static let focus = Color(hex: 0xFACE00)

    static let statusReceived = primaryBlue
    static let statusInHouseLab = healthAccent
    static let statusOutsourced = Color(uiColor: UIColor(light: 0x007F95, dark: 0x6DD6E7))
    static let statusCompleted = Color(uiColor: UIColor(light: 0x167D46, dark: 0x7BDCA2))
    static let statusDueSoon = Color(uiColor: UIColor(light: 0x916400, dark: 0xF2C66D))
    static let statusLate = Color(uiColor: UIColor(light: 0xB93815, dark: 0xFFAB90))

    static let uiNavy = UIColor(hex: 0x162E51)
    static let uiPrimaryBlue = UIColor(light: 0x005EA2, dark: 0x80C7FF)
    static let uiBackground = UIColor(light: 0xF3F5F9, dark: 0x10151D)
    static let uiCard = UIColor(light: 0xFFFFFF, dark: 0x1B2430)
    static let uiText = UIColor.label
    static let uiSecondaryText = UIColor.secondaryLabel
    static let uiDivider = UIColor.separator

    static func caseStatus(_ status: String) -> Color {
        switch status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "completed", "returned":
            return statusCompleted
        case "at-cdl", "sent-to-cdl", "sent out", "sent-out":
            return statusOutsourced
        case "partial-return", "partial return", "partialreturn":
            return statusDueSoon
        case "in-house", "in-house lab", "bench":
            return statusInHouseLab
        case "intake", "received", "new":
            return statusReceived
        case "rework", "late", "overdue", "problem", "issue":
            return statusLate
        default:
            return secondaryText
        }
    }

    static func labStatus(_ status: LabWorkStatus) -> Color {
        switch status {
        case .received:
            return statusReceived
        case .inProgress:
            return healthAccent
        case .completed:
            return statusCompleted
        case .sentOut:
            return statusOutsourced
        case .onHold:
            return statusDueSoon
        case .cancelled:
            return secondaryText
        }
    }

    static func taskStatus(_ status: TaskStatus) -> Color {
        switch status {
        case .pending:
            return secondaryText
        case .inProgress:
            return primaryBlue
        case .completed:
            return statusCompleted
        case .canceled:
            return secondaryText
        }
    }

    static func risk(_ level: RiskLevel) -> Color {
        switch level {
        case .low:
            return statusCompleted
        case .medium:
            return statusDueSoon
        case .high:
            return statusLate
        }
    }
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0,
            opacity: opacity
        )
    }
}

extension UIColor {
    convenience init(light: UInt32, dark: UInt32) {
        self.init { traits in
            UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light)
        }
    }

    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255.0,
            green: CGFloat((hex >> 8) & 0xFF) / 255.0,
            blue: CGFloat(hex & 0xFF) / 255.0,
            alpha: alpha
        )
    }
}

extension View {
    func clinicScreenSurface() -> some View {
        scrollContentBackground(.hidden)
            .background(ClinicVAColor.background)
    }
}
