import type { CDLCaseSyncEnvelope } from "../types";

export const syntheticSeedCases: CDLCaseSyncEnvelope[] = [
  {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000101",
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider Alpha",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "urgent",
      labName: "CDL",
      doctorCaseId: "SYN-CASE-101",
      product: "Synthetic Crown",
      tooth: "12",
      shade: "A1",
      requestedReturnDate: "2026-05-24T20:00:00.000Z",
      sentToCdlAt: "2026-05-20T15:30:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
      needsReview: true
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000101",
      syncVersion: 1,
      createdAt: "2026-05-20T14:05:00.000Z",
      updatedAt: "2026-05-25T12:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  },
  {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000102",
      caseDate: "2026-05-21T15:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider Beta",
      patientIdentifier: "SYNTHETIC, S0001",
      caseType: "Bridge",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-CASE-102",
      product: "Synthetic Bridge",
      tooth: "19",
      shade: "B2",
      requestedReturnDate: "2026-05-29T20:00:00.000Z",
      sentToCdlAt: "2026-05-21T16:00:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
      needsReview: false
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000102",
      syncVersion: 1,
      createdAt: "2026-05-21T15:05:00.000Z",
      updatedAt: "2026-05-25T13:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  },
  {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000103",
      caseDate: "2026-05-22T16:00:00.000Z",
      direction: "Incoming",
      status: "completed",
      providerName: "Synthetic Provider Gamma",
      patientIdentifier: "SYNTHETIC, S0002",
      caseType: "Night Guard",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-CASE-103",
      product: "Synthetic Guard",
      tooth: null,
      shade: null,
      requestedReturnDate: "2026-05-26T20:00:00.000Z",
      sentToCdlAt: "2026-05-22T17:00:00.000Z",
      receivedFromCdlAt: "2026-05-25T15:00:00.000Z",
      completedAt: "2026-05-25T16:00:00.000Z",
      needsReview: false
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000103",
      syncVersion: 1,
      createdAt: "2026-05-22T16:05:00.000Z",
      updatedAt: "2026-05-25T16:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  }
];
