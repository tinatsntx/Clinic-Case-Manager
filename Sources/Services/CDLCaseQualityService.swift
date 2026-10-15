import Foundation

enum CDLCaseQualityService {
    static func issues(for row: CDLCaseLog) -> [String] {
        var result = issues(
            direction: row.direction,
            label: row.label,
            patientId: row.patientId,
            provider: row.provider,
            docCaseId: row.docCaseId,
            product: row.product,
            caseType: row.caseType,
            requestedReturnDate: row.requestedReturnDate,
            nextWalkoverDate: row.nextWalkoverDate,
            sentToCdlAt: row.sentToCdlAt,
            receivedFromCdlAt: row.receivedFromCdlAt,
            deliveryMode: row.deliveryMode,
            handoffBatchCode: row.handoffBatchCode,
            handoffDeliveredAt: row.handoffDeliveredAt,
            handoffDeliveredTo: row.handoffDeliveredTo,
            handoffProofAttachments: row.handoffProofAttachments
        )
        if PatientCaseLinker.identityReviewRequired(for: row) {
            result.append("Patient identity requires review (see Notes)")
        }
        return result
    }

    static func issues(
        direction: String,
        label: String?,
        patientId: String?,
        provider: String?,
        docCaseId: String?,
        product: String?,
        caseType: String?,
        requestedReturnDate: Date?,
        nextWalkoverDate: Date? = nil,
        sentToCdlAt: Date?,
        receivedFromCdlAt: Date?,
        deliveryMode: String? = nil,
        handoffBatchCode: String? = nil,
        handoffDeliveredAt: Date? = nil,
        handoffDeliveredTo: String? = nil,
        handoffProofAttachments: [String]? = nil
    ) -> [String] {
        var out: [String] = []
        let dir = direction.lowercased()
        let canonicalPatientId = normalized(patientId)
        let queuedWalkover = isQueuedWalkover(
            deliveryMode: deliveryMode,
            nextWalkoverDate: nextWalkoverDate,
            sentToCdlAt: sentToCdlAt,
            receivedFromCdlAt: receivedFromCdlAt,
            handoffDeliveredAt: handoffDeliveredAt
        )

        if canonicalPatientId.isEmpty {
            out.append("Missing patient ID")
        }
        if canonicalPatientId.uppercased().hasPrefix("LAST,")
            || canonicalPatientId.uppercased().contains("UNKNOWN")
            || normalized(label).uppercased().hasPrefix("LAST ")
        {
            out.append("Patient identity likely OCR placeholder")
        }
        if normalized(provider).isEmpty || normalized(provider) == "DR" {
            out.append("Missing doctor/provider")
        }
        if CDLDocumentIdentifierService.normalizedCaseNumber(docCaseId) == nil {
            out.append("Missing or invalid CN case number; DOC belongs in Doctor number")
        }
        if normalized(product).isEmpty && normalized(caseType).isEmpty {
            out.append("Missing product/case type")
        }
        if requestedReturnDate == nil {
            out.append("Missing requested return date")
        }

        if dir == "outgoing" && sentToCdlAt == nil && !queuedWalkover {
            out.append("Missing sent-to-CDL date")
        }
        if dir == "incoming" && receivedFromCdlAt == nil {
            out.append("Missing received-from-CDL date")
        }
        if dir == "outgoing" && CDLCaseLog.isWalkoverDeliveryMode(deliveryMode) && !queuedWalkover {
            if normalized(handoffBatchCode).isEmpty {
                out.append("Missing walkover batch ID")
            }
            if handoffDeliveredAt == nil {
                out.append("Missing walkover handoff time")
            }
            if normalized(handoffDeliveredTo).isEmpty {
                out.append("Missing walkover recipient")
            }
            if (handoffProofAttachments ?? []).isEmpty {
                out.append("Missing walkover proof photo")
            }
        }

        if let sentToCdlAt, let requestedReturnDate, requestedReturnDate < sentToCdlAt {
            out.append("Requested return date is before sent date")
        }

        if let receivedFromCdlAt, let sentToCdlAt, receivedFromCdlAt < sentToCdlAt {
            out.append("Received date is before sent date")
        }

        return out
    }

    static func applyReviewFlag(to row: CDLCaseLog) {
        row.needsReview = !issues(for: row).isEmpty
    }

    private static func normalized(_ value: String?) -> String {
        (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func isQueuedWalkover(
        deliveryMode: String?,
        nextWalkoverDate: Date?,
        sentToCdlAt: Date?,
        receivedFromCdlAt: Date?,
        handoffDeliveredAt: Date?
    ) -> Bool {
        CDLCaseLog.isWalkoverDeliveryMode(deliveryMode)
            && nextWalkoverDate != nil
            && sentToCdlAt == nil
            && receivedFromCdlAt == nil
            && handoffDeliveredAt == nil
    }
}
