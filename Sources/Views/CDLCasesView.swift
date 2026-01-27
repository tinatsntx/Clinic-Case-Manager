import SwiftUI
import SwiftData
import PhotosUI
import UIKit

struct CDLCasesView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\.date, order: .reverse)]) private var rows: [CDLCaseLog]

    @State private var search: String = ""
    @State private var showOnlyOpen: Bool = false
    @State private var filterOverdue: Bool = false
    @State private var showAddSheet: Bool = false
    @State private var showImportSheet: Bool = false

    private var filtered: [CDLCaseLog] {
        rows.filter { row in
            let textOk: Bool = {
                guard !search.isEmpty else { return true }
                let hay = [row.patientId, row.label ?? "", row.provider, row.caseType, row.product ?? "", row.notes ?? "", row.docCaseId ?? ""].joined(separator: " ").lowercased()
                return hay.contains(search.lowercased())
            }()
            let openOk = showOnlyOpen ? (row.status.lowercased() != "completed") : true
            let overdueOk = filterOverdue ? row.isOverdueAtCDL : true
            return textOk && openOk && overdueOk
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Toggle("Open only", isOn: $showOnlyOpen)
                    Toggle("at‑CDL older than 7 days", isOn: $filterOverdue)
                    TextField("Search cases…", text: $search)
                }

                ForEach(filtered) { r in
                    NavigationLink {
                        CDLCaseDetailView(row: r)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(r.label ?? r.patientId).bold()
                                if r.needsReview {
                                    Text("Needs review").font(.caption2)
                                        .padding(.horizontal, 6).padding(.vertical, 2)
                                        .background(Color.orange.opacity(0.2)).clipShape(Capsule())
                                }
                                Spacer()
                                Text(r.status).font(.caption).foregroundStyle(.secondary)
                            }
                            HStack(spacing: 12) {
                                if let prod = r.product, !prod.isEmpty {
                                    Text(prod).font(.caption)
                                } else {
                                    Text(r.caseType).font(.caption)
                                }
                                if let tooth = r.tooth, !tooth.isEmpty {
                                    Text("Tooth: \(tooth)").font(.caption).foregroundStyle(.secondary)
                                }
                                if let due = r.requestedReturnDate {
                                    Text("Return: \(due, style: .date)").font(.caption).foregroundStyle(.secondary)
                                }
                            }
                            if r.isOverdueAtCDL {
                                Text("Overdue at CDL").font(.caption2).foregroundStyle(.red)
                            }
                        }
                    }
                }
                .onDelete(perform: delete)
            }
            .navigationTitle("CDL Cases")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    NavigationLink {
                        DailySummaryView()
                    } label: {
                        Image(systemName: "calendar")
                    }
                }
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Button { showImportSheet = true } label: { Image(systemName: "doc.text.viewfinder") }
                    Button { showAddSheet = true } label: { Image(systemName: "plus") }
                }
            }
            .sheet(isPresented: $showAddSheet) {
                AddCDLCaseSheet().presentationDetents([.medium, .large])
            }
            .sheet(isPresented: $showImportSheet) {
                ImportPaperworkSheet()
            }
        }
    }

    private func delete(at offsets: IndexSet) {
        for i in offsets { modelContext.delete(filtered[i]) }
        try? modelContext.save()
    }
}

// Add sheet
struct AddCDLCaseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @State private var direction: String = "Incoming"
    @State private var status: String = "at-CDL"
    @State private var provider: String = "Dr BV"
    @State private var lastName: String = ""
    @State private var firstName: String = ""
    @State private var last4: String = ""
    @State private var caseType: String = "C/C"
    @State private var product: String = ""
    @State private var priority: String = "routine"
    @State private var digital: Bool = true
    @State private var deliveryMode: String = "digital"
    @State private var requestedReturn: Date = Calendar.current.date(byAdding: .day, value: 7, to: .now)!
    @State private var sentToCDL: Date = .now

    private var patientId: String { "\(lastName.uppercased()), \(firstName.prefix(1).uppercased())\(last4)" }
    private var label: String { LabelBuilder.panLabel(lastName: lastName, firstName: firstName, last4: last4) }

    var body: some View {
        NavigationStack {
            Form {
                Section("Basics") {
                    Picker("Direction", selection: $direction) {
                        Text("Incoming").tag("Incoming")
                        Text("Outgoing").tag("Outgoing")
                    }
                    TextField("Status", text: $status)
                    TextField("Provider", text: $provider)
                    HStack {
                        TextField("Last name", text: $lastName).textInputAutocapitalization(.words)
                        TextField("First name", text: $firstName).textInputAutocapitalization(.words)
                        TextField("DoD last‑4", text: $last4).keyboardType(.numberPad)
                    }
                    Text("Pan label: \(label)").font(.caption).foregroundStyle(.secondary)
                }
                Section("Case") {
                    TextField("Case type", text: $caseType)
                    TextField("Product (optional)", text: $product)
                    Picker("Priority", selection: $priority) {
                        Text("routine").tag("routine"); Text("rush").tag("rush")
                    }
                    Toggle("Digital case", isOn: $digital)
                    TextField("Delivery mode", text: $deliveryMode)
                    DatePicker("Requested return", selection: $requestedReturn, displayedComponents: .date)
                    DatePicker("Sent to CDL", selection: $sentToCDL, displayedComponents: .date)
                }
            }
            .navigationTitle("New CDL Case")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let row = CDLCaseLog(direction: direction,
                                             status: status,
                                             provider: provider,
                                             patientId: patientId,
                                             caseType: caseType,
                                             priority: priority,
                                             sentToCdlAt: sentToCDL,
                                             notes: nil,
                                             label: label,
                                             digitalCase: digital,
                                             deliveryMode: deliveryMode,
                                             product: product.isEmpty ? nil : product,
                                             requestedReturnDate: requestedReturn)
                        modelContext.insert(row)
                        try? modelContext.save()
                        SheetsService.shared.autoPostIfEnabled(row: row)
                        dismiss()
                    }.disabled(lastName.isEmpty || firstName.isEmpty || last4.count != 4)
                }
            }
        }
    }
}

// Import & OCR
struct ImportPaperworkSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @State private var picked: PhotosPickerItem?
    @State private var uiImage: UIImage?
    @State private var parsing: Bool = false
    @State private var parseResult: CDLParseResult?

    var body: some View {
        NavigationStack {
            Form {
                Section("Photo") {
                    PhotosPicker(selection: $picked, matching: .images) {
                        Label("Choose photo", systemImage: "photo.on.rectangle")
                    }
                    if let img = uiImage {
                        Image(uiImage: img).resizable().scaledToFit().frame(maxHeight: 180)
                    }
                }
                if let res = parseResult {
                    Section("Parsed") {
                        Text("Label: \(res.label ?? "—")")
                        Text("Doctor: \(res.doctor ?? "—")")
                        Text("Product: \(res.product ?? "—")")
                        Text("Tooth: \(res.tooth?.joined(separator: ", ") ?? "—")")
                        Text("Return: \(res.requestedReturnDate?.formatted(date: .abbreviated, time: .omitted) ?? "—")")
                        Toggle("Digital", isOn: .constant(res.digitalCase ?? false)).disabled(true)
                        if let warn = res.warning { Text(warn).foregroundStyle(.orange).font(.caption) }
                    }
                    Button("Save as 'Received from CDL'") {
                        let row = CDLCaseLog(direction: "Incoming",
                                             status: "Received from CDL",
                                             provider: res.doctor ?? "Dr",
                                             patientId: res.patientId ?? (res.label ?? "UNKNOWN"),
                                             caseType: res.caseType ?? "Case",
                                             priority: "routine",
                                             receivedFromCdlAt: .now,
                                             notes: res.rxInstructionsRaw,
                                             label: res.label,
                                             digitalCase: res.digitalCase,
                                             docCaseId: res.docCaseId,
                                             product: res.product,
                                             tooth: res.tooth?.joined(separator: ","),
                                             shade: res.shade,
                                             requestedReturnDate: res.requestedReturnDate,
                                             needsReview: res.needsReview ?? false)
                        modelContext.insert(row)
                        try? modelContext.save()
                        SheetsService.shared.autoPostIfEnabled(row: row)
                        dismiss()
                    }.disabled(parseResult == nil)
                }
            }
            .navigationTitle("Import Paperwork")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Parse") {
                        Task { await parse() }
                    }.disabled(uiImage == nil || parsing)
                }
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .onChange(of: picked) { _ in Task { await loadImage() } }
        }
    }

    private func loadImage() async {
        guard let picked else { return }
        if let data = try? await picked.loadTransferable(type: Data.self), let img = UIImage(data: data) {
            uiImage = img
        }
    }

    private func parse() async {
        guard let img = uiImage else { return }
        parsing = true
        defer { parsing = false }
        do {
            let text = try await OcrParser.recognizeText(in: img)
            parseResult = CDLFreeTextParser.parse(text: text)
        } catch {
            parseResult = CDLParseResult(warning: "OCR failed: \(error.localizedDescription)")
        }
    }
}
