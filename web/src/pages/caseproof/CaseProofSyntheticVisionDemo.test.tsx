import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  CaseProofSyntheticVisionDemo,
  type CaseProofSyntheticVisionDemoClient,
  type SyntheticVisionFixture,
  type SyntheticVisionReview
} from "./CaseProofSyntheticVisionDemo";

const fixture: SyntheticVisionFixture = {
  fixtureId: "synthetic-crown-v1",
  packetLabel: "Single crown packet",
  caseTypeLabel: "Single-unit crown",
  assetVersion: "synthetic-crown-packet.v1",
  assets: [
    { assetId: "source-1", evidenceId: "evidence:image-01", mediaType: "image/png" },
    { assetId: "source-2", evidenceId: "evidence:image-02", mediaType: "image/png" }
  ]
};

const review: SyntheticVisionReview = {
  schemaVersion: "caseproof.syntheticVisionReview.v1",
  fixtureId: fixture.fixtureId,
  assetVersion: fixture.assetVersion,
  fieldSuggestions: [
    { fieldKey: "tooth", label: "Tooth", value: "#30", evidenceId: "evidence:image-01", confidenceBand: "high", required: true },
    { fieldKey: "product", label: "Restoration", value: "Single crown", evidenceId: "evidence:image-01", evidenceIds: ["evidence:image-01"], confidenceBand: "medium", required: true }
  ],
  observations: [
    { observationKey: "rx", requirementKey: "rx", label: "Prescription", evidenceCategory: "rx_document", evidenceId: "evidence:image-01", presence: "present", confidenceBand: "high", reasonCode: "labeled_rx", required: true },
    { observationKey: "return-date", requirementKey: "requested_return_date", label: "Requested return date", evidenceCategory: "rx_document", evidenceId: "evidence:image-01", presence: "missing", confidenceBand: "high", reasonCode: "not_found", required: true }
  ],
  status: "needs_human_review",
  providerLabel: "OpenAI",
  modelLabel: "vision-model.v1",
  durationMs: 245,
  evaluationBaseline: {
    schemaVersion: "caseproof.syntheticVisionReview.v1",
    fixtureVersion: "synthetic-crown-packet.v1",
    promptVersion: "caseproof.syntheticVisionPrompt.v1",
    modelLabel: "vision-model.v1",
    modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v1",
    evaluatorVersion: "caseproof.packetCompletenessEvaluator.v1",
    configurationVersion: "caseproof.syntheticVisionDemo.v1"
  },
  humanReviewRequired: true,
  autonomousApprovalAllowed: false
};

function makeClient(overrides: Partial<CaseProofSyntheticVisionDemoClient> = {}): CaseProofSyntheticVisionDemoClient {
  return {
    listFixtures: vi.fn().mockResolvedValue({ fixtures: [fixture] }),
    reviewFixture: vi.fn().mockResolvedValue(review),
    loadAsset: vi.fn((_fixtureId, assetId) => Promise.resolve(`data:image/png;base64,${assetId}`)),
    ...overrides
  };
}

async function finishSourceLoading() {
  await screen.findByRole("img", { name: "Source 1" });
  for (const image of screen.getAllByRole("img", { name: /Source \d/ })) {
    fireEvent.load(image);
  }
}

async function startAndReview(client = makeClient()) {
  const user = userEvent.setup();
  render(<CaseProofSyntheticVisionDemo client={client} />);
  const start = await screen.findByRole("button", { name: "Start synthetic packet review" });
  await user.click(start);
  await finishSourceLoading();
  await user.click(screen.getByRole("button", { name: "Run AI review" }));
  await screen.findByRole("heading", { name: "Suggestions linked to packet evidence" });
  return { client, user };
}

describe("CaseProofSyntheticVisionDemo", () => {
  it("shows a source image, real-model telemetry, evidence-linked suggestions, and a human-review boundary", async () => {
    const client = makeClient();
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: "Start synthetic packet review" }));

    expect(screen.getByRole("img", { name: "Source 1" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Source 2" })).toBeInTheDocument();
    expect(screen.getByText("Loading sources")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Loading source images" })).toBeDisabled();
    expect(screen.queryByText(/blue|green|lower preparation/i)).not.toBeInTheDocument();

    await finishSourceLoading();
    expect(screen.getByText("Captured")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await screen.findByRole("heading", { name: "Suggestions linked to packet evidence" });

    expect(client.reviewFixture).toHaveBeenCalledWith("synthetic-crown-v1");
    expect(screen.getByRole("img", { name: "Source 1" })).toHaveAttribute("src", "data:image/png;base64,source-1");
    expect(screen.getByLabelText("Vision review telemetry")).toHaveTextContent("OpenAI");
    expect(screen.getByText("Evidence IDs: evidence:image-01 (High confidence)")).toBeInTheDocument();
    expect(screen.getByText("Evidence IDs: evidence:image-01 (Medium confidence)")).toBeInTheDocument();
    expect(screen.getByText(/Model classification: Tooth: #30; Restoration: Single crown/)).toBeInTheDocument();
    expect(screen.queryByText(/blue|green/i)).not.toBeInTheDocument();
    expect(screen.getByText("Human review required")).toBeInTheDocument();
    expect(screen.queryByText(/approved automatically/i)).not.toBeInTheDocument();
  });

  it("shows a truthful retry after provider failure and never invents fixture suggestions", async () => {
    const client = makeClient({ reviewFixture: vi.fn().mockRejectedValueOnce(new Error("provider timeout")).mockResolvedValueOnce(review) });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: "Start synthetic packet review" }));
    await finishSourceLoading();
    await user.click(screen.getByRole("button", { name: "Run AI review" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Vision review did not complete");
    expect(screen.queryByText("#30")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry vision review" }));
    expect(await screen.findByText("#30")).toBeInTheDocument();
    expect(client.reviewFixture).toHaveBeenCalledTimes(2);
  });

  it("fails closed when a source URL cannot be decoded and recovers only after every image loads", async () => {
    const client = makeClient();
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: "Start synthetic packet review" }));

    const firstSource = await screen.findByRole("img", { name: "Source 1" });
    fireEvent.error(firstSource);

    expect(screen.getByRole("alert")).toHaveTextContent("could not be displayed");
    expect(screen.getByText("Source unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Captured")).not.toBeInTheDocument();
    expect(client.reviewFixture).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Retry source images" }));
    await finishSourceLoading();

    expect(screen.getByText("Captured")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run AI review" })).toBeEnabled();
  });

  it("derives blocked readiness from human decisions and permits a ready result only after every decision is safe", async () => {
    const { user } = await startAndReview();
    await user.click(screen.getByRole("button", { name: "Continue to human check" }));
    expect(screen.getByRole("button", { name: "Continue to packet status" })).toBeDisabled();

    const prescription = screen.getByRole("article", { name: /Prescription/i });
    const returnDate = screen.getByRole("article", { name: /Requested return date/i });
    await user.click(within(screen.getByRole("article", { name: "Tooth field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: "Restoration field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(prescription).getByRole("button", { name: "Present" }));
    await user.click(within(returnDate).getByRole("button", { name: "Missing" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet is blocked" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Change decisions" }));
    await user.click(
      within(screen.getByRole("article", { name: "Requested return date" })).getByRole("button", { name: "Not applicable" })
    );
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet is blocked" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Change decisions" }));
    await user.click(
      within(screen.getByRole("article", { name: "Requested return date" })).getByRole("button", { name: "Present" })
    );
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet is ready for human handoff" })).toBeInTheDocument();
  });

  it("keeps human decisions visible in the readout", async () => {
    const { user } = await startAndReview();
    await user.click(screen.getByRole("button", { name: "Continue to human check" }));
    await user.click(within(screen.getByRole("article", { name: "Tooth field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: "Restoration field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: /Prescription/i })).getByRole("button", { name: "Present" }));
    await user.click(within(screen.getByRole("article", { name: /Requested return date/i })).getByRole("button", { name: "Missing" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    await user.click(screen.getByRole("button", { name: "View readout" }));

    expect(screen.getAllByText("Human decision: Confirm value", { selector: "span" })).toHaveLength(2);
    expect(screen.getByText("Human decision: Missing", { selector: "span" })).toBeInTheDocument();
  });

  it("resets all session-only state and does not keep a review after remount", async () => {
    const { user, client } = await startAndReview();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("button", { name: "Start synthetic packet review" })).toBeInTheDocument();
    expect(screen.queryByText("#30")).not.toBeInTheDocument();

    const { unmount } = render(<CaseProofSyntheticVisionDemo client={client} />);
    unmount();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    expect(screen.queryByText("#30")).not.toBeInTheDocument();
  });

  it("revokes authenticated image object URLs on reset", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const client = makeClient({
      loadAsset: vi.fn((_fixtureId, assetId) => Promise.resolve(`blob:${assetId}`))
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: "Start synthetic packet review" }));
    await screen.findByRole("img", { name: "Source 1" });
    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(revoke).toHaveBeenCalledWith("blob:source-1");
    expect(revoke).toHaveBeenCalledWith("blob:source-2");
  });

  it("does not render upload, camera, file, textarea, or free-text controls", async () => {
    const { container } = render(<CaseProofSyntheticVisionDemo client={makeClient()} />);
    await screen.findByRole("button", { name: "Start synthetic packet review" });
    expect(container.querySelectorAll('input[type="file"], input[type="text"], textarea, video, [capture]')).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /upload|camera/i })).not.toBeInTheDocument();
  });

  it("emits only controlled versioned telemetry and keeps readiness human-derived", async () => {
    const onImprovementEvent = vi.fn();
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={makeClient()} onImprovementEvent={onImprovementEvent} />);
    await user.click(await screen.findByRole("button", { name: "Start synthetic packet review" }));
    await finishSourceLoading();
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await screen.findByRole("heading", { name: "Suggestions linked to packet evidence" });
    await user.click(screen.getByRole("button", { name: "Continue to human check" }));
    await user.click(within(screen.getByRole("article", { name: "Tooth field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: "Restoration field suggestion" })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: /Prescription/i })).getByRole("button", { name: "Present" }));
    await user.click(within(screen.getByRole("article", { name: /Requested return date/i })).getByRole("button", { name: "Missing" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    await user.click(screen.getByRole("button", { name: "View readout" }));

    const events = onImprovementEvent.mock.calls.map(([event]) => event);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ eventType: "workflow_started", stage: "capture", appSurface: "caseproof" }),
      expect.objectContaining({ eventType: "ai_requested", promptVersion: "caseproof.syntheticVisionPrompt.v1" }),
      expect.objectContaining({ eventType: "ai_succeeded", modelLabel: "vision-model.v1", evaluatorVersion: "caseproof.packetCompletenessEvaluator.v1" }),
      expect.objectContaining({ eventType: "workflow_completed", stage: "readout", outcomeCode: "partial" })
    ]));
    expect(JSON.stringify(events)).not.toMatch(/fixtureId|evidenceId|image|#30|single crown/i);
  });
});
