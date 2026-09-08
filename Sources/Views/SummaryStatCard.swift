import SwiftUI

struct SummaryStatCard: View {
    let title: String
    let value: Int
    let tint: Color
    var isSelected: Bool = false
    var borderWidth: CGFloat = 1

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text("\(value)")
                    .font(.title2.weight(.bold))
                    .monospacedDigit()
                Spacer(minLength: 0)
                if isSelected {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.caption)
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(tint)
            Text(title)
                .font(.caption.weight(.medium))
                .foregroundStyle(ClinicVAColor.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, minHeight: 62, alignment: .leading)
        .padding(12)
        .background(isSelected ? ClinicVAColor.selectedField : ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .strokeBorder(isSelected ? tint : ClinicVAColor.divider.opacity(0.5), lineWidth: borderWidth)
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(String(value))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
