import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  DoctorCaseTransferDialog,
  type DoctorCaseTransferAssignment
} from "../components/DoctorCaseTransferDialog";
import type { CDLCaseSyncEnvelope, DoctorContactEnvelope } from "../types";

function activeCase(idSuffix: string, doctorCaseId: string): CDLCaseSyncEnvelope {
  const id = `00000000-0000-0000-0000-${idSuffix.padStart(12, "0")}`;
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-07-14T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Dr Departing",
      patientIdentifier: `SYNTHETIC, S${idSuffix.slice(-4)}`,
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId,
      digitalCase: false,
      deliveryMode: "courier",
      product: "Synthetic Crown",
      tooth: "12",
      shade: "A1",
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-07-20T20:00:00.000Z",
      nextWalkoverDate: null,
      sentToCdlAt: "2026-07-14T15:00:00.000Z",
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
      stableId: id,
      syncVersion: 2,
      createdAt: "2026-07-14T14:00:00.000Z",
      updatedAt: "2026-07-14T15:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 1,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-iphone",
      updatedByUserId: null,
      conflict: null
    }
  };
}

function doctorContact(name: string, email: string, sendDailyReport = true): DoctorContactEnvelope {
  const id = name.includes("Rodriguez")
    ? "00000000-0000-0000-0001-000000000101"
    : "00000000-0000-0000-0001-000000000102";
  return {
    contractVersion: 1,
    recordType: "doctorContact",
    record: {
      id,
      doctorDisplayName: name,
      emailTo: email,
      emailCC: "program.synthetic@example.invalid",
      sendDailyReport,
      preferredTimezone: "America/Chicago",
      createdAt: "2026-07-14T14:00:00.000Z",
      updatedAt: "2026-07-14T14:00:00.000Z"
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-07-14T14:00:00.000Z",
      updatedAt: "2026-07-14T14:00:00.000Z",
      deletedAt: null
    }
  };
}

function renderDialog(
  overrides: Partial<ComponentProps<typeof DoctorCaseTransferDialog>> = {}
) {
  const cases = [activeCase("301", "SYN-TRANSITION-301"), activeCase("302", "SYN-TRANSITION-302")];
  const onTransfer = vi.fn().mockResolvedValue({ moved: 2, conflicted: 0, failed: 0 });
  render(
    <DoctorCaseTransferDialog
      sourceDoctorName="Dr Departing"
      activeCases={cases}
      completedHistoryCount={3}
      targetNames={["Dr Departing", "Departing, DDS", "Dr Incoming", "Dr Rodriguez"]}
      doctorContacts={[
        doctorContact("Dr Rodriguez", "rodriguez.synthetic@example.invalid"),
        doctorContact("Dr Incoming", "incoming.synthetic@example.invalid", false)
      ]}
      onClose={vi.fn()}
      onTransfer={onTransfer}
      {...overrides}
    />
  );
  return { cases, onTransfer };
}

describe("DoctorCaseTransferDialog", () => {
  it("assigns every active case to one doctor and explains preserved history and report routing", async () => {
    const user = userEvent.setup();
    const { cases, onTransfer } = renderDialog();

    expect(screen.getByText("Doctor case transfer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close doctor case transfer" })).toBeInTheDocument();
    expect(screen.getByText("2 active synced cases included")).toBeInTheDocument();
    expect(screen.getByText(/3 completed cases stay with Dr Departing/i)).toBeInTheDocument();
    expect(screen.getByText(/web app does not send notifications automatically/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText("New doctor for all active cases"), "Rodriguez, DMD");
    expect(screen.getByText(/Daily report recipient: rodriguez.synthetic@example.invalid/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));

    await waitFor(() => expect(onTransfer).toHaveBeenCalledTimes(1));
    expect(onTransfer).toHaveBeenCalledWith(
      cases.map<DoctorCaseTransferAssignment>((item) => ({
        caseId: item.record.id,
        sourceProviderName: "Dr Departing",
        targetProviderName: "Rodriguez, DMD"
      }))
    );
    expect(await screen.findByText("2 cases moved.")).toBeInTheDocument();
  });

  it("requires a different target for every active case in per-case mode", async () => {
    const user = userEvent.setup();
    const { onTransfer } = renderDialog();

    await user.click(screen.getByRole("radio", { name: /Choose per case/i }));
    const firstTarget = screen.getByLabelText("New doctor for SYN-TRANSITION-301");
    const secondTarget = screen.getByLabelText("New doctor for SYN-TRANSITION-302");
    const submit = screen.getByRole("button", { name: "Transfer 2 active cases" });
    expect(submit).toBeDisabled();

    await user.type(firstTarget, "Dr Incoming");
    expect(screen.getByText("Daily reports are paused for Dr Incoming.")).toBeInTheDocument();
    await user.type(secondTarget, "Departing, DDS");
    expect(submit).toBeDisabled();

    fireEvent.change(secondTarget, { target: { value: "Dr Rodriguez" } });
    expect(submit).toBeEnabled();
    await user.click(submit);

    await waitFor(() => expect(onTransfer).toHaveBeenCalledTimes(1));
    const assignments = onTransfer.mock.calls[0][0] as DoctorCaseTransferAssignment[];
    expect(assignments.map((assignment) => assignment.targetProviderName)).toEqual([
      "Dr Incoming",
      "Dr Rodriguez"
    ]);
  });

  it("accepts a typed fallback with a clear unverified-contact warning and reports partial results", async () => {
    const user = userEvent.setup();
    const onTransfer = vi.fn().mockResolvedValue({ moved: 1, conflicted: 1, failed: 0 });
    renderDialog({ onTransfer });

    await user.type(screen.getByLabelText("New doctor for all active cases"), "Dr Typed Fallback");
    expect(screen.getByText(/No synced doctor contact matches this name/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Transfer 2 active cases" }));

    const result = await screen.findByRole("status");
    expect(within(result).getByText("1 case moved.")).toBeInTheDocument();
    expect(within(result).getByText(/1 case changed elsewhere and did not move/i)).toBeInTheDocument();
  });

  it("warns when a matched doctor contact has no report email", async () => {
    const user = userEvent.setup();
    renderDialog({ doctorContacts: [doctorContact("Dr Rodriguez", "")] });

    await user.type(screen.getByLabelText("New doctor for all active cases"), "Rodriguez, DMD");

    expect(screen.getByText("Dr Rodriguez has no report email configured.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Transfer 2 active cases" })).toBeEnabled();
  });
});
