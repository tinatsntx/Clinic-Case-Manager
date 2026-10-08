import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  CaseProofSyntheticVisionDemo,
  reviewedDisposition,
  type CaseProofSyntheticVisionDemoClient,
  type SyntheticVisionAssetAcceptanceReceipt,
  type SyntheticVisionFixture,
  type SyntheticVisionObservationReceipt,
  type SyntheticVisionReview
} from "./CaseProofSyntheticVisionDemo";

const fixtures: SyntheticVisionFixture[] = ["01", "02", "03", "04"].map((suffix) => ({
  fixtureId: `synthetic-evidence-case-${suffix}-v2`,
  packetLabel: `Packet ${Number(suffix)}`,
  assetVersion: `synthetic-evidence-assets-${suffix}-v2`,
  assets: Array.from({ length: 5 }, (_, index) => ({
    assetId: `source-${String(index + 1).padStart(2, "0")}`,
    sourceLabel: `Source image ${index + 1}`,
    evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`,
    mediaType: "image/png" as const
  }))
}));

function reviewFor(fixture = fixtures[0], overrides: Partial<SyntheticVisionReview> = {}): SyntheticVisionReview {
  return {
    schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
    fixtureId: fixture.fixtureId,
    assetVersion: fixture.assetVersion,
    classification: { caseType: "partial_denture", confidenceBand: "high", evidenceIds: ["evidence:source-02"], evidenceRegions: [{ evidenceId: "evidence:source-02", region: { x: 210, y: 180, width: 260, height: 220 } }], reasonCode: "evidence_classified" },
    sourceClassifications: fixture.assets.map((asset, index) => ({
      sourceId: asset.assetId,
      sourceType: index === 0 ? "rx_document" : index === 3 ? "bite_registration" : "model",
      arch: index === 3 ? "bite" : index === 2 ? "lower" : index === 1 || index === 4 ? "upper" : "not_applicable",
      role: index === 0 ? "prescription" : index === 3 ? "bite" : index === 2 ? "opposing" : "working",
      confidenceBand: "high",
      evidenceIds: [asset.evidenceId],
      evidenceRegions: [{ evidenceId: asset.evidenceId, region: { x: 120, y: 140, width: 300, height: 250 } }],
      regions: [{ x: 120, y: 140, width: 300, height: 250 }]
    })),
    fieldSuggestions: [{ fieldKey: "shade", label: "Shade", value: "A3", evidenceIds: ["evidence:source-01"], evidenceRegions: [{ evidenceId: "evidence:source-01", region: { x: 20, y: 20, width: 150, height: 80 } }], confidenceBand: "high", required: true, regions: [{ x: 20, y: 20, width: 150, height: 80 }] }],
    requirements: [{ itemKey: "requirement:rx", requirementKey: "rx_document", label: "Laboratory Rx", state: "present", confidenceBand: "high", reasonCode: "present", evidenceIds: ["evidence:source-01"], evidenceRegions: [{ evidenceId: "evidence:source-01", region: { x: 40, y: 30, width: 180, height: 90 } }], required: true, regions: [] }],
    qualityFindings: [{ itemKey: "quality:impression", requirementKey: "impression_quality", label: "Impression defect", state: "not_observed", confidenceBand: "high", reasonCode: "not_observed", evidenceIds: ["evidence:source-02"], evidenceRegions: [{ evidenceId: "evidence:source-02", region: { x: 300, y: 250, width: 150, height: 120 } }], required: true, regions: [{ x: 300, y: 250, width: 150, height: 120 }] }],
    crossChecks: [{ itemKey: "cross_check:arch", requirementKey: "arch_match", label: "Rx and model arch", state: "consistent", confidenceBand: "high", reasonCode: "consistent", evidenceIds: ["evidence:source-01", "evidence:source-02"], evidenceRegions: [{ evidenceId: "evidence:source-01", region: { x: 40, y: 30, width: 180, height: 90 } }, { evidenceId: "evidence:source-02", region: { x: 210, y: 180, width: 260, height: 220 } }], required: true, regions: [] }],
    status: "requires_human_review",
    providerLabel: "OpenAI",
    modelLabel: "vision-model-v2",
    durationMs: 245,
    evaluationBaseline: { schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2", fixtureVersion: fixture.assetVersion, promptVersion: "caseproof.syntheticDentalEvidencePrompt.v7", modelLabel: "vision-model-v2", modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v2", evaluatorVersion: "caseproof.packetCompletenessEvaluator.v2", configurationVersion: "caseproof.syntheticVisionDemo.v2" },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false,
    ...overrides
  };
}

function observationReceipt(status: "recorded" | "closed_synthetic_only" = "recorded"): SyntheticVisionObservationReceipt {
  return {
    receiptId: "22222222-2222-4222-8222-222222222222",
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    fixtureCount: 4,
    assetCount: 20,
    sessionContext: "unfamiliar_dental_tester_observed",
    assetAssessmentCounts: { acceptable: 18, needsRevision: 1, notAssessed: 1 },
    comprehensionAssessmentCounts: { demonstrated: 4, needsReview: 1, notAssessed: 1 },
    sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true },
    status,
    revision: status === "recorded" ? 1 : 2,
    recordedAt: "2026-08-22T12:00:00.000Z",
    closedAt: status === "recorded" ? null : "2026-08-22T12:05:00.000Z",
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    evidenceBasis: "owner_attested_aggregate_only",
    workflowCompletionProof: "not_server_verified"
  };
}

function assetAcceptanceReceipt(
  outcome: "accepted" | "needs_revision" | "incomplete" = "accepted"
): SyntheticVisionAssetAcceptanceReceipt {
  const counts = outcome === "accepted"
    ? { acceptable: 20, needsRevision: 0, notAssessed: 0 }
    : outcome === "needs_revision"
      ? { acceptable: 19, needsRevision: 1, notAssessed: 0 }
      : { acceptable: 19, needsRevision: 0, notAssessed: 1 };
  return {
    receiptId: "33333333-3333-4333-8333-333333333333",
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: "a".repeat(64),
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: counts,
    outcome,
    ownerAttestedAssetAssessment: true,
    recordedAt: "2026-08-22T11:00:00.000Z",
    acceptanceScope: "synthetic_assets_only",
    evidenceBasis: "owner_attested_aggregate_manifest_bound",
    unfamiliarUserValidation: "not_claimed",
    outsideLabValidation: "not_claimed",
    production: "closed",
    phi: "excluded"
  };
}

function testerAdmissionEvidence() {
  return {
    status: "accepted" as const,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const,
    assetManifestSha256: "a".repeat(64),
    receipt: {
      receiptId: "33333333-3333-4333-8333-333333333333",
      recordedAt: "2026-08-22T11:00:00.000Z",
      fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const,
      assetManifestSha256: "a".repeat(64),
      assetCount: 20 as const,
      acceptableCount: 20 as const,
      outcome: "accepted" as const,
      ownerAttested: true as const,
      scope: "synthetic_assets_only" as const
    },
    receiptSha256: "b".repeat(64)
  };
}

function makeClient(overrides: Partial<CaseProofSyntheticVisionDemoClient> = {}): CaseProofSyntheticVisionDemoClient {
  return {
    checkReadiness: vi.fn().mockResolvedValue({
      schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
      status: "ready",
      syntheticOnly: true,
      providerCallMade: false
    }),
    listFixtures: vi.fn().mockResolvedValue({ fixtures }),
    reviewFixture: vi.fn((fixtureId: string) => Promise.resolve(reviewFor(fixtures.find((fixture) => fixture.fixtureId === fixtureId)))),
    loadAsset: vi.fn((_fixtureId, assetId) => Promise.resolve(`data:image/png;base64,${assetId}`)),
    getAssetAcceptance: vi.fn().mockResolvedValue(assetAcceptanceReceipt()),
    getTesterAdmissionAssetEvidence: vi.fn().mockResolvedValue(testerAdmissionEvidence()),
    recordAssetAcceptance: vi.fn().mockResolvedValue(assetAcceptanceReceipt()),
    getFacilitatedObservation: vi.fn().mockResolvedValue({ scopeStatus: "ready", receipt: null }),
    prepareFacilitatedObservationScope: vi.fn().mockResolvedValue({
      scopeStatus: "ready",
      created: true,
      syntheticOnly: true,
      production: "closed",
      phi: "excluded"
    }),
    recordFacilitatedObservation: vi.fn().mockResolvedValue(observationReceipt()),
    closeFacilitatedObservation: vi.fn().mockResolvedValue(observationReceipt("closed_synthetic_only")),
    ...overrides
  };
}

async function startAndReview(client = makeClient()) {
  const user = userEvent.setup();
  render(<CaseProofSyntheticVisionDemo client={client} />);
  await user.click(await screen.findByRole("button", { name: "Explore one packet" }));
  await screen.findByRole("img", { name: /synthetic evidence source/i });
  document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
  await user.click(screen.getByRole("button", { name: "Run AI review" }));
  await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
  return { client, user };
}

async function continueToHumanReview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Inspect Source 2" }));
  await user.click(screen.getByRole("button", { name: "Confirm case type" }));
  await user.click(screen.getByRole("button", { name: "Continue to inspect" }));
  await user.click(screen.getByRole("button", { name: "Continue to cross-check" }));
  await user.click(screen.getByRole("button", { name: "Continue to human review" }));
  await screen.findByRole("heading", { name: "Set the packet record" });
}

async function confirmEverySource(user: ReturnType<typeof userEvent.setup>) {
  for (const source of ["01", "02", "03", "04", "05"]) {
    await user.click(within(screen.getByRole("article", { name: `Source ${source} classification` })).getByRole("button", { name: "Confirm source" }));
  }
}

async function inspectEverySourceAndBlocker(user: ReturnType<typeof userEvent.setup>) {
  const sourceQueue = screen.getByRole("list", { name: "Packet source images" });
  const sourceButtons = within(sourceQueue).getAllByRole("button");
  for (const [index, sourceButton] of sourceButtons.entries()) {
    await user.click(sourceButton);
    fireEvent.load(screen.getByRole("img", {
      name: `Source image ${index + 1}, synthetic evidence source`
    }));
  }
  const evidenceLinks = document.querySelectorAll<HTMLButtonElement>(".caseproof-vision-step .caseproof-vision-evidence-link");
  for (const evidenceLink of evidenceLinks) await user.click(evidenceLink);
}

async function completeCurrentHumanReview(user: ReturnType<typeof userEvent.setup>) {
  await inspectEverySourceAndBlocker(user);
  await selectEveryHumanDecision(user);
  await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
}

async function selectEveryHumanDecision(user: ReturnType<typeof userEvent.setup>) {
  await confirmEverySource(user);
  await user.click(within(screen.getByRole("article", { name: /Shade/i })).getByRole("button", { name: "Confirm value" }));
  await user.click(within(screen.getByRole("article", { name: /Laboratory Rx/i })).getByRole("button", { name: "Confirm" }));
  await user.click(within(screen.getByRole("article", { name: /Impression defect/i })).getByRole("button", { name: "Confirm" }));
  await user.click(within(screen.getByRole("article", { name: /Rx and model arch/i })).getByRole("button", { name: "Confirm" }));
}

describe("CaseProofSyntheticVisionDemo", () => {
  it("fails before fixture or image loading when the vision runtime is unavailable", async () => {
    const checkReadiness = vi.fn().mockRejectedValue(new Error("private runtime detail"));
    const client = makeClient({ checkReadiness });
    render(<CaseProofSyntheticVisionDemo client={client} />);

    expect(await screen.findByRole("heading", { name: "Vision runtime unavailable" })).toBeInTheDocument();
    expect(screen.getByText("The fixed synthetic review cannot start right now. No images were sent to AI.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry vision runtime" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to CaseProof" })).not.toBeInTheDocument();
    expect(client.listFixtures).not.toHaveBeenCalled();
    expect(client.loadAsset).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Run facilitated tester session" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start Packet/ })).not.toBeInTheDocument();
  });

  it("shows a neutral four-packet queue and does not expose case labels before AI classification", async () => {
    render(<CaseProofSyntheticVisionDemo client={makeClient()} />);
    await screen.findByRole("button", { name: "Run facilitated tester session" });
    expect(screen.getByRole("list", { name: "Synthetic packet queue" })).toHaveTextContent("Packet 1");
    expect(screen.getByRole("list", { name: "Synthetic packet queue" })).toHaveTextContent("Packet 2");
    expect(screen.getByRole("list", { name: "Synthetic packet queue" })).toHaveTextContent("Packet 3");
    expect(screen.getByRole("list", { name: "Synthetic packet queue" })).toHaveTextContent("Packet 4");
    expect(screen.queryByText(/partial denture|complete denture|single crown|implant crown/i)).not.toBeInTheDocument();
  });

  it("summarizes inferred case intelligence and keeps every result evidence-linked", async () => {
    const { user } = await startAndReview();

    const brief = screen.getByRole("region", { name: "AI intake brief" });
    expect(within(brief).getByText("Case family")).toBeInTheDocument();
    expect(within(brief).getByText("Sources recognized")).toBeInTheDocument();
    expect(within(brief).getByText("Rx fields found")).toBeInTheDocument();
    expect(within(brief).getByText("Possible blockers")).toBeInTheDocument();
    expect(within(brief).getByRole("region", { name: "AI source inventory" })).toBeInTheDocument();
    expect(within(brief).getByRole("region", { name: "AI blocker summary" })).toBeInTheDocument();
    expect(within(brief).getAllByRole("button", { name: "View from brief" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Continue to inspect" })).toBeDisabled();

    await user.click(within(brief).getAllByRole("button", { name: "View from brief" })[1]);
    expect(screen.getByRole("button", { name: "Confirm case type" })).toBeEnabled();
  });

  it("makes the recorded facilitated test the primary admin action and labels exploration as unrecorded", async () => {
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={makeClient({ getAssetAcceptance: vi.fn().mockResolvedValue(null) })} />);

    const facilitated = await screen.findByRole("button", { name: "Run facilitated tester session" });
    const explore = screen.getByRole("button", { name: "Explore one packet" });
    expect(facilitated).not.toHaveClass("caseproof-vision-quiet-button");
    expect(explore).toHaveClass("caseproof-vision-quiet-button");
    expect(explore).toHaveAttribute("aria-describedby", "caseproof-admin-entry-note");
    expect(screen.getByRole("status")).toHaveTextContent("Explore one packet creates no session record");

    await user.click(facilitated);
    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    expect(within(handoff).getByText("Image 1 of 20")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run AI review" })).not.toBeInTheDocument();
  });

  it("gives a tester one self-guided primary action with persistent packet progress", async () => {
    render(<CaseProofSyntheticVisionDemo client={makeClient()} sessionMode="tester_controlled" />);

    expect(await screen.findByRole("button", { name: "Start Packet 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "How this test works" })).toHaveTextContent(/AI suggest/u);
    expect(screen.getByRole("region", { name: "How this test works" })).toHaveTextContent("AI never approves");
    const status = screen.getByRole("region", { name: "Synthetic evidence test status" });
    expect(status).toHaveTextContent("Packet 1 of 4");
    expect(status).toHaveTextContent("0 reviewed");
    expect(screen.getByRole("list", { name: "Synthetic packet queue" }).querySelectorAll("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Run facilitated tester session" })).not.toBeInTheDocument();
  });

  it("keeps stage-specific evidence guidance visible in tester and facilitated review", async () => {
    const testerClient = makeClient();
    const tester = userEvent.setup();
    const testerView = render(<CaseProofSyntheticVisionDemo client={testerClient} sessionMode="tester_controlled" />);

    await tester.click(await screen.findByRole("button", { name: "Start Packet 1" }));
    let guide = screen.getByRole("region", { name: "Current review task" });
    expect(guide).not.toHaveAttribute("aria-live");
    const progress = within(guide).getByRole("status");
    expect(progress).toHaveAttribute("aria-live", "polite");
    expect(progress).toHaveAttribute("aria-atomic", "true");
    expect(progress).toHaveTextContent("Capture");
    expect(progress).toHaveTextContent("Packet 1 of 4");
    expect(guide).toHaveTextContent("Do this now");
    expect(guide).toHaveTextContent("all five are visible");
    expect(guide).toHaveTextContent("Never confirm from the AI label alone");
    await screen.findByRole("img", { name: /synthetic evidence source/i });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await tester.click(screen.getByRole("button", { name: "Run AI review" }));
    guide = await screen.findByRole("region", { name: "Current review task" });
    expect(guide).toHaveTextContent("Inspect the cited source");
    expect(guide).toHaveTextContent("case type is confirmed from evidence");
    testerView.unmount();

    const facilitated = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={makeClient()} />);
    await facilitated.click(await screen.findByRole("button", { name: "Explore one packet" }));
    guide = screen.getByRole("region", { name: "Current review task" });
    expect(guide).toHaveTextContent("Packet 1 of 4");
    expect(guide).toHaveTextContent("Confirm only what the cited source visibly supports");
  });

  it("keeps successful source images visible and names a failed source before retry", async () => {
    let failSecondSource = true;
    const client = makeClient({
      loadAsset: vi.fn((_fixtureId, assetId) =>
        assetId === "source-02" && failSecondSource
          ? Promise.reject(new Error("fixture unavailable"))
          : Promise.resolve(`data:image/png;base64,${assetId}`)
      )
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Explore one packet" }));
    expect(await screen.findByRole("img", { name: /Source image 1, synthetic evidence source/u })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Source 2 could not be loaded");
    const sourceQueue = screen.getByRole("list", { name: "Packet source images" });
    expect(within(sourceQueue).getByRole("button", { name: "Source 1" }).querySelector("img")).not.toBeNull();
    expect(within(sourceQueue).getByRole("button", { name: "Source 2" })).toHaveTextContent("Unavailable");

    await user.click(within(sourceQueue).getByRole("button", { name: "Source 2" }));
    expect(screen.getByText("Source image 2 could not be displayed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Source image 2 full size" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run AI review" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry source images" })).toBeEnabled();

    failSecondSource = false;
    await user.click(screen.getByRole("button", { name: "Retry source images" }));
    await screen.findByRole("img", { name: /Source image 2, synthetic evidence source/u });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await waitFor(() => expect(screen.getByRole("button", { name: "Run AI review" })).toBeEnabled());
  });

  it("blocks human completion and retries a source image that fails during human review", async () => {
    const { user } = await startAndReview();
    await continueToHumanReview(user);
    await inspectEverySourceAndBlocker(user);
    await selectEveryHumanDecision(user);
    expect(screen.getByRole("button", { name: "Continue to packet status" })).toBeEnabled();

    fireEvent.error(screen.getByRole("img", { name: "Source image 2, synthetic evidence source" }));
    expect(screen.getByRole("button", { name: "Continue to packet status" })).toBeDisabled();
    const retry = screen.getByRole("button", { name: "Retry source images" });
    expect(retry).toBeEnabled();

    await user.click(retry);
    await screen.findByRole("img", { name: "Source image 2, synthetic evidence source" });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Retry source images" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Model classification needs human confirmation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm case type" })).toBeDisabled();
  });

  it("ignores stale image events from an earlier source-loading attempt", async () => {
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={makeClient()} />);

    await user.click(await screen.findByRole("button", { name: "Explore one packet" }));
    const staleSelectedImage = await screen.findByRole("img", {
      name: "Source image 1, synthetic evidence source"
    });
    fireEvent.error(staleSelectedImage);
    await user.click(screen.getByRole("button", { name: "Retry source images" }));

    await waitFor(() => {
      expect(screen.getByRole("img", {
        name: "Source image 1, synthetic evidence source"
      })).not.toBe(staleSelectedImage);
    });
    fireEvent.load(staleSelectedImage);
    const sourceQueue = screen.getByRole("list", { name: "Packet source images" });
    for (let index = 2; index <= 5; index += 1) {
      const image = within(sourceQueue).getByRole("button", { name: `Source ${index}` }).querySelector("img");
      expect(image).not.toBeNull();
      fireEvent.load(image!);
    }
    expect(screen.getByRole("button", { name: "Loading source images" })).toBeDisabled();

    fireEvent.load(screen.getByRole("img", {
      name: "Source image 1, synthetic evidence source"
    }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Run AI review" })).toBeEnabled());
  });

  it("requires a tester to inspect every source and cited blocker before packet status", async () => {
    const blockingReview = reviewFor(fixtures[0], {
      qualityFindings: [{ ...reviewFor(fixtures[0]).qualityFindings[0], state: "observed" }]
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo
      client={makeClient({ reviewFixture: vi.fn().mockResolvedValue(blockingReview) })}
      sessionMode="tester_controlled"
    />);

    await user.click(await screen.findByRole("button", { name: "Start Packet 1" }));
    await screen.findByRole("img", { name: /Source image 1, synthetic evidence source/u });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
    await continueToHumanReview(user);
    await selectEveryHumanDecision(user);

    const inspection = screen.getByRole("region", { name: "Evidence inspection progress" });
    expect(inspection).toHaveTextContent("1 of 5 sources inspected");
    expect(inspection).toHaveTextContent("0 of 1 cited blockers inspected");
    const continueButton = screen.getByRole("button", { name: "Continue to packet status" });
    expect(continueButton).toBeDisabled();
    expect(screen.getByRole("region", { name: "Fixed decision guide" })).toHaveTextContent("The evidence cannot support a reliable decision.");
    const completionGate = screen.getByRole("status", { name: "Packet status requirements" });
    expect(completionGate).toHaveTextContent("Human review is not finished");
    expect(completionGate).toHaveTextContent("4 source images, 1 cited blocker");
    expect(continueButton).toHaveAttribute("aria-describedby", "caseproof-packet-status-requirements");

    const sourceQueue = screen.getByRole("list", { name: "Packet source images" });
    for (let index = 2; index <= 5; index += 1) {
      await user.click(screen.getByRole("button", { name: "Review next source" }));
      expect(within(sourceQueue).getByRole("button", { name: `Source ${index}` })).toHaveAttribute("aria-pressed", "true");
      expect(inspection).toHaveTextContent(`${index - 1} of 5 sources inspected`);
      fireEvent.load(screen.getByRole("img", { name: `Source image ${index}, synthetic evidence source` }));
      expect(inspection).toHaveTextContent(`${index} of 5 sources inspected`);
    }
    expect(inspection).toHaveTextContent("5 of 5 sources inspected");
    expect(continueButton).toBeDisabled();

    expect(completionGate).toHaveTextContent("1 cited blocker");
    await user.click(screen.getByRole("button", { name: "Inspect next cited blocker" }));
    expect(inspection).toHaveTextContent("1 of 1 cited blockers inspected");
    expect(completionGate).toHaveTextContent("Ready for packet status");
    expect(continueButton).toBeEnabled();
    await user.click(continueButton);
    expect(screen.getByRole("heading", { name: "Packet remains blocked" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Review packet again" }));
    await screen.findByRole("img", { name: /Source image 1, synthetic evidence source/u });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
    await continueToHumanReview(user);
    const restartedInspection = screen.getByRole("region", { name: "Evidence inspection progress" });
    expect(restartedInspection).toHaveTextContent("1 of 5 sources inspected");
    expect(restartedInspection).toHaveTextContent("0 of 1 cited blockers inspected");
  }, 15_000);

  it("runs a fixed owner-facilitated four-packet session and clears every assessment", async () => {
    const client = makeClient({ getAssetAcceptance: vi.fn().mockResolvedValue(null) });
    const user = userEvent.setup();
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const improvementEvent = vi.fn();
    render(<CaseProofSyntheticVisionDemo client={client} onImprovementEvent={improvementEvent} />);

    const beginFacilitated = await screen.findByRole("button", { name: "Run facilitated tester session" });
    await waitFor(() => expect(beginFacilitated).toBeEnabled());
    await user.click(beginFacilitated);

    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    expect(handoff).toHaveTextContent("Tina keeps control of this admin browser");
    expect(handoff).toHaveTextContent("Only aggregate counts and safety boundaries are saved");
    expect(handoff).toHaveTextContent("no tester identity, notes, free text, per-item answers, images, or AI output");
    expect(client.reviewFixture).not.toHaveBeenCalled();
    const preflight = within(handoff).getByRole("group", { name: "Visual asset preflight" });
    const firstPreflightImage = await within(preflight).findByRole("img", { name: "Packet 1, source 1, synthetic image under acceptance review" });
    const startFacilitated = within(handoff).getByRole("button", { name: "Start facilitated session" });
    expect(startFacilitated).toBeDisabled();
    expect(within(preflight).getByText("Image 1 of 20")).toBeInTheDocument();
    expect(within(preflight).getByText("0 of 20 assessed")).toBeInTheDocument();
    expect(within(handoff).getByText("Step 2 of 4: 20 images remain. Review and record the synthetic asset set.")).toBeInTheDocument();
    expect(startFacilitated).toHaveAttribute("aria-describedby", "caseproof-facilitated-start-status");
    const firstAssessment = within(preflight).getByRole("group", { name: "Packet 1, source 1 image assessment" });
    expect(within(firstAssessment).getByRole("button", { name: "Acceptable" })).toBeDisabled();
    fireEvent.load(firstPreflightImage);
    expect(within(preflight).getByRole("group", { name: "Packet 1, source 1 image assessment" })).toBeInTheDocument();
    expect(within(preflight).getByRole("list", { name: "Synthetic image review progress" }).querySelectorAll("button")).toHaveLength(20);
    await user.click(within(preflight).getByRole("button", { name: "Inspect Packet 1, source 1 full size" }));
    const inspector = screen.getByRole("dialog", { name: "Packet 1, source 1 full-size inspection" });
    expect(within(inspector).getByRole("img", { name: "Packet 1, source 1, full-size synthetic image" })).toBeInTheDocument();
    await user.click(within(inspector).getByRole("button", { name: "Zoom in" }));
    expect(within(inspector).getByText("150%")).toBeInTheDocument();
    await user.click(within(inspector).getByRole("button", { name: "Close full-size inspection" }));
    expect(screen.queryByRole("dialog", { name: "Packet 1, source 1 full-size inspection" })).not.toBeInTheDocument();

    await user.click(within(handoff).getByRole("checkbox", { name: /I attest that this fixed context/u }));
    expect(startFacilitated).toBeDisabled();
    await user.click(within(firstAssessment).getByRole("button", { name: "Acceptable" }));
    expect(within(preflight).getByRole("button", { name: "Image 1, packet 1, source 1, acceptable" })).toHaveAttribute("data-assessment", "acceptable");
    expect(within(preflight).getByText("Image 2 of 20")).toBeInTheDocument();
    expect(within(preflight).getByText("1 of 20 assessed")).toBeInTheDocument();
    expect(within(handoff).getByText("Step 2 of 4: 19 images remain. Review and record the synthetic asset set.")).toBeInTheDocument();
    expect(startFacilitated).toBeDisabled();

    for (let index = 1; index < 20; index += 1) {
      const packetNumber = Math.floor(index / 5) + 1;
      const sourceNumber = (index % 5) + 1;
      const sourceName = `Packet ${packetNumber}, source ${sourceNumber}`;
      const image = await within(preflight).findByRole("img", { name: `${sourceName}, synthetic image under acceptance review` });
      fireEvent.load(image);
      const assessment = within(preflight).getByRole("group", { name: `${sourceName} image assessment` });
      await user.click(within(assessment).getByRole("button", { name: "Acceptable" }));
    }
    expect(within(preflight).getByText("Image 20 of 20")).toBeInTheDocument();
    expect(within(preflight).getByText("20 of 20 assessed")).toBeInTheDocument();
    expect(within(handoff).getByText("Step 2 of 4: 0 images remain. Review and record the synthetic asset set.")).toBeInTheDocument();
    const assetAcceptance = within(handoff).getByRole("region", { name: "Synthetic asset-set acceptance" });
    await user.click(within(assetAcceptance).getByRole("checkbox", { name: /I attest that these fixed choices/u }));
    await user.click(within(assetAcceptance).getByRole("button", { name: "Record synthetic asset assessment" }));
    expect(await within(assetAcceptance).findByText("Accepted for synthetic usability testing")).toBeInTheDocument();
    expect(startFacilitated).toBeEnabled();
    expect(client.loadAsset).toHaveBeenCalledTimes(20);
    expect(storageWrite).not.toHaveBeenCalled();
    expect(improvementEvent).not.toHaveBeenCalled();
    expect(client.recordAssetAcceptance).toHaveBeenCalledWith({
      schemaVersion: 1,
      fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
      assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
      ownerAttestedAssetAssessment: true
    });
    await user.click(startFacilitated);
    expect(screen.getByRole("region", { name: "Facilitated usability session status" })).toHaveTextContent("Packet 1 of 4");
    expect(screen.getByRole("region", { name: "Facilitated usability session status" })).toHaveTextContent("Tester details are not collected");

    for (let index = 0; index < fixtures.length; index += 1) {
      await screen.findByRole("img", { name: /synthetic evidence source/i });
      document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
      await user.click(screen.getByRole("button", { name: "Run AI review" }));
      await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
      await continueToHumanReview(user);
      await completeCurrentHumanReview(user);

      const status = screen.getByRole("region", { name: "Facilitated usability session status" });
      expect(status).toHaveTextContent(`Packet ${index + 1} of 4`);
      if (index < fixtures.length - 1) await user.click(screen.getByRole("button", { name: "Review next packet" }));
    }

    const readout = screen.getByRole("region", { name: "Four-packet trial readout" });
    expect(readout).toHaveTextContent("Facilitated session review");
    const checklist = within(readout).getByRole("region", { name: "Facilitated session checklist" });
    expect(within(checklist).getByRole("region", { name: "Accepted synthetic asset set" })).toHaveTextContent("Accepted asset set remains fixed");
    expect(within(checklist).queryByRole("group", { name: /image assessment$/u })).not.toBeInTheDocument();
    const comprehensionAssessments = within(checklist).getAllByRole("combobox");
    expect(comprehensionAssessments).toHaveLength(6);
    for (const [index, select] of comprehensionAssessments.entries()) await user.selectOptions(select, index === 0 ? "needs_review" : index === 1 ? "not_assessed" : "demonstrated");
    await user.click(within(checklist).getByRole("button", { name: "Record facilitated outcome" }));
    const summary = await within(readout).findByRole("region", { name: "Facilitated session summary" });
    expect(summary).toHaveTextContent("Owner-attested synthetic observation recorded");
    expect(summary).toHaveTextContent("Workflow completion was not server-verified");
    expect(summary).toHaveTextContent("Tester identity is not verified or recorded");
    expect(summary).toHaveTextContent("Outside-lab validation is not claimed");
    expect(document.querySelectorAll('input, textarea, [contenteditable="true"]')).toHaveLength(0);
    expect(storageWrite).not.toHaveBeenCalled();
    expect(improvementEvent).not.toHaveBeenCalled();
    expect(client.recordFacilitatedObservation).toHaveBeenCalledWith({
      schemaVersion: 1,
      fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
      sessionContext: "unfamiliar_dental_tester_observed",
      assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
      comprehensionAssessmentCounts: { demonstrated: 4, needsReview: 1, notAssessed: 1 },
      sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true }
    });
    expect(JSON.stringify(vi.mocked(client.recordFacilitatedObservation!).mock.calls)).not.toMatch(/testerId|notes|freeText|image|AI output/iu);

    await user.click(screen.getByRole("button", { name: "Close synthetic review" }));
    await waitFor(() => expect(client.closeFacilitatedObservation).toHaveBeenCalledWith(observationReceipt()));
    expect(summary).toHaveTextContent("Closed synthetic-only");

    await user.click(screen.getByRole("button", { name: "End and clear facilitated session" }));
    expect(screen.getByRole("heading", { name: "Choose a synthetic packet" })).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.tagName === "P" && element.textContent?.startsWith("0 of 4 packets reviewed in this session.") === true)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Facilitated usability session status" })).not.toBeInTheDocument();
    expect(screen.queryByText("Owner-attested synthetic observation recorded")).not.toBeInTheDocument();
  }, 30_000);

  it("prepares a missing private synthetic scope before a facilitated session can start", async () => {
    const client = makeClient({
      getAssetAcceptance: vi.fn().mockResolvedValue(null),
      getFacilitatedObservation: vi.fn()
        .mockResolvedValueOnce({ scopeStatus: "missing", receipt: null })
        .mockResolvedValueOnce({ scopeStatus: "ready", receipt: null })
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    const beginFacilitated = await screen.findByRole("button", { name: "Run facilitated tester session" });
    await user.click(beginFacilitated);
    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    const prepare = within(handoff).getByRole("button", { name: "Prepare synthetic trial workspace" });
    expect(within(handoff).getByRole("button", { name: "Start facilitated session" })).toBeDisabled();

    await user.click(prepare);
    await waitFor(() => expect(client.prepareFacilitatedObservationScope).toHaveBeenCalledOnce());
    await waitFor(() => expect(within(handoff).queryByRole("button", { name: "Prepare synthetic trial workspace" })).not.toBeInTheDocument());
    await user.click(within(handoff).getByRole("checkbox", { name: /I attest that this fixed context/u }));
    const preflight = within(handoff).getByRole("group", { name: "Visual asset preflight" });
    for (let index = 0; index < 20; index += 1) {
      const packetNumber = Math.floor(index / 5) + 1;
      const sourceNumber = (index % 5) + 1;
      const sourceName = `Packet ${packetNumber}, source ${sourceNumber}`;
      const image = await within(preflight).findByRole("img", { name: `${sourceName}, synthetic image under acceptance review` });
      fireEvent.load(image);
      const assessment = within(preflight).getByRole("group", { name: `${sourceName} image assessment` });
      await user.click(within(assessment).getByRole("button", { name: "Acceptable" }));
    }
    const acceptance = within(handoff).getByRole("region", { name: "Synthetic asset-set acceptance" });
    await user.click(within(acceptance).getByRole("checkbox", { name: /I attest that these fixed choices/u }));
    await user.click(within(acceptance).getByRole("button", { name: "Record synthetic asset assessment" }));
    await waitFor(() => expect(within(handoff).getByRole("button", { name: "Start facilitated session" })).toBeEnabled());
    expect(client.getFacilitatedObservation).toHaveBeenCalledTimes(2);
  });

  it("holds unfamiliar-user testing closed when the synthetic asset set needs revision", async () => {
    const client = makeClient({
      getAssetAcceptance: vi.fn().mockResolvedValue(assetAcceptanceReceipt("needs_revision"))
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    const acceptance = within(handoff).getByRole("region", { name: "Synthetic asset-set acceptance" });
    expect(within(acceptance).getByText("Held for revision")).toBeInTheDocument();
    expect(acceptance).toHaveTextContent("unfamiliar-user and outside-lab validation not claimed");
    expect(within(handoff).getByRole("button", { name: "Start facilitated session" })).toBeDisabled();
    expect(within(acceptance).queryByRole("button", { name: "Copy tester admission evidence" })).not.toBeInTheDocument();
    expect(within(handoff).getByText("Step 2 of 4 is held for asset revision and unfamiliar-user testing cannot begin.")).toBeInTheDocument();
  });

  it("copies only minimized admission evidence while keeping provider and ingress review closed", async () => {
    const client = makeClient();
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const acceptance = screen.getByRole("region", { name: "Synthetic asset-set acceptance" });
    await user.click(within(acceptance).getByRole("button", { name: "Copy tester admission evidence" }));
    await waitFor(() => expect(client.getTesterAdmissionAssetEvidence).toHaveBeenCalledOnce());
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(testerAdmissionEvidence()));
    expect(await within(acceptance).findByText(
      "Admission evidence copied. Tester access remains disabled until the separate provider and ingress review passes."
    )).toBeInTheDocument();
    expect(String(writeText.mock.calls[0]?.[0])).not.toMatch(/patient|actor|email|notes|freeText|image|ocr/iu);
  });

  it("reports unavailable admission evidence without opening tester access", async () => {
    const client = makeClient({
      getTesterAdmissionAssetEvidence: vi.fn().mockRejectedValue(new Error("evidence unavailable"))
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const acceptance = screen.getByRole("region", { name: "Synthetic asset-set acceptance" });
    await user.click(within(acceptance).getByRole("button", { name: "Copy tester admission evidence" }));
    expect(await within(acceptance).findByText(
      "Admission evidence could not be copied. The tester host remains disabled."
    )).toBeInTheDocument();
  });

  it("keeps preflight truthful and usable when an authenticated synthetic image fails", async () => {
    const client = makeClient({
      getAssetAcceptance: vi.fn().mockResolvedValue(null),
      loadAsset: vi.fn().mockRejectedValue(new Error("fixture unavailable"))
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const preflight = screen.getByRole("group", { name: "Visual asset preflight" });
    expect(await within(preflight).findByRole("alert")).toHaveTextContent("Image unavailable");
    const assessment = within(preflight).getByRole("group", { name: "Packet 1, source 1 image assessment" });
    expect(within(assessment).getByRole("button", { name: "Acceptable" })).toBeDisabled();
    expect(within(assessment).getByRole("button", { name: "Needs revision" })).toBeDisabled();
    await user.click(within(assessment).getByRole("button", { name: "Not assessed" }));
    expect(within(preflight).getByText("Image 2 of 20")).toBeInTheDocument();
    expect(within(preflight).getByText("1 of 20 assessed")).toBeInTheDocument();
    expect(client.reviewFixture).not.toHaveBeenCalled();
  });

  it("clears a favorable asset assessment when that image later fails to display", async () => {
    const client = makeClient({ getAssetAcceptance: vi.fn().mockResolvedValue(null) });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const preflight = screen.getByRole("group", { name: "Visual asset preflight" });
    const image = await within(preflight).findByRole("img", {
      name: "Packet 1, source 1, synthetic image under acceptance review"
    });
    fireEvent.load(image);
    const assessment = within(preflight).getByRole("group", {
      name: "Packet 1, source 1 image assessment"
    });
    await user.click(within(assessment).getByRole("button", { name: "Acceptable" }));
    expect(within(preflight).getByText("1 of 20 assessed")).toBeInTheDocument();

    await user.click(within(preflight).getByRole("button", {
      name: "Image 1, packet 1, source 1, acceptable"
    }));
    fireEvent.error(await within(preflight).findByRole("img", {
      name: "Packet 1, source 1, synthetic image under acceptance review"
    }));

    expect(await within(preflight).findByRole("alert")).toHaveTextContent("Image unavailable");
    expect(within(preflight).getByText("0 of 20 assessed")).toBeInTheDocument();
    expect(within(preflight).getByRole("button", {
      name: "Image 1, packet 1, source 1, not reviewed"
    })).toHaveAttribute("data-assessment", "pending");
  });

  it("recovers in place after a transient scope preparation failure", async () => {
    const client = makeClient({
      getFacilitatedObservation: vi.fn()
        .mockResolvedValueOnce({ scopeStatus: "missing", receipt: null })
        .mockResolvedValueOnce({ scopeStatus: "missing", receipt: null })
        .mockResolvedValueOnce({ scopeStatus: "ready", receipt: null }),
      prepareFacilitatedObservationScope: vi.fn()
        .mockRejectedValueOnce(new Error("temporary unavailable"))
        .mockResolvedValueOnce({
          scopeStatus: "ready",
          created: true,
          syntheticOnly: true,
          production: "closed",
          phi: "excluded"
        })
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    await user.click(await screen.findByRole("button", { name: "Run facilitated tester session" }));
    const handoff = screen.getByRole("region", { name: "Facilitated usability session preparation" });
    await user.click(within(handoff).getByRole("button", { name: "Prepare synthetic trial workspace" }));
    expect(await within(handoff).findByRole("button", { name: "Refresh observation access" })).toBeEnabled();

    await user.click(within(handoff).getByRole("button", { name: "Refresh observation access" }));
    await user.click(await within(handoff).findByRole("button", { name: "Prepare synthetic trial workspace" }));
    await waitFor(() => expect(client.prepareFacilitatedObservationScope).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(handoff).queryByRole("button", { name: "Prepare synthetic trial workspace" })).not.toBeInTheDocument());
  });

  it.each([
    ["incomplete", fixtures.slice(0, 3)],
    ["duplicated", [...fixtures.slice(0, 3), fixtures[0]]],
    ["unknown", [...fixtures.slice(0, 3), { ...fixtures[3], fixtureId: "synthetic-evidence-case-unknown-v2" }]],
    ["wrong-sized", [...fixtures.slice(0, 3), { ...fixtures[3], assets: fixtures[3].assets.slice(0, 4) }]]
  ])("fails closed when the four-packet fixture contract is %s", async (_label, suppliedFixtures) => {
    render(<CaseProofSyntheticVisionDemo client={makeClient({ listFixtures: vi.fn().mockResolvedValue({ fixtures: suppliedFixtures }) })} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("four-packet synthetic set is unavailable");
    expect(screen.getByRole("button", { name: "Retry sources" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Explore one packet" })).toBeDisabled();
    expect(within(screen.getByRole("list", { name: "Synthetic packet queue" })).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("renders complete denture only after the model classification is returned", async () => {
    const client = makeClient({
      reviewFixture: vi.fn().mockResolvedValue(reviewFor(fixtures[3], {
        classification: {
          caseType: "complete_denture",
          confidenceBand: "high",
          evidenceIds: ["evidence:source-02", "evidence:source-03"],
          evidenceRegions: [{ evidenceId: "evidence:source-02", region: { x: 210, y: 180, width: 260, height: 220 } }, { evidenceId: "evidence:source-03", region: { x: 190, y: 170, width: 280, height: 230 } }],
          reasonCode: "evidence_classified"
        }
      }))
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: /Packet 4/i }));
    await user.click(screen.getByRole("button", { name: "Explore one packet" }));
    await screen.findByRole("img", { name: /synthetic evidence source/i });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
    expect(screen.getByText("Complete denture")).toBeInTheDocument();
  });

  it("loads equal-size blinded packets into a contain-fit evidence board and renders normalized overlays", async () => {
    const { user } = await startAndReview();
    expect(screen.getByRole("img", { name: /Source image 1, synthetic evidence source/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Source classification evidence region 1")).toBeInTheDocument();
    expect(screen.getByText("Source classification")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Source 2" }));
    expect(screen.getByRole("img", { name: /Source image 2, synthetic evidence source/i })).toBeInTheDocument();
  });

  it("highlights the exact evidence region bound to a selected finding", async () => {
    const { user } = await startAndReview();
    await user.click(screen.getByRole("button", { name: "Inspect Source 2" }));
    await user.click(screen.getByRole("button", { name: "Confirm case type" }));
    await user.click(screen.getByRole("button", { name: "Continue to inspect" }));

    const finding = screen.getByRole("article", { name: "Impression defect" });
    await user.click(within(finding).getByRole("button", { name: "Inspect Source 2" }));

    const region = screen.getByLabelText("Selected finding evidence region 1");
    expect(region).toHaveAttribute("x", "300");
    expect(region).toHaveAttribute("y", "250");
    expect(region).toHaveAttribute("width", "150");
    expect(region).toHaveAttribute("height", "120");
    expect(screen.getByText("Selected finding evidence")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Evidence region selection status" })).toHaveTextContent("1 selected finding evidence region shown on Source image 2");
    expect(screen.queryByLabelText("Source classification evidence region 1")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Source image 2 full size" }));
    expect(within(screen.getByRole("dialog", { name: "Source image 2" })).getByLabelText("Selected finding evidence region 1")).toHaveAttribute("x", "300");
    await user.click(screen.getByRole("button", { name: "Close full-size source" }));

    await user.click(screen.getByRole("button", { name: "Source 2" }));
    expect(screen.getByLabelText("Source classification evidence region 1")).toHaveAttribute("x", "120");
    expect(screen.getByLabelText("Source classification evidence region 1")).toHaveAttribute("y", "140");
    expect(screen.getByText("Source classification evidence")).toBeInTheDocument();
  });

  it("opens the selected source in a zoomable evidence inspector and preserves its regions", async () => {
    const { user } = await startAndReview();
    await user.click(screen.getByRole("button", { name: "Open Source image 1 full size" }));

    const inspector = screen.getByRole("dialog", { name: "Source image 1" });
    expect(within(inspector).getByRole("img", { name: "Source image 1, full-size synthetic evidence" })).toBeInTheDocument();
    expect(within(inspector).getByLabelText("Source classification evidence region 1")).toHaveAttribute("x", "120");
    expect(within(inspector).getByLabelText("Source classification evidence region 1")).toHaveAttribute("y", "140");
    expect(within(inspector).getByText("100%")).toBeInTheDocument();
    await user.click(within(inspector).getByRole("button", { name: "Zoom in" }));
    expect(within(inspector).getByText("150%")).toBeInTheDocument();
    const close = within(inspector).getByRole("button", { name: "Close full-size source" });
    close.focus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(within(inspector).getByRole("button", { name: "Zoom in" })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.click(within(inspector).getByRole("button", { name: "Zoom in" }));
    expect(within(inspector).getByText("200%")).toBeInTheDocument();
    expect(within(inspector).getByRole("button", { name: "Zoom in" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Source image 1" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Open Source image 1 full size" })).toHaveFocus());
  });

  it("requires case classification confirmation before exposing the requirement-template review", async () => {
    const { user } = await startAndReview();
    expect(screen.getByText("The suggestion is limited to the cited evidence shown here.")).toBeInTheDocument();
    expect(screen.getByText(/Evidence: Source 2/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inspect Source 2" })).toBeInTheDocument();
    expect(screen.queryByText(/evidence:source-02/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to inspect" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Confirm case type" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Inspect Source 2" }));
    expect(screen.getByRole("button", { name: "Confirm case type" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Confirm case type" }));
    expect(screen.getByRole("button", { name: "Continue to inspect" })).toBeEnabled();
  });

  it("keeps readiness blocked until fixed human decisions clear every required item", async () => {
    const { user } = await startAndReview();
    await continueToHumanReview(user);
    expect(screen.getByRole("button", { name: "Continue to packet status" })).toBeDisabled();
    await inspectEverySourceAndBlocker(user);
    await confirmEverySource(user);
    await user.click(within(screen.getByRole("article", { name: /Shade/i })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: /Laboratory Rx/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Impression defect/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Rx and model arch/i })).getByRole("button", { name: "Confirm" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet ready for human handoff" })).toBeInTheDocument();
  });

  it("shows review progress and opens the cited source without exposing raw evidence ids", async () => {
    const { user } = await startAndReview();
    await continueToHumanReview(user);

    const progress = screen.getByRole("region", { name: "Human review progress" });
    expect(progress).toHaveTextContent("1 of 10 reviewed");
    expect(progress).toHaveTextContent("9 decisions remain");

    const sourceTwo = screen.getByRole("article", { name: "Source 02 classification" });
    await user.click(within(sourceTwo).getByRole("button", { name: "Inspect Source 2" }));
    expect(screen.getByRole("img", { name: /Source image 2, synthetic evidence source/i })).toHaveAttribute(
      "src",
      expect.stringContaining("source-02")
    );

    const rxRequirement = screen.getByRole("article", { name: "Laboratory Rx" });
    expect(rxRequirement).toHaveTextContent("Evidence: Source 1");
    expect(rxRequirement).not.toHaveTextContent("evidence:source-01");
    expect(screen.queryByText(/Evidence ID:/i)).not.toBeInTheDocument();

    const crossCheck = screen.getByRole("article", { name: "Rx and model arch" });
    expect(within(crossCheck).getByRole("button", { name: "Inspect Source 1" })).toBeInTheDocument();
    expect(within(crossCheck).getByRole("button", { name: "Inspect Source 2" })).toBeInTheDocument();

    await user.click(within(sourceTwo).getByRole("button", { name: "Confirm source" }));
    expect(progress).toHaveTextContent("2 of 10 reviewed");
  });

  it("keeps the confirmed case type and its evidence visible through human review", async () => {
    const { user } = await startAndReview();
    await continueToHumanReview(user);

    const context = screen.getByRole("region", { name: "Case type under review" });
    expect(context).toHaveTextContent("Removable partial");
    expect(context).toHaveTextContent("Human confirmed");
    await user.click(within(context).getByRole("button", { name: "Inspect Source 2" }));
    expect(screen.getByRole("img", { name: /Source image 2, synthetic evidence source/i })).toHaveAttribute(
      "src",
      expect.stringContaining("source-02")
    );
    await user.click(within(context).getByRole("button", { name: "Change case-type decision" }));
    expect(screen.getByRole("heading", { name: "Model classification needs human confirmation" })).toBeInTheDocument();
  });

  it("tracks all four reviewed packets in one session and exposes a cross-case readout", async () => {
    const caseTypes: SyntheticVisionReview["classification"]["caseType"][] = [
      "single_crown",
      "partial_denture",
      "implant_crown",
      "complete_denture"
    ];
    const client = makeClient({
      reviewFixture: vi.fn((fixtureId: string) => {
        const index = fixtures.findIndex((fixture) => fixture.fixtureId === fixtureId);
        return Promise.resolve(reviewFor(fixtures[index], {
          classification: {
            caseType: caseTypes[index],
            confidenceBand: "high",
            evidenceIds: ["evidence:source-02"],
            evidenceRegions: [{ evidenceId: "evidence:source-02", region: { x: 210, y: 180, width: 260, height: 220 } }],
            reasonCode: "evidence_classified"
          },
          ...(index === 0 ? {
            qualityFindings: [{ ...reviewFor(fixtures[index]).qualityFindings[0], state: "observed" as const }],
            crossChecks: [{ ...reviewFor(fixtures[index]).crossChecks[0], state: "conflict" as const }]
          } : {})
        }));
      })
    });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);

    for (let index = 0; index < fixtures.length; index += 1) {
      if (index === 0) await user.click(await screen.findByRole("button", { name: "Explore one packet" }));
      else await user.click(screen.getByRole("button", { name: "Review next packet" }));
      await screen.findByRole("img", { name: /synthetic evidence source/i });
      document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((source) => fireEvent.load(source));
      await user.click(screen.getByRole("button", { name: "Run AI review" }));
      await screen.findByRole("heading", { name: "Model classification needs human confirmation" });
      await continueToHumanReview(user);
      await completeCurrentHumanReview(user);
      expect(screen.getByRole("region", { name: "Four-packet trial progress" })).toHaveTextContent(`${index + 1} of 4 packets reviewed`);
    }

    const readout = screen.getByRole("region", { name: "Four-packet trial readout" });
    expect(readout).toHaveTextContent("Packet 1: Single crown");
    expect(readout).toHaveTextContent("Packet 2: Removable partial");
    expect(readout).toHaveTextContent("Packet 3: Implant crown");
    expect(readout).toHaveTextContent("Packet 4: Complete denture");
    expect(readout).toHaveTextContent("Request a new impression");
    expect(readout).toHaveTextContent("Request Rx or model clarification");
    expect(readout).toHaveTextContent("Impression defect");
    expect(readout).toHaveTextContent("Rx and model arch");
    expect(readout).toHaveTextContent("Cited Source 2");
    expect(within(readout).getAllByRole("button", { name: "Open reviewed packet" })).toHaveLength(4);
    const citedEvidenceActions = within(readout).getAllByRole("button", { name: "Inspect cited evidence" });
    expect(citedEvidenceActions.length).toBeGreaterThan(0);
    const citedSource = citedEvidenceActions[0].parentElement?.textContent?.match(/Cited Source (\d+)/u)?.[1];
    expect(citedSource).toBeDefined();
    await user.click(citedEvidenceActions[0]);
    expect(screen.getByRole("heading", { name: "Packet remains blocked" })).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: new RegExp(`Source image ${citedSource}, synthetic evidence source`, "i") })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Return to packet queue" }));
    expect(screen.getByRole("heading", { name: "Four-packet trial complete" })).toBeInTheDocument();
    expect(screen.getAllByText("Reviewed")).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Reset four-packet trial" }));
    expect(screen.getByRole("heading", { name: "Choose a synthetic packet" })).toBeInTheDocument();
    expect(screen.getByText(/0 of 4 packets reviewed in this session/u)).toBeInTheDocument();
  }, 15_000);

  it("does not allow confirmed model conflicts or defects to create a ready packet", async () => {
    const conflictReview = reviewFor(fixtures[0], { crossChecks: [{ itemKey: "cross_check:arch", requirementKey: "arch_match", label: "Rx and model arch", state: "conflict", confidenceBand: "high", reasonCode: "conflict", evidenceIds: ["evidence:source-01", "evidence:source-02"], evidenceRegions: [{ evidenceId: "evidence:source-01", region: { x: 40, y: 30, width: 180, height: 90 } }, { evidenceId: "evidence:source-02", region: { x: 210, y: 180, width: 260, height: 220 } }], required: true, regions: [] }] });
    const { user } = await startAndReview(makeClient({ reviewFixture: vi.fn().mockResolvedValue(conflictReview) }));
    await continueToHumanReview(user);
    await inspectEverySourceAndBlocker(user);
    await confirmEverySource(user);
    await user.click(within(screen.getByRole("article", { name: /Shade/i })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: /Laboratory Rx/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Impression defect/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Rx and model arch/i })).getByRole("button", { name: "Confirm" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet remains blocked" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Human-reviewed action plan" })).toHaveTextContent("Request Rx or model clarification");
  });

  it("has a pure fail-closed reviewed-disposition rule", () => {
    expect(reviewedDisposition("requirement", "confirm", "present", true)).toBe("clear");
    expect(reviewedDisposition("quality", "confirm", "not_observed", true)).toBe("clear");
    expect(reviewedDisposition("cross_check", "confirm", "consistent", true)).toBe("clear");
    expect(reviewedDisposition("quality", "confirm", "observed", true)).toBe("blocked");
    expect(reviewedDisposition("cross_check", "confirm", "conflict", true)).toBe("blocked");
    expect(reviewedDisposition("requirement", "not_applicable", "present", true)).toBe("blocked");
  });

  it("requires a human source-classification decision and refuses an unknown or low-confidence source", async () => {
    const review = reviewFor(fixtures[0], { sourceClassifications: reviewFor().sourceClassifications.map((source, index) => index === 1 ? { ...source, arch: "unknown", confidenceBand: "low" } : source) });
    const { user } = await startAndReview(makeClient({ reviewFixture: vi.fn().mockResolvedValue(review) }));
    await continueToHumanReview(user);
    expect(within(screen.getByRole("article", { name: "Source 02 classification" })).getByRole("button", { name: "Confirm source" })).toBeDisabled();
    await inspectEverySourceAndBlocker(user);
    await confirmEverySource(user);
    await user.click(within(screen.getByRole("article", { name: "Source 02 classification" })).getByRole("button", { name: "Unclear" }));
    await user.click(within(screen.getByRole("article", { name: /Shade/i })).getByRole("button", { name: "Confirm value" }));
    await user.click(within(screen.getByRole("article", { name: /Laboratory Rx/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Impression defect/i })).getByRole("button", { name: "Confirm" }));
    await user.click(within(screen.getByRole("article", { name: /Rx and model arch/i })).getByRole("button", { name: "Confirm" }));
    await user.click(screen.getByRole("button", { name: "Continue to packet status" }));
    expect(screen.getByRole("heading", { name: "Packet remains blocked" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Human-reviewed action plan" })).toHaveTextContent("Request source classification review");
  });

  it("clears session state on reset and ignores stale review completions", async () => {
    let resolveReview: ((review: SyntheticVisionReview) => void) | undefined;
    const client = makeClient({ reviewFixture: vi.fn(() => new Promise<SyntheticVisionReview>((resolve) => { resolveReview = resolve; })) });
    const user = userEvent.setup();
    render(<CaseProofSyntheticVisionDemo client={client} />);
    await user.click(await screen.findByRole("button", { name: "Explore one packet" }));
    await screen.findByRole("img", { name: /synthetic evidence source/i });
    document.querySelectorAll(".caseproof-evidence-queue img, .caseproof-evidence-image img").forEach((image) => fireEvent.load(image));
    await user.click(screen.getByRole("button", { name: "Run AI review" }));
    await user.click(screen.getByRole("button", { name: "Reset" }));
    resolveReview?.(reviewFor());
    expect(await screen.findByRole("button", { name: "Run facilitated tester session" })).toBeInTheDocument();
    expect(screen.queryByText("Model classification needs human confirmation")).not.toBeInTheDocument();
  });

  it("contains no upload, camera, arbitrary text, or free-text controls", async () => {
    const { container } = render(<CaseProofSyntheticVisionDemo client={makeClient()} />);
    await screen.findByRole("button", { name: "Run facilitated tester session" });
    expect(container.querySelectorAll('input[type="file"], input[type="text"], textarea, video, [capture]')).toHaveLength(0);
  });
});
