import SwiftData
import SwiftUI

struct EarlierHistoryRequest: Equatable {
    var section: EarlierHistorySection = .unfinished
    var search = ""
    var offset = 0
}

@MainActor
final class EarlierPhoneHistoryModel: ObservableObject {
    @Published private(set) var page: EarlierHistoryPage?
    @Published private(set) var errorMessage: String?
    @Published private(set) var request: EarlierHistoryRequest?
    private var reader: EarlierHistoryReader?
    private var generation = UUID()

    func load(
        _ request: EarlierHistoryRequest, store: EarlierStoreFinder.Inspection,
        live: ModelContainer, liveStoreURL: URL
    ) async {
        guard !Task.isCancelled else { return }
        let generation = UUID()
        self.generation = generation
        self.request = request
        page = nil
        errorMessage = nil
        let reader = self.reader ?? EarlierStoreFinder.historyReader(for: store, live: live, liveStoreURL: liveStoreURL)
        self.reader = reader
        do {
            if request.section == .lab && !request.search.isEmpty && request.offset == 0 {
                try await Task.sleep(for: .milliseconds(200))
            }
            let result = try await reader.read(request.section, search: request.search, offset: request.offset)
            guard !Task.isCancelled, generation == self.generation else { return }
            page = result
        } catch {
            guard !Task.isCancelled, generation == self.generation else { return }
            if let failure = error as? EarlierStoreFinder.Failure {
                errorMessage = failure.message
            } else {
                errorMessage = "Could not read this earlier history. Return to Check phone data and try again."
            }
        }
    }

    @discardableResult
    func endVisit() -> Task<Void, Never>? {
        generation = UUID()
        page = nil
        request = nil
        errorMessage = nil
        guard let reader else { return nil }
        self.reader = nil
        return Task { await reader.close() }
    }
}

@MainActor
struct EarlierPhoneHistoryView: View {
    let store: EarlierStoreFinder.Inspection
    let liveStoreURL: URL

    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var model = EarlierPhoneHistoryModel()
    @State private var request = EarlierHistoryRequest()
    @State private var previousOffsets: [Int] = []

    var body: some View {
        Group {
            if syncSettings.staffVisibility.showsEngineering {
                history
                    .task(id: request) {
                        guard syncSettings.staffVisibility.showsEngineering else { return }
                        await model.load(request, store: store, live: modelContext.container, liveStoreURL: liveStoreURL)
                    }
                    .onDisappear {
                        model.endVisit()
                        request = EarlierHistoryRequest()
                        previousOffsets = []
                    }
            } else {
                Text("Engineering access is required to view earlier phone history.")
            }
        }
        .navigationTitle("Earlier phone history")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var history: some View {
        List {
            Picker("History section", selection: Binding(
                get: { request.section },
                set: { section in
                    previousOffsets = []
                    request = EarlierHistoryRequest(section: section)
                }
            )) {
                ForEach(EarlierHistorySection.allCases) { section in
                    Text(section.rawValue).tag(section)
                }
            }
            .pickerStyle(.menu)

            if request.section == .lab {
                TextField("Search by doctor, patient, or case number", text: Binding(
                    get: { request.search },
                    set: { search in
                        previousOffsets = []
                        request = EarlierHistoryRequest(section: .lab, search: search)
                    }
                ))
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
            }

            if request.section == .comparison {
                Text("These sync with the clinic, so they aren't restored automatically.")
            }
            if model.request == request, let page = model.page {
                if let count = page.unfinishedCount {
                    Text("\(count) lab jobs were unfinished in the earlier data. Re-enter any that are still in progress.")
                }
                if request.section == .comparison {
                    ForEach(page.comparisons) { comparison in
                        Section(comparison.id) {
                            LabeledContent("Earlier only", value: "\(comparison.earlierOnly)")
                            LabeledContent("Current only", value: "\(comparison.currentOnly)")
                            LabeledContent("Shared", value: "\(comparison.shared)")
                            LabeledContent("Shared but different", value: "\(comparison.sharedButDifferent)")
                        }
                    }
                } else {
                    Section(request.section.rawValue) {
                        if page.rows.isEmpty {
                            Text(request.search.isEmpty ? "No records in this section." : "No matching lab jobs.")
                                .foregroundStyle(.secondary)
                        }
                        ForEach(page.rows) { row in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(verbatim: row.title).font(.headline)
                                ForEach(row.fields) { field in
                                    LabeledContent {
                                        Text(verbatim: field.value)
                                    } label: {
                                        Text(field.label)
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    if !previousOffsets.isEmpty {
                        Button("Previous page") {
                            if let offset = previousOffsets.popLast() { request.offset = offset }
                        }
                    }
                    if let nextOffset = page.nextOffset {
                        Button("Next page") {
                            previousOffsets.append(request.offset)
                            request.offset = nextOffset
                        }
                    }
                }
            } else if model.request == request, let error = model.errorMessage {
                Text(error)
            } else {
                ProgressView("Reading earlier history…")
            }
        }
        .clinicScreenSurface()
    }
}
