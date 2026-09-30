import SwiftUI

struct LabCaseCardScanDetailsView: View {
    let diagnostics: LabCaseCardScanDiagnostics
    @State private var isExpanded = false

    var body: some View {
        DisclosureGroup("Scan details", isExpanded: $isExpanded) {
            VStack(alignment: .leading, spacing: 10) {
                if let data = diagnostics.cardThumbnailPNG, let image = UIImage(data: data) {
                    Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 220)
                        .accessibilityLabel("Rectified card seen by the scanner")
                }
                Text("Card found: \(diagnostics.rectangleDetected ? "yes" : "no")\(diagnostics.rectangleConfidence.map { String(format: " (%.2f)", $0) } ?? "")")
                ForEach(Array(diagnostics.fieldLines.enumerated()), id: \.offset) { _, line in
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(fieldLabel(line.field)): \(line.text)")
                        Text(String(format: "Confidence %.2f · %@%@", line.confidence, line.pass, line.source == .unlabeledRegion ? " · unlabeled name region" : ""))
                            .foregroundStyle(.secondary)
                    }
                }
                ForEach(diagnostics.patientReasonCodes, id: \.self) { code in
                    Text(LabCaseCardScanDiagnostics.reasonMessages[code] ?? code)
                }
                if !diagnostics.conflictingPatientReadings.isEmpty {
                    Text("Patient readings: \(diagnostics.conflictingPatientReadings.joined(separator: " / "))")
                }
                ForEach(Array(diagnostics.warnings.enumerated()), id: \.offset) { _, warning in Text(warning) }
                Text("AI assist: \(diagnostics.aiAssist)")
                if let pan = diagnostics.panColor {
                    Text("Pan: \(pan.family.rawValue) (\(Int((pan.confidence * 100).rounded()))%)\(pan.isConfident ? "" : " — confirm manually")")
                    ForEach(Array(pan.stripVotes.enumerated()), id: \.offset) { index, vote in
                        HStack {
                            RoundedRectangle(cornerRadius: 3).fill(Color(red: vote.averageRGB.red, green: vote.averageRGB.green, blue: vote.averageRGB.blue)).frame(width: 26, height: 20)
                            Text("Strip \(index + 1): \(vote.family?.rawValue ?? "unclear") (\(Int((vote.confidence * 100).rounded()))%)")
                        }
                    }
                } else { Text("Pan: no observation") }
            }
            .font(.caption)
            .padding(.vertical, 6)
        }
        .accessibilityIdentifier("lab.scanDetails")
    }

    private func fieldLabel(_ field: LabCardField) -> String {
        switch field {
        case .patientName: return "Patient name"
        case .patientIdentifier: return "Patient identifier"
        case .dentist: return "Dentist"
        case .category: return "Category (ignored for patient)"
        case .fullCard: return "Full card"
        }
    }
}
