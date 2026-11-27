import type { CDLCaseSyncEnvelope } from "../types";

const placeholderDate = "1970-01-01T00:00:00.000Z";

// Older clients expect a complete envelope in legacy feeds and conflict responses.
// Build it explicitly so new case fields cannot accidentally pass through.
export function archivedCaseMarker({ sync }: CDLCaseSyncEnvelope): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: sync.stableId,
      caseDate: placeholderDate,
      direction: "Outgoing",
      status: "intake",
      providerName: "",
      patientIdentifier: "",
      caseType: "",
      priority: "routine",
      labName: "",
      doctorCaseId: null,
      digitalCase: null,
      deliveryMode: null,
      product: null,
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: null,
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false
    },
    sync: {
      stableId: sync.stableId,
      syncVersion: sync.syncVersion,
      createdAt: placeholderDate,
      updatedAt: sync.updatedAt,
      deletedAt: sync.deletedAt,
      lastSyncedAt: null,
      baseSyncVersion: null,
      updateSource: "web",
      sourceDeviceId: null,
      updatedByUserId: null,
      conflict: null
    }
  };
}
