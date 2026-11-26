import SwiftData
import SwiftUI

struct PatientInitialReviewView: View {
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName)]) private var patients: [Patient]
    @Query private var cases: [CDLCaseLog]

    private var findings: [PatientInitialReviewService.Finding] {
        PatientInitialReviewService.findings(patients: patients, cases: cases)
    }

    var body: some View {
        List {
            Section {
                Text("Cases with the same surname and last four digits have initials that differ from the saved patient or from each other. Check the original records before deciding which identity is correct. This report changes nothing.")
                    .font(.footnote)
            }
            Section("Patients to review") {
                if findings.isEmpty {
                    Text("No differing initials found.")
                        .foregroundStyle(.secondary)
                }
                ForEach(findings) { finding in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(finding.patientLabel).font(.headline)
                        Text("Saved initial: \(finding.patientInitial.isEmpty ? "Unknown" : finding.patientInitial)")
                        Text("Case initials: \(finding.caseInitials.joined(separator: ", ")) (\(finding.caseCount) cases)")
                    }
                    .font(.subheadline)
                }
            }
        }
        .navigationTitle("Patient Initial Review")
    }
}
