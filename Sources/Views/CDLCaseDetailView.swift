import SwiftUI
import SwiftData

struct CDLCaseDetailView: View {
    @Environment(\.modelContext) private var modelContext
    @Bindable var row: CDLCaseLog

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Label", text: Binding($row.label, default: ""))
                TextField("Patient ID", text: $row.patientId)
                TextField("Provider", text: $row.provider)
                TextField("DOC/CN ID", text: Binding($row.docCaseId, default: ""))
            }
            Section("Case") {
                TextField("Case Type", text: $row.caseType)
                TextField("Product", text: Binding($row.product, default: ""))
                TextField("Tooth", text: Binding($row.tooth, default: ""))
                TextField("Shade", text: Binding($row.shade, default: ""))
                Toggle("Digital Case", isOn: Binding(get: { row.digitalCase ?? false }, set: { row.digitalCase = $0 }))
                TextField("Delivery Mode", text: Binding($row.deliveryMode, default: ""))
                Picker("Priority", selection: $row.priority) {
                    Text("routine").tag("routine")
                    Text("rush").tag("rush")
                }
                TextField("Status", text: $row.status)
            }
            Section("Dates") {
                DatePicker("Sent to CDL", selection: Binding(get: { row.sentToCdlAt ?? Date() }, set: { row.sentToCdlAt = $0 }), displayedComponents: .date)
                DatePicker("Received from CDL", selection: Binding(get: { row.receivedFromCdlAt ?? Date() }, set: { row.receivedFromCdlAt = $0 }), displayedComponents: .date)
                DatePicker("Completed at", selection: Binding(get: { row.completedAt ?? Date() }, set: { row.completedAt = $0 }), displayedComponents: .date)
                DatePicker("Requested return", selection: Binding(get: { row.requestedReturnDate ?? Date() }, set: { row.requestedReturnDate = $0 }), displayedComponents: .date)
                if let t = row.turnaroundDays {
                    Text(String(format: "Turnaround: %.1f d", t)).font(.caption).foregroundStyle(.secondary)
                }
            }
            Section("Notes") {
                TextEditor(text: Binding($row.notes, default: ""))
                    .frame(minHeight: 120)
            }
            if row.isOverdueAtCDL {
                Section { Text("Overdue at CDL (> 7 days since sent)").foregroundStyle(.red) }
            }
        }
        .navigationTitle(row.label ?? row.patientId)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") { try? modelContext.save(); SheetsService.shared.autoPostIfEnabled(row: row) }
            }
        }
    }
}

extension Binding where Value == String {
    init(_ base: Binding<String?>, default def: String) {
        self.init(get: { base.wrappedValue ?? def },
                  set: { base.wrappedValue = $0.isEmpty ? nil : $0 })
    }
}

extension Binding where Value == Date {
    init(_ base: Binding<Date?>, default def: Date) {
        self.init(get: { base.wrappedValue ?? def },
                  set: { base.wrappedValue = $0 })
    }
}
