import SwiftData
import SwiftUI

struct EarlierHistoryRequest: Equatable, Sendable {
    var section: EarlierHistorySection = .unfinished
    var search = ""
    var offset = 0

    func visible(in phase: ScenePhase, showsEngineering: Bool) -> Self? {
        phase == .active && showsEngineering ? self : nil
    }
}

@MainActor
final class EarlierPhoneHistoryModel: ObservableObject {
    @Published private(set) var page: EarlierHistoryPage?
    @Published private(set) var errorMessage: String?
    @Published private(set) var request: EarlierHistoryRequest?
    private var reader: EarlierHistoryReader?
    private var loadTask: Task<Void, Never>?

    @discardableResult
    func updateVisit(
        _ request: EarlierHistoryRequest?, makeReader: () -> EarlierHistoryReader
    ) -> Task<Void, Never>? {
        guard let request else { return endVisit() }
        loadTask?.cancel()
        self.request = request
        page = nil
        errorMessage = nil
        let reader = self.reader ?? makeReader()
        self.reader = reader
        loadTask = Task {
            do {
                if request.section == .lab && !request.search.isEmpty && request.offset == 0 {
                    try await Task.sleep(for: .milliseconds(200))
                }
                let result = try await reader.read(request.section, search: request.search, offset: request.offset)
                guard !Task.isCancelled else { return }
                page = result
            } catch {
                guard !Task.isCancelled else { return }
                if let failure = error as? EarlierStoreFinder.Failure {
                    errorMessage = failure.message
                } else {
                    errorMessage = "Could not read this earlier history. Return to Check phone data and try again."
                }
            }
        }
        return loadTask
    }

    @discardableResult
    func endVisit() -> Task<Void, Never>? {
        loadTask?.cancel()
        loadTask = nil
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
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var model = EarlierPhoneHistoryModel()
    @State private var request = EarlierHistoryRequest()
    @State private var previousOffsets: [Int] = []
    @State private var isVisible = false

    private var visibleRequest: EarlierHistoryRequest? {
        isVisible ? request.visible(in: scenePhase, showsEngineering: syncSettings.staffVisibility.showsEngineering) : nil
    }

    var body: some View {
        ZStack {
            if visibleRequest != nil { history }
        }
        .onAppear { isVisible = true }
        .onChange(of: visibleRequest, initial: true) { _, visible in
            model.updateVisit(visible) {
                EarlierStoreFinder.historyReader(for: store, live: modelContext.container, liveStoreURL: liveStoreURL)
            }
            if visible == nil {
                request = EarlierHistoryRequest()
                previousOffsets = []
            }
        }
        .onDisappear {
            isVisible = false
            model.endVisit()
            request = EarlierHistoryRequest()
            previousOffsets = []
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
