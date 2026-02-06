import Foundation

final class SheetsService: ObservableObject {
    static let shared = SheetsService()
    private init() {}

    @Published var endpointURL: String = UserDefaults.standard.string(forKey: "SheetsEndpointURL") ?? ""
    @Published var autoPost: Bool = UserDefaults.standard.bool(forKey: "SheetsAutoPost")

    func saveSettings() {
        UserDefaults.standard.set(endpointURL, forKey: "SheetsEndpointURL")
        UserDefaults.standard.set(autoPost, forKey: "SheetsAutoPost")
    }

    func autoPostIfEnabled(row: CDLCaseLog) {
        guard autoPost else { return }
        guard !row.needsReview else { return }
        guard CDLCaseQualityService.issues(for: row).isEmpty else { return }
        Task { try? await post(row: row) }
    }

    func post(row: CDLCaseLog) async throws {
        guard let url = URL(string: endpointURL), !endpointURL.isEmpty else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let payload: [String: Any] = [
            "direction": row.direction.lowercased() == "outgoing" ? "outgoing" : "incoming",
            "doctor": row.provider,
            "doc_case_id": row.docCaseId ?? "",
            "patient_id": row.patientId,
            "case_type": row.caseType,
            "priority": row.priority,
            "due_date": row.requestedReturnDate.map { CDLCaseLog.isoDayFormatter.string(from: $0) } ?? "",
            "delivery_mode": row.deliveryMode ?? (row.digitalCase == true ? "digital" : "walk-over"),
            "notes": row.notes ?? "",
            "attachments": row.attachments ?? []
        ]

        req.httpBody = try JSONSerialization.data(withJSONObject: payload, options: [])

        let (_, resp) = try await URLSession.shared.data(for: req)
        if let http = resp as? HTTPURLResponse, http.statusCode >= 300 {
            print("Sheets post failed: status \(http.statusCode)")
        }
    }
}
