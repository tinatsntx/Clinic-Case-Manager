import SwiftUI
import SwiftData
import UniformTypeIdentifiers

struct DailySummaryView: View {
    @Query(sort: [SortDescriptor(\CDLCaseLog.date)]) private var rows: [CDLCaseLog]
    @State private var selectedDay: Date = Calendar.current.startOfDay(for: Date())

    private var day: Date {
        Calendar.current.startOfDay(for: selectedDay)
    }
    private var nextDay: Date {
        Calendar.current.date(byAdding: .day, value: 1, to: day)!
    }

    private var dayRows: [CDLCaseLog] {
        rows.filter { $0.date >= day && $0.date < nextDay }
    }

    private var incoming: Int { dayRows.filter { $0.direction.lowercased() == "incoming" }.count }
    private var outgoing: Int { dayRows.filter { $0.direction.lowercased() == "outgoing" }.count }
    private var completed: Int { rows.filter { ($0.completedAt ?? .distantPast) >= day && ($0.completedAt ?? .distantPast) < nextDay }.count }
    private var overdueCount: Int { rows.filter { $0.isOverdueAtCDL }.count }
    private var newReworks: Int { dayRows.filter { $0.status.lowercased() == "rework" }.count }

    private var avgTurnaroundByCaseType: [(String, Double)] {
        let completedToday = rows.filter { ($0.completedAt ?? .distantPast) >= day && ($0.completedAt ?? .distantPast) < nextDay }
        let grouped = Dictionary(grouping: completedToday, by: { $0.caseType })
        return grouped.map { (k, arr) in
            let values = arr.compactMap { $0.turnaroundDays }
            let avg = values.isEmpty ? 0.0 : (values.reduce(0,+) / Double(values.count))
            return (k, avg)
        }.sorted { $0.0 < $1.0 }
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Pick date") {
                    DatePicker("Date", selection: $selectedDay, displayedComponents: .date)
                }
                Section("Totals") {
                    HStack { Text("Incoming"); Spacer(); Text("\(incoming)") }
                    HStack { Text("Outgoing"); Spacer(); Text("\(outgoing)") }
                    HStack { Text("Completed"); Spacer(); Text("\(completed)") }
                }
                Section("Avg turnaround (by case type)") {
                    if avgTurnaroundByCaseType.isEmpty {
                        Text("—").foregroundStyle(.secondary)
                    } else {
                        ForEach(avgTurnaroundByCaseType, id: \.0) { (t, avg) in
                            HStack { Text(t); Spacer(); Text(String(format: "%.1f d", avg)) }
                        }
                    }
                }
                Section("Watch‑outs") {
                    HStack { Text("Overdue at‑CDL > 7d"); Spacer(); Text("\(overdueCount)") }
                    HStack { Text("New reworks"); Spacer(); Text("\(newReworks)") }
                }
                Section("Provider email draft") {
                    TextEditor(text: .constant(providerEmail()))
                        .frame(minHeight: 160)
                    Button("Copy to clipboard") {
                        UIPasteboard.general.setValue(providerEmail(), forPasteboardType: UTType.plainText.identifier)
                    }
                }
            }
            .navigationTitle("Daily Summary")
        }
    }

    private var productionByDoctor: [(String, Int)] {
        let grouped = Dictionary(grouping: dayRows, by: { $0.provider })
        return grouped.map { ($0.key, $0.value.count) }
            .sorted { $0.1 > $1.1 }
    }

    private var remakePercentage: String {
        guard !dayRows.isEmpty else { return "0.0%" }
        let pct = Double(newReworks) / Double(dayRows.count) * 100.0
        return String(format: "%.1f%%", pct)
    }

    private func providerEmail() -> String {
        let d = CDLCaseLog.isoDayFormatter.string(from: selectedDay)
        let speed = avgTurnaroundByCaseType.map { "\($0.0): " + String(format: "%.1f d", $0.1) }.joined(separator: ", ")
        let docProd = productionByDoctor.map { "\($0.0): \($0.1)" }.joined(separator: ", ")
        
        return """
Subject: Lab Report — \(d)

**KPIs**
• Volume: \(incoming) In / \(outgoing) Out / \(completed) Done
• Remake Rate: \(remakePercentage) (\(newReworks) cases)

**Doctor Production**
\(docProd.isEmpty ? "No activity" : docProd)

**Turnaround**
\(speed.isEmpty ? "—" : speed)

**Alerts**
• \(overdueCount) overdue (>7d)
"""
    }
}
