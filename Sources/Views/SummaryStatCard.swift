import SwiftUI

struct SummaryStatCard: View {
    let title: String
    let value: Int
    let tint: Color
    var isSelected: Bool = false
    var borderWidth: CGFloat = 1

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(value)")
                .font(.title2.weight(.bold))
                .foregroundStyle(tint)
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(isSelected ? ClinicVAColor.selectedField : ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(isSelected ? tint : ClinicVAColor.divider, lineWidth: borderWidth)
        )
    }
}
