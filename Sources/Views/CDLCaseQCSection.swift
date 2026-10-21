import SwiftUI

/// Edits a draft only; a separate QC Save keeps operational integrations idle.
@MainActor
struct CDLCaseQCSection: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var evidence = CDLQCPhotoEvidence()
    @Bindable var row: CDLCaseLog
    @Binding var values: [String]?
    var onSave: () -> Void
    @State private var phase: CDLQCPhase = .outgoing
    @State private var selection: CDLQCItem?
    @State private var expanded = false

    var body: some View {
        Section("CaseProof QC") {
            DisclosureGroup(isExpanded: $expanded) {
                Text("Manual checks recorded by you. Save QC checks below to keep them locally. Save case edits first. Photos support observations; hands-on inspection is recorded separately.")
                    .font(.caption).foregroundStyle(.secondary)
                Picker("Review", selection: $phase) {
                    ForEach(CDLQCPhase.allCases) { Text($0.title).tag($0) }
                }
                .pickerStyle(.segmented)
                if evidence.isLoading { ProgressView("Reading photo evidence…") }
                Button("Refresh photo evidence") {
                    Task { await evidence.refresh(filenames: row.attachments ?? []) }
                }
                .disabled(evidence.isLoading)
                if let checkedAt = evidence.checkedAt {
                    Text("Photo evidence checked \(checkedAt.formatted(date: .omitted, time: .shortened)). Refresh to check for file changes.")
                        .font(.caption2).foregroundStyle(.secondary)
                }
                LabeledContent("Patient", value: row.patientId)
                LabeledContent("Doctor", value: row.provider)
                LabeledContent("Case number", value: row.docCaseId ?? "Not recorded")
                LabeledContent("Work", value: row.product ?? row.caseType)
                LabeledContent("Tooth / site", value: row.tooth ?? "Not recorded")
                LabeledContent("Prescribed shade", value: row.shade ?? "Not recorded")
                if let date = row.requestedReturnDate {
                    LabeledContent("Requested return", value: date.formatted(date: .abbreviated, time: .omitted))
                }
                if let instructions = row.rxInstructionsRaw, !instructions.isEmpty {
                    DisclosureGroup("Prescription reference") { Text(instructions).font(.caption) }
                }
                if phase == .incoming {
                    if let partial = CDLCaseComponentService.partialReturnSummary(for: row) {
                        Text(partial).font(.caption)
                    }
                    DisclosureGroup("Outgoing reference photos") {
                        photoReference(.outgoing)
                    }
                }
                photoReference(phase)
                ForEach(CDLCaseQCCheckService.items(for: phase)) { item in
                    let check = CDLCaseQCCheckService.assessment(itemKey: item.id, phase: phase, values: values, row: row, evidence: evidence.digests)
                    Button { selection = item } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.title).foregroundStyle(.primary)
                            Text(check.stale ? "Needs reassessment · prior \(check.recorded?.state.title ?? "Unassessed")" : check.state.title)
                                .font(.caption).foregroundStyle(check.state == .fail ? .red : .secondary)
                            if item.handsOn { Text("Manual inspection").font(.caption2).foregroundStyle(.secondary) }
                            if let record = check.recorded {
                                Text("\(record.checkedBy) · \(record.checkedAt.formatted(date: .abbreviated, time: .shortened))")
                                    .font(.caption2).foregroundStyle(.secondary)
                                Text(record.photoFilenames.isEmpty ? "No photo evidence" : "\(record.photoFilenames.count) photo reference(s)")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                    }
                    .accessibilityIdentifier("qc.\(phase.rawValue).\(item.id)")
                    .disabled(evidence.isLoading)
                }
                Button("Save QC checks") {
                    Task {
                        guard await evidence.refresh(filenames: row.attachments ?? []) else { return }
                        onSave()
                    }
                }
                    .disabled(values == row.qcChecks || evidence.isLoading)
                    .accessibilityIdentifier("qc.save")
            } label: {
                VStack(alignment: .leading) {
                    Text("\(phase.title) checks")
                    Text(evidence.isLoading ? "Checking photo evidence…" : CDLCaseQCCheckService.summary(phase: phase, values: values, row: row, evidence: evidence.digests))
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
        }
        .sheet(item: $selection) { item in
            CDLQCEditor(row: row, item: item, phase: phase, values: $values, evidence: evidence)
        }
        .task(id: row.attachments ?? []) { _ = await evidence.refresh(filenames: row.attachments ?? []) }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await evidence.refresh(filenames: row.attachments ?? []) } }
        }
    }

    @ViewBuilder
    private func photoReference(_ phase: CDLQCPhase) -> some View {
        let names = CDLCaseQCCheckService.photos(for: phase, row: row)
        if names.isEmpty {
            Text("No \(phase.title.lowercased()) photo references.").font(.caption).foregroundStyle(.secondary)
        } else {
            ForEach(Array(names.enumerated()), id: \.element) { index, filename in
                if let image = evidence.previews[filename] {
                    NavigationLink {
                        CDLQCPhotoPreview(filename: filename, title: "\(phase.title) photo \(index + 1)")
                    } label: {
                        Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 140)
                    }
                    Text(CDLCasePhotoRecordService.record(forFilename: filename, on: row)?.photoKind == nil
                         ? "Photo \(index + 1) · kind not recorded; compare manually"
                         : "\(phase.title) photo \(index + 1)")
                        .font(.caption2).foregroundStyle(.secondary)
                } else {
                    Text("Photo \(index + 1) unavailable").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

@MainActor
private struct CDLQCEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var row: CDLCaseLog
    let item: CDLQCItem
    let phase: CDLQCPhase
    @Binding var values: [String]?
    @ObservedObject var evidence: CDLQCPhotoEvidence
    @State private var state: CDLQCState
    @State private var note: String
    @State private var photos: Set<String>
    @State private var openingFingerprint: String
    @State private var openingPhotoDigests: [String: String]
    @State private var errorMessage: String?

    init(row: CDLCaseLog, item: CDLQCItem, phase: CDLQCPhase, values: Binding<[String]?>, evidence: CDLQCPhotoEvidence) {
        self.row = row
        self.item = item
        self.phase = phase
        self._values = values
        self.evidence = evidence
        let check = CDLCaseQCCheckService.assessment(itemKey: item.id, phase: phase, values: values.wrappedValue, row: row, evidence: evidence.digests)
        self._state = State(initialValue: check.state)
        self._note = State(initialValue: check.recorded?.note ?? "")
        let available = Set(CDLCaseQCCheckService.photos(for: phase, row: row)).intersection(evidence.digests.keys)
        self._photos = State(initialValue: Set(check.recorded?.photoFilenames ?? []).intersection(available))
        self._openingFingerprint = State(initialValue: CDLCaseQCCheckService.fingerprint(for: phase, row: row))
        self._openingPhotoDigests = State(initialValue: evidence.digests)
    }

    private var evidenceChanged: Bool {
        openingFingerprint != CDLCaseQCCheckService.fingerprint(for: phase, row: row)
            || openingPhotoDigests != evidence.digests
    }

    private var canRecord: Bool {
        state != .unassessed && !evidence.isLoading && !evidenceChanged && !((item.handsOn && state == .pass || state == .notApplicable)
                            && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(item.title) {
                    Picker("Result", selection: $state) {
                        ForEach(CDLQCState.allCases) { Text($0 == .unassessed ? "Choose a result" : $0.title).tag($0) }
                    }
                    if item.handsOn {
                        Text("Record the inspection you performed. A photo alone cannot establish this result.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    TextField("Inspection note / reason for N/A", text: $note, axis: .vertical)
                    if evidence.isLoading { ProgressView("Checking photo evidence…") }
                    if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
                    if evidenceChanged {
                        Text("Case facts or photos changed. Close this check and review the updated evidence.")
                            .foregroundStyle(.red)
                    }
                }
                Section("Photos used for this check") {
                    ForEach(Array(CDLCaseQCCheckService.photos(for: phase, row: row).enumerated()), id: \.element) { index, filename in
                        if let image = evidence.previews[filename] {
                            Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 240)
                            Toggle("Use photo \(index + 1)", isOn: Binding(
                                get: { photos.contains(filename) },
                                set: { if $0 { photos.insert(filename) } else { photos.remove(filename) } }
                            ))
                        } else {
                            Text("Photo \(index + 1) unavailable")
                            Toggle("Use unavailable photo \(index + 1)", isOn: Binding(
                                get: { photos.contains(filename) },
                                set: { if !$0 { photos.remove(filename) } }
                            ))
                            .disabled(!photos.contains(filename))
                        }
                    }
                    if photos.isEmpty {
                        Text("No photo evidence selected. The result will be recorded as your manual observation.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                let history = CDLCaseQCCheckService.records(from: values)
                    .filter { $0.itemKey == item.id && $0.phase == phase }
                if !history.isEmpty {
                    Section("Recorded observations") {
                        ForEach(Array(history.enumerated()), id: \.offset) { _, record in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(record.state.title + (record.supersededAt == nil ? "" : " · superseded"))
                                Text("\(record.checkedBy) · \(record.checkedAt.formatted(date: .abbreviated, time: .shortened))")
                                if !record.note.isEmpty { Text(record.note) }
                                Text("\(record.photoFilenames.count) historical photo reference(s)")
                            }
                            .font(.caption)
                        }
                    }
                }
            }
            .navigationTitle(phase.title + " QC")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Use check") {
                        Task {
                            guard await evidence.refresh(filenames: row.attachments ?? []) else { return }
                            guard !evidenceChanged else {
                                errorMessage = "Photo evidence changed. Cancel and reopen this check to review it."
                                return
                            }
                            guard let next = CDLCaseQCCheckService.setting(
                                itemKey: item.id, phase: phase, state: state, photos: Array(photos), note: note,
                                actor: CDLCaseAuditService.actorName, values: values, row: row, evidence: evidence.digests
                            ) else {
                                errorMessage = "Choose a result, add any required note, and remove unavailable photo references."
                                return
                            }
                            values = next
                            dismiss()
                        }
                    }
                    .disabled(!canRecord)
                }
            }
        }
    }
}
