import SwiftUI
import SwiftData
import PhotosUI

struct CDLCaseDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Bindable var row: CDLCaseLog
    
    @State private var selectedItem: PhotosPickerItem?
    @State private var showDeleteConfirm: Bool = false
    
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
            Section("Photos") {
                if let attachments = row.attachments, !attachments.isEmpty {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 80))]) {
                        ForEach(attachments, id: \.self) { filename in
                            if let img = ImageStorageService.shared.load(filename: filename) {
                                Image(uiImage: img)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 80, height: 80)
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                            }
                        }
                    }
                }
                PhotosPicker(selection: $selectedItem, matching: .images) {
                    Label("Take/Select Photo", systemImage: "camera")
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
            ToolbarItem(placement: .navigationBarLeading) {
                Button(role: .destructive) {
                    showDeleteConfirm = true
                } label: {
                    Image(systemName: "trash")
                }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)
                    try? modelContext.save()
                    SheetsService.shared.autoPostIfEnabled(row: row)
                }
            }
        }
        .confirmationDialog("Delete this CDL case?", isPresented: $showDeleteConfirm) {
            Button("Delete Case", role: .destructive) {
                modelContext.delete(row)
                try? modelContext.save()
                dismiss()
            }
            Button("Cancel", role: .cancel) {}
        }
        .onChange(of: selectedItem) { newItem in
            Task {
                if let data = try? await newItem?.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    if let filename = ImageStorageService.shared.save(image: image, for: row.id) {
                        if row.attachments == nil {
                            row.attachments = []
                        }
                        row.attachments?.append(filename)
                        try? modelContext.save()
                    }
                }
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
