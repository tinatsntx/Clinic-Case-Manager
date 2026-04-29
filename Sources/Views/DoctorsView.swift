import SwiftData
import SwiftUI

private struct DoctorDirectoryItem: Identifiable {
    let normalizedName: String
    let displayName: String

    var id: String { normalizedName }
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

    @State private var search: String = ""

    private var doctorItems: [DoctorDirectoryItem] {
        let caseNames = rows
            .map { DoctorDailyReportService.normalizedDoctorName($0.provider) }
            .filter { !$0.isEmpty }
        let contactNames = doctorContacts
            .map { DoctorDailyReportService.normalizedDoctorName($0.name) }
            .filter { !$0.isEmpty }

        let allNames = Set(caseNames).union(contactNames)

        return allNames.compactMap { normalizedName in
            let contacts = contactsMatching(normalizedName: normalizedName)
            let cases = casesMatching(normalizedName: normalizedName)
            let displayName = preferredDisplayName(
                normalizedName: normalizedName,
                contacts: contacts,
                cases: cases
            )

            guard !displayName.isEmpty else { return nil }

            return DoctorDirectoryItem(
                normalizedName: normalizedName,
                displayName: displayName
            )
        }
        .sorted { lhs, rhs in
            lhs.displayName.localizedCaseInsensitiveCompare(rhs.displayName) == .orderedAscending
        }
    }

    private var filteredDoctors: [DoctorDirectoryItem] {
        let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return doctorItems }

        return doctorItems.filter { item in
            if item.displayName.localizedCaseInsensitiveContains(trimmed) {
                return true
            }

            if let contact = preferredContact(for: item.normalizedName) {
                return contact.emailTo.localizedCaseInsensitiveContains(trimmed)
                    || (contact.emailCC ?? "").localizedCaseInsensitiveContains(trimmed)
                    || (contact.phone ?? "").localizedCaseInsensitiveContains(trimmed)
            }

            return false
        }
    }

    private var doctorCount: Int {
        doctorItems.count
    }

    private var doctorsWithOpenCasesCount: Int {
        doctorItems.filter { openCaseCount(for: $0.normalizedName) > 0 }.count
    }

    private var overdueCaseCount: Int {
        rows.filter(\.isOverdueAtCDL).count
    }

    var body: some View {
        List {
            Section {
                TextField("Search doctors...", text: $search)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }

            Section("At a glance") {
                HStack(spacing: 10) {
                    DoctorStatCard(title: "Doctors", value: doctorCount, tint: ClinicVAColor.primaryBlue)
                    DoctorStatCard(title: "With Open", value: doctorsWithOpenCasesCount, tint: ClinicVAColor.statusOutsourced)
                    DoctorStatCard(title: "Overdue", value: overdueCaseCount, tint: ClinicVAColor.statusLate)
                }
                .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
            }

            if filteredDoctors.isEmpty {
                Section {
                    ContentUnavailableView(
                        "No matching doctors",
                        systemImage: "stethoscope",
                        description: Text("Try a different search or add cases with a provider name.")
                    )
                }
            } else {
                Section("Doctors") {
                    ForEach(filteredDoctors) { doctor in
                        NavigationLink {
                            DoctorCasesView(doctor: doctor)
                        } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top) {
                                    Text(doctor.displayName)
                                        .font(.headline)
                                    Spacer()
                                    if let contact = preferredContact(for: doctor.normalizedName),
                                       !contact.sendDailyReport {
                                        Text("Paused")
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(ClinicVAColor.divider.opacity(0.85), in: Capsule())
                                    }
                                }

                                if let contact = preferredContact(for: doctor.normalizedName) {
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
                                    Text("\(caseCount(for: doctor.normalizedName)) total")
                                    Text("\(openCaseCount(for: doctor.normalizedName)) open")
                                    Text("\(overdueCaseCount(for: doctor.normalizedName)) overdue")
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

    private func contactsMatching(normalizedName: String) -> [DoctorContact] {
        doctorContacts.filter {
            DoctorDailyReportService.normalizedDoctorName($0.name) == normalizedName
        }
    }

    private func casesMatching(normalizedName: String) -> [CDLCaseLog] {
        rows.filter {
            DoctorDailyReportService.normalizedDoctorName($0.provider) == normalizedName
        }
    }

    private func preferredContact(for normalizedName: String) -> DoctorContact? {
        let matches = contactsMatching(normalizedName: normalizedName)
        guard !matches.isEmpty else { return nil }

        return matches.max { lhs, rhs in
            contactScore(lhs) < contactScore(rhs)
        }
    }

    private func preferredDisplayName(
        normalizedName: String,
        contacts: [DoctorContact],
        cases: [CDLCaseLog]
    ) -> String {
        if let contact = contacts.max(by: { contactScore($0) < contactScore($1) }) {
            return contact.name.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        if let provider = cases
            .map(\.provider)
            .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
            .first(where: { !$0.isEmpty }) {
            return provider
        }

        return normalizedName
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

    private func caseCount(for normalizedName: String) -> Int {
        casesMatching(normalizedName: normalizedName).count
    }

    private func openCaseCount(for normalizedName: String) -> Int {
        casesMatching(normalizedName: normalizedName)
            .filter { $0.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed" }
            .count
    }

    private func overdueCaseCount(for normalizedName: String) -> Int {
        casesMatching(normalizedName: normalizedName)
            .filter(\.isOverdueAtCDL)
            .count
    }
}

private struct DoctorCasesView: View {
    let doctor: DoctorDirectoryItem

    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]

    @State private var search: String = ""
    @State private var selectedFilter: DoctorCaseFilter = .all
    @State private var selectedSortMode: DoctorCasesSortMode = .operational

    private var contact: DoctorContact? {
        let matches = doctorContacts.filter {
            DoctorDailyReportService.normalizedDoctorName($0.name) == doctor.normalizedName
        }
        guard !matches.isEmpty else { return nil }

        return matches.max { lhs, rhs in
            contactScore(lhs) < contactScore(rhs)
        }
    }

    private var doctorCases: [CDLCaseLog] {
        rows.filter {
            DoctorDailyReportService.normalizedDoctorName($0.provider) == doctor.normalizedName
        }
    }

    private var filteredCases: [CDLCaseLog] {
        doctorCases.filter { row in
            let matchesSearch: Bool = {
                let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !trimmed.isEmpty else { return true }

                let haystack = [
                    DoctorDailyReportService.caseNumber(row),
                    DoctorDailyReportService.patientInfo(row),
                    patientSearchText(for: row),
                    row.caseType,
                    row.product ?? "",
                    row.notes ?? "",
                    row.status
                ].joined(separator: " ")

                return haystack.localizedCaseInsensitiveContains(trimmed)
            }()

            return matchesSearch && matchesFilter(row)
        }
        .sorted { lhs, rhs in
            sortRows(lhs, rhs)
        }
    }

    private var openCount: Int {
        doctorCases.filter { $0.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed" }.count
    }

    private var overdueCount: Int {
        doctorCases.filter(\.isOverdueAtCDL).count
    }

    private var reviewCount: Int {
        doctorCases.filter { $0.needsReview || !CDLCaseQualityService.issues(for: $0).isEmpty }.count
    }

    var body: some View {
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
                                .foregroundStyle(selectedFilter == filter ? ClinicVAColor.navy : ClinicVAColor.text)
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
                        DoctorStatCard(title: "Total", value: doctorCases.count, tint: ClinicVAColor.primaryBlue)
                        DoctorStatCard(title: "Open", value: openCount, tint: ClinicVAColor.statusOutsourced)
                    }
                    HStack(spacing: 10) {
                        DoctorStatCard(title: "Overdue", value: overdueCount, tint: ClinicVAColor.statusLate)
                        DoctorStatCard(title: "Review", value: reviewCount, tint: ClinicVAColor.statusDueSoon)
                    }
                }
                .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
            }

            if filteredCases.isEmpty {
                Section {
                    ContentUnavailableView(
                        "No matching cases",
                        systemImage: "shippingbox",
                        description: Text("Adjust the filter or search for another case.")
                    )
                }
            } else {
                Section("Cases") {
                    ForEach(filteredCases) { row in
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
                                    if row.isOverdueAtCDL {
                                        caseBadge("Overdue", tint: ClinicVAColor.statusLate)
                                    }
                                    if row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty {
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

    private func patientSearchText(for row: CDLCaseLog) -> String {
        let matches = patients.filter { PatientCaseLinker.matches(row, patient: $0) }
        guard !matches.isEmpty else { return "" }

        return matches.map { patient in
            [
                patient.fullName,
                patient.firstName,
                patient.lastName,
                patient.displayLabel
            ].joined(separator: " ")
        }
        .joined(separator: " ")
    }

    private func sortRows(_ lhs: CDLCaseLog, _ rhs: CDLCaseLog) -> Bool {
        switch selectedSortMode {
        case .operational:
            return lhs.date > rhs.date
        case .patientLastName:
            let leftLastName = patientSortLastName(for: lhs)
            let rightLastName = patientSortLastName(for: rhs)
            let lastNameOrder = leftLastName.localizedCaseInsensitiveCompare(rightLastName)
            if lastNameOrder != .orderedSame {
                return lastNameOrder == .orderedAscending
            }

            let leftFirstName = patientSortFirstName(for: lhs)
            let rightFirstName = patientSortFirstName(for: rhs)
            let firstNameOrder = leftFirstName.localizedCaseInsensitiveCompare(rightFirstName)
            if firstNameOrder != .orderedSame {
                return firstNameOrder == .orderedAscending
            }

            return lhs.date > rhs.date
        }
    }

    private func patientSortLastName(for row: CDLCaseLog) -> String {
        if let patient = patients.first(where: { PatientCaseLinker.matches(row, patient: $0) }) {
            let lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        if let components = PatientCaseLinker.components(from: row) {
            let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        return DoctorDailyReportService.patientInfo(row)
    }

    private func patientSortFirstName(for row: CDLCaseLog) -> String {
        if let patient = patients.first(where: { PatientCaseLinker.matches(row, patient: $0) }) {
            let firstName = patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !firstName.isEmpty {
                return firstName
            }
        }

        if let components = PatientCaseLinker.components(from: row) {
            let firstInitial = components.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines)
            if !firstInitial.isEmpty {
                return firstInitial
            }
        }

        return row.patientId
    }

    private func matchesFilter(_ row: CDLCaseLog) -> Bool {
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let needsReview = row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty

        switch selectedFilter {
        case .all:
            return true
        case .open:
            return status != "completed"
        case .overdue:
            return row.isOverdueAtCDL
        case .review:
            return needsReview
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

private struct DoctorStatCard: View {
    let title: String
    let value: Int
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(value)")
                .font(.title2.weight(.bold))
                .foregroundStyle(tint)
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(ClinicVAColor.divider, lineWidth: 1)
        )
    }
}
