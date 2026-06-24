import SwiftUI
import UIKit

enum ClinicVAColor {
    static let navy = Color(hex: 0x162E51)
    static let primaryBlue = Color(hex: 0x005EA2)
    static let digitalBlue = Color(hex: 0x0076D6)
    static let healthAccent = Color(hex: 0x3F57A6)

    static let background = Color(hex: 0xF0F0F0)
    static let card = Color.white
    static let text = Color(hex: 0x1B1B1B)
    static let secondaryText = Color(hex: 0x565C65)
    static let divider = Color(hex: 0xDFE1E2)
    static let selectedField = Color(hex: 0xECF1F7)
    static let focus = Color(hex: 0xFACE00)

    static let statusReceived = primaryBlue
    static let statusInHouseLab = navy
    static let statusOutsourced = Color(hex: 0x00BDE3)
    static let statusCompleted = Color(hex: 0x00A91C)
    static let statusDueSoon = Color(hex: 0xE5A000)
    static let statusLate = Color(hex: 0xD54309)

    static let uiNavy = UIColor(hex: 0x162E51)
    static let uiPrimaryBlue = UIColor(hex: 0x005EA2)
    static let uiBackground = UIColor(hex: 0xF0F0F0)
    static let uiCard = UIColor.white
    static let uiText = UIColor(hex: 0x1B1B1B)
    static let uiSecondaryText = UIColor(hex: 0x565C65)
    static let uiDivider = UIColor(hex: 0xDFE1E2)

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
