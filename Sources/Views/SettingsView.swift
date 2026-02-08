import SwiftUI

struct SettingsView: View {
    @StateObject private var sheets = SheetsService.shared
    @State private var actorName: String = CDLCaseAuditService.actorName

    var body: some View {
        Form {
            Section("Google Sheets Webhook") {
                TextField("Apps Script Web App URL", text: $sheets.endpointURL)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                Toggle("Auto-post to Sheets on save", isOn: $sheets.autoPost)
                Button("Save") { sheets.saveSettings() }
            }

            Section("Audit") {
                TextField("Your name/initials", text: $actorName)
                    .onChange(of: actorName) { _, newValue in
                        CDLCaseAuditService.setActorName(newValue)
                    }
                Text("Used for case change history entries.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            Section("About") {
                Text("Pan label format: LASTNAME FIRST_INITIAL LAST4").font(.footnote)
                Text("Overdue rule: at-CDL > 7 days since 'Sent to CDL'.").font(.footnote)
                Text("Privacy default: imported RX photos/raw OCR are not retained; operational case photos are retained.")
                    .font(.footnote)
            }
        }
        .navigationTitle("Settings")
        .onAppear {
            actorName = CDLCaseAuditService.actorName
        }
    }
}
