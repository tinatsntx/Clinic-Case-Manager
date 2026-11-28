import SwiftUI

struct ClinicLabField: View {
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @Binding var labName: String

    var body: some View {
        if let settings = clinicSettings.state.settings {
            let offeredLabs = settings.offeredLabs
            let selection = Binding(
                get: {
                    let current = CDLCaseLog.normalizedLabName(labName) ?? CDLCaseLog.defaultLabName
                    return offeredLabs.first { $0.caseInsensitiveCompare(current) == .orderedSame } ?? current
                },
                set: { labName = $0 }
            )
            Picker("Lab", selection: selection) {
                ForEach(offeredLabs, id: \.self) { Text($0).tag($0) }
                if !offeredLabs.contains(selection.wrappedValue) {
                    Text(selection.wrappedValue).tag(selection.wrappedValue)
                }
            }
        } else {
            TextField("Lab", text: $labName)
        }
    }
}
