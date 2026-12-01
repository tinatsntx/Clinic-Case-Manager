import SwiftData
import SwiftUI
import UIKit

struct EarlierHistoryRequest: Equatable, Sendable {
    var section: EarlierHistorySection = .unfinished
    var search = ""
    var offset = 0

    func visible(in phase: ScenePhase, isUnlocked: Bool, showsEngineering: Bool) -> Self? {
        phase == .active && isUnlocked && showsEngineering ? self : nil
    }
}

// Each retiring reader owns its own assertion, even if another visit starts before close finishes.
@MainActor
final class EarlierHistoryCleanupTime {
    typealias Expiration = @MainActor @Sendable () -> Void
    private var identifier: UIBackgroundTaskIdentifier = .invalid
    private let end: @MainActor (UIBackgroundTaskIdentifier) -> Void

    init(
        begin: @MainActor (@escaping Expiration) -> UIBackgroundTaskIdentifier = { expire in
            UIApplication.shared.beginBackgroundTask(withName: "Close earlier phone history") {
                MainActor.assumeIsolated { expire() }
            }
        },
        end: @escaping @MainActor (UIBackgroundTaskIdentifier) -> Void = { UIApplication.shared.endBackgroundTask($0) }
    ) {
        self.end = end
        identifier = begin { [weak self] in self?.finish() }
    }

    func finish() {
        guard identifier != .invalid else { return }
        let finished = identifier
        identifier = .invalid
        end(finished)
    }
}

@MainActor
final class EarlierPhoneHistoryModel: ObservableObject {
    @Published private(set) var page: EarlierHistoryPage?
    @Published private(set) var errorMessage: String?
    @Published private(set) var request: EarlierHistoryRequest?
    private let beginCleanup: @MainActor () -> EarlierHistoryCleanupTime
    private var generation = UUID()
    private var reader: (any EarlierHistoryReading)?
    private var loadTask: Task<Void, Never>?

    init(beginCleanup: @escaping @MainActor () -> EarlierHistoryCleanupTime = { EarlierHistoryCleanupTime() }) {
        self.beginCleanup = beginCleanup
    }

    @discardableResult
    func updateVisit(
        _ request: EarlierHistoryRequest?, makeReader: () -> any EarlierHistoryReading
    ) -> Task<Void, Never>? {
        guard let request else { return endVisit() }
        loadTask?.cancel()
        let generation = UUID()
        self.generation = generation
        self.request = request
        page = nil
        errorMessage = nil
        let reader = self.reader ?? makeReader()
        self.reader = reader
        loadTask = Task {
            do {
                try Task.checkCancellation()
                if request.section == .lab && !request.search.isEmpty && request.offset == 0 {
                    try await Task.sleep(for: .milliseconds(200))
                }
                let result = try await reader.read(request.section, search: request.search, offset: request.offset)
                guard self.generation == generation, !Task.isCancelled else { return }
                page = result
            } catch is CancellationError {
                return
            } catch {
                guard self.generation == generation, !Task.isCancelled else { return }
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
        generation = UUID()
        loadTask?.cancel()
        loadTask = nil
        page = nil
        request = nil
        errorMessage = nil
        guard let reader else { return nil }
        self.reader = nil
        let cleanup = beginCleanup()
        return Task {
            await reader.close()
            cleanup.finish()
        }
    }
}

@MainActor
struct EarlierPhoneHistoryView: View {
    let store: EarlierStoreFinder.Inspection
    let liveStoreURL: URL

    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.appIsUnlocked) private var isUnlocked
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var model = EarlierPhoneHistoryModel()
    @State private var request = EarlierHistoryRequest()
    @State private var previousOffsets: [Int] = []
    @State private var isVisible = false

    private var visibleRequest: EarlierHistoryRequest? {
        isVisible ? request.visible(
            in: scenePhase, isUnlocked: isUnlocked, showsEngineering: syncSettings.staffVisibility.showsEngineering
        ) : nil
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
