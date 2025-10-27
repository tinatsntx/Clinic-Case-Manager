import SwiftUI

struct SettingsView: View {
    @StateObject private var sheets = SheetsService.shared

    var body: some View {
        Form {
            Section("Google Sheets Webhook") {
                TextField("Apps Script Web App URL", text: $sheets.endpointURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                Toggle("Auto‑post to Sheets on save", isOn: $sheets.autoPost)
                Button("Save") { sheets.saveSettings() }
            }
            Section("About") {
                Text("Pan label format: LASTNAME FIRST_INITIAL LAST4").font(.footnote)
                Text("Overdue rule: at‑CDL > 7 days since 'Sent to CDL'.").font(.footnote)
            }
        }
        .navigationTitle("Settings")
    }
}
