import UIKit

/// Exported PDFs and OCR contact sheets have a light paper background even
/// when the app is in Dark Mode. Keep their ink independent of screen traits.
enum ClinicVAPrintColor {
    static let navy = UIColor(hex: 0x162E51)
    static let primaryBlue = UIColor(hex: 0x005EA2)
    static let text = UIColor(hex: 0x1B1B1B)
    static let secondaryText = UIColor(hex: 0x565C65)
    static let divider = UIColor(hex: 0xDFE1E2)
}
