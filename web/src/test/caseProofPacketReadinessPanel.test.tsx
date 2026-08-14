import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { resolveCurrentOverdueCases } from "../domain/cdlOverdueSource";
import { CaseDetailPage } from "../pages/CaseDetailPage";
import type { CaseProofPacketReadiness, CDLCaseSyncEnvelope } from "../types";

const item: CDLCaseSyncEnvelope = {
  contractVersion: 1,
  recordType: "cdlCaseLog",
  record: {
    id: "00000000-0000-4000-8000-000000000001",
    caseDate: "2026-07-20T10:00:00.000Z",
    direction: "Outgoing",
    status: "intake",
    providerName: "Synthetic Provider",
    patientIdentifier: "SAMPLE, S0001",
    caseType: "Crown",
    priority: "routine",
    labName: "Synthetic Lab",
    doctorCaseId: "SYN-001",
    digitalCase: true,
    deliveryMode: "Synthetic scan",
    product: "Zirconia",
    tooth: "19",
    shade: null,
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: "2026-08-01T12:00:00.000Z",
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
    stableId: "00000000-0000-4000-8000-000000000001",
    syncVersion: 1,
    createdAt: "2026-07-20T10:00:00.000Z",
    updatedAt: "2026-07-20T10:00:00.000Z",
    deletedAt: null,
    lastSyncedAt: null,
    baseSyncVersion: 0,
    updateSource: "seed",
    sourceDeviceId: null,
    updatedByUserId: null,
    conflict: null
  }
};

const readiness: CaseProofPacketReadiness = {
  contractVersion: 1,
  caseId: item.record.id,
  templateKey: "single_crown",
  templateLabel: "Single Crown",
  status: "incomplete",
  ready: false,
  counts: { required: 10, present: 9, missing: 1, unverified: 1, recommendedMissing: 0 },
  items: [
    {
      key: "shade",
      label: "Shade",
      importance: "required",
      evidenceKind: "scalar_field",
      status: "missing",
      blocking: true
    },
    {
      key: "prep_photo",
      label: "Preparation photo",
      importance: "recommended",
      evidenceKind: "photo_expected",
      status: "unverified",
      blocking: false
    }
  ]
};

function renderCasePanel(packetReadiness: CaseProofPacketReadiness) {
  render(
    <AuthProvider
      authMode="token"
      initialSession={{ userId: "operator", role: "operator", authMode: "dev", backendVerified: true }}
    >
      <CaseDetailPage
        item={item}
        cases={[item]}
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        currentOverdue={resolveCurrentOverdueCases([item], null, defaultCdlTurnaroundRuleSettings())}
        auditEvents={[]}
        packetReadiness={packetReadiness}
        onEdit={vi.fn()}
        onArchive={vi.fn()}
        onReceive={vi.fn()}
      />
    </AuthProvider>
  );
  return screen.getByRole("region", { name: "CaseProof packet readiness" });
}

describe("CaseProof packet-readiness case panel", () => {
  it("names missing items and offers a printable cover sheet", () => {
    const panel = renderCasePanel(readiness);

    expect(within(panel).getByText("1 required item missing")).toBeInTheDocument();
    expect(within(panel).getByText("Shade")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Print cover sheet" })).toBeInTheDocument();
    expect(within(panel).getByText(/does not send, approve, upload, or release/iu)).toBeInTheDocument();
  });

  it("labels untracked evidence as not tracked rather than missing", () => {
    const panel = renderCasePanel(readiness);

    // "Missing" must stay reserved for a tracked field the clinic can fill in.
    expect(within(panel).getByText("Missing")).toBeInTheDocument();
    expect(within(panel).getByText("Not tracked")).toBeInTheDocument();
    expect(within(panel).getByText(/not stored in Clinic Case Manager/iu)).toBeInTheDocument();
  });

  it("does not accuse the clinic when only untracked evidence remains", () => {
    const panel = renderCasePanel({
      ...readiness,
      status: "needs_confirmation",
      ready: true,
      counts: { required: 10, present: 10, missing: 0, unverified: 2, recommendedMissing: 0 },
      items: readiness.items.map((entry) => ({ ...entry, status: "unverified", blocking: false }))
    });

    expect(within(panel).getByText("2 items to confirm outside the app")).toBeInTheDocument();
    expect(within(panel).getByText("Confirm items")).toBeInTheDocument();
    expect(within(panel).queryByText(/required item[s]? missing/iu)).not.toBeInTheDocument();
    // Editing the case cannot supply evidence the app does not store.
    expect(within(panel).queryByRole("button", { name: "Edit case" })).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Print cover sheet" })).toBeInTheDocument();
  });
});
