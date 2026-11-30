import Foundation
import PhotosUI
import SwiftData
import SwiftUI
import UIKit
#if canImport(VisionKit)
import VisionKit
#endif
import os

private let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "CDLCasesView")

private enum CDLListFilter: String, CaseIterable, Identifiable {
    case attention = "Attention"
    case open = "Open"
    case overdue = "Overdue"
    case review = "Review"
    case receivedToday = "Received Today"
    case dueToday = "Due Today"
    case all = "All"

    var id: String { rawValue }
}

private enum CDLCasesSortMode: String, CaseIterable, Identifiable {
    case operational = "Operational"
    case patientLastName = "Patient Last Name"

    var id: String { rawValue }
}

private struct CDLCasePatientLookupKey: Hashable {
    let lastName: String
    let firstInitial: String
    let last4: String
}

private struct CDLCaseListMetadata {
    let searchHaystack: String
    let patientLastName: String
    let patientFirstName: String
    let isOverdue: Bool
    let needsReview: Bool
    let isReceivedToday: Bool
    let receivedSortDate: Date
    let sortPriority: Int
}

private struct CDLCasesListData {
    let metadataByID: [UUID: CDLCaseListMetadata]
    let filteredRows: [CDLCaseLog]
    let openCount: Int
    let overdueCount: Int
    let reviewQueueCount: Int
    let receivedTodayCount: Int
    let dueTodayCount: Int
    let walkoverCandidates: [CDLCaseLog]
}

/// Owns the typed search text so a keystroke redraws only this field. The
/// case list, which rebuilds metadata for every case, updates once typing
/// pauses.
private struct CDLCaseSearchField: View {
    @Binding var appliedSearch: String
    var isFocused: FocusState<Bool>.Binding
    @State private var text: String = ""

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
            TextField("Search cases...", text: $text)
                .focused(isFocused)
                .submitLabel(.search)
                .onSubmit {
                    appliedSearch = text
                    isFocused.wrappedValue = false
                }
            if !text.isEmpty {
                Button {
                    text = ""
                    appliedSearch = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .accessibilityLabel("Clear search")
                .accessibilityIdentifier("cases.clearSearch")
            }
        }
        .padding(.leading, 12)
        .padding(.trailing, text.isEmpty ? 12 : 0)
        .frame(minHeight: 48)
        .background(ClinicVAColor.background, in: RoundedRectangle(cornerRadius: 12))
        .onAppear {
            if text != appliedSearch { text = appliedSearch }
        }
        // Leaving mid-pause keeps the last letters typed.
        .onDisappear {
            if text != appliedSearch { appliedSearch = text }
        }
        .task(id: text) {
            guard text != appliedSearch else { return }
            if !text.isEmpty {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled else { return }
            }
            appliedSearch = text
        }
    }
}

struct CDLCasesView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]

    @State private var search: String = ""
    @State private var selectedFilter: CDLListFilter = .open
    @State private var selectedSortMode: CDLCasesSortMode = .operational
    @State private var showAddSheet: Bool = false
    @State private var showImportSheet: Bool = false
    // The request carries its prefill, so the sheet never reads a stale row or number.
    @State private var receiveSheetRequest: ReceiveSheetRequest?
    @State private var showWalkoverSheet: Bool = false
    @State private var receivedCountInSession: Int = 0
    @State private var promptDailyDoctorReports: Bool = false
    @State private var showDoctorReportDispatch: Bool = false
    @State private var doctorReportAutoStart: Bool = false
    @State private var doctorReportAutoStartMode: DoctorDailyReportAutoStartMode = .consolidated
    @State private var listAlertMessage: String?
    @State private var pendingDeleteCaseIDs: Set<UUID> = []
    @State private var syncStatusRefreshToken: Int = 0
    @State private var currentSyncState: WebCDLSyncState = .empty
    @State private var didScheduleCaseMaintenance: Bool = false
    @FocusState private var searchFieldFocused: Bool

    var body: some View {
        let _ = syncStatusRefreshToken
        let listData = buildCaseListData()
        let filteredRows = listData.filteredRows
        let syncState = currentSyncState

        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 12) {
                            Button { showImportSheet = true } label: {
                                Label("Import", systemImage: "doc.text.viewfinder")
                                    .frame(maxWidth: .infinity, minHeight: 32)
                            }
                            .accessibilityLabel("Import paperwork")
                            .accessibilityIdentifier("cases.import")
                            Button { receiveSheetRequest = ReceiveSheetRequest() } label: {
                                Label("Receive", systemImage: "tray.and.arrow.down")
                                    .frame(maxWidth: .infinity, minHeight: 32)
                            }
                            .accessibilityLabel("Receive case")
                            .accessibilityIdentifier("cases.receive")
                        }
                        .buttonStyle(.bordered)
                        .font(.subheadline.weight(.semibold))

                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(CDLListFilter.allCases) { filter in
                                    Button(filter.rawValue) {
                                        AppHaptics.selection()
                                        selectedFilter = filter
                                    }
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 44)
                                    .background(selectedFilter == filter ? ClinicVAColor.navy : ClinicVAColor.background)
                                    .clipShape(Capsule())
                                    .foregroundStyle(selectedFilter == filter ? .white : ClinicVAColor.text)
                                    .buttonStyle(.plain)
                                    .accessibilityAddTraits(selectedFilter == filter ? .isSelected : [])
                                }
                            }
                            .padding(.vertical, 2)
                        }

                        CDLCaseSearchField(appliedSearch: $search, isFocused: $searchFieldFocused)

                        Picker("Sort", selection: $selectedSortMode) {
                            ForEach(CDLCasesSortMode.allCases) { mode in
                                Text(mode.rawValue).tag(mode)
                            }
                        }
                        .pickerStyle(.menu)
                    }
                }

                Section("At a glance") {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: dynamicTypeSize.isAccessibilitySize ? 1 : (dynamicTypeSize >= .xxLarge ? 2 : 3)), spacing: 10) {
                        statCardButton(filter: .open, title: "Open", value: listData.openCount, tint: ClinicVAColor.primaryBlue)
                        statCardButton(filter: .overdue, title: "Overdue", value: listData.overdueCount, tint: ClinicVAColor.statusLate)
                        statCardButton(filter: .review, title: "Review", value: listData.reviewQueueCount, tint: ClinicVAColor.statusDueSoon)
                        statCardButton(filter: .receivedToday, title: "Received Today", value: listData.receivedTodayCount, tint: ClinicVAColor.statusCompleted)
                        statCardButton(filter: .dueToday, title: "Due Today", value: listData.dueTodayCount, tint: ClinicVAColor.healthAccent)
                        statCardButton(filter: .all, title: "All Cases", value: rows.count, tint: ClinicVAColor.secondaryText)
                            .accessibilityIdentifier("cases.filter.all")
                    }
                    .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
                }

                if filteredRows.isEmpty {
                    Section {
                        ContentUnavailableView(
                            "No matching cases",
                            systemImage: "shippingbox",
                            description: Text("Adjust filters or add/import a case.")
                        )
                    }
                } else {
                    Section("Cases") {
                        ForEach(filteredRows) { row in
                            let metadata = listData.metadataByID[row.id]
                            NavigationLink {
                                CDLCaseDetailView(row: row)
                            } label: {
                                VStack(alignment: .leading, spacing: 8) {
                                    HStack(alignment: .top) {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(row.docCaseId ?? displayPatientIdentity(for: row))
                                                .font(.headline)
                                            Text(displayPatientIdentity(for: row))
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        Text(row.statusDisplayName)
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 5)
                                            .background(statusColor(row.status).opacity(0.18), in: Capsule())
                                    }

                                    HStack(spacing: 12) {
                                        Text(row.provider)
                                            .font(.caption)
                                        Text(row.resolvedLabName)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                        Text(row.product?.isEmpty == false ? (row.product ?? "") : row.caseType)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                        if let due = row.requestedReturnDate {
                                            Text("Return: \(due, style: .date)")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                    }

                                     HStack(spacing: 8) {
                                         if metadata?.isReceivedToday == true {
                                             labelBadge("Received today", tint: ClinicVAColor.statusCompleted)
                                         }
                                         if metadata?.isOverdue == true {
                                             labelBadge("Overdue", tint: ClinicVAColor.statusLate)
                                         }
                                         if metadata?.needsReview == true {
                                             labelBadge("Needs review", tint: ClinicVAColor.statusDueSoon)
                                         }
                                         if row.isQueuedForWalkover {
                                             labelBadge("Queued walkover", tint: ClinicVAColor.primaryBlue)
                                         } else if row.hasWalkoverProof {
                                             labelBadge("Proof on file", tint: ClinicVAColor.statusCompleted)
                                         } else if row.isWalkoverDelivery {
                                             labelBadge("Proof pending", tint: ClinicVAColor.statusDueSoon)
                                         }
                                         if let syncBadge = syncStatusBadge(for: row, state: syncState) {
                                             labelBadge(syncBadge.text, tint: syncBadge.tint)
                                         }
                                     }

                                     if let notePreview = CDLCaseWorkflowService.notePreview(for: row) {
                                         Text(notePreview)
                                             .font(.caption)
                                             .foregroundStyle(.secondary)
                                             .lineLimit(2)
                                     }
                                     if let walkoverLine = walkoverStatusLine(for: row) {
                                         Text(walkoverLine)
                                             .font(.caption2)
                                             .foregroundStyle(.secondary)
                                             .lineLimit(2)
                                     }
                                 }
                             }
                             .swipeActions(edge: .leading, allowsFullSwipe: false) {
                                 if CDLCaseWorkflowService.isAwaitingCDLReturn(row) {
                                     let rowID = row.id
                                     Button {
                                         quickMarkReceived(rowID: rowID)
                                     } label: {
                                         Label("Receive + close", systemImage: "checkmark.circle")
                                     }
                                     .tint(ClinicVAColor.statusCompleted)
                                 }
                             }
                            .accessibilityIdentifier("cases.row.\(row.id.uuidString)")
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                if syncSettings.canDeleteCDLCase {
                                    // Keep the row visible until confirmation.
                                    Button {
                                        requestCaseDeletion(ids: [row.id])
                                    } label: {
                                        Label("Delete", systemImage: "trash")
                                    }
                                    .tint(.red)
                                }
                            }
                        }
                        .onDelete(perform: syncSettings.canDeleteCDLCase ? { (offsets: IndexSet) in
                            requestCaseDeletion(at: offsets, in: filteredRows)
                        } : nil)
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle("Cases")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    NavigationLink {
                        DoctorsView()
                    } label: {
                        Label("Doctors", systemImage: "stethoscope")
                    }
                }
                ToolbarItemGroup(placement: .navigationBarTrailing) {
                    Menu {
                        Button { showWalkoverSheet = true } label: {
                            Label("Prepare walkover batch", systemImage: "shippingbox")
                        }
                        .disabled(listData.walkoverCandidates.isEmpty)
                    } label: {
                        Label("More case actions", systemImage: "ellipsis")
                    }
                    Button { showAddSheet = true } label: { Label("New case", systemImage: "plus") }
                        .accessibilityLabel("New case")
                        .accessibilityIdentifier("cases.add")
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") {
                        searchFieldFocused = false
                    }
                }
            }
            .onAppear {
                refreshSyncState()
                scheduleCaseMaintenanceIfNeeded()
            }
            .sheet(isPresented: $showAddSheet) {
                AddCDLCaseSheet().presentationDetents([.medium, .large])
            }
            .sheet(isPresented: $showWalkoverSheet) {
                CDLWalkoverBatchSheet(candidateRows: listData.walkoverCandidates) { batchCode, caseCount in
                    listAlertMessage = "Walkover batch \(batchCode) saved for \(caseCount) case\(caseCount == 1 ? "" : "s")."
                }
            }
            .sheet(isPresented: $showImportSheet) {
                ImportPaperworkSheet(onOpenReceiveForDuplicate: { duplicateCaseNumber in
                    openReceiveSheet(prefillCaseNumber: duplicateCaseNumber)
                })
            }
            .sheet(item: $receiveSheetRequest, onDismiss: {
                if receivedCountInSession > 0 {
                    promptDailyDoctorReports = true
                }
            }) { request in
                ReceiveCDLCaseSheet(initialCaseNumber: request.caseNumber, initialRowID: request.rowID) { receivedCount in
                    receivedCountInSession = receivedCount
                }
            }
            .sheet(isPresented: $showDoctorReportDispatch, onDismiss: {
                doctorReportAutoStart = false
                doctorReportAutoStartMode = .consolidated
                receivedCountInSession = 0
            }) {
                DoctorDailyReportDispatchView(
                    reportDate: Date(),
                    autoStartOnAppear: doctorReportAutoStart,
                    dismissWhenFinished: doctorReportAutoStart,
                    autoStartMode: doctorReportAutoStartMode
                )
            }
            .confirmationDialog(
                "Send Morning Doctor Report?",
                isPresented: $promptDailyDoctorReports,
                titleVisibility: .visible
            ) {
                Button("Send One Combined Report") {
                    _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
                    doctorReportAutoStart = true
                    doctorReportAutoStartMode = .consolidated
                    showDoctorReportDispatch = true
                }
                Button("Send Individual Reports") {
                    _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
                    doctorReportAutoStart = true
                    doctorReportAutoStartMode = .individual
                    showDoctorReportDispatch = true
                }
                Button("Not now", role: .cancel) {
                    receivedCountInSession = 0
                }
            } message: {
                Text("You received \(receivedCountInSession) case\(receivedCountInSession == 1 ? "" : "s") this session. Create the one-email report with doctors Bcc'd and configured assistants CC'd?")
            }
            .alert("Cases", isPresented: Binding(
                get: { listAlertMessage != nil },
                set: { if !$0 { listAlertMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(listAlertMessage ?? "")
            }
            .onReceive(NotificationCenter.default.publisher(for: .webCDLSyncLocalChangeRecorded)) { _ in
                syncStatusRefreshToken += 1
                refreshSyncState()
            }
            .onChange(of: syncSettings.signedInIdentity) { _, identity in
                if identity != nil { scheduleCaseMaintenanceIfNeeded() }
            }
            .onChange(of: syncSettings.backendURL) { _, _ in
                refreshSyncState()
            }
            .onChange(of: syncSettings.accountIdentifier) { _, _ in
                refreshSyncState()
            }
            .scrollDismissesKeyboard(.immediately)
        }
        .confirmationDialog(
            pendingDeleteCaseIDs.count == 1 ? "Delete this case?" : "Delete these cases?",
            isPresented: Binding(
                get: { !pendingDeleteCaseIDs.isEmpty },
                set: { if !$0 { pendingDeleteCaseIDs = [] } }
            ),
            titleVisibility: .automatic,
            presenting: pendingDeleteCaseIDs
        ) { ids in
            Button(ids.count == 1 ? "Delete Case" : "Delete Cases", role: .destructive) {
                deleteCases(ids: ids)
            }
            Button("Cancel", role: .cancel) {
                pendingDeleteCaseIDs = []
            }
        }
    }

    private func refreshSyncState() {
        currentSyncState = WebCDLSyncStatusService.loadState(settings: syncSettings)
    }

    @MainActor
    private func scheduleCaseMaintenanceIfNeeded() {
        guard !didScheduleCaseMaintenance, syncSettings.caseAndLabEditor != nil else { return }
        didScheduleCaseMaintenance = true

        Task { @MainActor in
            await Task.yield()
            try? await Task.sleep(nanoseconds: 20_000_000_000)
            guard !Task.isCancelled else { return }
            await runCaseMaintenance()
        }
    }

    @MainActor
    private func runCaseMaintenance() async {
        _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
        guard let auditActor = syncSettings.caseAndLabEditor else {
            didScheduleCaseMaintenance = false
            return
        }
        var changedIDs: Set<UUID> = []
        _ = CDLCaseTypeRepairService.repairInvalidCaseTypes(in: rows) { row in
            changedIDs.insert(row.id)
        }
        for (index, row) in rows.enumerated() {
            guard syncSettings.caseAndLabEditor == auditActor else {
                didScheduleCaseMaintenance = false
                break
            }
            let normalized = CDLCaseWorkflowService.normalizeOperationalState(on: row)
            let prior = row.needsReview
            CDLCaseQualityService.applyReviewFlag(to: row)
            if normalized || row.needsReview != prior {
                changedIDs.insert(row.id)
            }
            if index.isMultiple(of: 25) {
                await Task.yield()
            }
        }
        if !changedIDs.isEmpty {
            do {
                try modelContext.save()
                if auditActor.id != nil {
                    CDLCaseAuditService.log(
                        caseIDs: changedIDs, action: "case-maintenance",
                        details: "Refreshed case workflow, classification, or review flags", actor: auditActor
                    )
                }
            } catch {
                listAlertMessage = "Failed to refresh case quality flags: \(error.localizedDescription)"
            }
        }
    }

    private func requestCaseDeletion(at offsets: IndexSet, in visibleRows: [CDLCaseLog]) {
        requestCaseDeletion(ids: Set(offsets.compactMap { index in
            guard visibleRows.indices.contains(index) else { return nil }
            return visibleRows[index].id
        }))
    }

    private func requestCaseDeletion(ids: Set<UUID>) {
        if let message = syncSettings.caseAndLabEditingDeniedMessage ?? syncSettings.caseDeletionDeniedMessage {
            listAlertMessage = message
            return
        }
        pendingDeleteCaseIDs = ids
    }

    private func deleteCases(ids: Set<UUID>) {
        guard let auditActor = syncSettings.caseAndLabEditor else {
            pendingDeleteCaseIDs = []
            listAlertMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        pendingDeleteCaseIDs = []
        if let message = syncSettings.caseDeletionDeniedMessage {
            listAlertMessage = message
            return
        }
        let rowsToDelete = rows.filter { ids.contains($0.id) }
        guard !rowsToDelete.isEmpty else { return }

        var archivedStableIds: [UUID] = []
        var photoFiles: [String] = []
        for row in rowsToDelete {
            archivedStableIds.append(row.id)
            photoFiles += CasePhotoFileCleanupService.photoFilenames(of: row)
            modelContext.delete(row)
        }
        do {
            try modelContext.save()
            CDLCaseAuditService.log(
                caseIDs: Set(archivedStableIds), action: "deleted",
                details: "Deleted case from list", actor: auditActor
            )
            for stableId in archivedStableIds {
                WebCDLSyncChangeTracker.recordArchive(stableId: stableId)
            }
            CasePhotoFileCleanupService.deleteFilesNoLongerReferenced(photoFiles, in: modelContext)
        } catch {
            listAlertMessage = "Failed to delete case: \(error.localizedDescription)"
        }
    }

    private func displayPatientIdentity(for row: CDLCaseLog) -> String {
        let id = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
        if !id.isEmpty {
            return id
        }
        let fallback = (row.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return fallback.isEmpty ? "UNKNOWN" : fallback
    }

    private func syncStatusBadge(for row: CDLCaseLog, state: WebCDLSyncState) -> (text: String, tint: Color)? {
        let status = WebCDLSyncStatusService.status(for: row, state: state)
        switch status.kind {
        case .synced:
            return ("Synced", ClinicVAColor.statusCompleted)
        case .pendingUpload:
            return ("Pending sync", ClinicVAColor.primaryBlue)
        case .waitingRetry:
            return ("Retrying", ClinicVAColor.statusDueSoon)
        case .conflict:
            return ("Sync conflict", ClinicVAColor.statusLate)
        case .rejected:
            return ("Sync rejected", ClinicVAColor.statusLate)
        case .webUpdatePending:
            return ("Web update", ClinicVAColor.primaryBlue)
        case .notEligible:
            return ("Not eligible", ClinicVAColor.statusDueSoon)
        case .notTracked:
            return nil
        case .unknown:
            return ("Sync unknown", ClinicVAColor.secondaryText)
        }
    }

    private func buildCaseListData() -> CDLCasesListData {
        let normalizedSearch = CDLCaseSearchService.normalizedSearchText(search)
        let metadataByID = buildCaseListMetadata(includeSearchHaystack: !normalizedSearch.isEmpty)
        var filteredRows: [CDLCaseLog] = []
        var walkoverCandidates: [CDLCaseLog] = []
        var openCount = 0
        var overdueCount = 0
        var reviewQueueCount = 0
        var receivedTodayCount = 0
        var dueTodayCount = 0

        filteredRows.reserveCapacity(rows.count)
        walkoverCandidates.reserveCapacity(min(rows.count, 12))

        for row in rows {
            guard let metadata = metadataByID[row.id] else { continue }
            let isOpen = row.status.lowercased() != "completed"

            if isOpen { openCount += 1 }
            if metadata.isOverdue { overdueCount += 1 }
            if metadata.needsReview { reviewQueueCount += 1 }
            if metadata.isReceivedToday { receivedTodayCount += 1 }
            if isOpen, let due = row.requestedReturnDate, Calendar.current.isDateInToday(due) {
                dueTodayCount += 1
            }
            if CDLWalkoverBatchService.isEligibleForBatchSelection(row) {
                walkoverCandidates.append(row)
            }

            let textOK = normalizedSearch.isEmpty ||
                metadata.searchHaystack.contains(normalizedSearch) ||
                CDLCaseSearchService.caseNumberMatches(query: search, docCaseId: row.docCaseId)
            if textOK && matchesFilter(row, metadata: metadata) {
                filteredRows.append(row)
            }
        }

        filteredRows.sort { lhs, rhs in
            sortRows(lhs, rhs, metadataByID: metadataByID)
        }

        return CDLCasesListData(
            metadataByID: metadataByID,
            filteredRows: filteredRows,
            openCount: openCount,
            overdueCount: overdueCount,
            reviewQueueCount: reviewQueueCount,
            receivedTodayCount: receivedTodayCount,
            dueTodayCount: dueTodayCount,
            walkoverCandidates: walkoverCandidates
        )
    }

    private func buildCaseListMetadata(includeSearchHaystack: Bool) -> [UUID: CDLCaseListMetadata] {
        let needsPatientMetadata = includeSearchHaystack || selectedSortMode == .patientLastName
        let patientLookup = needsPatientMetadata ? buildPatientLookup() : [:]
        let turnaroundContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        let referenceDate = Date()
        let calendar = Calendar.current
        var metadataByID: [UUID: CDLCaseListMetadata] = [:]
        metadataByID.reserveCapacity(rows.count)

        for row in rows {
            // Parsing OCR identity text can be expensive; share its result
            // across matching, sorting and search for this row.
            let components = needsPatientMetadata ? PatientCaseLinker.components(from: row) : nil
            let matchedPatient = matchedPatient(components: components, patientLookup: patientLookup)
            let patientLastName = needsPatientMetadata
                ? resolvedPatientLastName(for: row, matchedPatient: matchedPatient, components: components)
                : displayPatientIdentity(for: row)
            let patientFirstName = needsPatientMetadata
                ? resolvedPatientFirstName(for: row, matchedPatient: matchedPatient, components: components)
                : row.patientId
            let haystack: String
            if includeSearchHaystack {
                let patientSearchText = resolvedPatientSearchText(matchedPatient: matchedPatient, components: components)
                haystack = CDLCaseSearchService.searchHaystack(for: row, patientSearchText: patientSearchText)
            } else {
                haystack = ""
            }
            let isOverdue = isOverdue(
                row,
                asOf: referenceDate,
                calendar: calendar,
                evaluationContext: turnaroundContext
            )
            let needsReview = row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty
            let receiveActivity = CDLCaseComponentService.receiveActivity(for: row, asOf: referenceDate, calendar: calendar)

            metadataByID[row.id] = CDLCaseListMetadata(
                searchHaystack: haystack,
                patientLastName: patientLastName,
                patientFirstName: patientFirstName,
                isOverdue: isOverdue,
                needsReview: needsReview,
                isReceivedToday: receiveActivity.isReceivedToday,
                receivedSortDate: receiveActivity.sortDate,
                sortPriority: sortPriority(for: row, isOverdue: isOverdue, needsReview: needsReview)
            )
        }

        return metadataByID
    }

    private func buildPatientLookup() -> [CDLCasePatientLookupKey: Patient] {
        var lookup: [CDLCasePatientLookupKey: Patient] = [:]
        lookup.reserveCapacity(patients.count)

        for patient in patients {
            guard let key = patientLookupKey(for: patient), lookup[key] == nil else { continue }
            lookup[key] = patient
        }

        return lookup
    }

    private func matchedPatient(
        components: PatientCaseLinker.Components?,
        patientLookup: [CDLCasePatientLookupKey: Patient]
    ) -> Patient? {
        guard let components, let key = patientLookupKey(for: components) else { return nil }
        return patientLookup[key]
    }

    private func patientLookupKey(for patient: Patient) -> CDLCasePatientLookupKey? {
        let lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
        let last4 = String(patient.last4.filter(\.isNumber).prefix(4))

        guard !lastName.isEmpty, !firstInitial.isEmpty, !last4.isEmpty else { return nil }
        return CDLCasePatientLookupKey(lastName: lastName, firstInitial: firstInitial, last4: last4)
    }

    private func patientLookupKey(for components: PatientCaseLinker.Components) -> CDLCasePatientLookupKey? {
        let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = components.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let last4 = String(components.last4.filter(\.isNumber).prefix(4))

        guard !lastName.isEmpty, !firstInitial.isEmpty, !last4.isEmpty else { return nil }
        return CDLCasePatientLookupKey(lastName: lastName, firstInitial: firstInitial, last4: last4)
    }

    private func resolvedPatientSearchText(matchedPatient: Patient?, components: PatientCaseLinker.Components?) -> String {
        if let matchedPatient {
            return [
                matchedPatient.fullName,
                matchedPatient.firstName,
                matchedPatient.lastName,
                matchedPatient.displayLabel
            ]
            .joined(separator: " ")
        }

        if let components {
            return [components.lastName, components.firstInitial, components.last4].joined(separator: " ")
        }

        return ""
    }

    private func resolvedPatientLastName(for row: CDLCaseLog, matchedPatient: Patient?, components: PatientCaseLinker.Components?) -> String {
        if let matchedPatient {
            let lastName = matchedPatient.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        if let components {
            let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        return displayPatientIdentity(for: row)
    }

    private func resolvedPatientFirstName(for row: CDLCaseLog, matchedPatient: Patient?, components: PatientCaseLinker.Components?) -> String {
        if let matchedPatient {
            let firstName = matchedPatient.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !firstName.isEmpty {
                return firstName
            }
        }

        if let components {
            let firstInitial = components.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines)
            if !firstInitial.isEmpty {
                return firstInitial
            }
        }

        return row.patientId
    }

    private func sortRows(
        _ lhs: CDLCaseLog,
        _ rhs: CDLCaseLog,
        metadataByID: [UUID: CDLCaseListMetadata]
    ) -> Bool {
        if selectedFilter == .receivedToday {
            let leftReceivedAt = metadataByID[lhs.id]?.receivedSortDate ?? lhs.updatedAt
            let rightReceivedAt = metadataByID[rhs.id]?.receivedSortDate ?? rhs.updatedAt
            if leftReceivedAt != rightReceivedAt {
                return leftReceivedAt > rightReceivedAt
            }
        }

        switch selectedSortMode {
        case .operational:
            let leftPriority = metadataByID[lhs.id]?.sortPriority ?? 0
            let rightPriority = metadataByID[rhs.id]?.sortPriority ?? 0
            if leftPriority != rightPriority { return leftPriority > rightPriority }
            return lhs.date > rhs.date
        case .patientLastName:
            let leftLastName = metadataByID[lhs.id]?.patientLastName ?? displayPatientIdentity(for: lhs)
            let rightLastName = metadataByID[rhs.id]?.patientLastName ?? displayPatientIdentity(for: rhs)
            let lastNameOrder = leftLastName.localizedCaseInsensitiveCompare(rightLastName)
            if lastNameOrder != .orderedSame {
                return lastNameOrder == .orderedAscending
            }

            let leftFirstName = metadataByID[lhs.id]?.patientFirstName ?? lhs.patientId
            let rightFirstName = metadataByID[rhs.id]?.patientFirstName ?? rhs.patientId
            let firstNameOrder = leftFirstName.localizedCaseInsensitiveCompare(rightFirstName)
            if firstNameOrder != .orderedSame {
                return firstNameOrder == .orderedAscending
            }

            return lhs.date > rhs.date
        }
    }

    private func matchesFilter(_ row: CDLCaseLog, metadata: CDLCaseListMetadata) -> Bool {
        switch selectedFilter {
        case .attention:
            return metadata.isOverdue || metadata.needsReview
        case .open:
            return row.status.lowercased() != "completed"
        case .overdue:
            return metadata.isOverdue
        case .review:
            return metadata.needsReview
        case .receivedToday:
            return metadata.isReceivedToday
        case .dueToday:
            guard row.status.lowercased() != "completed", let due = row.requestedReturnDate else {
                return false
            }
            return Calendar.current.isDateInToday(due)
        case .all:
            return true
        }
    }

    private func sortPriority(for row: CDLCaseLog, isOverdue: Bool, needsReview: Bool) -> Int {
        if isOverdue { return 3 }
        if needsReview { return 2 }
        if row.status.lowercased() != "completed" { return 1 }
        return 0
    }

    private func isOverdue(
        _ row: CDLCaseLog,
        asOf: Date,
        calendar: Calendar,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Bool {
        turnaroundPolicy.isOverdueAtCDL(row, asOf: asOf, calendar: calendar, evaluationContext: evaluationContext)
    }

    private func quickMarkReceived(rowID: UUID) {
        #if DEBUG && targetEnvironment(simulator)
        if AppUITestConfiguration.usesSyntheticReceivePhoto, rowID == AppUITestSyntheticFixtures.receiveCheckmarkRowID {
            openReceiveSheet(prefillRowID: rowID)
            return
        }
        #endif
        guard let auditActor = syncSettings.caseAndLabEditor else {
            listAlertMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        do {
            let receipt = try CDLCaseReceiveService.quickReceive(rowID: rowID, rows: rows, in: modelContext)
            let row = receipt.row
            let before = receipt.before
            CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: row.status)
            WebCDLSyncChangeTracker.recordUpsert(row: row)
            let summary = CDLCaseAuditService.changeSummary(from: before, to: row)
            CDLCaseAuditService.log(
                action: "quick-received",
                row: row,
                details: summary.isEmpty ? CDLReceiveDisposition.completed.auditSummary : summary,
                actor: auditActor
            )
            SheetsService.shared.autoPostIfEnabled(row: row)
        } catch CDLCaseReceiveService.ReceiveError.caseUnavailable {
            listAlertMessage = CDLCaseReceiveService.unavailableMessage
        } catch CDLCaseReceiveService.ReceiveError.componentChoiceRequired {
            // No list alert here: presenting it with the sheet drops both. The
            // sheet row offers the component choices instead.
            openReceiveSheet(prefillRowID: rowID)
        } catch {
            listAlertMessage = "Failed to mark received: \(error.localizedDescription)"
        }
    }


    private func openReceiveSheet(prefillCaseNumber: String = "", prefillRowID: UUID? = nil) {
        guard prefillRowID != nil || !prefillCaseNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        let request = ReceiveSheetRequest(caseNumber: prefillCaseNumber, rowID: prefillRowID)
        showAddSheet = false
        showImportSheet = false
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
            receiveSheetRequest = request
        }
    }

    private func statusColor(_ status: String) -> Color {
        ClinicVAColor.caseStatus(status)
    }

    private func walkoverStatusLine(for row: CDLCaseLog) -> String? {
        if row.isQueuedForWalkover, let nextWalkoverDate = row.nextWalkoverDate {
            return "Queued for walkover \(nextWalkoverDate.formatted(date: .abbreviated, time: .shortened))."
        }
        if row.hasWalkoverProof {
            guard let summary = CDLWalkoverBatchService.proofSummary(for: row) else { return nil }
            return summary
        }
        if row.isWalkoverDelivery {
            return "Walkover delivery is pending proof."
        }
        return nil
    }

    @ViewBuilder
    private func statCardButton(filter: CDLListFilter, title: String, value: Int, tint: Color) -> some View {
        Button {
            AppHaptics.selection()
            selectedFilter = filter
        } label: {
            SummaryStatCard(
                title: title,
                value: value,
                tint: tint,
                isSelected: selectedFilter == filter,
                borderWidth: 1.5
            )
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func labelBadge(_ text: String, tint: Color) -> some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 7)
            .padding(.vertical, 4)
            .background(tint.opacity(0.18), in: Capsule())
            .foregroundStyle(tint)
    }
}

struct AddCDLCaseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var existingRows: [CDLCaseLog]
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared

    @State private var direction: String = "Outgoing"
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
    @State private var labName: String = CDLCaseLog.defaultLabName
    @State private var requestedReturn: Date = BusinessDayCalendar.addingBusinessDays(
        CDLTurnaroundPolicyService.defaultGlobalOverdueWorkdays,
        to: .now
    )
    @State private var sentToCDL: Date = .now
    @State private var pickedProofPhotos: [PhotosPickerItem] = []
    @State private var proofImages: [UIImage] = []
    @State private var showCamera: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var saveAlertMessage: String?
    @State private var showEditorSignInPrompt = false

    private var patientId: String { "\(lastName.uppercased()), \(firstName.prefix(1).uppercased())\(last4)" }
    private var requiresPhotoBeforeSave: Bool { direction == "Incoming" || (direction == "Outgoing" && !digital) }
    private var hasProofPhotos: Bool { !proofImages.isEmpty }
    private var resolvedDeliveryModeValue: String? {
        resolvedDeliveryMode(
            existingValue: deliveryMode,
            direction: direction,
            digitalCase: digital
        )
    }
    private var queuedWalkoverDate: Date? {
        guard direction == "Outgoing", CDLCaseLog.isWalkoverDeliveryMode(resolvedDeliveryModeValue) else { return nil }
        return CDLWalkoverBatchService.suggestedWalkoverDate(from: .now)
    }
    private var isQueuedWalkoverCase: Bool { queuedWalkoverDate != nil }
    private var saveDisabled: Bool {
        lastName.isEmpty
            || firstName.isEmpty
            || last4.count != 4
            || provider.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || caseType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || (requiresPhotoBeforeSave && !hasProofPhotos)
    }

    var body: some View {
        withAddSaveAlert(
            on: withAddCameraUnavailableAlert(
                on: withAddCameraSheet(
                    on: withAddDirectionSync(
                        on: withAddPickedPhotoLoad(
                            on: addCaseBaseView
                        )
                    )
                )
            )
        )
        .caseLabSignInPrompt(isPresented: $showEditorSignInPrompt)
    }

    private var addCaseBaseView: some View {
        NavigationStack {
            addCaseForm
                .navigationTitle("New Case")
                .toolbar { addCaseToolbar }
        }
    }

    @ViewBuilder
    private var addCaseForm: some View {
        Form {
            addBasicsSection
            addCaseSection
            addPhotoSection
        }
        .clinicScreenSurface()
    }

    @ViewBuilder
    private var addBasicsSection: some View {
        Section("Basics") {
            Picker("Direction", selection: $direction) {
                Text("Incoming").tag("Incoming")
                Text("Outgoing").tag("Outgoing")
            }
            Picker("Status", selection: $status) {
                Text("at Lab").tag("at-CDL")
                Text("completed").tag("completed")
                Text("rework").tag("rework")
                Text("intake").tag("intake")
            }
            TextField("Provider", text: $provider)
            HStack {
                TextField("Last name", text: $lastName)
                    .accessibilityIdentifier("case.lastName")
                    .textInputAutocapitalization(.characters)
                    .onChange(of: lastName) { _, newValue in
                        lastName = newValue.uppercased()
                    }
                TextField("First name", text: $firstName)
                    .accessibilityIdentifier("case.firstInitial")
                    .textInputAutocapitalization(.characters)
                    .onChange(of: firstName) { _, newValue in
                        firstName = String(newValue.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
                    }
                TextField("DoD last-4", text: $last4)
                    .accessibilityIdentifier("case.last4")
                    .keyboardType(.numberPad)
                    .onChange(of: last4) { _, newValue in
                        last4 = String(newValue.filter(\.isNumber).prefix(4))
                    }
            }
            Text("Patient ID: \(patientId)").font(.caption).foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var addCaseSection: some View {
        Section("Case") {
            TextField("Case type", text: $caseType)
            ClinicLabField(labName: $labName)
            TextField("Product (optional)", text: $product)
            Picker("Priority", selection: $priority) {
                Text("routine").tag("routine")
                Text("rush").tag("rush")
            }
            Toggle("Digital case", isOn: $digital)
            TextField("Delivery mode", text: $deliveryMode)
            DatePicker("Requested return", selection: $requestedReturn, displayedComponents: .date)
            if let warning = requestedReturnWarning {
                Text(warning.message)
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            if let queuedWalkoverDate {
                Text("This case will queue for walkover on \(queuedWalkoverDate.formatted(date: .abbreviated, time: .shortened)).")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else if direction == "Outgoing" {
                DatePicker("Sent to Lab", selection: $sentToCDL, displayedComponents: .date)
            }
        }
    }

    @ViewBuilder
    private var addPhotoSection: some View {
        Section("Case photos (saved with case)") {
            if requiresPhotoBeforeSave && !hasProofPhotos {
                Button {
                    presentCamera()
                } label: {
                    Label("Take required case photo", systemImage: "camera")
                }
                .buttonStyle(.borderedProminent)
            } else {
                Button {
                    presentCamera()
                } label: {
                    Label(hasProofPhotos ? "Take another case photo" : "Take case photo", systemImage: "camera")
                }
                .buttonStyle(.bordered)
            }
            PhotosPicker(selection: $pickedProofPhotos, maxSelectionCount: 6, matching: .images) {
                Label(hasProofPhotos ? "Choose more case photos" : "Choose case photo(s)", systemImage: "photo.on.rectangle")
            }

            if hasProofPhotos {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(Array(proofImages.enumerated()), id: \.offset) { index, image in
                            ZStack(alignment: .topTrailing) {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 132, height: 132)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))

                                Button(role: .destructive) {
                                    removeProofPhoto(at: index)
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.title3)
                                        .foregroundStyle(.white, .red)
                                        .padding(4)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    .padding(.vertical, 2)
                }
            }

            if requiresPhotoBeforeSave, !hasProofPhotos {
                Text("A saved case photo is required for incoming cases and non-digital outgoing cases before save.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            } else if requiresPhotoBeforeSave {
                Text("Required case photos captured: \(proofImages.count). Ready to save.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            } else if hasProofPhotos {
                Text("Operational case photos selected: \(proofImages.count). These images are retained with the case record.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                Text("Optional operational photos. These images are retained with the case record.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ToolbarContentBuilder
    private var addCaseToolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
            Button("Save") {
                saveCase()
            }
            .accessibilityIdentifier("case.save")
            .disabled(saveDisabled)
        }
    }

    private var addCameraUnavailablePresented: Binding<Bool> {
        Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )
    }

    private var addSaveAlertPresented: Binding<Bool> {
        Binding(
            get: { saveAlertMessage != nil },
            set: { if !$0 { saveAlertMessage = nil } }
        )
    }

    private func withAddPickedPhotoLoad<Content: View>(on content: Content) -> some View {
        content.onChange(of: pickedProofPhotos) { _, _ in
            Task { await loadProofPhotos() }
        }
    }

    private func withAddDirectionSync<Content: View>(on content: Content) -> some View {
        content
            .onAppear {
                syncAddCaseDeliveryDefaults()
            }
            .onChange(of: direction) { _, newValue in
                if let suggestedStatus = CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                    currentStatus: status,
                    newDirection: newValue
                ) {
                    status = suggestedStatus
                }
                syncAddCaseDeliveryDefaults()
            }
            .onChange(of: digital) { _, _ in
                syncAddCaseDeliveryDefaults()
            }
    }

    private func withAddCameraSheet<Content: View>(on content: Content) -> some View {
        content.sheet(isPresented: $showCamera) {
            addCaseCameraSheetView
        }
    }

    private var addCaseCameraSheetView: some View {
        CameraImagePicker { image in
            showCamera = false
            proofImages.append(image)
        } onCancel: {
            showCamera = false
        }
        .ignoresSafeArea()
    }

    private func withAddCameraUnavailableAlert<Content: View>(on content: Content) -> some View {
        content.alert("Camera unavailable", isPresented: addCameraUnavailablePresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
    }

    private func withAddSaveAlert<Content: View>(on content: Content) -> some View {
        content.alert("Couldn't save case", isPresented: addSaveAlertPresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(saveAlertMessage ?? "")
        }
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private func loadProofPhotos() async {
        guard !pickedProofPhotos.isEmpty else { return }

        var loadedImages: [UIImage] = []
        for item in pickedProofPhotos {
            if let data = try? await item.loadTransferable(type: Data.self),
               let image = UIImage(data: data) {
                loadedImages.append(image)
            }
        }

        if !loadedImages.isEmpty {
            proofImages.append(contentsOf: loadedImages)
        }
        pickedProofPhotos = []
    }

    private func removeProofPhoto(at index: Int) {
        guard proofImages.indices.contains(index) else { return }
        proofImages.remove(at: index)
    }

    private func saveCase() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            showEditorSignInPrompt = true
            return
        }
        let trimmedProvider = provider.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedCaseType = caseType.trimmingCharacters(in: .whitespacesAndNewlines)
        let resolvedLabName = CDLCaseLog.normalizedLabName(labName) ?? CDLCaseLog.defaultLabName
        let manualDeliveryMode = resolvedDeliveryModeValue
        let manualQueuedWalkoverDate = queuedWalkoverDate
        let resolvedStatus = resolvedManualStatus()

        guard !trimmedProvider.isEmpty else {
            saveAlertMessage = "Provider is required."
            return
        }
        guard !trimmedCaseType.isEmpty else {
            saveAlertMessage = "Case type is required."
            return
        }
        if requiresPhotoBeforeSave, !hasProofPhotos {
            saveAlertMessage = "Add a case photo before saving incoming cases and non-digital outgoing cases."
            return
        }

        let productValue = product.isEmpty ? nil : product
        let storedCaseType = CDLCaseClassificationService.reportableCaseMixLabel(
            product: productValue,
            caseType: trimmedCaseType
        ) ?? trimmedCaseType

        let row = CDLCaseLog(
            direction: direction,
            status: resolvedStatus,
            provider: trimmedProvider,
            patientId: patientId,
            caseType: storedCaseType,
            priority: priority,
            sentToCdlAt: direction == "Outgoing" && manualQueuedWalkoverDate == nil ? sentToCDL : nil,
            receivedFromCdlAt: direction == "Incoming" ? .now : nil,
            completedAt: resolvedStatus.lowercased() == "completed" ? .now : nil,
            notes: nil,
            label: labelFromPatientId(patientId),
            digitalCase: digital,
            deliveryMode: manualDeliveryMode,
            labName: resolvedLabName,
            product: productValue,
            requestedReturnDate: requestedReturn,
            nextWalkoverDate: manualQueuedWalkoverDate
        )
        var attachmentFilenames: [String] = []
        for image in proofImages {
            if let filename = ImageStorageService.shared.save(image: image, for: row.id) {
                attachmentFilenames.append(filename)
            }
        }
        if !attachmentFilenames.isEmpty {
            row.attachments = attachmentFilenames
        }
        let photoKind: CDLCasePhotoKind = direction == "Incoming" ? .received : .outgoing
        let photoRecordedAt = Date()
        for filename in attachmentFilenames {
            CDLCasePhotoRecordService.appendRecord(
                filename: filename,
                kind: photoKind,
                recordedAt: photoRecordedAt,
                to: row
            )
        }

        CDLCaseQualityService.applyReviewFlag(to: row)
        modelContext.insert(row)
        _ = PatientCaseLinker.ensurePatientExists(for: row, in: modelContext)

        do {
            try modelContext.save()
        } catch {
            modelContext.delete(row)
            for filename in attachmentFilenames {
                ImageStorageService.shared.delete(filename: filename)
            }
            saveAlertMessage = "Failed to save case: \(error.localizedDescription)"
            return
        }
        WebCDLSyncChangeTracker.recordUpsert(row: row)

        let photoAuditLabel = photoKind == .received ? "receive" : "send"
        for filename in attachmentFilenames {
            CDLCaseAuditService.log(action: "attachment", row: row, details: "Added \(photoAuditLabel) photo \(filename)", actor: auditActor)
        }
        CDLCaseAuditService.log(
            action: "created",
            row: row,
            details: manualQueuedWalkoverDate == nil
                ? "Created case manually"
                : "Created case manually and queued it for walkover",
            actor: auditActor
        )
        SheetsService.shared.autoPostIfEnabled(row: row)
        dismiss()
    }

    private var requestedReturnWarning: CDLRequestedTurnaroundWarning? {
        guard direction == "Outgoing" else { return nil }
        let sent = isQueuedWalkoverCase ? Date() : sentToCDL
        return turnaroundPolicy.requestedReturnWarning(
            caseType: caseType,
            product: product,
            sentToCdlAt: sent,
            requestedReturnDate: requestedReturn,
            comparisonRows: existingRows
        )
    }

    private func syncAddCaseDeliveryDefaults() {
        if let resolvedDeliveryModeValue {
            deliveryMode = resolvedDeliveryModeValue
        } else if direction == "Outgoing" {
            deliveryMode = ""
        }

        let normalizedStatus = status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard direction == "Outgoing" else { return }

        if isQueuedWalkoverCase {
            if normalizedStatus == "at-cdl" {
                status = "intake"
            }
            return
        }

        if normalizedStatus == "intake" {
            status = "at-CDL"
        }
    }

    private func resolvedManualStatus() -> String {
        guard direction == "Outgoing", isQueuedWalkoverCase else { return status }
        let normalizedStatus = status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return normalizedStatus == "at-cdl" ? "intake" : status
    }
}

struct ImportPaperworkSheet: View {
    private enum ImportCameraTarget {
        case paperwork
        case casePhoto
    }

    var onOpenReceiveForDuplicate: ((String) -> Void)? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var existingRows: [CDLCaseLog]
    @StateObject private var aiProxy = AIProxyClient.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared

    @State private var pickedItems: [PhotosPickerItem] = []
    @State private var pickedCasePhotoItem: PhotosPickerItem?
    @State private var uiImage: UIImage?
    @State private var supplementalImages: [UIImage] = []
    @State private var casePhotoImage: UIImage?
    @State private var suppressNextEmptyPickedSelection = false
    @State private var parsing: Bool = false
    @State private var importWorkGate = ImportWorkRevisionGate()
    @State private var importLoadTask: Task<Void, Never>?
    @State private var importParseTask: Task<Void, Never>?
    @State private var casePhotoLoadRevision = UUID()
    @State private var casePhotoLoadTask: Task<Void, Never>?
    @State private var parseResult: CDLParseResult?
    @State private var ocrText: String = ""
    @State private var recordDirection: String = "Outgoing"
    @State private var showCamera: Bool = false
    @State private var cameraTarget: ImportCameraTarget = .paperwork
    @State private var cameraAlertMessage: String?
    @State private var saveAlertMessage: String?
    @State private var showEditorSignInPrompt = false
    @State private var paperworkReview: CDLCaseReceiveService.PaperworkReview?
    @State private var saveSuccessMessage: String?

    @State private var draftPatientId: String = ""
    @State private var draftDoctor: String = ""
    @State private var draftCaseType: String = ""
    @State private var draftProduct: String = ""
    @State private var draftLabName: String = CDLCaseLog.defaultLabName
    @State private var draftTooth: String = ""
    @State private var draftShade: String = ""
    @State private var draftDocCaseId: String = ""
    @State private var draftDoctorNumber: String = ""
    @State private var draftDigitalCase: Bool = false
    @State private var draftRequestedReturnEnabled: Bool = false
    @State private var draftRequestedReturnDate: Date = .now
    @State private var aiEnhancing: Bool = false
    @State private var aiRequestRevision = UUID()
    @State private var aiEnhancementTask: Task<Void, Never>?
    @State private var aiEnhancementMessage: String?
    @State private var aiFailureMessage: String?
    @State private var aiRetryAvailable: Bool = false
    @State private var aiFieldMetadata: [AIExtractionField: AIExtractionFieldMetadata] = [:]
    @State private var aiSuggestedFieldValues: [AIExtractionField: String] = [:]
    @State private var duplicateCaseNumberForReceive: String?
    @State private var keepImporterOpenAfterSave: Bool = false
    @State private var importedIncomingDisposition: CDLReceiveDisposition = .completed
    @State private var importedIncomingNote: String = ""
    @State private var draftPatientIdentityHint: PatientIdentityHint?
    @State private var patientIdentityConflictMessage: String?

    private struct RedoDetection {
        let isRedo: Bool
        let reasons: [String]
    }

    private var requiresPhotoForCurrentDraft: Bool {
        recordDirection == "Incoming" || (recordDirection == "Outgoing" && !draftDigitalCase)
    }

    private var missingRequiredPhoto: Bool {
        requiresPhotoForCurrentDraft && casePhotoImage == nil
    }

    var body: some View {
        withSavedAlert(
            on: withSaveBlockedAlert(
                on: withCameraUnavailableAlert(
                    on: withCameraSheet(
                        on: withPickedImageHandler(
                            on: baseImporterView
                        )
                    )
                )
            )
        )
        .caseLabSignInPrompt(isPresented: $showEditorSignInPrompt)
    }

    private var baseImporterView: some View {
        NavigationStack {
            importerForm
                .navigationTitle("Import Paperwork")
                .toolbar { importerToolbar }
                .navigationDestination(isPresented: Binding(
                    get: { paperworkReview != nil },
                    set: { if !$0 { paperworkReview = nil } }
                )) {
                    paperworkChoiceList
                }
        }
        .onDisappear {
            invalidateImportWork()
        }
    }

    private var paperworkChoiceList: some View {
        List {
            if let review = paperworkReview {
                if review.hasIndistinguishableCases {
                    Text("Matching cases have identical details. Resolve the duplicate in Cases before saving this paperwork.")
                } else if review.candidates.isEmpty && !review.canCreate {
                    Text("This case number already exists and no matching case is awaiting receipt.")
                } else if review.matchesChanged {
                    Text("Matching case details changed. Review the current choices before saving.")
                } else {
                    Text("Compare the full case number and patient ID with the paperwork.")
                }
                ForEach(review.candidates) { candidate in
                    Button {
                        savePaperworkChoice(.existing(candidate))
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(candidate.title)
                            Text(candidate.details)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if review.canCreate {
                    Button("Create as new case") {
                        savePaperworkChoice(.createNew)
                    }
                }
            }
        }
        .navigationTitle("Choose a case")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var cameraUnavailablePresented: Binding<Bool> {
        Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )
    }

    private var saveBlockedPresented: Binding<Bool> {
        Binding(
            get: { saveAlertMessage != nil },
            set: {
                if !$0 {
                    saveAlertMessage = nil
                    duplicateCaseNumberForReceive = nil
                }
            }
        )
    }

    private var saveSuccessPresented: Binding<Bool> {
        Binding(
            get: { saveSuccessMessage != nil },
            set: { if !$0 { saveSuccessMessage = nil } }
        )
    }

    private func withPickedImageHandler<Content: View>(on content: Content) -> some View {
        content.onChange(of: pickedItems) { _, items in
            if items.isEmpty {
                if suppressNextEmptyPickedSelection {
                    suppressNextEmptyPickedSelection = false
                } else {
                    // A user-cleared picker selection must not let its already-running
                    // transfer overwrite the current draft. Camera capture clears this
                    // binding programmatically and is handled by the guarded branch above.
                    invalidateImportWork()
                }
            } else {
                beginSelectedImageLoad(items: items)
            }
        }
        .onChange(of: pickedCasePhotoItem) { _, _ in
            beginSelectedCasePhotoLoad(item: pickedCasePhotoItem)
        }
    }

    private func withCameraSheet<Content: View>(on content: Content) -> some View {
        content.sheet(isPresented: $showCamera) {
            cameraSheetView
        }
    }

    private var cameraSheetView: some View {
        CameraImagePicker { image in
            showCamera = false
            switch cameraTarget {
            case .paperwork:
                let existingImages = allImportImages()
                if existingImages.isEmpty {
                    uiImage = image
                    supplementalImages = []
                } else {
                    let combinedImages = existingImages + [image]
                    uiImage = combinedImages.first
                    supplementalImages = Array(combinedImages.dropFirst())
                }
                if !pickedItems.isEmpty {
                    suppressNextEmptyPickedSelection = true
                    pickedItems = []
                }
                parseResult = nil
                ocrText = ""
                beginParse(images: allImportImages())
            case .casePhoto:
                invalidateCasePhotoLoad()
                casePhotoImage = image
                pickedCasePhotoItem = nil
            }
        } onCancel: {
            showCamera = false
        }
        .ignoresSafeArea()
    }

    private func withCameraUnavailableAlert<Content: View>(on content: Content) -> some View {
        content.alert("Camera unavailable", isPresented: cameraUnavailablePresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
    }

    private func withSaveBlockedAlert<Content: View>(on content: Content) -> some View {
        content.alert("Save blocked", isPresented: saveBlockedPresented) {
            if let duplicateCaseNumberForReceive,
               !duplicateCaseNumberForReceive.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Button("Open Receive Screen") {
                    onOpenReceiveForDuplicate?(duplicateCaseNumberForReceive)
                    saveAlertMessage = nil
                    self.duplicateCaseNumberForReceive = nil
                }
            }
            Button("OK", role: .cancel) {}
        } message: {
            Text(saveAlertMessage ?? "")
        }
    }

    private func withSavedAlert<Content: View>(on content: Content) -> some View {
        content.alert("Saved", isPresented: saveSuccessPresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(saveSuccessMessage ?? "")
        }
    }

    @ViewBuilder
    private var importerForm: some View {
        Form {
            photoSection

            if let res = parseResult {
                if requiresPhotoForCurrentDraft {
                    casePhotoSection
                }
                parsedSection(for: res)
                ocrPreviewSection(for: res)

                Toggle("Keep importer open for next case", isOn: $keepImporterOpenAfterSave)
                    .font(.caption)

                Button("Save case") {
                    saveParsedCase(result: res)
                }
                .disabled(parsing || missingRequiredPhoto || importSaveBlockedReason(for: res) != nil)
            }
        }
        .clinicScreenSurface()
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom) {
            if parseResult != nil, missingRequiredPhoto {
                Button {
                    presentCamera(for: .casePhoto)
                } label: {
                    Label("Take required case photo", systemImage: "camera.fill")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .padding(.horizontal)
                .padding(.vertical, 8)
                .background(.ultraThinMaterial)
                .accessibilityIdentifier("import.takeRequiredCasePhoto")
            }
        }
    }

    @ViewBuilder
    private var photoSection: some View {
        Section("Paperwork for OCR/AI") {
            Button {
                presentCamera(for: .paperwork)
            } label: {
                Label(allImportImages().isEmpty ? "Scan paperwork" : "Scan another paperwork page", systemImage: "camera")
            }
            .buttonStyle(.borderedProminent)
            PhotosPicker(selection: $pickedItems, maxSelectionCount: 6, matching: .images) {
                Label("Choose paperwork photo(s)", systemImage: "photo.on.rectangle")
            }
            Text("Tip: select all RX pages for one case before parsing so OCR/AI can use the full paperwork.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            if let img = uiImage {
                Image(uiImage: img)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 220)
            }
            if !supplementalImages.isEmpty {
                Text("Additional pages selected: \(supplementalImages.count)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            Text("RX/work-ticket images are used for OCR/AI only and are not stored with the case.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var casePhotoSection: some View {
        Section("Case photo (saved with case)") {
            if casePhotoImage == nil {
                Button {
                    presentCamera(for: .casePhoto)
                } label: {
                    Label("Take required case photo", systemImage: "camera")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
            } else {
                Button {
                    presentCamera(for: .casePhoto)
                } label: {
                    Label("Retake case photo", systemImage: "camera")
                }
                .buttonStyle(.bordered)
            }

            PhotosPicker(selection: $pickedCasePhotoItem, matching: .images) {
                Label("Choose case photo", systemImage: "photo.on.rectangle")
            }

            if let image = casePhotoImage {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 220)
                Text("This operational case photo is saved with the case record.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else if missingRequiredPhoto {
                Text("A saved case photo is required before save for incoming and non-digital outgoing cases.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
        }
    }

    @ViewBuilder
    private func parsedSection(for result: CDLParseResult) -> some View {
        Section("Parsed") {
            if aiEnhancing {
                HStack(spacing: 8) {
                    ProgressView()
                    Text("AI enhancing missing fields...")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            if let aiEnhancementMessage {
                Text(aiEnhancementMessage)
                    .font(.caption)
                    .foregroundStyle(patientReviewWarning == nil ? ClinicVAColor.statusCompleted : ClinicVAColor.statusDueSoon)
            }
            if let aiFailureMessage {
                VStack(alignment: .leading, spacing: 8) {
                    Text(aiFailureMessage)
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                    if aiRetryAvailable, !aiEnhancing {
                        Button(action: retryAIEnhancement) {
                            Label("Retry AI enhancement", systemImage: "arrow.clockwise")
                        }
                        .buttonStyle(.bordered)
                        .accessibilityIdentifier("import.retryAIEnhancement")
                    }
                }
            }
            if let blockingIssue = importSaveBlockedReason(for: result) {
                Text(blockingIssue)
                    .font(.caption)
                    .foregroundStyle(ClinicVAColor.statusLate)
            }

            TextField("Patient ID", text: Binding(
                get: { draftPatientId },
                set: { draftPatientId = $0; patientIdentityConflictMessage = nil }
            ))
            aiBadge(.patientID)
            if let patientReviewWarning {
                Text(patientReviewWarning)
                    .font(.caption)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
                    .accessibilityIdentifier("import.patientReviewWarning")
                if patientIdentityConflictMessage != nil, canonicalPatientId(draftPatientId) != nil {
                    Button("I checked this patient ID against the script") {
                        patientIdentityConflictMessage = nil
                    }
                }
            }
            TextField("CN number", text: $draftDocCaseId)
                .textInputAutocapitalization(.characters)
                .accessibilityLabel("Case number (CN)")
            TextField("DOC number (optional)", text: $draftDoctorNumber)
                .textInputAutocapitalization(.characters)
                .accessibilityLabel("Doctor number (DOC)")
            TextField("Doctor", text: $draftDoctor)
            aiBadge(.doctor)
            ClinicLabField(labName: $draftLabName)
            TextField("Product", text: $draftProduct)
            aiBadge(.product)
            TextField("Case type", text: $draftCaseType)
            aiBadge(.caseType)
            TextField("Tooth", text: $draftTooth)
            aiBadge(.tooth)
            TextField("Shade", text: $draftShade)
            aiBadge(.shade)
            Toggle("Digital", isOn: $draftDigitalCase)
            Toggle("Has requested return date", isOn: $draftRequestedReturnEnabled)
            if draftRequestedReturnEnabled {
                DatePicker("Return", selection: $draftRequestedReturnDate, displayedComponents: .date)
                if let warning = importRequestedReturnWarning {
                    Text(warning.message)
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
            }
            Picker("Record as", selection: $recordDirection) {
                Text("Outgoing (sent to lab)").tag("Outgoing")
                Text("Incoming (received from lab)").tag("Incoming")
            }
            if recordDirection == "Incoming" {
                Picker("Incoming outcome", selection: $importedIncomingDisposition) {
                    ForEach(CDLReceiveDisposition.allCases) { disposition in
                        Text(disposition.pickerLabel).tag(disposition)
                    }
                }
                .pickerStyle(.segmented)
                TextField(
                    importedIncomingDisposition.requiresNote ? "Why did the lab return it?" : "Optional receive note",
                    text: $importedIncomingNote,
                    axis: .vertical
                )
                if importedIncomingDisposition == .returned {
                    Text("Use Returned when the case came back but still needs office action before it goes out again.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if missingRequiredPhoto {
                Text("Take or choose a saved case photo before saving this case.")
                    .font(.caption)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            let issues = currentDraftIssues()
            if !issues.isEmpty {
                ForEach(issues, id: \.self) { issue in
                    Text(issue).foregroundStyle(ClinicVAColor.statusDueSoon).font(.caption)
                }
            }
            if let warning = result.warning {
                Text(warning).foregroundStyle(ClinicVAColor.statusDueSoon).font(.caption)
            }
        }
    }

    @ViewBuilder
    private func ocrPreviewSection(for result: CDLParseResult) -> some View {
        Section("OCR text preview") {
            TextEditor(text: .constant(ocrText.isEmpty ? (result.ocrTextRaw ?? "") : ocrText))
                .font(.caption.monospaced())
                .frame(minHeight: 140)
            Text("Privacy: RX photo and full OCR text are not stored after save.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    @ToolbarContentBuilder
    private var importerToolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .confirmationAction) {
            if let result = parseResult {
                Button("Save") {
                    saveParsedCase(result: result)
                }
                .disabled(parsing || missingRequiredPhoto || importSaveBlockedReason(for: result) != nil)
            }
            Button(parsing ? "Parsing..." : (aiEnhancing ? "AI checking..." : "Parse")) {
                beginParse(images: allImportImages())
            }
            .disabled(uiImage == nil || parsing || aiEnhancing)
        }
        ToolbarItem(placement: .cancellationAction) {
            Button("Close") {
                invalidateImportWork()
                dismiss()
            }
        }
    }

    private func presentCamera(for target: ImportCameraTarget) {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        cameraTarget = target
        showCamera = true
    }

    private func savePaperworkChoice(_ choice: CDLCaseReceiveService.PaperworkChoice) {
        guard let result = parseResult else {
            paperworkReview = nil
            return
        }
        saveParsedCase(result: result, choice: choice)
    }

    private func saveParsedCase(result: CDLParseResult, choice: CDLCaseReceiveService.PaperworkChoice? = nil) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            showEditorSignInPrompt = true
            return
        }
        var nextPaperworkReview: CDLCaseReceiveService.PaperworkReview? = nil
        defer { paperworkReview = nextPaperworkReview }
        if let blockingIssue = importSaveBlockedReason(for: result) {
            saveAlertMessage = blockingIssue
            return
        }
        if let patientReviewWarning {
            saveAlertMessage = patientReviewWarning
            return
        }
        // Saving takes the fields as they stand now; a late AI reply must not
        // rewrite a draft that has already been committed.
        invalidateImportWork()
        let isOutgoing = recordDirection == "Outgoing"
        let requiresPhotoBeforeSave = !isOutgoing || (isOutgoing && !draftDigitalCase)
        let incomingDisposition = importedIncomingDisposition
        let incomingNote = importedIncomingNote
        let patientId = canonicalPatientId(cleanString(draftPatientId))
        let doctor = cleanString(draftDoctor) ?? "Dr"
        let product = cleanString(draftProduct)
        let importedRxInstructions = cleanString(result.rxInstructionsRaw) ?? cleanString(result.ocrTextRaw)
        let importedChartingNotes = cleanString(result.chartingNotesRaw)
        let caseType = CDLCaseClassificationService.reportableCaseMixLabel(product: product, caseType: draftCaseType)
            ?? "Unspecified"
        let labName = CDLCaseLog.normalizedLabName(draftLabName) ?? CDLCaseLog.defaultLabName
        let tooth = cleanString(draftTooth)
        let shade = cleanString(draftShade)
        let docCaseID = CDLDocumentIdentifierService.normalizedCaseNumber(draftDocCaseId)
        let requestedReturn = draftRequestedReturnEnabled ? draftRequestedReturnDate : nil
        let outgoingDeliveryMode = resolvedDeliveryMode(
            existingValue: nil,
            direction: recordDirection,
            digitalCase: draftDigitalCase
        )
        let queuedWalkoverDate = (isOutgoing && CDLCaseLog.isWalkoverDeliveryMode(outgoingDeliveryMode))
            ? CDLWalkoverBatchService.suggestedWalkoverDate(from: .now)
            : nil

        if requiresPhotoBeforeSave, casePhotoImage == nil {
            saveAlertMessage = "Add a case photo before saving incoming cases and non-digital outgoing cases."
            return
        }
        if !isOutgoing, incomingDisposition.requiresNote,
           incomingNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            saveAlertMessage = "Add a note explaining why the lab returned this case."
            return
        }
        guard let patientId, !patientId.contains("UNKNOWN"), !patientId.hasPrefix("LAST,"),
              !hasBlockedPatientToken(patientId) else {
            saveAlertMessage = "Patient name could not be parsed. Enter Patient ID as LAST, X1234."
            return
        }

        if isOutgoing, let incomingCaseID = CDLDocumentIdentifierService.legacyFlattenedCaseKey(docCaseID) {
            let duplicates = existingRows.filter { CDLDocumentIdentifierService.legacyFlattenedCaseKey($0.docCaseId) == incomingCaseID }
            if !duplicates.isEmpty {
                let duplicateCaseNumber = docCaseID ?? incomingCaseID
                duplicateCaseNumberForReceive = duplicateCaseNumber
                saveAlertMessage = "This case number already exists. Nothing was saved or received. Choose Open Receive Screen only if this is actually the returning case."
                return
            }
        }
        if !isOutgoing {
            let match: CDLCaseReceiveService.PaperworkMatch
            do {
                match = try CDLCaseReceiveService.incomingPaperworkMatch(
                    caseNumber: draftDocCaseId, patientID: patientId, choice: choice, in: modelContext
                )
            } catch CDLCaseReceiveService.ReceiveError.caseUnavailable {
                saveAlertMessage = "This case is no longer available for Receive. Verify the case number before saving."
                return
            } catch {
                saveAlertMessage = error.localizedDescription
                return
            }
            switch match {
            case .createNew:
                break
            case let .review(review):
                nextPaperworkReview = review
                return
            case let .existing(existing, receiptContext):
                let resolvedProduct = product ?? cleanString(existing.product)
                if resolvedProduct == nil {
                    saveAlertMessage = "Product could not be parsed. Please fill Product before saving."
                    return
                }

                var paperwork = CDLCaseReceiveService.PaperworkFields(row: existing)
                paperwork.provider = doctor
                paperwork.patientId = patientId
                paperwork.caseType = caseType
                paperwork.label = labelFromPatientId(paperwork.patientId)
                paperwork.digitalCase = draftDigitalCase
                paperwork.labName = labName
                if choice == nil {
                    paperwork.docCaseId = docCaseID ?? paperwork.docCaseId
                }
                paperwork.doctorNumber = CDLDocumentIdentifierService.storedDoctorNumber(draftDoctorNumber) ?? paperwork.doctorNumber
                paperwork.product = resolvedProduct
                paperwork.tooth = tooth ?? paperwork.tooth
                paperwork.shade = shade ?? paperwork.shade
                paperwork.requestedReturnDate = requestedReturn ?? paperwork.requestedReturnDate
                paperwork.rxInstructionsRaw = importedRxInstructions ?? paperwork.rxInstructionsRaw
                paperwork.chartingNotesRaw = importedChartingNotes ?? paperwork.chartingNotesRaw
                let receipt: CDLCaseReceiveService.SavedReturn
                do {
                    receipt = try CDLCaseReceiveService.saveReturn(
                        .full(incomingDisposition), to: existing, receivedAt: .now, note: incomingNote,
                        proofImage: casePhotoImage, paperwork: paperwork,
                        patientFirstNameHint: result.patientFirstName, in: receiptContext
                    )
                } catch {
                    AppHaptics.error()
                    saveAlertMessage = "Failed to update matching case: \(error.localizedDescription)"
                    return
                }
                let received = receipt.row
                let before = receipt.before
                CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: received.status)
                recordPersistedAIHumanReview()
                WebCDLSyncChangeTracker.recordUpsert(row: received)
                if let savedCasePhoto = receipt.photo {
                    CDLCaseAuditService.log(action: "attachment", row: received, details: "Added receive photo \(savedCasePhoto)", actor: auditActor)
                }
                let summary = CDLCaseAuditService.changeSummary(from: before, to: received)
                CDLCaseAuditService.log(action: "import-updated", row: received, details: summary.isEmpty ? "Incoming scan applied to existing case" : summary, actor: auditActor)
                SheetsService.shared.autoPostIfEnabled(row: received)
                showSaveSuccess(
                    incomingDisposition == .completed
                        ? "Updated existing case and marked it received."
                        : "Updated existing case and kept it open for follow-up."
                )
                return
            }
        }

        if product == nil {
            saveAlertMessage = "Product could not be parsed. Please fill Product before saving."
            return
        }

        let redoDetection = detectRedo(
            result: result,
            isOutgoing: isOutgoing,
            patientId: patientId,
            doctor: doctor,
            caseType: caseType,
            product: product,
            docCaseID: docCaseID
        )

        let row = CDLCaseLog(
            direction: isOutgoing ? "Outgoing" : "Incoming",
            status: isOutgoing
                ? (draftDigitalCase
                    ? (redoDetection.isRedo ? "rework" : "at-CDL")
                    : (redoDetection.isRedo ? "rework" : "intake"))
                : "intake",
            provider: doctor,
            patientId: patientId,
            caseType: caseType,
            priority: "routine",
            sentToCdlAt: isOutgoing && draftDigitalCase ? .now : nil,
            label: labelFromPatientId(patientId),
            digitalCase: draftDigitalCase,
            deliveryMode: outgoingDeliveryMode,
            labName: labName,
            docCaseId: docCaseID,
            product: product,
            tooth: tooth,
            shade: shade,
            requestedReturnDate: requestedReturn,
            nextWalkoverDate: queuedWalkoverDate,
            rxInstructionsRaw: importedRxInstructions,
            chartingNotesRaw: importedChartingNotes,
            needsReview: result.needsReview ?? false
        )
        row.doctorNumber = CDLDocumentIdentifierService.storedDoctorNumber(draftDoctorNumber)
        let savedCasePhoto: String?
        if isOutgoing {
            modelContext.insert(row)
            CDLCaseQualityService.applyReviewFlag(to: row)
            savedCasePhoto = saveCasePhoto(for: row.id)
            if let savedCasePhoto {
                row.attachments = [savedCasePhoto]
                CDLCasePhotoRecordService.appendRecord(filename: savedCasePhoto, kind: .outgoing, recordedAt: .now, to: row)
            }
            _ = PatientCaseLinker.ensurePatientExists(for: row, firstNameHint: result.patientFirstName, in: modelContext)
            guard persistContext(or: "Failed to save imported case") else {
                modelContext.delete(row)
                if let savedCasePhoto {
                    ImageStorageService.shared.delete(filename: savedCasePhoto)
                }
                return
            }
        } else {
            do {
                let outcome = try CDLCaseReceiveService.saveNewIncomingReturn(
                    incomingDisposition, to: row, receivedAt: .now, note: incomingNote,
                    proofImage: casePhotoImage, patientFirstNameHint: result.patientFirstName, in: modelContext
                )
                switch outcome {
                case let .saved(photo):
                    savedCasePhoto = photo
                case let .review(review):
                    nextPaperworkReview = review
                    return
                }
            } catch {
                AppHaptics.error()
                saveAlertMessage = "Failed to save imported case: \(error.localizedDescription)"
                return
            }
        }
        let qualityIssues = CDLCaseQualityService.issues(for: row)
        recordPersistedAIHumanReview()
        WebCDLSyncChangeTracker.recordUpsert(row: row)
        if let savedCasePhoto {
            let attachmentLabel = isOutgoing ? "Added send photo \(savedCasePhoto)" : "Added receive photo \(savedCasePhoto)"
            CDLCaseAuditService.log(action: "attachment", row: row, details: attachmentLabel, actor: auditActor)
        }
        var auditDetails = qualityIssues.isEmpty
            ? "Imported new case from paperwork"
            : "Imported with review flags: \(qualityIssues.joined(separator: ", "))"
        if redoDetection.isRedo {
            let reasonText = redoDetection.reasons.joined(separator: "; ")
            auditDetails += " | Auto-tagged as rework"
            if !reasonText.isEmpty {
                auditDetails += " (\(reasonText))"
            }
        }
        if isOutgoing && !draftDigitalCase {
            auditDetails += " | Queued for walkover"
        }
        CDLCaseAuditService.log(action: "import-created", row: row, details: auditDetails, actor: auditActor)
        SheetsService.shared.autoPostIfEnabled(row: row)
        if isOutgoing && !draftDigitalCase {
            showSaveSuccess(
                redoDetection.isRedo
                    ? "Saved new case, auto-tagged as rework, and queued it for walkover."
                    : "Saved new case and queued it for walkover."
            )
        } else if redoDetection.isRedo {
            showSaveSuccess("Saved new case and auto-tagged as rework.")
        } else if !isOutgoing, incomingDisposition == .returned {
            showSaveSuccess("Saved incoming case and kept it open for follow-up.")
        } else {
            showSaveSuccess("Saved new case.")
        }
    }

    private func cleanString(_ value: String?) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private func importSaveBlockedReason(for result: CDLParseResult) -> String? {
        if let issue = cleanString(result.blockingIssue) { return issue }
        guard CDLDocumentIdentifierService.normalizedCaseNumber(draftDocCaseId) != nil else {
            return "Enter the CN case number from the prescription or barcode. Keep the DOC doctor number on its separate line; do not guess an unreadable suffix."
        }
        return nil
    }

    private func hasBlockedPatientToken(_ patientId: String?) -> Bool {
        guard let patientId else { return true }
        let upper = patientId.uppercased()
        let parts = upper.split(separator: ",").map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
        guard let last = parts.first, !last.isEmpty else { return true }
        let blocked: Set<String> = [
            "SHIP", "DATE", "DOCTOR", "PATIENT", "REQUESTED", "RETURN", "DIGITAL", "CASE",
            "DENTAL", "ELIGIBILITY", "CLASS", "FROM", "TO", "CENTRAL", "LABORATORY",
            "UPPER", "LOWER", "RIGHT", "LEFT", "CHARTING", "NOTES", "DOCUMENTS", "ATTACHED",
            "SIGNATURE", "LICENSE", "ENCLOSURES"
        ]
        return blocked.contains(last)
    }

    private func normalizedPatientKey(_ value: String?) -> String? {
        guard let value else { return nil }
        let upper = value.uppercased()
        let digits = String(upper.filter(\.isNumber).suffix(4))
        guard digits.count == 4 else { return nil }
        let letters = upper.filter { $0.isLetter || $0 == "," }
        let parts = letters.split(separator: ",").map { String($0) }
        guard let last = parts.first?.trimmingCharacters(in: .whitespacesAndNewlines), !last.isEmpty else {
            return nil
        }
        return "\(last)|\(digits)"
    }

    private func detectRedo(
        result: CDLParseResult,
        isOutgoing: Bool,
        patientId: String?,
        doctor: String?,
        caseType: String?,
        product: String?,
        docCaseID: String?
    ) -> RedoDetection {
        guard isOutgoing else {
            return RedoDetection(isRedo: false, reasons: [])
        }

        let hasKeywordSignal = containsRedoKeyword(in: result)
        guard hasKeywordSignal else {
            return RedoDetection(isRedo: false, reasons: [])
        }

        var reasons: [String] = []
        reasons.append("redo/remake keyword detected in RX text")

        if let previousCase = recentSimilarCompletedCase(
            patientId: patientId,
            doctor: doctor,
            caseType: caseType,
            product: product,
            excludingCaseID: docCaseID
        ) {
            let reference = cleanString(previousCase.docCaseId) ?? previousCase.patientId
            reasons.append("recent completed similar case found (\(reference))")
        }

        return RedoDetection(isRedo: true, reasons: reasons)
    }

    private func containsRedoKeyword(in result: CDLParseResult) -> Bool {
        let candidates = [
            result.ocrTextRaw,
            result.rxInstructionsRaw,
            result.chartingNotesRaw,
            draftCaseType,
            draftProduct
        ]
        // Shared with report-time rework classification so intake tagging and
        // production counting can never drift apart.
        return candidates.contains { DoctorProductionStatsService.containsReworkKeyword($0) }
    }

    private func recentSimilarCompletedCase(
        patientId: String?,
        doctor: String?,
        caseType: String?,
        product: String?,
        excludingCaseID: String?
    ) -> CDLCaseLog? {
        guard let patientKey = normalizedPatientKey(patientId) else { return nil }
        let cutoff = Calendar.current.date(byAdding: .day, value: -90, to: .now) ?? .distantPast
        let targetDoctor = normalizedSimilarityToken(doctor)
        let targetCaseType = normalizedSimilarityToken(caseType)
        let targetProduct = normalizedSimilarityToken(product)
        let excludedCaseID = CDLDocumentIdentifierService.legacyFlattenedCaseKey(excludingCaseID)

        for row in existingRows {
            guard normalizedPatientKey(row.patientId) == patientKey else { continue }
            guard row.direction.lowercased() == "incoming" || row.status.lowercased() == "completed" else { continue }
            let closedAt = row.receivedFromCdlAt ?? row.completedAt ?? row.updatedAt
            guard closedAt >= cutoff else { continue }

            if let excludedCaseID,
               let rowCaseID = CDLDocumentIdentifierService.legacyFlattenedCaseKey(row.docCaseId),
               rowCaseID == excludedCaseID {
                continue
            }

            if let targetDoctor,
               let rowDoctor = normalizedSimilarityToken(row.provider),
               rowDoctor != targetDoctor {
                continue
            }

            let rowCaseType = normalizedSimilarityToken(row.caseType)
            let rowProduct = normalizedSimilarityToken(row.product)
            let caseTypeMatches = targetCaseType != nil && rowCaseType == targetCaseType
            let productMatches = targetProduct != nil && rowProduct == targetProduct
            if caseTypeMatches || productMatches {
                return row
            }
        }
        return nil
    }

    private func normalizedSimilarityToken(_ value: String?) -> String? {
        guard let value = cleanString(value) else { return nil }
        let normalized = value
            .lowercased()
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .joined()
        guard !normalized.isEmpty else { return nil }
        let ignored: Set<String> = [
            "case", "cc", "na", "n", "unknown", "dr", "doctor", "provider", "routine"
        ]
        return ignored.contains(normalized) ? nil : normalized
    }

    private func currentDraftIssues() -> [String] {
        let patientId = canonicalPatientId(cleanString(draftPatientId))
        let draftDeliveryMode = resolvedDeliveryMode(
            existingValue: nil,
            direction: recordDirection,
            digitalCase: draftDigitalCase
        )
        let queuedWalkoverDate = CDLCaseLog.isWalkoverDeliveryMode(draftDeliveryMode)
            ? CDLWalkoverBatchService.suggestedWalkoverDate(from: .now)
            : nil
        return CDLCaseQualityService.issues(
            direction: recordDirection,
            label: labelFromPatientId(patientId),
            patientId: patientId,
            provider: cleanString(draftDoctor),
            docCaseId: cleanString(draftDocCaseId),
            product: cleanString(draftProduct),
            caseType: CDLCaseClassificationService.reportableCaseMixLabel(product: cleanString(draftProduct), caseType: draftCaseType),
            requestedReturnDate: draftRequestedReturnEnabled ? draftRequestedReturnDate : nil,
            nextWalkoverDate: queuedWalkoverDate,
            sentToCdlAt: recordDirection == "Outgoing" && draftDigitalCase ? .now : nil,
            receivedFromCdlAt: recordDirection == "Incoming" ? .now : nil,
            deliveryMode: draftDeliveryMode
        )
    }

    private var importRequestedReturnWarning: CDLRequestedTurnaroundWarning? {
        guard recordDirection == "Outgoing", draftRequestedReturnEnabled else { return nil }
        let caseType = CDLCaseClassificationService.reportableCaseMixLabel(product: cleanString(draftProduct), caseType: draftCaseType)
            ?? draftCaseType
        return turnaroundPolicy.requestedReturnWarning(
            caseType: caseType,
            product: cleanString(draftProduct),
            sentToCdlAt: Date(),
            requestedReturnDate: draftRequestedReturnDate,
            comparisonRows: existingRows
        )
    }

    private func applyDraft(from result: CDLParseResult) {
        aiFieldMetadata = [:]
        aiSuggestedFieldValues = [:]
        let patientHint = CDLPatientIdentityReviewService.localHint(from: result)
        draftPatientIdentityHint = patientHint
        draftPatientId = patientHint?.draftFieldValue ?? ""
        patientIdentityConflictMessage = result.patientNameConflict
            ? "Patient-name readings disagree. Enter the name and last four digits from the script."
            : (result.patientIdentifierConflict
                ? "Patient identifier readings disagree. Check the last four digits against the script before saving."
                : nil)
        draftDoctor = result.doctor ?? ""
        draftProduct = result.product ?? ""
        draftCaseType = CDLCaseClassificationService.reportableCaseMixLabel(product: result.product, caseType: result.caseType)
            ?? ""
        draftTooth = result.tooth?.joined(separator: ", ") ?? ""
        draftShade = result.shade ?? ""
        draftDocCaseId = result.docCaseId ?? ""
        draftDoctorNumber = result.doctorNumber ?? ""
        draftDigitalCase = result.digitalCase ?? false
        if let date = result.requestedReturnDate {
            draftRequestedReturnEnabled = true
            draftRequestedReturnDate = date
        } else {
            draftRequestedReturnEnabled = false
        }
    }

    private var patientReviewWarning: String? {
        CDLPatientIdentityReviewService.reviewWarning(
            for: draftPatientId, conflict: patientIdentityConflictMessage
        )
    }

    @ViewBuilder
    private func aiBadge(_ field: AIExtractionField) -> some View {
        if let metadata = aiFieldMetadata[field], metadata.source == .ai {
            HStack(spacing: 8) {
                Text("AI")
                    .font(.caption2.weight(.semibold))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 4)
                    .background(ClinicVAColor.statusCompleted.opacity(0.18), in: Capsule())
                    .foregroundStyle(ClinicVAColor.statusCompleted)
                if let confidence = metadata.confidence {
                    Text("Confidence \(Int((max(0.0, min(1.0, confidence))) * 100))%")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Spacer()
            }
        }
    }

    private func fieldsNeedingAIFallback() -> [AIExtractionField] {
        let canonicalPatient = canonicalPatientId(cleanString(draftPatientId))
        let patientEvidenceText = currentPatientEvidenceText()
        let patientLooksWeak = canonicalPatient == nil
            || hasBlockedPatientToken(canonicalPatient)
            || (canonicalPatient?.uppercased().contains("UNKNOWN") ?? false)
            || (canonicalPatient?.uppercased().hasPrefix("LAST,") ?? false)
            || !PatientIdentityEvidenceService.hasVisibleEvidence(
                for: canonicalPatient,
                in: patientEvidenceText,
                requireInitialEvidence: true
            )

        let doctor = (cleanString(draftDoctor) ?? "").uppercased()
        let doctorLooksWeak = doctor.isEmpty || doctor == "DR" || doctor == "UNKNOWN"

        let draftCaseTypeForFallback = CDLCaseClassificationService.reportableCaseMixLabel(
            product: cleanString(draftProduct),
            caseType: draftCaseType
        )

        return AIExtractionPolicy.requiredFields(
            patientIDNeedsFallback: patientLooksWeak,
            doctorNeedsFallback: doctorLooksWeak,
            productNeedsFallback: cleanString(draftProduct) == nil,
            caseTypeNeedsFallback: draftCaseTypeForFallback == nil,
            toothNeedsFallback: cleanString(draftTooth) == nil,
            shadeNeedsFallback: !isStrongShade(cleanString(draftShade))
        )
    }

    private func isStrongShade(_ value: String?) -> Bool {
        guard let value = cleanString(value) else { return false }
        if firstMatchGroups(
            in: value,
            pattern: #"(?i)\b(?:A[1-4](?:\.5)?|B[1-4]|C[1-4]|D[2-4])\b"#
        ) != nil {
            return true
        }
        let normalized = value.lowercased()
        return normalized.contains("shade")
            || normalized.contains("stump")
            || normalized.contains("vita")
    }

    private func buildAIDraftFields() -> AIExtractionDraftFields {
        let patientEvidenceText = currentPatientEvidenceText()
        return AIExtractionDraftFields(
            patientID: PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: cleanString(draftPatientId),
                evidenceText: patientEvidenceText,
                fallback: draftPatientIdentityHint,
                patientFirstName: parseResult?.patientFirstName,
                requireInitialEvidence: true
            ),
            doctor: cleanString(draftDoctor),
            product: cleanString(draftProduct),
            caseType: CDLCaseClassificationService.reportableCaseMixLabel(product: cleanString(draftProduct), caseType: draftCaseType),
            tooth: cleanString(draftTooth),
            shade: cleanString(draftShade)
        )
    }

    private func applyAIResult(
        _ result: AIExtractionResult,
        patientAtRequest: String,
        parsedAtRequest: CDLParseResult
    ) -> Int {
        var applied = 0

        func apply(_ field: AIExtractionField, assign: (String) -> Bool) {
            guard let value = result.values[field]?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !value.isEmpty else { return }
            guard assign(value) else { return }
            aiFieldMetadata[field] = result.metadata[field] ?? AIExtractionFieldMetadata(source: .ai, confidence: nil)
            aiSuggestedFieldValues[field] = currentAIReviewValue(for: field) ?? value
            applied += 1
        }

        let review = CDLPatientIdentityReviewService.review(
            result, parsed: parsedAtRequest, patientAtRequest: patientAtRequest, currentPatient: draftPatientId
        )
        if let warning = review.warning {
            patientIdentityConflictMessage = warning
        }
        if let hint = review.hint, let value = hint.draftFieldValue {
            draftPatientId = value
            draftPatientIdentityHint = hint
            aiFieldMetadata[.patientID] = review.metadata
            aiSuggestedFieldValues[.patientID] = value
            applied += 1
        }
        apply(.doctor) { draftDoctor = $0; return true }
        apply(.product) { draftProduct = $0; return true }
        apply(.caseType) {
            guard let caseType = CDLCaseClassificationService.normalizedCaseType($0) else { return false }
            draftCaseType = caseType
            return true
        }
        apply(.tooth) { draftTooth = $0; return true }
        apply(.shade) { draftShade = normalizedImportedShade($0); return true }

        return applied
    }

    private func currentAIReviewValue(for field: AIExtractionField) -> String? {
        switch field {
        case .patientID: return draftPatientId
        case .doctor: return draftDoctor
        case .product: return draftProduct
        case .caseType: return draftCaseType
        case .tooth: return draftTooth
        case .shade: return draftShade
        }
    }

    private func recordPersistedAIHumanReview() {
        guard !aiSuggestedFieldValues.isEmpty else { return }
        var currentValues: [AIExtractionField: String] = [:]
        for field in AIExtractionField.allCases {
            currentValues[field] = currentAIReviewValue(for: field) ?? ""
        }
        let decisions = AIImportHumanDecisionClassifier.classify(
            suggestedValues: aiSuggestedFieldValues,
            currentValues: currentValues,
            metadata: aiFieldMetadata
        )
        aiSuggestedFieldValues = [:]
        aiFieldMetadata = [:]
        ImprovementInstrumentationService.recordAIHumanDecisions(decisions)
    }

    private func currentPatientEvidenceText(for result: CDLParseResult? = nil) -> String {
        let liveOCRText = ocrText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !liveOCRText.isEmpty {
            return liveOCRText
        }
        return (result?.ocrTextRaw ?? parseResult?.ocrTextRaw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func normalizedImportedShade(_ value: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return value }
        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)\b(A[1-4](?:\.5)?|B[1-4]|C[1-4]|D[2-4])\b"#
        ), let canonical = groups.first {
            return canonical.uppercased()
        }
        return trimmed.uppercased()
    }

    private func startAIEnhancement(
        ocrText: String,
        image: UIImage,
        parsed: CDLParseResult,
        importRevision: UUID
    ) {
        guard isCurrentImport(importRevision) else { return }
        cancelPendingAIEnhancement()
        let requiredFields = fieldsNeedingAIFallback()
        guard !requiredFields.isEmpty else { return }
        let requestRevision = UUID()
        aiRequestRevision = requestRevision
        let draftFields = buildAIDraftFields()
        let patientAtRequest = draftPatientId
        let task = Task {
            await enhanceWithAIIfNeeded(
                ocrText: ocrText,
                image: image,
                parsed: parsed,
                draftFields: draftFields,
                requiredFields: requiredFields,
                patientAtRequest: patientAtRequest,
                importRevision: importRevision,
                requestRevision: requestRevision
            )
        }
        aiEnhancementTask = task
    }

    private func enhanceWithAIIfNeeded(
        ocrText: String,
        image: UIImage,
        parsed: CDLParseResult,
        draftFields: AIExtractionDraftFields,
        requiredFields: [AIExtractionField],
        patientAtRequest: String,
        importRevision: UUID,
        requestRevision: UUID
    ) async {
        guard isCurrentAIRequest(importRevision: importRevision, requestRevision: requestRevision) else { return }
        aiRetryAvailable = false
        let workflowRunId = UUID()
        ImportTelemetryService.increment(ImportTelemetryService.parserMissingFields, by: requiredFields.count, workflowRunId: workflowRunId)

        guard aiProxy.fallbackEnabled else { return }
        guard aiProxy.endpointValidationMessage() == nil else { return }
        guard !aiProxy.endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        guard isCurrentAIRequest(importRevision: importRevision, requestRevision: requestRevision) else { return }

        aiEnhancing = true
        aiEnhancementMessage = nil
        aiFailureMessage = nil
        ImportTelemetryService.increment(ImportTelemetryService.aiFallbackInvoked, workflowRunId: workflowRunId)
        defer {
            if isCurrentAIRequest(importRevision: importRevision, requestRevision: requestRevision) {
                aiEnhancing = false
                aiEnhancementTask = nil
            }
        }

        let startedAt = Date()
        do {
            let result = try await aiProxy.extractFields(
                ocrText: ocrText,
                image: image,
                draftFields: draftFields,
                requiredFields: requiredFields
            )
            // A late response from a different image/import must not edit this draft.
            guard isCurrentAIRequest(importRevision: importRevision, requestRevision: requestRevision) else { return }
            let elapsed = aiElapsedLabel(since: startedAt)
            guard !result.isEmpty else {
                aiEnhancementMessage = "AI checked the image in \(elapsed) and returned no additional field updates."
                return
            }

            let appliedCount = applyAIResult(
                result,
                patientAtRequest: patientAtRequest,
                parsedAtRequest: parsed
            )
            if appliedCount > 0 {
                ImportTelemetryService.increment(ImportTelemetryService.aiFieldsApplied, by: appliedCount, workflowRunId: workflowRunId)
                aiEnhancementMessage = "AI enhanced \(appliedCount) field\(appliedCount == 1 ? "" : "s") in \(elapsed)."
            } else {
                aiEnhancementMessage = "AI responded in \(elapsed), but no usable values were returned."
            }
        } catch {
            guard isCurrentAIRequest(importRevision: importRevision, requestRevision: requestRevision) else { return }
            ImportTelemetryService.increment(ImportTelemetryService.aiFailed, workflowRunId: workflowRunId)
            aiRetryAvailable = AIProxyRequestPolicy.recommendsManualRetry(for: error)
            aiFailureMessage = "\(aiFailureText(for: error)) (after \(aiElapsedLabel(since: startedAt)))"
        }
    }

    private func retryAIEnhancement() {
        let text = ocrText.trimmingCharacters(in: .whitespacesAndNewlines)
        let images = allImportImages()
        guard !text.isEmpty,
              let image = aiReferenceImage(from: images),
              let parsed = parseResult,
              !aiEnhancing else { return }
        startAIEnhancement(
            ocrText: text,
            image: image,
            parsed: parsed,
            importRevision: importWorkGate.current
        )
    }

    /// Puts a number on "the AI takes too long" so slow runs can be diagnosed.
    private func aiElapsedLabel(since startedAt: Date) -> String {
        String(format: "%.1fs", Date().timeIntervalSince(startedAt))
    }

    private func aiFailureText(for error: Error) -> String {
        let detail: String
        if let proxyError = error as? AIProxyClientError {
            switch proxyError {
            case .disabled:
                detail = "AI fallback is disabled in Settings."
            case .missingEndpoint:
                detail = "AI proxy endpoint is not configured."
            case .invalidEndpoint:
                detail = "AI proxy endpoint URL is invalid."
            case .invalidImage:
                detail = "Image could not be prepared for AI enhancement."
            case let .badStatus(status):
                if status == 404 {
                    detail = "AI endpoint not found (HTTP 404). Verify URL ends with /v1/cdl/extract-fields."
                } else if status == 401 || status == 403 {
                    detail = "AI proxy authentication failed. Update the bearer token in Settings."
                } else if status == 503 {
                    detail = "AI proxy unavailable (HTTP 503). Check Render service and OPENAI_API_KEY."
                } else {
                    detail = "AI proxy returned HTTP \(status)."
                }
            case let .badStatusWithMessage(status, serverMessage):
                if status == 404 {
                    detail = "AI endpoint not found (HTTP 404). Verify URL ends with /v1/cdl/extract-fields."
                } else if status == 401 || status == 403 {
                    detail = "AI proxy authentication failed. Update the bearer token in Settings."
                } else if status == 503 {
                    detail = "AI proxy unavailable (HTTP 503). Check Render service and OPENAI_API_KEY."
                } else {
                    detail = serverMessage
                }
            case .requestTimedOut:
                detail = "AI connection or photo upload timed out before a response."
            case .networkUnavailable:
                detail = "No network route to AI proxy. Check endpoint host and phone access to /health."
            case .insecureTransportBlocked:
                detail = "AI proxy URL must use HTTPS on device builds."
            case .secureConnectionFailed:
                detail = "Secure connection to AI proxy failed."
            case .invalidResponse:
                detail = "AI proxy returned an invalid response."
            case .missingBearerToken:
                detail = "Saved AI proxy token is unavailable. Unlock the phone and try again; if it remains missing, re-enter it in Settings once."
            case .authenticationFailed:
                detail = "AI proxy authentication failed. Update the bearer token in Settings."
            }
        } else {
            detail = error.localizedDescription
        }
        return "\(detail) You can still edit fields manually."
    }

    private func beginSelectedImageLoad(items: [PhotosPickerItem]) {
        guard !items.isEmpty else { return }
        suppressNextEmptyPickedSelection = false
        let revision = invalidateImportWork()
        parseResult = nil
        ocrText = ""
        parsing = true
        let task = Task {
            await loadSelectedImages(items: items, revision: revision)
        }
        importLoadTask = task
    }

    private func loadSelectedImages(items: [PhotosPickerItem], revision: UUID) async {
        guard !items.isEmpty else { return }
        defer {
            if isCurrentImport(revision) {
                parsing = false
                importLoadTask = nil
            }
        }
        var images: [UIImage] = []
        for item in items {
            if let data = try? await item.loadTransferable(type: Data.self),
               let image = UIImage(data: data) {
                images.append(image)
            }
            guard isCurrentImport(revision) else { return }
        }
        guard isCurrentImport(revision), !images.isEmpty else { return }
        uiImage = images.first
        supplementalImages = Array(images.dropFirst())
        parseResult = nil
        ocrText = ""
        beginParse(images: images)
    }

    private func beginSelectedCasePhotoLoad(item: PhotosPickerItem?) {
        casePhotoLoadRevision = UUID()
        casePhotoLoadTask?.cancel()
        guard let item else { return }
        let importRevision = importWorkGate.current
        let photoRevision = casePhotoLoadRevision
        let task = Task {
            await loadSelectedCasePhoto(
                item: item,
                importRevision: importRevision,
                photoRevision: photoRevision
            )
        }
        casePhotoLoadTask = task
    }

    private func loadSelectedCasePhoto(
        item: PhotosPickerItem,
        importRevision: UUID,
        photoRevision: UUID
    ) async {
        if let data = try? await item.loadTransferable(type: Data.self),
           let image = UIImage(data: data),
           !Task.isCancelled,
           importWorkGate.isCurrent(importRevision),
           casePhotoLoadRevision == photoRevision {
            casePhotoImage = image
            casePhotoLoadTask = nil
        }
    }

    private func beginParse(images: [UIImage]) {
        guard !images.isEmpty else { return }
        let revision = invalidateImportWork()
        parsing = true
        let task = Task {
            await parse(images: images, revision: revision)
        }
        importParseTask = task
    }

    private func parse(images: [UIImage], revision: UUID) async {
        guard isCurrentImport(revision) else { return }
        parsing = true
        aiEnhancing = false
        aiEnhancementMessage = nil
        aiFailureMessage = nil
        aiRetryAvailable = false
        aiFieldMetadata = [:]
        aiSuggestedFieldValues = [:]
        defer {
            if isCurrentImport(revision) {
                parsing = false
                importParseTask = nil
            }
        }
        do {
            var ocrPages: [String] = []
            var identifierPages: [CDLDocumentIdentifierEvidence] = []
            var structuredPages: [[OCRLine]] = []
            for image in images {
                let document = try await OcrParser.recognizeDocument(in: image)
                guard isCurrentImport(revision) else { return }
                identifierPages.append(await CDLDocumentIdentifierScanService.read(in: image, documentLines: document.lines))
                guard isCurrentImport(revision) else { return }
                structuredPages.append(document.lines)
                let trimmed = document.text.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty {
                    ocrPages.append(trimmed)
                }
            }
            let text = ocrPages.joined(separator: "\n\n--- PAGE BREAK ---\n\n")
            guard isCurrentImport(revision) else { return }
            ocrText = text
            var parsed = CDLFreeTextParser.parse(text: text, ocrPages: structuredPages)
            let identifiers = CDLDocumentIdentifierScanService.resolve(identifierPages)
            parsed.docCaseId = identifiers.caseNumber
            parsed.doctorNumber = identifiers.doctorNumber
            guard isCurrentImport(revision) else { return }
            parseResult = parsed
            applyDraft(from: parsed)

            // OCR and the local parse are done, so the case is enterable now. AI
            // only fills gaps from here, and waiting on it should never hold up
            // saving a case.
            parsing = false

            if let aiImage = aiReferenceImage(from: images) {
                startAIEnhancement(
                    ocrText: text,
                    image: aiImage,
                    parsed: parsed,
                    importRevision: revision
                )
            }
        } catch {
            guard isCurrentImport(revision) else { return }
            parseResult = CDLParseResult(warning: "OCR failed: \(error.localizedDescription)")
        }
    }

    @discardableResult
    private func invalidateImportWork() -> UUID {
        let revision = importWorkGate.beginNewRevision()
        importLoadTask?.cancel()
        importLoadTask = nil
        importParseTask?.cancel()
        importParseTask = nil
        invalidateCasePhotoLoad()
        parsing = false
        cancelPendingAIEnhancement()
        return revision
    }

    private func invalidateCasePhotoLoad() {
        casePhotoLoadRevision = UUID()
        casePhotoLoadTask?.cancel()
        casePhotoLoadTask = nil
    }

    private func isCurrentImport(_ revision: UUID) -> Bool {
        !Task.isCancelled && importWorkGate.isCurrent(revision)
    }

    private func isCurrentAIRequest(importRevision: UUID, requestRevision: UUID) -> Bool {
        isCurrentImport(importRevision) && aiRequestRevision == requestRevision
    }

    /// Stops an in-flight AI pass, used when the case is saved or reparsed first.
    private func cancelPendingAIEnhancement() {
        aiRequestRevision = UUID()
        aiEnhancementTask?.cancel()
        aiEnhancementTask = nil
        aiEnhancing = false
    }

    private func allImportImages() -> [UIImage] {
        var images: [UIImage] = []
        if let uiImage {
            images.append(uiImage)
        }
        images.append(contentsOf: supplementalImages)
        return images
    }

    private func saveCasePhoto(for rowID: UUID) -> String? {
        guard let casePhotoImage else { return nil }
        return ImageStorageService.shared.save(image: casePhotoImage, for: rowID)
    }

    private func aiReferenceImage(from images: [UIImage]) -> UIImage? {
        guard !images.isEmpty else { return nil }
        if images.count == 1 {
            return images[0]
        }
        return stackedImage(images)
    }

    private func stackedImage(_ images: [UIImage]) -> UIImage? {
        guard !images.isEmpty else { return nil }
        let maxWidth = images.map { $0.size.width }.max() ?? 0
        guard maxWidth > 0 else { return nil }

        let scaledHeights = images.map { image in
            maxWidth * (image.size.height / max(image.size.width, 1))
        }
        let totalHeight = scaledHeights.reduce(0, +)
        guard totalHeight > 0 else { return nil }

        let format = UIGraphicsImageRendererFormat.default()
        format.scale = images.first?.scale ?? UIScreen.main.scale
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: maxWidth, height: totalHeight), format: format)
        return renderer.image { _ in
            var y: CGFloat = 0
            for (index, image) in images.enumerated() {
                let height = scaledHeights[index]
                image.draw(in: CGRect(x: 0, y: y, width: maxWidth, height: height))
                y += height
            }
        }
    }

    @discardableResult
    private func persistContext(or message: String) -> Bool {
        do {
            try modelContext.save()
            return true
        } catch {
            AppHaptics.error()
            saveAlertMessage = "\(message): \(error.localizedDescription)"
            return false
        }
    }

    private func showSaveSuccess(_ message: String) {
        AppHaptics.success()
        if keepImporterOpenAfterSave {
            saveSuccessMessage = message
            resetImportDraft()
        } else {
            dismiss()
        }
    }

    private func resetImportDraft() {
        invalidateImportWork()
        pickedItems = []
        pickedCasePhotoItem = nil
        uiImage = nil
        supplementalImages = []
        casePhotoImage = nil
        parseResult = nil
        ocrText = ""
        draftPatientId = ""
        draftPatientIdentityHint = nil
        patientIdentityConflictMessage = nil
        draftDoctor = ""
        draftDoctorNumber = ""
        draftCaseType = ""
        draftProduct = ""
        draftLabName = CDLCaseLog.defaultLabName
        draftTooth = ""
        draftShade = ""
        draftDocCaseId = ""
        draftDigitalCase = false
        draftRequestedReturnEnabled = false
        draftRequestedReturnDate = .now
        recordDirection = "Outgoing"
        importedIncomingDisposition = .completed
        importedIncomingNote = ""
        aiEnhancing = false
        aiEnhancementMessage = nil
        aiFailureMessage = nil
        aiRetryAvailable = false
        aiFieldMetadata = [:]
        aiSuggestedFieldValues = [:]
    }
}

private struct ReceiveSheetRequest: Identifiable {
    let id = UUID()
    var caseNumber: String = ""
    var rowID: UUID?
}

@MainActor
struct ReceiveCDLCaseSheet: View {
    private enum ReceiveFocusField: Hashable {
        case caseNumber
        case note
    }

    private struct QueuedReceiveScan {
        let value: String
        let source: String
    }

    var initialCaseNumber: String = ""
    var initialRowID: UUID? = nil
    var onFinishReceiving: (_ receivedCount: Int) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @AppStorage("debug.receiveBarcodeCapture") private var scanDebugFlag = false
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var queriedRows: [CDLCaseLog]

    @State private var sessionReceipts: [UUID: CDLCaseReceiveService.SavedReturn] = [:]
    @State private var caseNumber: String = ""
    @State private var receivedAt: Date = .now
    @State private var note: String = ""
    @State private var receiveDisposition: CDLReceiveDisposition = .completed
    @State private var pickedProofPhoto: PhotosPickerItem?
    @State private var proofImage: UIImage?
    @State private var showCamera: Bool = false
    @State private var showBarcodeScanner: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var receiveAlertMessage: String?
    @State private var showEditorSignInPrompt = false
    @State private var scanDebugLine: String?
    @State private var receiveSelection: ReceiveSubmitDecision.Selection?
    @State private var showReceiveRowChoice = false
    @State private var didApplyInitialLookup = false
    @State private var keyboardScanCapture = ReceiveKeyboardScanCapture()
    @State private var pendingKeyboardFinalizeTask: Task<Void, Never>?
    @State private var scannerFocusToken: Int = 0
    @State private var pendingRecognizedScans: [QueuedReceiveScan] = []
    @State private var isProcessingScanQueue: Bool = false
    @State private var receivedCountInSession: Int = 0
    @FocusState private var focusedField: ReceiveFocusField?

    private var hasReceivePhoto: Bool { proofImage != nil }
    private var scanDebugEnabled: Bool {
        scanDebugFlag && syncSettings.staffVisibility.showsEngineering
    }

    private var rows: [CDLCaseLog] {
        // The next scan can arrive before the query refreshes after a component receipt.
        queriedRows.map { row in
            guard let received = sessionReceipts[row.id]?.row, received.updatedAt >= row.updatedAt else { return row }
            return received
        }
    }

    private var openRows: [CDLCaseLog] {
        rows.filter { CDLCaseWorkflowService.isAwaitingCDLReturn($0) }
    }

    private var matches: [CDLCaseLog] {
        CDLCaseSearchService.receiveLookupMatches(query: caseNumber, rows: openRows)
    }

    var body: some View {
        withReceiveUpdateAlert(
            on: withReceiveCameraUnavailableAlert(
                on: withReceiveCameraSheet(
                    on: withReceiveBarcodeScannerSheet(
                        on: withInitialCaseNumberFill(
                            on: withReceivePickedPhotoLoad(
                                on: receiveBaseView
                            )
                        )
                    )
                )
            )
        )
        .caseLabSignInPrompt(isPresented: $showEditorSignInPrompt)
    }

    private var receiveBaseView: some View {
        NavigationStack {
            receiveForm
                .navigationTitle("Receive Case")
                .toolbar { receiveToolbar }
        }
        .onDisappear {
            pendingKeyboardFinalizeTask?.cancel()
            pendingKeyboardFinalizeTask = nil
            pendingRecognizedScans.removeAll()
            isProcessingScanQueue = false
            keyboardScanCapture.reset()
        }
    }

    @ViewBuilder
    private var receiveForm: some View {
        Form {
            receiveLookupSection
            receivePhotoSection
            if receiveSelection == nil { receiveMatchesSection }
        }
        .clinicScreenSurface()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("receive.sheet")
    }

    @ViewBuilder
    private var receiveLookupSection: some View {
        Section("Lookup") {
            ReceiveScannerTextField(
                placeholder: "Case # (e.g. CN870254-1)",
                text: $caseNumber,
                focusToken: scannerFocusToken,
                onTextChange: { oldValue, newValue in
                    handleCaseNumberTextChange(oldValue: oldValue, newValue: newValue)
                },
                onSubmit: handleCaseNumberSubmit,
                onTerminatedInput: handleCaseNumberTerminatedInput
            )
            .frame(minHeight: 36)
            if let receiveSelection {
                if let row = ReceiveKnownCaseIndex.explicitMatch(rowID: receiveSelection.rowID, rows: openRows) {
                    if receiveSelection.source == .sharedNumberLookup {
                        let siblings = ReceiveKnownCaseIndex.openRowsSharingNumber(matching: caseNumber, among: matches)
                        receiveSiblingRows(siblings, number: caseNumber)
                    } else if receiveSelection.source == .confirmLookup {
                        Text("Confirm the open case for \(caseNumber). Tap \(receiveDisposition.buttonLabel) on the matching patient.")
                            .font(.callout)
                            .accessibilityIdentifier("receive.chooseRow")
                        receiveMatchRow(row)
                    } else {
                        let siblings = ReceiveKnownCaseIndex.openRowsSharingNumber(with: row, among: openRows)
                        receiveSiblingRows(siblings.isEmpty ? [row] : siblings)
                    }
                } else {
                    Text("The selected case is no longer open for Receive.")
                        .foregroundStyle(.secondary)
                }
            }
            Button {
                presentBarcodeScanner()
            } label: {
                Label("Scan case number", systemImage: "barcode.viewfinder")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 48)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .accessibilityIdentifier("receive.scanCaseNumber")
            Text("Take a photo, then scan or type the full case number, including any suffix. Choose a row if Receive asks you to confirm.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text(isProcessingScanQueue || !pendingRecognizedScans.isEmpty ? "Processing case scan..." : "Ready for scanner input.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            if receivedCountInSession > 0 {
                Text("Received this session: \(receivedCountInSession)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if scanDebugEnabled, let scanDebugLine {
                Text(scanDebugLine)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
            }
            Picker("Outcome", selection: $receiveDisposition) {
                ForEach(CDLReceiveDisposition.allCases) { disposition in
                    Text(disposition.pickerLabel).tag(disposition)
                }
            }
            .pickerStyle(.segmented)
            if receiveDisposition == .returned {
                Text("Use Returned when the lab sent the case back and the office still needs to act on it.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            DatePicker("Received at", selection: $receivedAt, displayedComponents: [.date, .hourAndMinute])
            TextField(receiveDisposition.requiresNote ? "Why did the lab return it?" : "Optional receive note", text: $note, axis: .vertical)
                .focused($focusedField, equals: .note)
        }
    }

    @ViewBuilder
    private var receivePhotoSection: some View {
        Section("Case photos (send/receive)") {
            Button {
                presentCamera()
            } label: {
                Label("Take photo", systemImage: "camera")
            }
            PhotosPicker(selection: $pickedProofPhoto, matching: .images) {
                Label("Choose photo", systemImage: "photo.on.rectangle")
            }
            if let image = proofImage {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 180)
            }
            if !hasReceivePhoto {
                Text("Take at least one case photo before marking a case received.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
        }
    }

    @ViewBuilder
    private var receiveMatchesSection: some View {
        Section("Matches") {
            let matchedRows = matches
            if matchedRows.isEmpty {
                if caseNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Text("Enter a case number to find and mark received.")
                        .foregroundStyle(.secondary)
                } else if ReceiveBarcodeNormalizer.observedCaseKeys(in: caseNumber).isEmpty {
                    Text("Enter a CN case number (the CN prefix is optional).")
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                } else {
                    Text(CDLCaseSearchService.receiveLookupNotice(query: caseNumber, rows: rows))
                        .foregroundStyle(.secondary)
                }
            } else {
                ForEach(matchedRows) { row in
                    receiveMatchRow(row)
                }
            }
        }
    }

    @ViewBuilder
    private func receiveSiblingRows(_ siblings: [CDLCaseLog], number: String? = nil) -> some View {
        if showReceiveRowChoice, siblings.count > 1, let row = siblings.first {
            Text("\(siblings.count) open cases share \(number ?? row.docCaseId ?? row.patientId). Tap \(receiveDisposition.buttonLabel) on the correct patient.")
                .font(.callout)
                .accessibilityIdentifier("receive.chooseRow")
        }
        ForEach(siblings) { match in
            receiveMatchRow(match)
        }
    }

    @ViewBuilder
    private func receiveMatchRow(_ row: CDLCaseLog) -> some View {
        let rowID = row.id
        VStack(alignment: .leading, spacing: 8) {
            Text(row.docCaseId ?? row.patientId).bold()
            Text(row.patientId).font(.caption).foregroundStyle(.secondary)
                .accessibilityIdentifier("receive.patient.\(rowID.uuidString)")
            Text([row.caseType, row.provider, row.statusDisplayName].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(.secondary)
            if let componentSummary = CDLCaseComponentService.partialReturnSummary(for: row) {
                Text(componentSummary)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if receivePhotoRequired(for: row), !hasReceivePhoto {
                Text("Photo required before marking this case received.")
                    .font(.caption2)
                    .foregroundStyle(ClinicVAColor.statusDueSoon)
            }
            if CDLCaseComponentService.isComboCase(row),
               !CDLCaseComponentService.outstandingComponents(for: row).isEmpty {
                ForEach(CDLCaseComponentService.outstandingComponents(for: row)) { component in
                    Button("Receive \(component.label) only") {
                        markPartialComponentReceived(rowID: rowID, component: component)
                    }
                    .buttonStyle(.bordered)
                    .disabled(receivePhotoRequired(for: row) && !hasReceivePhoto)
                }
            }
            Button(receiveDisposition.buttonLabel) {
                markReceived(rowID: rowID)
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("receive.mark.\(rowID.uuidString)")
            .disabled(receivePhotoRequired(for: row) && !hasReceivePhoto)
        }
        .padding(.vertical, 4)
    }

    @ToolbarContentBuilder
    private var receiveToolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("Close") { finishReceiving() }
        }
        ToolbarItem(placement: .confirmationAction) {
            Button("Finish Receiving") {
                finishReceiving()
            }
        }
    }

    private var receiveCameraUnavailablePresented: Binding<Bool> {
        Binding(
            get: { cameraAlertMessage != nil },
            set: {
                if !$0 {
                    cameraAlertMessage = nil
                    restoreScannerFocus()
                }
            }
        )
    }

    private var receiveUpdatePresented: Binding<Bool> {
        Binding(
            get: { receiveAlertMessage != nil },
            set: {
                if !$0 {
                    receiveAlertMessage = nil
                    restoreScannerFocus()
                }
            }
        )
    }

    private func withReceivePickedPhotoLoad<Content: View>(on content: Content) -> some View {
        content.onChange(of: pickedProofPhoto) { _, _ in
            Task { await loadProofPhoto() }
        }
    }

    private func withInitialCaseNumberFill<Content: View>(on content: Content) -> some View {
        content.onAppear {
            if !didApplyInitialLookup {
                didApplyInitialLookup = true
                receiveSelection = initialRowID.map { .init(rowID: $0, source: .explicitRow) }
                caseNumber = initialCaseNumber
                #if DEBUG && targetEnvironment(simulator)
                proofImage = AppUITestSyntheticFixtures.makeReceivePhoto()
                #endif
            }
            keyboardScanCapture.reset()
            restoreScannerFocus()
        }
    }

    private func withReceiveBarcodeScannerSheet<Content: View>(on content: Content) -> some View {
#if canImport(VisionKit)
        content.sheet(isPresented: $showBarcodeScanner) {
            receiveBarcodeScannerSheetView
        }
#else
        content
#endif
    }

#if canImport(VisionKit)
    private var receiveBarcodeScannerSheetView: some View {
        CaseBarcodeScannerSheet(
            knownCases: ReceiveKnownCaseIndex(rows: rows),
            unmatchedNotice: cameraUnmatchedNotice(for:)
        ) { scannedValue in
            // A selection queued just before Close must not receive anything.
            guard showBarcodeScanner else { return }
            showBarcodeScanner = false
            enqueueRecognizedScan(value: scannedValue, source: "camera")
        } onChooseRow: { rowID in
            guard showBarcodeScanner else { return }
            showBarcodeScanner = false
            selectCameraRow(rowID: rowID)
        } onClose: {
            showBarcodeScanner = false
            restoreScannerFocus()
        }
    }
#endif

    private func withReceiveCameraSheet<Content: View>(on content: Content) -> some View {
        content.sheet(isPresented: $showCamera) {
            receiveCameraSheetView
        }
    }

    private var receiveCameraSheetView: some View {
        CameraImagePicker { image in
            showCamera = false
            proofImage = image
            restoreScannerFocus()
        } onCancel: {
            showCamera = false
            restoreScannerFocus()
        }
        .ignoresSafeArea()
    }

    private func withReceiveCameraUnavailableAlert<Content: View>(on content: Content) -> some View {
        content.alert("Camera unavailable", isPresented: receiveCameraUnavailablePresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
    }

    private func withReceiveUpdateAlert<Content: View>(on content: Content) -> some View {
        content.alert("Receive update", isPresented: receiveUpdatePresented) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(receiveAlertMessage ?? "")
        }
    }

    private func handleCaseNumberTextChange(oldValue: String, newValue: String) {
        clearReceiveSelection()
        let event = keyboardScanCapture.handleTextChange(previous: oldValue, current: newValue, now: Date().timeIntervalSinceReferenceDate)
        handleKeyboardCaptureEvent(event)
        if case .pending = event {
            scheduleKeyboardFinalize()
        } else {
            pendingKeyboardFinalizeTask?.cancel()
            pendingKeyboardFinalizeTask = nil
        }
    }

    private func handleCaseNumberSubmit() {
        pendingKeyboardFinalizeTask?.cancel()
        pendingKeyboardFinalizeTask = nil
        submitReceive(selection: receiveSelection)
    }

    private func handleCaseNumberTerminatedInput(_ rawValue: String) {
        if receiveSelection != nil, rawValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        clearReceiveSelection()
        pendingKeyboardFinalizeTask?.cancel()
        pendingKeyboardFinalizeTask = nil
        let event = keyboardScanCapture.handleTextChange(previous: "", current: rawValue, now: Date().timeIntervalSinceReferenceDate)
        handleKeyboardCaptureEvent(event)
    }

    private func scheduleKeyboardFinalize() {
        pendingKeyboardFinalizeTask?.cancel()
        let delayNanos = UInt64((keyboardScanCapture.config.idleFinalizeThreshold + 0.02) * 1_000_000_000)
        pendingKeyboardFinalizeTask = Task {
            try? await Task.sleep(nanoseconds: delayNanos)
            guard !Task.isCancelled else { return }
            await MainActor.run {
                let event = keyboardScanCapture.finalizeAfterIdle(current: caseNumber, now: Date().timeIntervalSinceReferenceDate)
                handleKeyboardCaptureEvent(event)
            }
        }
    }

    private func handleKeyboardCaptureEvent(_ event: ReceiveScanCaptureEvent) {
        switch event {
        case .none, .pending:
            return
        case let .typedSubmit(value):
            guard !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                restoreScannerFocus()
                return
            }
            caseNumber = value
            let found = matches
            if selectSharedNumber(query: value, in: found) { return }
            if let row = ReceiveKnownCaseIndex.automaticMatch(query: value, openMatches: found, rows: rows) {
                receiveIfReady(row: row, label: row.docCaseId ?? value)
            } else if found.isEmpty {
                receiveAlertMessage = CDLCaseSearchService.receiveLookupNotice(query: value, rows: rows)
            } else if found.count > 1 {
                receiveAlertMessage = "Multiple open cases matched \(value). Select a row below."
            } else if let row = found.first {
                submitReceive(selection: .init(rowID: row.id, source: .confirmLookup))
                return
            }
            restoreScannerFocus()
        case let .recognized(value, diagnostics):
            logScanDiagnostics("recognized", diagnostics: diagnostics)
            enqueueRecognizedScan(value: value, source: "keyboard-\(diagnostics.reason)")
        case let .duplicate(_, diagnostics):
            logScanDiagnostics("duplicate-ignored", diagnostics: diagnostics)
            caseNumber = ""
            receiveAlertMessage = "Duplicate scan ignored."
            restoreScannerFocus()
        case let .unknownBarcode(diagnostics):
            logScanDiagnostics("unknown-barcode", diagnostics: diagnostics)
            caseNumber = ""
            receiveAlertMessage = "Scan did not find a CN case number. Scan the CN label or type it manually."
            restoreScannerFocus()
        }
    }

    private func logScanDiagnostics(_ event: String, diagnostics: ReceiveScanDiagnostics) {
        guard scanDebugEnabled else { return }
        let average = diagnostics.avgInterKeyMs.map { "\($0)ms" } ?? "n/a"
        let line = "scan=\(event) reason=\(diagnostics.reason) len=\(diagnostics.length) avg=\(average)"
        scanDebugLine = line
        logger.debug("[ReceiveScan] \(line, privacy: .public)")
    }

    private func enqueueRecognizedScan(value: String, source: String) {
        clearReceiveSelection()
        pendingKeyboardFinalizeTask?.cancel()
        pendingKeyboardFinalizeTask = nil
        let normalized = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else {
            caseNumber = ""
            receiveAlertMessage = "Scan did not find a CN case number. Scan the CN label or type it manually."
            restoreScannerFocus()
            return
        }

        pendingRecognizedScans.append(QueuedReceiveScan(value: normalized, source: source))
        caseNumber = ""
        drainRecognizedScanQueue()
    }

    private func drainRecognizedScanQueue() {
        guard !isProcessingScanQueue else { return }
        isProcessingScanQueue = true
        defer {
            isProcessingScanQueue = false
            restoreScannerFocus()
        }

        while !pendingRecognizedScans.isEmpty {
            let scan = pendingRecognizedScans.removeFirst()
            let completed = handleRecognizedScan(scan)
            if !completed {
                pendingRecognizedScans.removeAll()
                return
            }
        }
    }

    @discardableResult
    private func handleRecognizedScan(_ scan: QueuedReceiveScan) -> Bool {
        pendingKeyboardFinalizeTask?.cancel()
        pendingKeyboardFinalizeTask = nil
        keyboardScanCapture.reset()
        let normalized = scan.value
        let openMatches = openResolvedMatches(for: normalized)
        if openMatches.isEmpty {
            caseNumber = normalized
            receiveAlertMessage = CDLCaseSearchService.receiveLookupNotice(query: normalized, rows: rows)
            restoreScannerFocus()
            return false
        }
        caseNumber = normalized
        if selectSharedNumber(query: normalized, in: openMatches) { return false }
        if openMatches.count > 1 {
            receiveAlertMessage = "Multiple open cases matched \(normalized). Select a row below."
            return false
        }
        guard let row = ReceiveKnownCaseIndex.automaticMatch(query: normalized, openMatches: openMatches, rows: rows) else {
            if let candidate = openMatches.first {
                submitReceive(selection: .init(rowID: candidate.id, source: .confirmLookup))
            }
            return false
        }
        if scanDebugEnabled {
            logger.debug("[ReceiveScan] source=\(scan.source, privacy: .public) single-open-match")
        }
        return receiveIfReady(row: row, label: normalized)
    }

    private func selectSharedNumber(query: String, in matches: [CDLCaseLog]) -> Bool {
        let siblings = ReceiveKnownCaseIndex.openRowsSharingNumber(matching: query, among: matches)
        guard siblings.count > 1, let first = siblings.first else { return false }
        submitReceive(selection: .init(rowID: first.id, source: .sharedNumberLookup))
        return true
    }

    private func selectCameraRow(rowID: UUID) {
        pendingKeyboardFinalizeTask?.cancel()
        pendingKeyboardFinalizeTask = nil
        keyboardScanCapture.reset()
        let selection = ReceiveSubmitDecision.Selection(rowID: rowID, source: .cameraChip)
        receiveSelection = selection
        showReceiveRowChoice = false
        caseNumber = ""
        submitReceive(selection: selection)
    }

    /// Shares the check-mark gates with unique automatic matches.
    @discardableResult
    private func receiveIfReady(row: CDLCaseLog, label: String) -> Bool {
        submitReceive(selection: .init(rowID: row.id, source: .uniqueLookup), fallbackLabel: label)
    }

    @discardableResult
    private func submitReceive(selection: ReceiveSubmitDecision.Selection?, fallbackLabel: String = "") -> Bool {
        let open = openRows
        let row = selection.flatMap { ReceiveKnownCaseIndex.explicitMatch(rowID: $0.rowID, rows: open) }
        let label = row?.docCaseId ?? row?.patientId ?? fallbackLabel
        let action = ReceiveSubmitDecision.action(
            selection: selection, lookupInput: caseNumber, openRows: open,
            hasPhoto: hasReceivePhoto, photoRequired: row.map { receivePhotoRequired(for: $0) } ?? false,
            hasOutstandingComponents: row.map { !CDLCaseComponentService.outstandingComponents(for: $0).isEmpty } ?? false,
            disposition: receiveDisposition, note: note
        )
        switch action {
        case .idle:
            keyboardScanCapture.reset()
            restoreScannerFocus()
        case .submitLookup:
            let event = keyboardScanCapture.handleSubmit(current: caseNumber, now: Date().timeIntervalSinceReferenceDate)
            handleKeyboardCaptureEvent(event)
        case .unavailable:
            clearReceiveSelection()
            receiveAlertMessage = CDLCaseReceiveService.unavailableMessage
        case .chooseRow:
            // Keep the selection so another Done stays at the row-choice gate.
            receiveSelection = selection
            showReceiveRowChoice = true
            receiveAlertMessage = nil
            focusedField = nil
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        case .addPhoto:
            if selection?.source == .cameraChip { restoreScannerFocus() }
            receiveAlertMessage = "Case found (\(label)). Add a receive photo, then mark received."
        case .chooseComponent:
            if selection?.source == .cameraChip { restoreScannerFocus() }
            receiveAlertMessage = "Combo case found (\(label)). Choose which component came back below, or use Receive + close only if both parts returned."
        case .addNote:
            receiveAlertMessage = "Add a note explaining why the lab returned this case."
            focusedField = .note
        case .receive(let rowID):
            return markReceived(rowID: rowID, requiresComponentChoice: true)
        }
        return false
    }

    private func openResolvedMatches(for value: String) -> [CDLCaseLog] {
        CDLCaseSearchService.receiveLookupMatches(query: value, rows: openRows)
    }

    /// Camera and manual/hardware lookup explain unavailable cases identically.
    private func cameraUnmatchedNotice(for caseNumber: String) -> String {
        CDLCaseSearchService.receiveLookupNotice(query: caseNumber, rows: rows)
    }

    private func currentOpenReceiveRow(id: UUID) -> CDLCaseLog? {
        guard let row = ReceiveKnownCaseIndex.explicitMatch(rowID: id, rows: rows) else {
            clearReceiveSelection()
            receiveAlertMessage = CDLCaseReceiveService.unavailableMessage
            return nil
        }
        return row
    }

    @discardableResult
    private func markReceived(rowID: UUID, requiresComponentChoice: Bool = false) -> Bool {
        guard let row = currentOpenReceiveRow(id: rowID) else { return false }
        if receivePhotoRequired(for: row), proofImage == nil {
            receiveAlertMessage = "Take a case photo before marking this case received."
            restoreScannerFocus()
            return false
        }
        if receiveDisposition.requiresNote, note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            receiveAlertMessage = "Add a note explaining why the lab returned this case."
            focusedField = .note
            return false
        }
        return persistReceiveUpdate(
            row: row, returned: .full(receiveDisposition), requiresComponentChoice: requiresComponentChoice
        )
    }

    private func markPartialComponentReceived(rowID: UUID, component: CDLPartialReturnComponent) {
        guard let row = currentOpenReceiveRow(id: rowID) else { return }
        if receivePhotoRequired(for: row), proofImage == nil {
            receiveAlertMessage = "Take a case photo before marking this component received."
            restoreScannerFocus()
            return
        }
        persistReceiveUpdate(row: row, returned: .component(component))
    }

    @discardableResult
    private func persistReceiveUpdate(
        row displayedRow: CDLCaseLog, returned: CDLCaseReceiveService.Return, requiresComponentChoice: Bool = false
    ) -> Bool {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            showEditorSignInPrompt = true
            restoreScannerFocus()
            return false
        }
        let receipt: CDLCaseReceiveService.SavedReturn
        do {
            receipt = try CDLCaseReceiveService.saveReturn(
                returned, to: displayedRow, receivedAt: receivedAt, note: note, proofImage: proofImage, in: modelContext,
                requiresComponentChoice: requiresComponentChoice
            )
        } catch CDLCaseReceiveService.ReceiveError.componentChoiceRequired {
            receiveAlertMessage = "Choose which component came back, or use Receive + close only if both parts returned."
            return false
        } catch CDLCaseReceiveService.ReceiveError.componentUnavailable {
            receiveAlertMessage = "This component is no longer outstanding for Receive."
            restoreScannerFocus()
            return false
        } catch {
            AppHaptics.error()
            receiveAlertMessage = (error as? CDLCaseReceiveService.ReceiveError)?.errorDescription
                ?? "Could not mark the case received. Check the case and try again."
            restoreScannerFocus()
            return false
        }
        let row = receipt.row
        let before = receipt.before
        sessionReceipts[row.id] = receipt
        if let savedPhoto = receipt.photo {
            CDLCaseAuditService.log(action: "attachment", row: row, details: "Added receive photo \(savedPhoto)", actor: auditActor)
        }
        let auditAction: String
        let auditFallbackDetails: String
        let successMessage: String
        switch returned {
        case let .full(disposition):
            auditAction = "received"
            auditFallbackDetails = disposition.auditSummary
            successMessage = disposition.successMessage
        case let .component(component):
            auditAction = "component-received"
            let stillOutstanding = !CDLCaseComponentService.outstandingComponents(for: row).isEmpty
            auditFallbackDetails = stillOutstanding
                ? "Marked \(component.label) as received and kept combo case open"
                : "Marked final combo component as received and closed case"
            successMessage = stillOutstanding
                ? "\(component.label) received. Case pin kept open for the remaining combo component."
                : "\(component.label) received. All combo components are back, and the case is closed."
        }
        CDLCaseWorkflowService.recordPersistedStatusChange(from: before.status, to: row.status)
        WebCDLSyncChangeTracker.recordUpsert(row: row)
        let summary = CDLCaseAuditService.changeSummary(from: before, to: row)
        CDLCaseAuditService.log(
            action: auditAction,
            row: row,
            details: summary.isEmpty ? auditFallbackDetails : summary,
            actor: auditActor
        )
        SheetsService.shared.autoPostIfEnabled(row: row)
        AppHaptics.success()
        receivedCountInSession += 1
        keyboardScanCapture.reset()
        clearReceiveSelection()
        caseNumber = ""
        note = ""
        receiveDisposition = .completed
        pickedProofPhoto = nil
        proofImage = nil
        receivedAt = .now
        receiveAlertMessage = successMessage
        restoreScannerFocus()
        return true
    }

    private func finishReceiving() {
        onFinishReceiving(receivedCountInSession)
        dismiss()
    }

    private func presentBarcodeScanner() {
#if canImport(VisionKit)
        guard DataScannerViewController.isSupported, DataScannerViewController.isAvailable else {
            receiveAlertMessage = "Live barcode scanning is unavailable on this device. Enter case number manually."
            restoreScannerFocus()
            return
        }
        showBarcodeScanner = true
#else
        receiveAlertMessage = "Barcode scanning is unavailable in this build. Enter case number manually."
        restoreScannerFocus()
#endif
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            restoreScannerFocus()
            return
        }
        showCamera = true
    }

    private func loadProofPhoto() async {
        guard let pickedProofPhoto else { return }
        if let data = try? await pickedProofPhoto.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            proofImage = image
            restoreScannerFocus()
        }
    }

    private func receivePhotoRequired(for _: CDLCaseLog) -> Bool {
        true
    }

    private func clearReceiveSelection() {
        receiveSelection = nil
        showReceiveRowChoice = false
    }

    private func restoreScannerFocus() {
        guard !showReceiveRowChoice else { return }
        focusedField = nil
        scannerFocusToken += 1
    }
}

private struct ReceiveScannerTextField: UIViewRepresentable {
    var placeholder: String
    @Binding var text: String
    var focusToken: Int
    var onTextChange: (_ oldValue: String, _ newValue: String) -> Void
    var onSubmit: () -> Void
    var onTerminatedInput: (_ rawValue: String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> UITextField {
        let textField = UITextField(frame: .zero)
        textField.placeholder = placeholder
        textField.borderStyle = .roundedRect
        textField.autocapitalizationType = .allCharacters
        textField.autocorrectionType = .no
        textField.spellCheckingType = .no
        textField.smartDashesType = .no
        textField.smartQuotesType = .no
        textField.keyboardType = .asciiCapable
        textField.returnKeyType = .done
        textField.accessibilityIdentifier = "receive.caseNumber"
        textField.textContentType = nil
        textField.delegate = context.coordinator
        textField.addTarget(context.coordinator, action: #selector(Coordinator.editingChanged(_:)), for: .editingChanged)
        return textField
    }

    func updateUIView(_ uiView: UITextField, context: Context) {
        context.coordinator.parent = self
        if uiView.placeholder != placeholder {
            uiView.placeholder = placeholder
        }
        if uiView.text != text {
            uiView.text = text
            context.coordinator.lastText = text
        }
        context.coordinator.restoreFocusIfNeeded(uiView, focusToken: focusToken)
    }

    final class Coordinator: NSObject, UITextFieldDelegate {
        var parent: ReceiveScannerTextField
        var lastText: String
        private var lastFocusToken: Int?

        init(_ parent: ReceiveScannerTextField) {
            self.parent = parent
            self.lastText = parent.text
        }

        @objc func editingChanged(_ textField: UITextField) {
            let newValue = textField.text ?? ""
            let oldValue = lastText
            lastText = newValue
            parent.text = newValue
            parent.onTextChange(oldValue, newValue)
        }

        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            let newValue = textField.text ?? ""
            lastText = newValue
            parent.text = newValue
            parent.onSubmit()
            return false
        }

        func textField(
            _ textField: UITextField,
            shouldChangeCharactersIn range: NSRange,
            replacementString string: String
        ) -> Bool {
            guard ReceiveKeyboardScanCapture.containsTerminator(string) else { return true }
            let existing = textField.text ?? ""
            guard let textRange = Range(range, in: existing) else { return false }
            let proposed = existing.replacingCharacters(in: textRange, with: string)
            let sanitized = proposed.trimmingCharacters(in: .whitespacesAndNewlines)

            textField.text = sanitized
            lastText = sanitized
            parent.text = sanitized
            parent.onTerminatedInput(proposed)
            return false
        }

        func restoreFocusIfNeeded(_ textField: UITextField, focusToken: Int) {
            guard lastFocusToken != focusToken else { return }
            lastFocusToken = focusToken
            DispatchQueue.main.async {
                guard textField.window != nil, !textField.isFirstResponder else { return }
                textField.becomeFirstResponder()
            }
        }
    }
}

private func resolvedDeliveryMode(existingValue: String?, direction: String, digitalCase: Bool) -> String? {
    let trimmed = CDLCaseLog.trimmedValue(existingValue)
    guard direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "outgoing" else {
        return trimmed
    }

    if digitalCase {
        if trimmed == nil || CDLCaseLog.isWalkoverDeliveryMode(trimmed) {
            return "digital"
        }
        return trimmed
    }

    if trimmed == nil || trimmed?.lowercased() == "digital" {
        return "walk-over"
    }
    return trimmed
}


private func canonicalPatientId(_ value: String?) -> String? {
    PatientIdentityFormatter.canonicalPatientID(from: value)
        ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(value)
}

private func canonicalPatientIdFromLabel(_ value: String?) -> String? {
    PatientIdentityFormatter.canonicalPatientIDFromLabel(value)
}

private func labelFromPatientId(_ value: String?) -> String? {
    PatientIdentityFormatter.label(from: value)
}

private func firstMatchGroups(in text: String, pattern: String) -> [String]? {
    guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
    let ns = text as NSString
    guard let match = re.firstMatch(in: text, options: [], range: NSRange(location: 0, length: ns.length)) else {
        return nil
    }
    var groups: [String] = []
    for idx in 1..<match.numberOfRanges {
        let range = match.range(at: idx)
        if range.location != NSNotFound {
            groups.append(ns.substring(with: range))
        }
    }
    return groups
}

#if canImport(VisionKit)
private struct CaseBarcodeScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let knownCases: ReceiveKnownCaseIndex
    /// Why a CN read by the camera is not an open case (received, closed or
    /// not in the list).
    var unmatchedNotice: (String) -> String
    var onScanned: (String) -> Void
    var onChooseRow: (UUID) -> Void
    var onClose: () -> Void
    @State private var choices: [ReceiveCaseChoice] = []
    @State private var noticeText: String?

    var body: some View {
        NavigationStack {
            ZStack {
                CaseBarcodeScannerRepresentable(
                    knownCases: knownCases,
                    onScanned: { value in
                        onScanned(value)
                        dismiss()
                    },
                    onCandidatesChanged: { choices in
                        self.choices = choices
                        if !choices.isEmpty { noticeText = nil }
                    },
                    onUnmatchedCaseNumber: { number in
                        noticeText = unmatchedNotice(number)
                        AppHaptics.error()
                    }
                )
                VStack(spacing: 14) {
                    Text("Aim at the full case number, including any suffix. Tap a case below to confirm it.")
                        .font(.caption.weight(.semibold))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))

                    Spacer()

                    RoundedRectangle(cornerRadius: 14)
                        .stroke(ClinicVAColor.focus, style: StrokeStyle(lineWidth: 3, dash: [10, 7]))
                        .frame(maxWidth: .infinity)
                        .frame(height: 120)
                        .padding(.horizontal, 22)

                    Text("Place top barcode or CN here")
                        .font(.caption2.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(.ultraThinMaterial, in: Capsule())

                    Spacer()
                }
                .padding(.top, 18)
                .padding(.bottom, 100)
                .allowsHitTesting(false)
                if let noticeText, choices.isEmpty {
                    VStack {
                        Spacer()
                        Label(noticeText, systemImage: "exclamationmark.triangle.fill")
                            .font(.callout.weight(.semibold))
                            .foregroundStyle(.orange)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                            .padding(.horizontal, 16)
                            .padding(.bottom, 24)
                            .accessibilityIdentifier("receive.scanner.notice")
                    }
                }
                if !choices.isEmpty {
                    VStack {
                        Spacer()
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Detected case numbers")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(.secondary)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(choices) { choice in
                                        Button(choice.value) {
                                            onChooseRow(choice.id)
                                            dismiss()
                                        }
                                        .buttonStyle(.borderedProminent)
                                        .controlSize(.small)
                                        .lineLimit(1)
                                    }
                                }
                            }
                        }
                        .padding(10)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                        .padding(.horizontal, 16)
                        .padding(.bottom, 24)
                    }
                }
            }
            .ignoresSafeArea()
            .navigationTitle("Scan Case Number")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        onClose()
                        dismiss()
                    }
                }
            }
        }
    }
}

struct CaseBarcodeScannerRepresentable: UIViewControllerRepresentable {
    let knownCases: ReceiveKnownCaseIndex
    var onScanned: (String) -> Void

    var onCandidatesChanged: ([ReceiveCaseChoice]) -> Void
    var onUnmatchedCaseNumber: (String) -> Void
    func makeCoordinator() -> Coordinator {
        Coordinator(
            knownCases: knownCases,
            onScanned: onScanned,
            onCandidatesChanged: onCandidatesChanged,
            onUnmatchedCaseNumber: onUnmatchedCaseNumber
        )
    }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let recognizedTypes: Set<DataScannerViewController.RecognizedDataType> = [
            .barcode(symbologies: [.code128, .code39, .code39Checksum, .code93, .upce, .ean8, .ean13, .pdf417, .qr]),
            .text(languages: ["en-US"], textContentType: nil)
        ]
        let controller = DataScannerViewController(
            recognizedDataTypes: recognizedTypes,
            qualityLevel: .accurate,
            recognizesMultipleItems: true,
            isHighFrameRateTrackingEnabled: true,
            isPinchToZoomEnabled: true,
            isGuidanceEnabled: true,
            isHighlightingEnabled: true
        )
        controller.delegate = context.coordinator
        context.coordinator.startScanningIfNeeded(controller)
        return controller
    }

    func updateUIViewController(_ uiViewController: DataScannerViewController, context: Context) {
        context.coordinator.startScanningIfNeeded(uiViewController)
    }

    static func dismantleUIViewController(_ uiViewController: DataScannerViewController, coordinator: Coordinator) {
        uiViewController.stopScanning()
        coordinator.resetScanningState()
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        private let onScanned: (String) -> Void
        private let onCandidatesChanged: ([ReceiveCaseChoice]) -> Void
        private let onUnmatchedCaseNumber: (String) -> Void
        private let knownCases: ReceiveKnownCaseIndex
        private var didEmitValue: Bool = false
        private var pendingAutoCandidate: String?
        private var pendingAutoCandidateHits: Int = 0
        private var pendingAutoCandidateIsExactLabel: Bool = false
        // Bare exact numbers need more agreement than labeled exact matches.
        private let autoSelectHitThreshold: Int = 3
        private let exactLabelHitThreshold: Int = 2
        // The scanner only reports an item again when it changes, so a phone
        // held still over one case would never reach the hit threshold. The
        // same open case staying the only pick this long also selects it.
        private let autoSelectSteadyDelay: TimeInterval = 0.5
        private let exactLabelSteadyDelay: TimeInterval = 0.2
        private var pendingAutoCandidateGeneration: Int = 0
        // A labeled CN that is not an open case is reported once it holds
        // steady, so the scanner never sits silent on a received, closed or
        // unknown case.
        private let unmatchedNoticeDelay: TimeInterval = 0.8
        private var pendingUnmatched: String?
        private var pendingUnmatchedGeneration: Int = 0
        private var reportedUnmatched: String?
        // Unchanged text skips the matching work but still counts as a report.
        private var lastRawValues: [String]?
        private var lastReading = ReceiveCameraScanReading(candidates: [], unmatchedCaseNumbers: [])
        private var publishedChoices: [ReceiveCaseChoice] = []
        private var hasStartedScanning: Bool = false
        private var startAttemptInFlight: Bool = false

        init(
            knownCases: ReceiveKnownCaseIndex,
            onScanned: @escaping (String) -> Void,
            onCandidatesChanged: @escaping ([ReceiveCaseChoice]) -> Void,
            onUnmatchedCaseNumber: @escaping (String) -> Void
        ) {
            self.knownCases = knownCases
            self.onScanned = onScanned
            self.onCandidatesChanged = onCandidatesChanged
            self.onUnmatchedCaseNumber = onUnmatchedCaseNumber
        }

        func startScanningIfNeeded(_ dataScanner: DataScannerViewController) {
            guard !hasStartedScanning, !startAttemptInFlight else { return }
            startAttemptInFlight = true
            DispatchQueue.main.async {
                do {
                    try dataScanner.startScanning()
                    self.hasStartedScanning = true
                } catch {
                    logger.error("[ReceiveScan] scanner-start-failed: \(error.localizedDescription, privacy: .public)")
                }
                self.startAttemptInFlight = false
            }
        }

        func resetScanningState() {
            hasStartedScanning = false
            startAttemptInFlight = false
            pendingAutoCandidate = nil
            pendingAutoCandidateGeneration += 1
            pendingUnmatched = nil
            pendingUnmatchedGeneration += 1
        }
        func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
            _ = emitIfRecognized(item)
        }
        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            publishCandidates(from: allItems)
        }
        func dataScanner(_ dataScanner: DataScannerViewController, didUpdate updatedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            publishCandidates(from: allItems)
        }
        func dataScanner(_ dataScanner: DataScannerViewController, didRemove removedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            publishCandidates(from: allItems)
        }

        @discardableResult
        private func emitIfRecognized(_ item: RecognizedItem) -> Bool {
            guard !didEmitValue else { return false }
            guard let rawValue = recognizedValue(from: item) else {
                return false
            }
            let reading = ReceiveCameraScanSelector.reading(from: [rawValue], index: knownCases)
            // A tapped highlight can still be ambiguous. Use the chips to
            // confirm a specific case when the highlight is choice-only.
            guard let candidate = ReceiveCameraScanSelector.preferredKnownAutoCandidate(
                from: reading.candidates
            ) else {
                // A tapped CN that is not open says why instead of doing nothing.
                if reading.unmatchedCaseNumbers.count == 1, let number = reading.unmatchedCaseNumbers.first {
                    reportedUnmatched = number
                    DispatchQueue.main.async {
                        self.onUnmatchedCaseNumber(number)
                    }
                }
                return false
            }
            didEmitValue = true
            DispatchQueue.main.async {
                self.onScanned(candidate)
            }
            return true
        }
        private func publishCandidates(from items: [RecognizedItem]) {
            publishCandidates(fromRawValues: items.compactMap(recognizedValue(from:)))
        }

        func publishCandidates(fromRawValues rawValues: [String]) {
            if rawValues != lastRawValues {
                lastRawValues = rawValues
                lastReading = ReceiveCameraScanSelector.reading(from: rawValues, index: knownCases)
            }
            let candidates = lastReading.candidates
            let choices = candidates.map(\.choice)
            // Redrawing the sheet on every camera frame slowed the scanner.
            if choices != publishedChoices {
                publishedChoices = choices
                // The sheet hides the notice when an open case shows up, so a
                // later sighting of the same number should explain itself again.
                if !choices.isEmpty { reportedUnmatched = nil }
                DispatchQueue.main.async {
                    self.onCandidatesChanged(choices)
                }
            }
            guard !didEmitValue else { return }
            trackUnmatched(lastReading.unmatchedCaseNumbers)
            guard let autoCandidate = ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: candidates) else {
                pendingAutoCandidate = nil
                pendingAutoCandidateHits = 0
                return
            }
            let isExactLabel = candidates.first.map(ReceiveCameraScanSelector.isExactLabeledMatch) ?? false
            // Weaker evidence for the same case restarts the count, so a fast
            // exact-label timer never finishes on a bare read.
            if autoCandidate == pendingAutoCandidate, isExactLabel == pendingAutoCandidateIsExactLabel {
                pendingAutoCandidateHits += 1
            } else {
                pendingAutoCandidate = autoCandidate
                pendingAutoCandidateIsExactLabel = isExactLabel
                pendingAutoCandidateHits = 1
                pendingAutoCandidateGeneration += 1
                scheduleSteadyAutoSelect(
                    autoCandidate,
                    generation: pendingAutoCandidateGeneration,
                    delay: isExactLabel ? exactLabelSteadyDelay : autoSelectSteadyDelay
                )
            }
            guard pendingAutoCandidateHits >= (isExactLabel ? exactLabelHitThreshold : autoSelectHitThreshold) else { return }
            emitAutoCandidate(autoCandidate)
        }

        private func trackUnmatched(_ numbers: [String]) {
            guard numbers.count == 1, let number = numbers.first else {
                pendingUnmatched = nil
                pendingUnmatchedGeneration += 1
                return
            }
            guard number != pendingUnmatched else { return }
            pendingUnmatched = number
            pendingUnmatchedGeneration += 1
            let generation = pendingUnmatchedGeneration
            DispatchQueue.main.asyncAfter(deadline: .now() + unmatchedNoticeDelay) { [weak self] in
                guard let self, !self.didEmitValue,
                      self.pendingUnmatchedGeneration == generation,
                      self.pendingUnmatched == number,
                      self.reportedUnmatched != number else { return }
                self.reportedUnmatched = number
                self.onUnmatchedCaseNumber(number)
            }
        }

        private func scheduleSteadyAutoSelect(_ candidate: String, generation: Int, delay: TimeInterval) {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self,
                      self.pendingAutoCandidateGeneration == generation,
                      self.pendingAutoCandidate == candidate else { return }
                self.emitAutoCandidate(candidate)
            }
        }

        private func emitAutoCandidate(_ candidate: String) {
            let generation = pendingAutoCandidateGeneration
            DispatchQueue.main.async {
                // A conflicting reading can clear the pending pick before this
                // callback runs. Recheck eligibility even if the timer generation agrees.
                guard !self.didEmitValue, self.pendingAutoCandidateGeneration == generation,
                      ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: self.lastReading.candidates) == candidate
                else { return }
                self.didEmitValue = true
                self.onScanned(candidate)
            }
        }
        private func recognizedValue(from item: RecognizedItem) -> String? {
            switch item {
            case .barcode(let barcode):
                return barcode.payloadStringValue
            case .text(let text):
                return text.transcript
            @unknown default:
                return nil
            }
        }
    }
}
#endif

struct CameraImagePicker: UIViewControllerRepresentable {
    var onImagePicked: (UIImage) -> Void
    var onCancel: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onImagePicked: onImagePicked, onCancel: onCancel)
    }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        picker.delegate = context.coordinator
        picker.allowsEditing = false
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let onImagePicked: (UIImage) -> Void
        private let onCancel: () -> Void

        init(onImagePicked: @escaping (UIImage) -> Void, onCancel: @escaping () -> Void) {
            self.onImagePicked = onImagePicked
            self.onCancel = onCancel
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage {
                onImagePicked(image)
            } else {
                onCancel()
            }
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            onCancel()
        }
    }
}
