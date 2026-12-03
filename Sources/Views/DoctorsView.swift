import SwiftData
import SwiftUI

struct DoctorDirectoryItem: Identifiable {
    let normalizedName: String
    let displayName: String

    var id: String { normalizedName }
}

struct DoctorDirectoryListing {
    let visibleDoctors: [DoctorDirectoryItem]
    let inactiveKeys: Set<String>
    let activeCount: Int

    init(doctors: [DoctorDirectoryItem], activity: DoctorActivityResolver, showInactive: Bool) {
        let inactiveKeys = Set(doctors.filter {
            activity.isInactive(providerName: $0.displayName)
        }.map(\.normalizedName))
        let active = doctors.filter { !inactiveKeys.contains($0.normalizedName) }
        self.inactiveKeys = inactiveKeys
        activeCount = active.count
        visibleDoctors = showInactive ? doctors : active
    }
}

private struct DoctorCaseReassignmentSheetRequest: Identifiable {
    let sourceDoctorName: String
    let sourceDoctorKey: String

    var id: String { sourceDoctorKey }
}

private enum DoctorCaseFilter: String, CaseIterable, Identifiable {
    case all = "All"
    case open = "Open"
    case overdue = "Overdue"
    case review = "Review"
    case completed = "Completed"

    var id: String { rawValue }
}

private enum DoctorCasesSortMode: String, CaseIterable, Identifiable {
    case operational = "Operational"
    case patientLastName = "Patient Last Name"

    var id: String { rawValue }
}

struct DoctorsView: View {
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @ObservedObject private var doctorActivity = DoctorActivityStore.shared

    @State private var search: String = ""
    @State private var showInactive = false

    private struct DoctorMetrics {
        var totalCases = 0
        var openCases = 0
        var overdueCases = 0
        var firstProviderName: String?
    }

    private struct DoctorsSnapshot {
        let doctors: [DoctorDirectoryItem]
        let preferredContactByKey: [String: DoctorContact]
        let metricsByKey: [String: DoctorMetrics]
        let withOpenDoctorCount: Int
        let totalOverdueCount: Int
    }

    private func buildDoctorsSnapshot() -> DoctorsSnapshot {
        var preferredContactByKey: [String: DoctorContact] = [:]
        var preferredScoreByKey: [String: (Int, Int, Double)] = [:]
        for contact in doctorContacts {
            let key = DoctorDailyReportService.doctorIdentityKey(contact.name)
            guard !key.isEmpty else { continue }
            let score = contactScore(contact)
            if let existingScore = preferredScoreByKey[key] {
                if score > existingScore {
                    preferredScoreByKey[key] = score
                    preferredContactByKey[key] = contact
                }
            } else {
                preferredScoreByKey[key] = score
                preferredContactByKey[key] = contact
            }
        }

        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        var metricsByKey: [String: DoctorMetrics] = [:]
        var totalOverdueCount = 0
        for row in rows {
            let isOverdue = turnaroundPolicy.isOverdueAtCDL(row, evaluationContext: evaluationContext)
            if isOverdue {
                totalOverdueCount += 1
            }
            let key = DoctorDailyReportService.doctorIdentityKey(row.provider)
            guard !key.isEmpty else { continue }
            var metrics = metricsByKey[key] ?? DoctorMetrics()
            metrics.totalCases += 1
            if row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed" {
                metrics.openCases += 1
            }
            if isOverdue {
                metrics.overdueCases += 1
            }
            if metrics.firstProviderName == nil {
                let trimmedProvider = row.provider.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmedProvider.isEmpty {
                    metrics.firstProviderName = trimmedProvider
                }
            }
            metricsByKey[key] = metrics
        }

        var allKeys = Set(metricsByKey.keys)
        allKeys.formUnion(preferredContactByKey.keys)

        var withOpenDoctorCount = 0
        let doctors: [DoctorDirectoryItem] = allKeys.compactMap { normalizedName in
            let displayName: String
            if let contact = preferredContactByKey[normalizedName] {
                displayName = contact.name.trimmingCharacters(in: .whitespacesAndNewlines)
            } else if let provider = metricsByKey[normalizedName]?.firstProviderName {
                displayName = provider
            } else {
                displayName = normalizedName
            }
            guard !displayName.isEmpty else { return nil }
            if (metricsByKey[normalizedName]?.openCases ?? 0) > 0 {
                withOpenDoctorCount += 1
            }
            return DoctorDirectoryItem(
                normalizedName: normalizedName,
                displayName: displayName
            )
        }
        .sorted { lhs, rhs in
            lhs.displayName.localizedCaseInsensitiveCompare(rhs.displayName) == .orderedAscending
        }

        return DoctorsSnapshot(
            doctors: doctors,
            preferredContactByKey: preferredContactByKey,
            metricsByKey: metricsByKey,
            withOpenDoctorCount: withOpenDoctorCount,
            totalOverdueCount: totalOverdueCount
        )
    }

    private func filteredDoctors(
        in doctors: [DoctorDirectoryItem],
        preferredContactByKey: [String: DoctorContact]
    ) -> [DoctorDirectoryItem] {
        let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return doctors }

        return doctors.filter { item in
            if item.displayName.localizedCaseInsensitiveContains(trimmed) {
                return true
            }

            if let contact = preferredContactByKey[item.normalizedName] {
                return contact.emailTo.localizedCaseInsensitiveContains(trimmed)
                    || (contact.emailCC ?? "").localizedCaseInsensitiveContains(trimmed)
                    || (contact.phone ?? "").localizedCaseInsensitiveContains(trimmed)
            }

            return false
        }
    }

    var body: some View {
        let snapshot = buildDoctorsSnapshot()
        let listing = DoctorDirectoryListing(
            doctors: snapshot.doctors,
            activity: doctorActivity.resolver(contacts: doctorContacts),
            showInactive: showInactive
        )
        let filtered = filteredDoctors(
            in: listing.visibleDoctors,
            preferredContactByKey: snapshot.preferredContactByKey
        )
        List {
            Section {
                TextField("Search doctors...", text: $search)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Toggle("Show inactive", isOn: $showInactive)
            }

            Section("At a glance") {
                HStack(spacing: 10) {
                    SummaryStatCard(title: "Doctors", value: listing.activeCount, tint: ClinicVAColor.primaryBlue)
                    SummaryStatCard(
                        title: "With Open",
                        value: snapshot.withOpenDoctorCount,
                        tint: ClinicVAColor.statusOutsourced
                    )
                    SummaryStatCard(title: "Overdue", value: snapshot.totalOverdueCount, tint: ClinicVAColor.statusLate)
                }
                .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
            }

            if filtered.isEmpty {
                Section {
                    ContentUnavailableView(
                        "No matching doctors",
                        systemImage: "stethoscope",
                        description: Text("Try a different search or add cases with a provider name.")
                    )
                }
            } else {
                Section("Doctors") {
                    ForEach(filtered) { doctor in
                        let isInactive = listing.inactiveKeys.contains(doctor.normalizedName)
                        let contact = snapshot.preferredContactByKey[doctor.normalizedName]
                        let metrics = snapshot.metricsByKey[doctor.normalizedName] ?? DoctorMetrics()
                        NavigationLink {
                            DoctorCasesView(doctor: doctor)
                        } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top) {
                                    Text(doctor.displayName)
                                        .font(.headline)
                                    Spacer()
                                    if isInactive || contact?.sendDailyReport == false {
                                        Text(isInactive ? "Inactive" : "Paused")
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(ClinicVAColor.divider.opacity(0.85), in: Capsule())
                                    }
                                }

                                if let contact {
                                    let emailLine = contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
                                    Text(emailLine.isEmpty ? "Doctor contact on file" : "To: \(emailLine)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                } else {
                                    Text("No doctor contact record yet")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }

                                HStack(spacing: 12) {
                                    Text("\(metrics.totalCases) total")
                                    Text("\(metrics.openCases) open")
                                    Text("\(metrics.overdueCases) overdue")
                                }
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Doctors")
    }

    private func contactScore(_ contact: DoctorContact) -> (Int, Int, Double) {
        let hasEmail = contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0 : 1
        let hasPhone = (contact.phone ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0 : 1
        return (
            hasEmail,
            hasPhone,
            contact.updatedAt.timeIntervalSinceReferenceDate
        )
    }
}

private struct DoctorCasesView: View {
    let doctor: DoctorDirectoryItem

    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared

    @State private var search: String = ""
    @State private var selectedFilter: DoctorCaseFilter = .all
    @State private var selectedSortMode: DoctorCasesSortMode = .operational
    @State private var reassignmentRequest: DoctorCaseReassignmentSheetRequest?

    private var contact: DoctorContact? {
        let matches = doctorContacts.filter {
            DoctorDailyReportService.doctorIdentityKey($0.name) == doctor.normalizedName
        }
        guard !matches.isEmpty else { return nil }

        return matches.max { lhs, rhs in
            contactScore(lhs) < contactScore(rhs)
        }
    }

    private struct DoctorCasesSnapshot {
        let totalCount: Int
        let openCount: Int
        let overdueIDs: Set<UUID>
        let reviewIDs: Set<UUID>
        let visibleCases: [CDLCaseLog]
    }

    private func buildDoctorCasesSnapshot() -> DoctorCasesSnapshot {
        let currentCases = rows.filter {
            DoctorDailyReportService.doctorIdentityKey($0.provider) == doctor.normalizedName
        }
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        var openCount = 0
        var overdueIDs = Set<UUID>()
        var reviewIDs = Set<UUID>()

        for row in currentCases {
            if row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed" {
                openCount += 1
            }
            if turnaroundPolicy.isOverdueAtCDL(row, evaluationContext: evaluationContext) {
                overdueIDs.insert(row.id)
            }
            if row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty {
                reviewIDs.insert(row.id)
            }
        }

        let trimmedSearch = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let needsPatientLookup = !trimmedSearch.isEmpty || selectedSortMode == .patientLastName
        var patientsByKey: [PatientCaseLinker.IdentityKey: [Patient]] = [:]
        if needsPatientLookup {
            patientsByKey.reserveCapacity(patients.count)
            for patient in patients {
                patientsByKey[PatientCaseLinker.identityKey(for: patient), default: []].append(patient)
            }
        }

        let filtered = currentCases.filter { row in
            guard matchesFilter(row, overdueIDs: overdueIDs, reviewIDs: reviewIDs) else { return false }
            guard !trimmedSearch.isEmpty else { return true }
            let matchedPatients = PatientCaseLinker.identityKey(for: row).flatMap { patientsByKey[$0] } ?? []
            let linkedPatientText = matchedPatients.map { patient in
                [patient.fullName, patient.firstName, patient.lastName, patient.displayLabel].joined(separator: " ")
            }.joined(separator: " ")
            let haystack = [
                DoctorDailyReportService.caseNumber(row),
                DoctorDailyReportService.patientInfo(row),
                linkedPatientText,
                row.caseType,
                row.product ?? "",
                row.doctorNumber ?? "",
                row.notes ?? "",
                row.status
            ].joined(separator: " ")
            return haystack.localizedCaseInsensitiveContains(trimmedSearch)
        }

        let sorted: [CDLCaseLog]
        switch selectedSortMode {
        case .operational:
            sorted = filtered.sorted { $0.date > $1.date }
        case .patientLastName:
            let keyed: [(row: CDLCaseLog, lastName: String, firstName: String)] = filtered.map { row in
                let components = PatientCaseLinker.components(from: row)
                let matchedPatient: Patient? = components.flatMap { c in
                    let key = PatientCaseLinker.IdentityKey(
                        lastName: c.lastName.uppercased().trimmingCharacters(in: .whitespacesAndNewlines),
                        firstInitial: c.firstInitial.uppercased().trimmingCharacters(in: .whitespacesAndNewlines),
                        last4: Patient.last4Input(c.last4)
                    )
                    return patientsByKey[key]?.first
                }
                let lastName: String
                if let pLast = matchedPatient?.lastName.trimmingCharacters(in: .whitespacesAndNewlines), !pLast.isEmpty {
                    lastName = pLast
                } else if let cLast = components?.lastName.trimmingCharacters(in: .whitespacesAndNewlines), !cLast.isEmpty {
                    lastName = cLast
                } else {
                    lastName = DoctorDailyReportService.patientInfo(row)
                }
                let firstName: String
                if let pFirst = matchedPatient?.firstName.trimmingCharacters(in: .whitespacesAndNewlines), !pFirst.isEmpty {
                    firstName = pFirst
                } else if let cFirst = components?.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines), !cFirst.isEmpty {
                    firstName = cFirst
                } else {
                    firstName = row.patientId
                }
                return (row, lastName, firstName)
            }
            sorted = keyed.sorted { lhs, rhs in
                let lastNameOrder = lhs.lastName.localizedCaseInsensitiveCompare(rhs.lastName)
                if lastNameOrder != .orderedSame {
                    return lastNameOrder == .orderedAscending
                }
                let firstNameOrder = lhs.firstName.localizedCaseInsensitiveCompare(rhs.firstName)
                if firstNameOrder != .orderedSame {
                    return firstNameOrder == .orderedAscending
                }
                return lhs.row.date > rhs.row.date
            }.map(\.row)
        }

        return DoctorCasesSnapshot(
            totalCount: currentCases.count,
            openCount: openCount,
            overdueIDs: overdueIDs,
            reviewIDs: reviewIDs,
            visibleCases: sorted
        )
    }

    var body: some View {
        let snapshot = buildDoctorCasesSnapshot()
        let overdueIDs = snapshot.overdueIDs
        let reviewIDs = snapshot.reviewIDs
        let visibleCases = snapshot.visibleCases
        List {
            Section("Doctor") {
                VStack(alignment: .leading, spacing: 8) {
                    Text(doctor.displayName)
                        .font(.headline)

                    if let contact {
                        if !contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            Text("To: \(contact.emailTo)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        if let phone = contact.phone,
                           !phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            Text("Phone: \(phone)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text(contact.sendDailyReport ? "Daily report enabled" : "Daily report paused")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    } else {
                        Text("No doctor contact record on file.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }

            Section {
                VStack(alignment: .leading, spacing: 12) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(DoctorCaseFilter.allCases) { filter in
                                Button(filter.rawValue) {
                                    withAnimation(.easeInOut(duration: 0.15)) {
                                        selectedFilter = filter
                                    }
                                }
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 12)
                                .padding(.vertical, 7)
                                .background(selectedFilter == filter ? ClinicVAColor.selectedField : ClinicVAColor.divider.opacity(0.65))
                                .clipShape(Capsule())
                                .foregroundStyle(selectedFilter == filter ? ClinicVAColor.primaryBlue : ClinicVAColor.text)
                            }
                        }
                        .padding(.vertical, 2)
                    }

                    TextField("Search this doctor's cases...", text: $search)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    Picker("Sort", selection: $selectedSortMode) {
                        ForEach(DoctorCasesSortMode.allCases) { mode in
                            Text(mode.rawValue).tag(mode)
                        }
                    }
                    .pickerStyle(.menu)
                }
            }

            Section("At a glance") {
                VStack(spacing: 10) {
                    HStack(spacing: 10) {
                        SummaryStatCard(title: "Total", value: snapshot.totalCount, tint: ClinicVAColor.primaryBlue)
                        SummaryStatCard(title: "Open", value: snapshot.openCount, tint: ClinicVAColor.statusOutsourced)
                    }
                    HStack(spacing: 10) {
                        SummaryStatCard(title: "Overdue", value: overdueIDs.count, tint: ClinicVAColor.statusLate)
                        SummaryStatCard(title: "Review", value: reviewIDs.count, tint: ClinicVAColor.statusDueSoon)
                    }
                }
                .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
            }

            if visibleCases.isEmpty {
                Section {
                    ContentUnavailableView(
                        "No matching cases",
                        systemImage: "shippingbox",
                        description: Text("Adjust the filter or search for another case.")
                    )
                }
            } else {
                Section("Cases") {
                    ForEach(visibleCases) { row in
                        NavigationLink {
                            CDLCaseDetailView(row: row)
                        } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top) {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(DoctorDailyReportService.caseNumber(row))
                                            .font(.headline)
                                        Text(DoctorDailyReportService.patientInfo(row))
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
                                    Text(row.product?.isEmpty == false ? (row.product ?? "") : row.caseType)
                                        .font(.caption)
                                    Text(row.resolvedLabName)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                    if let due = row.requestedReturnDate {
                                        Text("Return: \(due, style: .date)")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                }

                                HStack(spacing: 8) {
                                    if overdueIDs.contains(row.id) {
                                        caseBadge("Overdue", tint: ClinicVAColor.statusLate)
                                    }
                                    if reviewIDs.contains(row.id) {
                                        caseBadge("Needs review", tint: ClinicVAColor.statusDueSoon)
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle(doctor.displayName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    reassignmentRequest = DoctorCaseReassignmentSheetRequest(
                        sourceDoctorName: doctor.displayName,
                        sourceDoctorKey: DoctorDailyReportService.doctorIdentityKey(doctor.displayName)
                    )
                } label: {
                    Label("Reassign Cases", systemImage: "arrow.left.arrow.right")
                }
                .disabled(snapshot.openCount == 0)
            }
        }
        .sheet(item: $reassignmentRequest) { request in
            DoctorCaseReassignmentSheet(
                sourceDoctorName: request.sourceDoctorName,
                sourceDoctorKey: request.sourceDoctorKey
            )
        }
    }

    private func contactScore(_ contact: DoctorContact) -> (Int, Int, Double) {
        let hasEmail = contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0 : 1
        let hasPhone = (contact.phone ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0 : 1
        return (
            hasEmail,
            hasPhone,
            contact.updatedAt.timeIntervalSinceReferenceDate
        )
    }

    private func matchesFilter(_ row: CDLCaseLog, overdueIDs: Set<UUID>, reviewIDs: Set<UUID>) -> Bool {
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        switch selectedFilter {
        case .all:
            return true
        case .open:
            return status != "completed"
        case .overdue:
            return overdueIDs.contains(row.id)
        case .review:
            return reviewIDs.contains(row.id)
        case .completed:
            return status == "completed"
        }
    }

    private func statusColor(_ status: String) -> Color {
        ClinicVAColor.caseStatus(status)
    }

    @ViewBuilder
    private func caseBadge(_ text: String, tint: Color) -> some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 7)
            .padding(.vertical, 4)
            .background(tint.opacity(0.18), in: Capsule())
            .foregroundStyle(tint)
    }
}
