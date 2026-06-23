import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofDemoPacketDetails,
  getSyntheticCaseProofDemoPacketHandoffBoundary,
  getSyntheticCaseProofDemoPacketHandoffBlockers,
  getSyntheticCaseProofDemoPacketHandoffCompletions,
  getSyntheticCaseProofDemoPacketHandoffDependencies,
  getSyntheticCaseProofDemoPacketHandoffExceptions,
  getSyntheticCaseProofDemoPacketHandoffGuardrails,
  getSyntheticCaseProofDemoPacketHandoffOutcomes,
  getSyntheticCaseProofDemoPacketHandoffReadinessToRoute,
  getSyntheticCaseProofDemoPacketHandoffReviewStates,
  getSyntheticCaseProofDemoPacketHandoffRouteBlockers,
  getSyntheticCaseProofDemoPacketHandoffRouteChoices,
  getSyntheticCaseProofDemoPacketHandoffRouteConfirmations,
  getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks,
  getSyntheticCaseProofDemoPacketHandoffRoutePreflights,
  getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  getSyntheticCaseProofDemoPacketNextSteps,
  getSyntheticCaseProofDemoPacketOverview,
  getSyntheticCaseProofDemoPacketReadinessRollup,
  getSyntheticCaseProofDemoPacketReleaseReadiness,
  getSyntheticCaseProofDemoPacketRequirements,
  getSyntheticCaseProofDemoPacketTimeline,
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketHandoffBoundary,
  summarizeCaseProofDemoPacketHandoffBlockers,
  summarizeCaseProofDemoPacketHandoffCompletions,
  summarizeCaseProofDemoPacketHandoffDependencies,
  summarizeCaseProofDemoPacketHandoffExceptions,
  summarizeCaseProofDemoPacketHandoffGuardrails,
  summarizeCaseProofDemoPacketHandoffOutcomes,
  summarizeCaseProofDemoPacketHandoffReadinessToRoute,
  summarizeCaseProofDemoPacketHandoffReviewStates,
  summarizeCaseProofDemoPacketHandoffRouteBlockers,
  summarizeCaseProofDemoPacketHandoffRouteChoices,
  summarizeCaseProofDemoPacketHandoffRouteConfirmations,
  summarizeCaseProofDemoPacketHandoffRouteFinalChecks,
  summarizeCaseProofDemoPacketHandoffRoutePreflights,
  summarizeCaseProofDemoPacketHandoffRouteReadinessReviews,
  summarizeCaseProofDemoPacketHandoffRouteReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryClosures,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDetails,
  summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDigests,
  summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryGrids,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLists,
  summarizeCaseProofDemoPacketHandoffRouteSummaryNotes,
  summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPanels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions,
  summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStates,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStacks,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTables,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRows,
  summarizeCaseProofDemoPacketHandoffRouteSummaryColumns,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCells,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFields,
  summarizeCaseProofDemoPacketHandoffRouteSummaryValues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics,
  summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators,
  summarizeCaseProofDemoPacketHandoffRouteSummarySignals,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBadges,
  summarizeCaseProofDemoPacketHandoffRouteSummaryChips,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTokens,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTags,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLabels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPills,
  summarizeCaseProofDemoPacketHandoffRouteSummaryQueues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBoards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses,
  summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  summarizeCaseProofDemoPacketNextSteps,
  summarizeCaseProofDemoPacketOverview,
  summarizeCaseProofDemoPacketReadinessRollup,
  summarizeCaseProofDemoPacketReleaseReadiness,
  summarizeCaseProofDemoPacketRequirements,
  summarizeCaseProofDemoPacketTimeline,
  summarizeCaseProofDemoWorkflowChecklist,
  summarizeCaseProofDemoWorkflowPreview
} from "../domain/caseProofDemoWorkflowPreview";

describe("CaseProof demo workflow preview", () => {
  it("returns a synthetic packet-to-lab-readiness workflow", () => {
    const preview = getSyntheticCaseProofDemoWorkflowPreview();

    expect(preview).toMatchObject({
      workflowId: "workflow.synthetic-settings",
      packetLabel: "SYN-WORKFLOW-001",
      accountLabel: "Synthetic Doctor Office",
      labLabel: "Synthetic Ready Lab",
      routeLabel: "Universal packet preview",
      readinessLabel: "Demo readiness only",
      readinessTone: "warn",
      synthetic: true
    });
    expect(summarizeCaseProofDemoWorkflowPreview(preview)).toEqual({
      total: 4,
      ready: 2,
      attention: 2
    });
    expect(preview.steps.map((step) => step.key)).toEqual(["capture", "review", "route", "ready"]);
    expect(preview.steps.find((step) => step.key === "ready")).toMatchObject({
      statusLabel: "Blocked before send",
      tone: "warn"
    });
  });

  it("does not expose raw payload, storage, AI, upload, or PHI-shaped fields", () => {
    const serialized = JSON.stringify({
      preview: getSyntheticCaseProofDemoWorkflowPreview(),
      checklist: getSyntheticCaseProofDemoWorkflowChecklist(),
      details: getSyntheticCaseProofDemoPacketDetails(),
      requirements: getSyntheticCaseProofDemoPacketRequirements(),
      nextSteps: getSyntheticCaseProofDemoPacketNextSteps(),
      timeline: getSyntheticCaseProofDemoPacketTimeline(),
      overview: getSyntheticCaseProofDemoPacketOverview(),
      rollup: getSyntheticCaseProofDemoPacketReadinessRollup(),
      releaseReadiness: getSyntheticCaseProofDemoPacketReleaseReadiness(),
      handoffBoundary: getSyntheticCaseProofDemoPacketHandoffBoundary(),
      handoffGuardrails: getSyntheticCaseProofDemoPacketHandoffGuardrails(),
      handoffBlockers: getSyntheticCaseProofDemoPacketHandoffBlockers(),
      handoffDependencies: getSyntheticCaseProofDemoPacketHandoffDependencies(),
      handoffReviewStates: getSyntheticCaseProofDemoPacketHandoffReviewStates(),
      handoffExceptions: getSyntheticCaseProofDemoPacketHandoffExceptions(),
      handoffCompletions: getSyntheticCaseProofDemoPacketHandoffCompletions(),
      handoffOutcomes: getSyntheticCaseProofDemoPacketHandoffOutcomes(),
      handoffReadinessToRoute: getSyntheticCaseProofDemoPacketHandoffReadinessToRoute(),
      handoffRouteBlockers: getSyntheticCaseProofDemoPacketHandoffRouteBlockers(),
      handoffRouteChoices: getSyntheticCaseProofDemoPacketHandoffRouteChoices(),
      handoffRouteReviews: getSyntheticCaseProofDemoPacketHandoffRouteReviews(),
      handoffRouteConfirmations: getSyntheticCaseProofDemoPacketHandoffRouteConfirmations(),
      handoffRouteReadinessReviews: getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews(),
      handoffRoutePreflights: getSyntheticCaseProofDemoPacketHandoffRoutePreflights(),
      handoffRouteFinalChecks: getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks(),
      handoffRouteSummaryCards: getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards(),
      handoffRouteSummaryDetails: getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails(),
      handoffRouteSummaryNotes: getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes(),
      handoffRouteSummaryStatuses: getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses(),
      handoffRouteSummaryVerdicts: getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts(),
      handoffRouteSummaryDecisions: getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions(),
      handoffRouteSummaryStaffReviews: getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews(),
      handoffRouteSummaryFollowUps: getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps(),
      handoffRouteSummaryWatchlists: getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists(),
      handoffRouteSummaryAttentions: getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions(),
      handoffRouteSummaryEscalations: getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations(),
      handoffRouteSummaryResolutions: getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions(),
      handoffRouteSummaryClosures: getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures(),
      handoffRouteSummaryRecaps: getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps(),
      handoffRouteSummaryReadouts: getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts(),
      handoffRouteSummaryBriefs: getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs(),
      handoffRouteSummaryDigests: getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests(),
      handoffRouteSummarySnapshots: getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots(),
      handoffRouteSummaryOverviews: getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews(),
      handoffRouteSummaryStates: getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates(),
      handoffRouteSummaryQueues: getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues(),
      handoffRouteSummaryBoards: getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards(),
      handoffRouteSummaryGrids: getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids(),
      handoffRouteSummaryPanels: getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels(),
      handoffRouteSummaryLayouts: getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts(),
      handoffRouteSummaryStacks: getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks(),
      handoffRouteSummaryLists: getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists(),
      handoffRouteSummaryTables: getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables(),
      handoffRouteSummaryRows: getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows(),
      handoffRouteSummaryColumns: getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns(),
      handoffRouteSummaryCells: getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells(),
      handoffRouteSummaryFields: getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields(),
      handoffRouteSummaryValues: getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues(),
      handoffRouteSummaryMetrics: getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics(),
      handoffRouteSummaryIndicators: getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators(),
      handoffRouteSummarySignals: getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals(),
      handoffRouteSummaryMarkers: getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers(),
      handoffRouteSummaryBadges: getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges(),
      handoffRouteSummaryChips: getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips(),
      handoffRouteSummaryTokens: getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens(),
      handoffRouteSummaryTags: getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags(),
      handoffRouteSummaryLabels: getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels(),
      handoffRouteSummaryPills: getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills()
    });

    expect(serialized).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI|apiClient|formControl|actionControl|accountScopedFiltering/iu
    );
  });

  it("returns a synthetic readiness checklist summary", () => {
    const checklist = getSyntheticCaseProofDemoWorkflowChecklist();

    expect(checklist.map((item) => item.key)).toEqual(["packet", "requirements", "route", "exchange", "release"]);
    expect(checklist.find((item) => item.key === "release")).toMatchObject({
      requirement: "Release safety",
      statusLabel: "Locked",
      ownerLabel: "System",
      tone: "neutral"
    });
    expect(summarizeCaseProofDemoWorkflowChecklist(checklist)).toEqual({
      total: 5,
      ready: 2,
      attention: 2,
      locked: 1
    });
  });

  it("returns synthetic packet detail preview rows", () => {
    const details = getSyntheticCaseProofDemoPacketDetails();

    expect(details.map((item) => item.key)).toEqual(["packet-stage", "requirement-set", "lab-path", "open-item"]);
    expect(details.find((item) => item.key === "open-item")).toMatchObject({
      label: "Open item",
      value: "Staff review needed"
    });
  });

  it("returns synthetic packet requirement rows", () => {
    const requirements = getSyntheticCaseProofDemoPacketRequirements();

    expect(requirements.map((item) => item.key)).toEqual([
      "material-choice",
      "return-window",
      "review-note",
      "release-check"
    ]);
    expect(requirements.find((item) => item.key === "review-note")).toMatchObject({
      requirement: "Review note",
      statusLabel: "Needs review",
      sourceLabel: "Staff",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketRequirements(requirements)).toEqual({
      total: 4,
      ready: 2,
      attention: 1,
      locked: 1
    });
  });

  it("returns synthetic packet next-step rows", () => {
    const nextSteps = getSyntheticCaseProofDemoPacketNextSteps();

    expect(nextSteps.map((item) => item.key)).toEqual([
      "basics-captured",
      "staff-note",
      "lab-preview",
      "release-lock"
    ]);
    expect(nextSteps.find((item) => item.key === "staff-note")).toMatchObject({
      item: "Staff note",
      statusLabel: "Needs review",
      ownerLabel: "Staff",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketNextSteps(nextSteps)).toEqual({
      total: 4,
      clear: 1,
      review: 1,
      parked: 2
    });
  });

  it("returns synthetic packet progress timeline rows", () => {
    const timeline = getSyntheticCaseProofDemoPacketTimeline();

    expect(timeline.map((item) => item.key)).toEqual(["captured", "review", "route-preview", "ready-check"]);
    expect(timeline.find((item) => item.key === "review")).toMatchObject({
      milestone: "Review",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketTimeline(timeline)).toEqual({
      total: 4,
      complete: 1,
      review: 1,
      waiting: 2
    });
  });

  it("returns synthetic packet overview summary rows", () => {
    const overview = getSyntheticCaseProofDemoPacketOverview();

    expect(overview.map((item) => item.key)).toEqual(["packet-mode", "review-state", "route-mode", "readiness"]);
    expect(overview.find((item) => item.key === "review-state")).toMatchObject({
      area: "Review state",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketOverview(overview)).toEqual({
      total: 4,
      clear: 1,
      review: 1,
      waiting: 2
    });
  });

  it("returns synthetic packet readiness rollup rows", () => {
    const rollup = getSyntheticCaseProofDemoPacketReadinessRollup();

    expect(rollup.map((item) => item.key)).toEqual(["packet-basics", "staff-review", "lab-route", "release-gate"]);
    expect(rollup.find((item) => item.key === "staff-review")).toMatchObject({
      checkpoint: "Staff review",
      readinessLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketReadinessRollup(rollup)).toEqual({
      total: 4,
      ready: 1,
      review: 1,
      parked: 2
    });
  });

  it("returns synthetic packet release-readiness rows", () => {
    const releaseReadiness = getSyntheticCaseProofDemoPacketReleaseReadiness();

    expect(releaseReadiness.map((item) => item.key)).toEqual([
      "packet-review",
      "staff-note",
      "lab-exchange",
      "production-release"
    ]);
    expect(releaseReadiness.find((item) => item.key === "staff-note")).toMatchObject({
      gate: "Staff note",
      readinessLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketReleaseReadiness(releaseReadiness)).toEqual({
      total: 4,
      clear: 1,
      review: 1,
      locked: 2
    });
  });

  it("returns synthetic packet handoff boundary rows", () => {
    const handoffBoundary = getSyntheticCaseProofDemoPacketHandoffBoundary();

    expect(handoffBoundary.map((item) => item.key)).toEqual([
      "packet-snapshot",
      "review-note",
      "delivery-channel",
      "operational-handoff"
    ]);
    expect(handoffBoundary.find((item) => item.key === "review-note")).toMatchObject({
      boundary: "Review note",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffBoundary(handoffBoundary)).toEqual({
      total: 4,
      clear: 1,
      review: 1,
      blocked: 2
    });
  });

  it("returns synthetic packet handoff guardrail rows", () => {
    const handoffGuardrails = getSyntheticCaseProofDemoPacketHandoffGuardrails();

    expect(handoffGuardrails.map((item) => item.key)).toEqual([
      "synthetic-demo-safe",
      "read-only",
      "route-creation",
      "write-path",
      "external-transfer",
      "runtime-expansion"
    ]);
    expect(handoffGuardrails.find((item) => item.key === "external-transfer")).toMatchObject({
      guardrail: "External transfer",
      statusLabel: "Blocked",
      tone: "neutral"
    });
    expect(summarizeCaseProofDemoPacketHandoffGuardrails(handoffGuardrails)).toEqual({
      total: 6,
      clear: 2,
      review: 0,
      blocked: 4
    });
  });

  it("returns synthetic packet handoff blocker rows", () => {
    const handoffBlockers = getSyntheticCaseProofDemoPacketHandoffBlockers();

    expect(handoffBlockers.map((item) => item.key)).toEqual([
      "packet-visible",
      "staff-note-open",
      "delivery-disabled",
      "exchange-disabled",
      "production-locked"
    ]);
    expect(handoffBlockers.find((item) => item.key === "staff-note-open")).toMatchObject({
      blocker: "Staff note open",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffBlockers(handoffBlockers)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff dependency rows", () => {
    const handoffDependencies = getSyntheticCaseProofDemoPacketHandoffDependencies();

    expect(handoffDependencies.map((item) => item.key)).toEqual([
      "packet-preview",
      "staff-review",
      "delivery-control",
      "exchange-path",
      "production-release"
    ]);
    expect(handoffDependencies.find((item) => item.key === "staff-review")).toMatchObject({
      dependency: "Staff review",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffDependencies(handoffDependencies)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff review-state rows", () => {
    const handoffReviewStates = getSyntheticCaseProofDemoPacketHandoffReviewStates();

    expect(handoffReviewStates.map((item) => item.key)).toEqual([
      "packet-review",
      "staff-note-review",
      "delivery-review",
      "exchange-review",
      "production-review"
    ]);
    expect(handoffReviewStates.find((item) => item.key === "staff-note-review")).toMatchObject({
      reviewArea: "Staff note review",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffReviewStates(handoffReviewStates)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff exception rows", () => {
    const handoffExceptions = getSyntheticCaseProofDemoPacketHandoffExceptions();

    expect(handoffExceptions.map((item) => item.key)).toEqual([
      "packet-exception-check",
      "staff-note-exception",
      "delivery-exception",
      "exchange-exception",
      "production-exception"
    ]);
    expect(handoffExceptions.find((item) => item.key === "staff-note-exception")).toMatchObject({
      exceptionArea: "Staff note exception",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffExceptions(handoffExceptions)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff completion rows", () => {
    const handoffCompletions = getSyntheticCaseProofDemoPacketHandoffCompletions();

    expect(handoffCompletions.map((item) => item.key)).toEqual([
      "packet-completion-check",
      "staff-note-completion",
      "delivery-completion",
      "exchange-completion",
      "production-completion"
    ]);
    expect(handoffCompletions.find((item) => item.key === "staff-note-completion")).toMatchObject({
      completionArea: "Staff note completion",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffCompletions(handoffCompletions)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff outcome rows", () => {
    const handoffOutcomes = getSyntheticCaseProofDemoPacketHandoffOutcomes();

    expect(handoffOutcomes.map((item) => item.key)).toEqual([
      "packet-outcome-check",
      "staff-note-outcome",
      "delivery-outcome",
      "exchange-outcome",
      "production-outcome"
    ]);
    expect(handoffOutcomes.find((item) => item.key === "staff-note-outcome")).toMatchObject({
      outcomeArea: "Staff note outcome",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffOutcomes(handoffOutcomes)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff readiness-to-route rows", () => {
    const handoffReadiness = getSyntheticCaseProofDemoPacketHandoffReadinessToRoute();

    expect(handoffReadiness.map((item) => item.key)).toEqual([
      "packet-route-readiness",
      "staff-note-route-readiness",
      "delivery-route-readiness",
      "exchange-route-readiness",
      "production-route-readiness"
    ]);
    expect(handoffReadiness.find((item) => item.key === "staff-note-route-readiness")).toMatchObject({
      readinessArea: "Staff note route readiness",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffReadinessToRoute(handoffReadiness)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff route-blocker rows", () => {
    const handoffRouteBlockers = getSyntheticCaseProofDemoPacketHandoffRouteBlockers();

    expect(handoffRouteBlockers.map((item) => item.key)).toEqual([
      "packet-route-blocker-check",
      "staff-note-route-blocker",
      "delivery-route-blocker",
      "exchange-route-blocker",
      "production-route-blocker"
    ]);
    expect(handoffRouteBlockers.find((item) => item.key === "staff-note-route-blocker")).toMatchObject({
      blockerArea: "Staff note route blocker",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteBlockers(handoffRouteBlockers)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff route-choice rows", () => {
    const handoffRouteChoices = getSyntheticCaseProofDemoPacketHandoffRouteChoices();

    expect(handoffRouteChoices.map((item) => item.key)).toEqual([
      "packet-route-choice",
      "staff-note-route-choice",
      "delivery-route-choice",
      "exchange-route-choice",
      "production-route-choice"
    ]);
    expect(handoffRouteChoices.find((item) => item.key === "staff-note-route-choice")).toMatchObject({
      choiceArea: "Staff note route choice",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteChoices(handoffRouteChoices)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff route-review rows", () => {
    const handoffRouteReviews = getSyntheticCaseProofDemoPacketHandoffRouteReviews();

    expect(handoffRouteReviews.map((item) => item.key)).toEqual([
      "packet-route-review",
      "staff-note-route-review",
      "delivery-route-review",
      "exchange-route-review",
      "production-route-review"
    ]);
    expect(handoffRouteReviews.find((item) => item.key === "staff-note-route-review")).toMatchObject({
      routeReviewArea: "Staff note route review",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteReviews(handoffRouteReviews)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff route-confirmation rows", () => {
    const handoffRouteConfirmations = getSyntheticCaseProofDemoPacketHandoffRouteConfirmations();

    expect(handoffRouteConfirmations.map((item) => item.key)).toEqual([
      "packet-route-confirmation",
      "staff-note-route-confirmation",
      "delivery-route-confirmation",
      "exchange-route-confirmation",
      "production-route-confirmation"
    ]);
    expect(handoffRouteConfirmations.find((item) => item.key === "staff-note-route-confirmation")).toMatchObject({
      routeConfirmationArea: "Staff note route confirmation",
      statusLabel: "Needs review",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteConfirmations(handoffRouteConfirmations)).toEqual({
      total: 5,
      clear: 1,
      review: 1,
      blocked: 3
    });
  });

  it("returns synthetic packet handoff route-readiness review rows", () => {
    const handoffRouteReadinessReviews = getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews();

    expect(handoffRouteReadinessReviews.map((item) => item.key)).toEqual([
      "packet-route-readiness-review",
      "staff-note-route-readiness-review",
      "delivery-route-readiness-review",
      "exchange-route-readiness-review",
      "production-route-readiness-review"
    ]);
    expect(
      handoffRouteReadinessReviews.find((item) => item.key === "staff-note-route-readiness-review")
    ).toMatchObject({
      routeReadinessReviewArea: "Staff note route-readiness review preview",
      statusLabel: "Review needed",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteReadinessReviews(handoffRouteReadinessReviews)).toEqual({
      total: 5,
      ready: 1,
      review: 1,
      parked: 3
    });
  });

  it("returns synthetic packet handoff route-preflight rows", () => {
    const handoffRoutePreflights = getSyntheticCaseProofDemoPacketHandoffRoutePreflights();

    expect(handoffRoutePreflights.map((item) => item.key)).toEqual([
      "packet-route-preflight",
      "staff-note-route-preflight",
      "delivery-route-preflight",
      "exchange-route-preflight",
      "production-route-preflight"
    ]);
    expect(handoffRoutePreflights.find((item) => item.key === "staff-note-route-preflight")).toMatchObject({
      routePreflightArea: "Staff note route-preflight preview",
      statusLabel: "Review needed",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRoutePreflights(handoffRoutePreflights)).toEqual({
      total: 5,
      ready: 1,
      review: 1,
      parked: 3
    });
  });

  it("returns synthetic packet handoff route-final-check rows", () => {
    const handoffRouteFinalChecks = getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks();

    expect(handoffRouteFinalChecks.map((item) => item.key)).toEqual([
      "packet-route-final-check",
      "staff-note-route-final-check",
      "delivery-route-final-check",
      "exchange-route-final-check",
      "production-route-final-check"
    ]);
    expect(handoffRouteFinalChecks.find((item) => item.key === "staff-note-route-final-check")).toMatchObject({
      routeFinalCheckArea: "Staff note route-final-check preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteFinalChecks(handoffRouteFinalChecks)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-card rows", () => {
    const handoffRouteSummaryCards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards();

    expect(handoffRouteSummaryCards.map((item) => item.key)).toEqual([
      "packet-route-summary-card",
      "staff-note-route-summary-card",
      "delivery-route-summary-card",
      "exchange-route-summary-card",
      "production-route-summary-card"
    ]);
    expect(handoffRouteSummaryCards.find((item) => item.key === "staff-note-route-summary-card")).toMatchObject({
      routeSummaryCardArea: "Staff note route-summary-card preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryCards(handoffRouteSummaryCards)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-detail rows", () => {
    const handoffRouteSummaryDetails = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails();

    expect(handoffRouteSummaryDetails.map((item) => item.key)).toEqual([
      "packet-route-summary-detail",
      "staff-note-route-summary-detail",
      "delivery-route-summary-detail",
      "exchange-route-summary-detail",
      "production-route-summary-detail"
    ]);
    expect(handoffRouteSummaryDetails.find((item) => item.key === "staff-note-route-summary-detail")).toMatchObject({
      routeSummaryDetailArea: "Staff note route-summary-detail preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryDetails(handoffRouteSummaryDetails)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-note rows", () => {
    const handoffRouteSummaryNotes = getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes();

    expect(handoffRouteSummaryNotes.map((item) => item.key)).toEqual([
      "packet-route-summary-note",
      "staff-note-route-summary-note",
      "delivery-route-summary-note",
      "exchange-route-summary-note",
      "production-route-summary-note"
    ]);
    expect(handoffRouteSummaryNotes.find((item) => item.key === "staff-note-route-summary-note")).toMatchObject({
      routeSummaryNoteArea: "Staff note route-summary-note preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryNotes(handoffRouteSummaryNotes)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-status rows", () => {
    const handoffRouteSummaryStatuses = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses();

    expect(handoffRouteSummaryStatuses.map((item) => item.key)).toEqual([
      "packet-route-summary-status",
      "staff-note-route-summary-status",
      "delivery-route-summary-status",
      "exchange-route-summary-status",
      "production-route-summary-status"
    ]);
    expect(handoffRouteSummaryStatuses.find((item) => item.key === "staff-note-route-summary-status")).toMatchObject({
      routeSummaryStatusArea: "Staff note route-summary-status preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses(handoffRouteSummaryStatuses)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-verdict rows", () => {
    const handoffRouteSummaryVerdicts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts();

    expect(handoffRouteSummaryVerdicts.map((item) => item.key)).toEqual([
      "packet-route-summary-verdict",
      "staff-note-route-summary-verdict",
      "delivery-route-summary-verdict",
      "exchange-route-summary-verdict",
      "production-route-summary-verdict"
    ]);
    expect(handoffRouteSummaryVerdicts.find((item) => item.key === "staff-note-route-summary-verdict")).toMatchObject({
      routeSummaryVerdictArea: "Staff note route-summary-verdict preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts(handoffRouteSummaryVerdicts)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-decision rows", () => {
    const handoffRouteSummaryDecisions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions();

    expect(handoffRouteSummaryDecisions.map((item) => item.key)).toEqual([
      "packet-route-summary-decision",
      "staff-note-route-summary-decision",
      "delivery-route-summary-decision",
      "exchange-route-summary-decision",
      "production-route-summary-decision"
    ]);
    expect(handoffRouteSummaryDecisions.find((item) => item.key === "staff-note-route-summary-decision")).toMatchObject({
      routeSummaryDecisionArea: "Staff note route-summary-decision preview",
      statusLabel: "Open item",
      tone: "warn"
    });
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions(handoffRouteSummaryDecisions)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-staff-review rows", () => {
    const handoffRouteSummaryStaffReviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews();

    expect(handoffRouteSummaryStaffReviews.map((item) => item.key)).toEqual([
      "packet-route-summary-staff-review",
      "staff-note-route-summary-staff-review",
      "delivery-route-summary-staff-review",
      "exchange-route-summary-staff-review",
      "production-route-summary-staff-review"
    ]);
    expect(
      handoffRouteSummaryStaffReviews.find((item) => item.key === "staff-note-route-summary-staff-review")
    ).toMatchObject({
      routeSummaryStaffReviewArea: "Staff note route-summary-staff-review preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-staff-review preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryStaffReviews.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-staff-review context is visible for staff review; Settings does not approve routing or start handoff work.",
      "Synthetic staff note remains the open route-summary-staff-review preview item.",
      "Delivery route-summary-staff-review context stays parked in this demo.",
      "Exchange route-summary-staff-review context stays parked in this demo.",
      "Production route-summary-staff-review context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews(handoffRouteSummaryStaffReviews)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-follow-up rows", () => {
    const handoffRouteSummaryFollowUps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps();

    expect(handoffRouteSummaryFollowUps.map((item) => item.key)).toEqual([
      "packet-route-summary-follow-up",
      "staff-note-route-summary-follow-up",
      "delivery-route-summary-follow-up",
      "exchange-route-summary-follow-up",
      "production-route-summary-follow-up"
    ]);
    expect(
      handoffRouteSummaryFollowUps.find((item) => item.key === "staff-note-route-summary-follow-up")
    ).toMatchObject({
      routeSummaryFollowUpArea: "Staff note route-summary-follow-up preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-follow-up preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryFollowUps.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-follow-up context is visible for staff review; Settings does not schedule follow-up or start handoff work.",
      "Synthetic staff note remains the open route-summary-follow-up preview item.",
      "Delivery route-summary-follow-up context stays parked in this demo.",
      "Exchange route-summary-follow-up context stays parked in this demo.",
      "Production route-summary-follow-up context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps(handoffRouteSummaryFollowUps)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-watchlist rows", () => {
    const handoffRouteSummaryWatchlists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists();

    expect(handoffRouteSummaryWatchlists.map((item) => item.key)).toEqual([
      "packet-route-summary-watchlist",
      "staff-note-route-summary-watchlist",
      "delivery-route-summary-watchlist",
      "exchange-route-summary-watchlist",
      "production-route-summary-watchlist"
    ]);
    expect(
      handoffRouteSummaryWatchlists.find((item) => item.key === "staff-note-route-summary-watchlist")
    ).toMatchObject({
      routeSummaryWatchlistArea: "Staff note route-summary-watchlist preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-watchlist preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryWatchlists.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-watchlist context is visible for staff review; Settings does not create reminders or schedule follow-up work.",
      "Synthetic staff note remains the open route-summary-watchlist preview item.",
      "Delivery route-summary-watchlist context stays parked in this demo.",
      "Exchange route-summary-watchlist context stays parked in this demo.",
      "Production route-summary-watchlist context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists(handoffRouteSummaryWatchlists)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-attention rows", () => {
    const handoffRouteSummaryAttentions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions();

    expect(handoffRouteSummaryAttentions.map((item) => item.key)).toEqual([
      "packet-route-summary-attention",
      "staff-note-route-summary-attention",
      "delivery-route-summary-attention",
      "exchange-route-summary-attention",
      "production-route-summary-attention"
    ]);
    expect(
      handoffRouteSummaryAttentions.find((item) => item.key === "staff-note-route-summary-attention")
    ).toMatchObject({
      routeSummaryAttentionArea: "Staff note route-summary-attention preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-attention preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryAttentions.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-attention context is visible for staff review; Settings does not create alerts or assign work.",
      "Synthetic staff note remains the open route-summary-attention preview item.",
      "Delivery route-summary-attention context stays parked in this demo.",
      "Exchange route-summary-attention context stays parked in this demo.",
      "Production route-summary-attention context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions(handoffRouteSummaryAttentions)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-escalation rows", () => {
    const handoffRouteSummaryEscalations = getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations();

    expect(handoffRouteSummaryEscalations.map((item) => item.key)).toEqual([
      "packet-route-summary-escalation",
      "staff-note-route-summary-escalation",
      "delivery-route-summary-escalation",
      "exchange-route-summary-escalation",
      "production-route-summary-escalation"
    ]);
    expect(
      handoffRouteSummaryEscalations.find((item) => item.key === "staff-note-route-summary-escalation")
    ).toMatchObject({
      routeSummaryEscalationArea: "Staff note route-summary-escalation preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-escalation preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryEscalations.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-escalation context is visible for staff review; Settings does not notify, escalate, or assign work.",
      "Synthetic staff note remains the open route-summary-escalation preview item.",
      "Delivery route-summary-escalation context stays parked in this demo.",
      "Exchange route-summary-escalation context stays parked in this demo.",
      "Production route-summary-escalation context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations(handoffRouteSummaryEscalations)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-resolution rows", () => {
    const handoffRouteSummaryResolutions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions();

    expect(handoffRouteSummaryResolutions.map((item) => item.key)).toEqual([
      "packet-route-summary-resolution",
      "staff-note-route-summary-resolution",
      "delivery-route-summary-resolution",
      "exchange-route-summary-resolution",
      "production-route-summary-resolution"
    ]);
    expect(
      handoffRouteSummaryResolutions.find((item) => item.key === "staff-note-route-summary-resolution")
    ).toMatchObject({
      routeSummaryResolutionArea: "Staff note route-summary-resolution preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-resolution preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryResolutions.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-resolution context is visible for staff review; Settings does not resolve, close, or write status.",
      "Synthetic staff note remains the open route-summary-resolution preview item.",
      "Delivery route-summary-resolution context stays parked in this demo.",
      "Exchange route-summary-resolution context stays parked in this demo.",
      "Production route-summary-resolution context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions(handoffRouteSummaryResolutions)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-closure rows", () => {
    const handoffRouteSummaryClosures = getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures();

    expect(handoffRouteSummaryClosures.map((item) => item.key)).toEqual([
      "packet-route-summary-closure",
      "staff-note-route-summary-closure",
      "delivery-route-summary-closure",
      "exchange-route-summary-closure",
      "production-route-summary-closure"
    ]);
    expect(
      handoffRouteSummaryClosures.find((item) => item.key === "staff-note-route-summary-closure")
    ).toMatchObject({
      routeSummaryClosureArea: "Staff note route-summary-closure preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-closure preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryClosures.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-closure context is visible for staff review; Settings does not close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-closure preview item.",
      "Delivery route-summary-closure context stays parked in this demo.",
      "Exchange route-summary-closure context stays parked in this demo.",
      "Production route-summary-closure context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryClosures(handoffRouteSummaryClosures)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-recap rows", () => {
    const handoffRouteSummaryRecaps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps();

    expect(handoffRouteSummaryRecaps.map((item) => item.key)).toEqual([
      "packet-route-summary-recap",
      "staff-note-route-summary-recap",
      "delivery-route-summary-recap",
      "exchange-route-summary-recap",
      "production-route-summary-recap"
    ]);
    expect(handoffRouteSummaryRecaps.find((item) => item.key === "staff-note-route-summary-recap")).toMatchObject({
      routeSummaryRecapArea: "Staff note route-summary-recap preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-recap preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryRecaps.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-recap context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-recap preview item.",
      "Delivery route-summary-recap context stays parked in this demo.",
      "Exchange route-summary-recap context stays parked in this demo.",
      "Production route-summary-recap context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps(handoffRouteSummaryRecaps)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-readout rows", () => {
    const handoffRouteSummaryReadouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts();

    expect(handoffRouteSummaryReadouts.map((item) => item.key)).toEqual([
      "packet-route-summary-readout",
      "staff-note-route-summary-readout",
      "delivery-route-summary-readout",
      "exchange-route-summary-readout",
      "production-route-summary-readout"
    ]);
    expect(
      handoffRouteSummaryReadouts.find((item) => item.key === "staff-note-route-summary-readout")
    ).toMatchObject({
      routeSummaryReadoutArea: "Staff note route-summary-readout preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-readout preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryReadouts.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-readout context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-readout preview item.",
      "Delivery route-summary-readout context stays parked in this demo.",
      "Exchange route-summary-readout context stays parked in this demo.",
      "Production route-summary-readout context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts(handoffRouteSummaryReadouts)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-brief rows", () => {
    const handoffRouteSummaryBriefs = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs();

    expect(handoffRouteSummaryBriefs.map((item) => item.key)).toEqual([
      "packet-route-summary-brief",
      "staff-note-route-summary-brief",
      "delivery-route-summary-brief",
      "exchange-route-summary-brief",
      "production-route-summary-brief"
    ]);
    expect(handoffRouteSummaryBriefs.find((item) => item.key === "staff-note-route-summary-brief")).toMatchObject({
      routeSummaryBriefArea: "Staff note route-summary-brief preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-brief preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryBriefs.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-brief context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-brief preview item.",
      "Delivery route-summary-brief context stays parked in this demo.",
      "Exchange route-summary-brief context stays parked in this demo.",
      "Production route-summary-brief context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs(handoffRouteSummaryBriefs)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-digest rows", () => {
    const handoffRouteSummaryDigests = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests();

    expect(handoffRouteSummaryDigests.map((item) => item.key)).toEqual([
      "packet-route-summary-digest",
      "staff-note-route-summary-digest",
      "delivery-route-summary-digest",
      "exchange-route-summary-digest",
      "production-route-summary-digest"
    ]);
    expect(handoffRouteSummaryDigests.find((item) => item.key === "staff-note-route-summary-digest")).toMatchObject({
      routeSummaryDigestArea: "Staff note route-summary-digest preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-digest preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryDigests.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-digest context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-digest preview item.",
      "Delivery route-summary-digest context stays parked in this demo.",
      "Exchange route-summary-digest context stays parked in this demo.",
      "Production route-summary-digest context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryDigests(handoffRouteSummaryDigests)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-snapshot rows", () => {
    const handoffRouteSummarySnapshots = getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots();

    expect(handoffRouteSummarySnapshots.map((item) => item.key)).toEqual([
      "packet-route-summary-snapshot",
      "staff-note-route-summary-snapshot",
      "delivery-route-summary-snapshot",
      "exchange-route-summary-snapshot",
      "production-route-summary-snapshot"
    ]);
    expect(
      handoffRouteSummarySnapshots.find((item) => item.key === "staff-note-route-summary-snapshot")
    ).toMatchObject({
      routeSummarySnapshotArea: "Staff note route-summary-snapshot preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-snapshot preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummarySnapshots.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-snapshot context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-snapshot preview item.",
      "Delivery route-summary-snapshot context stays parked in this demo.",
      "Exchange route-summary-snapshot context stays parked in this demo.",
      "Production route-summary-snapshot context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots(handoffRouteSummarySnapshots)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-overview rows", () => {
    const handoffRouteSummaryOverviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews();

    expect(handoffRouteSummaryOverviews.map((item) => item.key)).toEqual([
      "packet-route-summary-overview",
      "staff-note-route-summary-overview",
      "delivery-route-summary-overview",
      "exchange-route-summary-overview",
      "production-route-summary-overview"
    ]);
    expect(
      handoffRouteSummaryOverviews.find((item) => item.key === "staff-note-route-summary-overview")
    ).toMatchObject({
      routeSummaryOverviewArea: "Staff note route-summary-overview preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-overview preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryOverviews.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-overview context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-overview preview item.",
      "Delivery route-summary-overview context stays parked in this demo.",
      "Exchange route-summary-overview context stays parked in this demo.",
      "Production route-summary-overview context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews(handoffRouteSummaryOverviews)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-state rows", () => {
    const handoffRouteSummaryStates = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates();

    expect(handoffRouteSummaryStates.map((item) => item.key)).toEqual([
      "packet-route-summary-state",
      "staff-note-route-summary-state",
      "delivery-route-summary-state",
      "exchange-route-summary-state",
      "production-route-summary-state"
    ]);
    expect(
      handoffRouteSummaryStates.find((item) => item.key === "staff-note-route-summary-state")
    ).toMatchObject({
      routeSummaryStateArea: "Staff note route-summary-state preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-state preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryStates.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-state context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-state preview item.",
      "Delivery route-summary-state context stays parked in this demo.",
      "Exchange route-summary-state context stays parked in this demo.",
      "Production route-summary-state context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryStates(handoffRouteSummaryStates)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-queue rows", () => {
    const handoffRouteSummaryQueues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues();

    expect(handoffRouteSummaryQueues.map((item) => item.key)).toEqual([
      "packet-route-summary-queue",
      "staff-note-route-summary-queue",
      "delivery-route-summary-queue",
      "exchange-route-summary-queue",
      "production-route-summary-queue"
    ]);
    expect(
      handoffRouteSummaryQueues.find((item) => item.key === "staff-note-route-summary-queue")
    ).toMatchObject({
      routeSummaryQueueArea: "Staff note route-summary-queue preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-queue preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryQueues.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-queue context is visible for staff review; Settings does not send, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-queue preview item.",
      "Delivery route-summary-queue context stays parked in this demo.",
      "Exchange route-summary-queue context stays parked in this demo.",
      "Production route-summary-queue context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryQueues(handoffRouteSummaryQueues)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-board rows", () => {
    const handoffRouteSummaryBoards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards();

    expect(handoffRouteSummaryBoards.map((item) => item.key)).toEqual([
      "packet-route-summary-board",
      "staff-note-route-summary-board",
      "delivery-route-summary-board",
      "exchange-route-summary-board",
      "production-route-summary-board"
    ]);
    expect(
      handoffRouteSummaryBoards.find((item) => item.key === "staff-note-route-summary-board")
    ).toMatchObject({
      routeSummaryBoardArea: "Staff note route-summary-board preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-board preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryBoards.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-board context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-board preview item.",
      "Delivery route-summary-board context stays parked in this demo.",
      "Exchange route-summary-board context stays parked in this demo.",
      "Production route-summary-board context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryBoards(handoffRouteSummaryBoards)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-grid rows", () => {
    const handoffRouteSummaryGrids = getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids();

    expect(handoffRouteSummaryGrids.map((item) => item.key)).toEqual([
      "packet-route-summary-grid",
      "staff-note-route-summary-grid",
      "delivery-route-summary-grid",
      "exchange-route-summary-grid",
      "production-route-summary-grid"
    ]);
    expect(handoffRouteSummaryGrids.find((item) => item.key === "staff-note-route-summary-grid")).toMatchObject({
      routeSummaryGridArea: "Staff note route-summary-grid preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-grid preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryGrids.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-grid context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-grid preview item.",
      "Delivery route-summary-grid context stays parked in this demo.",
      "Exchange route-summary-grid context stays parked in this demo.",
      "Production route-summary-grid context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryGrids(handoffRouteSummaryGrids)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-panel rows", () => {
    const handoffRouteSummaryPanels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels();

    expect(handoffRouteSummaryPanels.map((item) => item.key)).toEqual([
      "packet-route-summary-panel",
      "staff-note-route-summary-panel",
      "delivery-route-summary-panel",
      "exchange-route-summary-panel",
      "production-route-summary-panel"
    ]);
    expect(handoffRouteSummaryPanels.find((item) => item.key === "staff-note-route-summary-panel")).toMatchObject({
      routeSummaryPanelArea: "Staff note route-summary-panel preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-panel preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryPanels.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-panel context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-panel preview item.",
      "Delivery route-summary-panel context stays parked in this demo.",
      "Exchange route-summary-panel context stays parked in this demo.",
      "Production route-summary-panel context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryPanels(handoffRouteSummaryPanels)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-layout rows", () => {
    const handoffRouteSummaryLayouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts();

    expect(handoffRouteSummaryLayouts.map((item) => item.key)).toEqual([
      "packet-route-summary-layout",
      "staff-note-route-summary-layout",
      "delivery-route-summary-layout",
      "exchange-route-summary-layout",
      "production-route-summary-layout"
    ]);
    expect(handoffRouteSummaryLayouts.find((item) => item.key === "staff-note-route-summary-layout")).toMatchObject({
      routeSummaryLayoutArea: "Staff note route-summary-layout preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-layout preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryLayouts.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-layout context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-layout preview item.",
      "Delivery route-summary-layout context stays parked in this demo.",
      "Exchange route-summary-layout context stays parked in this demo.",
      "Production route-summary-layout context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts(handoffRouteSummaryLayouts)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-stack rows", () => {
    const handoffRouteSummaryStacks = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks();

    expect(handoffRouteSummaryStacks.map((item) => item.key)).toEqual([
      "packet-route-summary-stack",
      "staff-note-route-summary-stack",
      "delivery-route-summary-stack",
      "exchange-route-summary-stack",
      "production-route-summary-stack"
    ]);
    expect(handoffRouteSummaryStacks.find((item) => item.key === "staff-note-route-summary-stack")).toMatchObject({
      routeSummaryStackArea: "Staff note route-summary-stack preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-stack preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryStacks.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-stack context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-stack preview item.",
      "Delivery route-summary-stack context stays parked in this demo.",
      "Exchange route-summary-stack context stays parked in this demo.",
      "Production route-summary-stack context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryStacks(handoffRouteSummaryStacks)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-list rows", () => {
    const handoffRouteSummaryLists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists();

    expect(handoffRouteSummaryLists.map((item) => item.key)).toEqual([
      "packet-route-summary-list",
      "staff-note-route-summary-list",
      "delivery-route-summary-list",
      "exchange-route-summary-list",
      "production-route-summary-list"
    ]);
    expect(handoffRouteSummaryLists.find((item) => item.key === "staff-note-route-summary-list")).toMatchObject({
      routeSummaryListArea: "Staff note route-summary-list preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-list preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryLists.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-list context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-list preview item.",
      "Delivery route-summary-list context stays parked in this demo.",
      "Exchange route-summary-list context stays parked in this demo.",
      "Production route-summary-list context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryLists(handoffRouteSummaryLists)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-table rows", () => {
    const handoffRouteSummaryTables = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables();

    expect(handoffRouteSummaryTables.map((item) => item.key)).toEqual([
      "packet-route-summary-table",
      "staff-note-route-summary-table",
      "delivery-route-summary-table",
      "exchange-route-summary-table",
      "production-route-summary-table"
    ]);
    expect(handoffRouteSummaryTables.find((item) => item.key === "staff-note-route-summary-table")).toMatchObject({
      routeSummaryTableArea: "Staff note route-summary-table preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-table preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryTables.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-table context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-table preview item.",
      "Delivery route-summary-table context stays parked in this demo.",
      "Exchange route-summary-table context stays parked in this demo.",
      "Production route-summary-table context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryTables(handoffRouteSummaryTables)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-row rows", () => {
    const handoffRouteSummaryRows = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows();

    expect(handoffRouteSummaryRows.map((item) => item.key)).toEqual([
      "packet-route-summary-row",
      "staff-note-route-summary-row",
      "delivery-route-summary-row",
      "exchange-route-summary-row",
      "production-route-summary-row"
    ]);
    expect(handoffRouteSummaryRows.find((item) => item.key === "staff-note-route-summary-row")).toMatchObject({
      routeSummaryRowArea: "Staff note route-summary-row preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-row preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryRows.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-row context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-row preview item.",
      "Delivery route-summary-row context stays parked in this demo.",
      "Exchange route-summary-row context stays parked in this demo.",
      "Production route-summary-row context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryRows(handoffRouteSummaryRows)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-column rows", () => {
    const handoffRouteSummaryColumns = getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns();

    expect(handoffRouteSummaryColumns.map((item) => item.key)).toEqual([
      "packet-route-summary-column",
      "staff-note-route-summary-column",
      "delivery-route-summary-column",
      "exchange-route-summary-column",
      "production-route-summary-column"
    ]);
    expect(handoffRouteSummaryColumns.find((item) => item.key === "staff-note-route-summary-column")).toMatchObject({
      routeSummaryColumnArea: "Staff note route-summary-column preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-column preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryColumns.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-column context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-column preview item.",
      "Delivery route-summary-column context stays parked in this demo.",
      "Exchange route-summary-column context stays parked in this demo.",
      "Production route-summary-column context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryColumns(handoffRouteSummaryColumns)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-cell rows", () => {
    const handoffRouteSummaryCells = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells();

    expect(handoffRouteSummaryCells.map((item) => item.key)).toEqual([
      "packet-route-summary-cell",
      "staff-note-route-summary-cell",
      "delivery-route-summary-cell",
      "exchange-route-summary-cell",
      "production-route-summary-cell"
    ]);
    expect(handoffRouteSummaryCells.find((item) => item.key === "staff-note-route-summary-cell")).toMatchObject({
      routeSummaryCellArea: "Staff note route-summary-cell preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-cell preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryCells.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-cell context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-cell preview item.",
      "Delivery route-summary-cell context stays parked in this demo.",
      "Exchange route-summary-cell context stays parked in this demo.",
      "Production route-summary-cell context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryCells(handoffRouteSummaryCells)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-field rows", () => {
    const handoffRouteSummaryFields = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields();

    expect(handoffRouteSummaryFields.map((item) => item.key)).toEqual([
      "packet-route-summary-field",
      "staff-note-route-summary-field",
      "delivery-route-summary-field",
      "exchange-route-summary-field",
      "production-route-summary-field"
    ]);
    expect(handoffRouteSummaryFields.find((item) => item.key === "staff-note-route-summary-field")).toMatchObject({
      routeSummaryFieldArea: "Staff note route-summary-field preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-field preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryFields.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-field context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-field preview item.",
      "Delivery route-summary-field context stays parked in this demo.",
      "Exchange route-summary-field context stays parked in this demo.",
      "Production route-summary-field context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryFields(handoffRouteSummaryFields)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-value rows", () => {
    const handoffRouteSummaryValues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues();

    expect(handoffRouteSummaryValues.map((item) => item.key)).toEqual([
      "packet-route-summary-value",
      "staff-note-route-summary-value",
      "delivery-route-summary-value",
      "exchange-route-summary-value",
      "production-route-summary-value"
    ]);
    expect(handoffRouteSummaryValues.find((item) => item.key === "staff-note-route-summary-value")).toMatchObject({
      routeSummaryValueArea: "Staff note route-summary-value preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-value preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryValues.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-value context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-value preview item.",
      "Delivery route-summary-value context stays parked in this demo.",
      "Exchange route-summary-value context stays parked in this demo.",
      "Production route-summary-value context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryValues(handoffRouteSummaryValues)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-metric rows", () => {
    const handoffRouteSummaryMetrics = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics();

    expect(handoffRouteSummaryMetrics.map((item) => item.key)).toEqual([
      "packet-route-summary-metric",
      "staff-note-route-summary-metric",
      "delivery-route-summary-metric",
      "exchange-route-summary-metric",
      "production-route-summary-metric"
    ]);
    expect(handoffRouteSummaryMetrics.find((item) => item.key === "staff-note-route-summary-metric")).toMatchObject({
      routeSummaryMetricArea: "Staff note route-summary-metric preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-metric preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryMetrics.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-metric context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-metric preview item.",
      "Delivery route-summary-metric context stays parked in this demo.",
      "Exchange route-summary-metric context stays parked in this demo.",
      "Production route-summary-metric context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics(handoffRouteSummaryMetrics)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-indicator rows", () => {
    const handoffRouteSummaryIndicators = getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators();

    expect(handoffRouteSummaryIndicators.map((item) => item.key)).toEqual([
      "packet-route-summary-indicator",
      "staff-note-route-summary-indicator",
      "delivery-route-summary-indicator",
      "exchange-route-summary-indicator",
      "production-route-summary-indicator"
    ]);
    expect(
      handoffRouteSummaryIndicators.find((item) => item.key === "staff-note-route-summary-indicator")
    ).toMatchObject({
      routeSummaryIndicatorArea: "Staff note route-summary-indicator preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-indicator preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryIndicators.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-indicator context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-indicator preview item.",
      "Delivery route-summary-indicator context stays parked in this demo.",
      "Exchange route-summary-indicator context stays parked in this demo.",
      "Production route-summary-indicator context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators(handoffRouteSummaryIndicators)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-signal rows", () => {
    const handoffRouteSummarySignals = getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals();

    expect(handoffRouteSummarySignals.map((item) => item.key)).toEqual([
      "packet-route-summary-signal",
      "staff-note-route-summary-signal",
      "delivery-route-summary-signal",
      "exchange-route-summary-signal",
      "production-route-summary-signal"
    ]);
    expect(handoffRouteSummarySignals.find((item) => item.key === "staff-note-route-summary-signal")).toMatchObject({
      routeSummarySignalArea: "Staff note route-summary-signal preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-signal preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummarySignals.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-signal context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-signal preview item.",
      "Delivery route-summary-signal context stays parked in this demo.",
      "Exchange route-summary-signal context stays parked in this demo.",
      "Production route-summary-signal context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummarySignals(handoffRouteSummarySignals)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-marker rows", () => {
    const handoffRouteSummaryMarkers = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers();

    expect(handoffRouteSummaryMarkers.map((item) => item.key)).toEqual([
      "packet-route-summary-marker",
      "staff-note-route-summary-marker",
      "delivery-route-summary-marker",
      "exchange-route-summary-marker",
      "production-route-summary-marker"
    ]);
    expect(handoffRouteSummaryMarkers.find((item) => item.key === "staff-note-route-summary-marker")).toMatchObject({
      routeSummaryMarkerArea: "Staff note route-summary-marker preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-marker preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryMarkers.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-marker context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-marker preview item.",
      "Delivery route-summary-marker context stays parked in this demo.",
      "Exchange route-summary-marker context stays parked in this demo.",
      "Production route-summary-marker context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers(handoffRouteSummaryMarkers)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-badge rows", () => {
    const handoffRouteSummaryBadges = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges();

    expect(handoffRouteSummaryBadges.map((item) => item.key)).toEqual([
      "packet-route-summary-badge",
      "staff-note-route-summary-badge",
      "delivery-route-summary-badge",
      "exchange-route-summary-badge",
      "production-route-summary-badge"
    ]);
    expect(handoffRouteSummaryBadges.find((item) => item.key === "staff-note-route-summary-badge")).toMatchObject({
      routeSummaryBadgeArea: "Staff note route-summary-badge preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-badge preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryBadges.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-badge context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-badge preview item.",
      "Delivery route-summary-badge context stays parked in this demo.",
      "Exchange route-summary-badge context stays parked in this demo.",
      "Production route-summary-badge context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryBadges(handoffRouteSummaryBadges)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-chip rows", () => {
    const handoffRouteSummaryChips = getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips();

    expect(handoffRouteSummaryChips.map((item) => item.key)).toEqual([
      "packet-route-summary-chip",
      "staff-note-route-summary-chip",
      "delivery-route-summary-chip",
      "exchange-route-summary-chip",
      "production-route-summary-chip"
    ]);
    expect(handoffRouteSummaryChips.find((item) => item.key === "staff-note-route-summary-chip")).toMatchObject({
      routeSummaryChipArea: "Staff note route-summary-chip preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-chip preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryChips.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-chip context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-chip preview item.",
      "Delivery route-summary-chip context stays parked in this demo.",
      "Exchange route-summary-chip context stays parked in this demo.",
      "Production route-summary-chip context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryChips(handoffRouteSummaryChips)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-token rows", () => {
    const handoffRouteSummaryTokens = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens();

    expect(handoffRouteSummaryTokens.map((item) => item.key)).toEqual([
      "packet-route-summary-token",
      "staff-note-route-summary-token",
      "delivery-route-summary-token",
      "exchange-route-summary-token",
      "production-route-summary-token"
    ]);
    expect(handoffRouteSummaryTokens.find((item) => item.key === "staff-note-route-summary-token")).toMatchObject({
      routeSummaryTokenArea: "Staff note route-summary-token preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-token preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryTokens.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-token context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-token preview item.",
      "Delivery route-summary-token context stays parked in this demo.",
      "Exchange route-summary-token context stays parked in this demo.",
      "Production route-summary-token context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryTokens(handoffRouteSummaryTokens)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-tag rows", () => {
    const handoffRouteSummaryTags = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags();

    expect(handoffRouteSummaryTags.map((item) => item.key)).toEqual([
      "packet-route-summary-tag",
      "staff-note-route-summary-tag",
      "delivery-route-summary-tag",
      "exchange-route-summary-tag",
      "production-route-summary-tag"
    ]);
    expect(handoffRouteSummaryTags.find((item) => item.key === "staff-note-route-summary-tag")).toMatchObject({
      routeSummaryTagArea: "Staff note route-summary-tag preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-tag preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryTags.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-tag context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-tag preview item.",
      "Delivery route-summary-tag context stays parked in this demo.",
      "Exchange route-summary-tag context stays parked in this demo.",
      "Production route-summary-tag context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryTags(handoffRouteSummaryTags)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-label rows", () => {
    const handoffRouteSummaryLabels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels();

    expect(handoffRouteSummaryLabels.map((item) => item.key)).toEqual([
      "packet-route-summary-label",
      "staff-note-route-summary-label",
      "delivery-route-summary-label",
      "exchange-route-summary-label",
      "production-route-summary-label"
    ]);
    expect(handoffRouteSummaryLabels.find((item) => item.key === "staff-note-route-summary-label")).toMatchObject({
      routeSummaryLabelArea: "Staff note route-summary-label preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-label preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryLabels.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-label context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-label preview item.",
      "Delivery route-summary-label context stays parked in this demo.",
      "Exchange route-summary-label context stays parked in this demo.",
      "Production route-summary-label context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryLabels(handoffRouteSummaryLabels)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns synthetic packet handoff route-summary-pill rows", () => {
    const handoffRouteSummaryPills = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills();

    expect(handoffRouteSummaryPills.map((item) => item.key)).toEqual([
      "packet-route-summary-pill",
      "staff-note-route-summary-pill",
      "delivery-route-summary-pill",
      "exchange-route-summary-pill",
      "production-route-summary-pill"
    ]);
    expect(handoffRouteSummaryPills.find((item) => item.key === "staff-note-route-summary-pill")).toMatchObject({
      routeSummaryPillArea: "Staff note route-summary-pill preview",
      statusLabel: "Open item",
      detail: "Synthetic staff note remains the open route-summary-pill preview item.",
      tone: "warn"
    });
    expect(handoffRouteSummaryPills.map((item) => item.detail)).toEqual([
      "Synthetic packet route-summary-pill context is visible for staff review; Settings does not send, assign, close, archive, or write status.",
      "Synthetic staff note remains the open route-summary-pill preview item.",
      "Delivery route-summary-pill context stays parked in this demo.",
      "Exchange route-summary-pill context stays parked in this demo.",
      "Production route-summary-pill context remains outside this synthetic Settings preview."
    ]);
    expect(summarizeCaseProofDemoPacketHandoffRouteSummaryPills(handoffRouteSummaryPills)).toEqual({
      total: 5,
      visible: 1,
      open: 1,
      parked: 2,
      outsideDemo: 1
    });
  });

  it("returns defensive copies so callers cannot mutate the shared workflow", () => {
    const first = getSyntheticCaseProofDemoWorkflowPreview();
    first.steps[0] = { ...first.steps[0], label: "Mutated" };
    first.steps.push({
      key: "mutated",
      label: "Mutated",
      statusLabel: "Mutated",
      detail: "Mutated",
      tone: "danger"
    });

    const second = getSyntheticCaseProofDemoWorkflowPreview();
    expect(second.steps.map((step) => step.key)).not.toContain("mutated");
    expect(second.steps[0]?.label).toBe("Clinic capture");
    expect(second.steps).toHaveLength(4);

    const checklist = getSyntheticCaseProofDemoWorkflowChecklist();
    checklist[0] = { ...checklist[0], requirement: "Mutated" };

    expect(getSyntheticCaseProofDemoWorkflowChecklist()[0]?.requirement).toBe("Packet foundation");

    const details = getSyntheticCaseProofDemoPacketDetails();
    details[0] = { ...details[0], value: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketDetails()[0]?.value).toBe("Draft review");

    const requirements = getSyntheticCaseProofDemoPacketRequirements();
    requirements[0] = { ...requirements[0], requirement: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketRequirements()[0]?.requirement).toBe("Material choice");

    const nextSteps = getSyntheticCaseProofDemoPacketNextSteps();
    nextSteps[0] = { ...nextSteps[0], item: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketNextSteps()[0]?.item).toBe("Basics captured");

    const timeline = getSyntheticCaseProofDemoPacketTimeline();
    timeline[0] = { ...timeline[0], milestone: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketTimeline()[0]?.milestone).toBe("Capture");

    const overview = getSyntheticCaseProofDemoPacketOverview();
    overview[0] = { ...overview[0], area: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketOverview()[0]?.area).toBe("Packet mode");

    const rollup = getSyntheticCaseProofDemoPacketReadinessRollup();
    rollup[0] = { ...rollup[0], checkpoint: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketReadinessRollup()[0]?.checkpoint).toBe("Packet basics");

    const releaseReadiness = getSyntheticCaseProofDemoPacketReleaseReadiness();
    releaseReadiness[0] = { ...releaseReadiness[0], gate: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketReleaseReadiness()[0]?.gate).toBe("Packet review");

    const handoffBoundary = getSyntheticCaseProofDemoPacketHandoffBoundary();
    handoffBoundary[0] = { ...handoffBoundary[0], boundary: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffBoundary()[0]?.boundary).toBe("Packet snapshot");

    const handoffGuardrails = getSyntheticCaseProofDemoPacketHandoffGuardrails();
    handoffGuardrails[0] = { ...handoffGuardrails[0], guardrail: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffGuardrails()[0]?.guardrail).toBe("Synthetic/demo-safe only");

    const handoffBlockers = getSyntheticCaseProofDemoPacketHandoffBlockers();
    handoffBlockers[0] = { ...handoffBlockers[0], blocker: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffBlockers()[0]?.blocker).toBe("Packet visible");

    const handoffDependencies = getSyntheticCaseProofDemoPacketHandoffDependencies();
    handoffDependencies[0] = { ...handoffDependencies[0], dependency: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffDependencies()[0]?.dependency).toBe("Packet preview");

    const handoffReviewStates = getSyntheticCaseProofDemoPacketHandoffReviewStates();
    handoffReviewStates[0] = { ...handoffReviewStates[0], reviewArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffReviewStates()[0]?.reviewArea).toBe("Packet review");

    const handoffExceptions = getSyntheticCaseProofDemoPacketHandoffExceptions();
    handoffExceptions[0] = { ...handoffExceptions[0], exceptionArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffExceptions()[0]?.exceptionArea).toBe("Packet exception check");

    const handoffCompletions = getSyntheticCaseProofDemoPacketHandoffCompletions();
    handoffCompletions[0] = { ...handoffCompletions[0], completionArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffCompletions()[0]?.completionArea).toBe("Packet completion check");

    const handoffOutcomes = getSyntheticCaseProofDemoPacketHandoffOutcomes();
    handoffOutcomes[0] = { ...handoffOutcomes[0], outcomeArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffOutcomes()[0]?.outcomeArea).toBe("Packet outcome check");

    const handoffReadiness = getSyntheticCaseProofDemoPacketHandoffReadinessToRoute();
    handoffReadiness[0] = { ...handoffReadiness[0], readinessArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffReadinessToRoute()[0]?.readinessArea).toBe(
      "Packet route readiness"
    );

    const handoffRouteBlockers = getSyntheticCaseProofDemoPacketHandoffRouteBlockers();
    handoffRouteBlockers[0] = { ...handoffRouteBlockers[0], blockerArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteBlockers()[0]?.blockerArea).toBe(
      "Packet route blocker check"
    );

    const handoffRouteChoices = getSyntheticCaseProofDemoPacketHandoffRouteChoices();
    handoffRouteChoices[0] = { ...handoffRouteChoices[0], choiceArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteChoices()[0]?.choiceArea).toBe("Packet route choice");

    const handoffRouteReviews = getSyntheticCaseProofDemoPacketHandoffRouteReviews();
    handoffRouteReviews[0] = { ...handoffRouteReviews[0], routeReviewArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteReviews()[0]?.routeReviewArea).toBe("Packet route review");

    const handoffRouteConfirmations = getSyntheticCaseProofDemoPacketHandoffRouteConfirmations();
    handoffRouteConfirmations[0] = { ...handoffRouteConfirmations[0], routeConfirmationArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteConfirmations()[0]?.routeConfirmationArea).toBe(
      "Packet route confirmation"
    );

    const handoffRouteReadinessReviews = getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews();
    handoffRouteReadinessReviews[0] = {
      ...handoffRouteReadinessReviews[0],
      routeReadinessReviewArea: "Mutated"
    };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews()[0]?.routeReadinessReviewArea).toBe(
      "Packet route-readiness review preview"
    );

    const handoffRoutePreflights = getSyntheticCaseProofDemoPacketHandoffRoutePreflights();
    handoffRoutePreflights[0] = { ...handoffRoutePreflights[0], routePreflightArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRoutePreflights()[0]?.routePreflightArea).toBe(
      "Packet route-preflight preview"
    );

    const handoffRouteFinalChecks = getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks();
    handoffRouteFinalChecks[0] = { ...handoffRouteFinalChecks[0], routeFinalCheckArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks()[0]?.routeFinalCheckArea).toBe(
      "Packet route-final-check preview"
    );

    const handoffRouteSummaryCards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards();
    handoffRouteSummaryCards[0] = { ...handoffRouteSummaryCards[0], routeSummaryCardArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards()[0]?.routeSummaryCardArea).toBe(
      "Packet route-summary-card preview"
    );

    const handoffRouteSummaryDetails = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails();
    handoffRouteSummaryDetails[0] = { ...handoffRouteSummaryDetails[0], routeSummaryDetailArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails()[0]?.routeSummaryDetailArea).toBe(
      "Packet route-summary-detail preview"
    );

    const handoffRouteSummaryNotes = getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes();
    handoffRouteSummaryNotes[0] = { ...handoffRouteSummaryNotes[0], routeSummaryNoteArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes()[0]?.routeSummaryNoteArea).toBe(
      "Packet route-summary-note preview"
    );

    const handoffRouteSummaryStatuses = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses();
    handoffRouteSummaryStatuses[0] = { ...handoffRouteSummaryStatuses[0], routeSummaryStatusArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses()[0]?.routeSummaryStatusArea).toBe(
      "Packet route-summary-status preview"
    );

    const handoffRouteSummaryVerdicts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts();
    handoffRouteSummaryVerdicts[0] = { ...handoffRouteSummaryVerdicts[0], routeSummaryVerdictArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts()[0]?.routeSummaryVerdictArea).toBe(
      "Packet route-summary-verdict preview"
    );

    const handoffRouteSummaryDecisions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions();
    handoffRouteSummaryDecisions[0] = { ...handoffRouteSummaryDecisions[0], routeSummaryDecisionArea: "Mutated" };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions()[0]?.routeSummaryDecisionArea).toBe(
      "Packet route-summary-decision preview"
    );

    const handoffRouteSummaryStaffReviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews();
    handoffRouteSummaryStaffReviews[0] = {
      ...handoffRouteSummaryStaffReviews[0],
      routeSummaryStaffReviewArea: "Mutated"
    };

    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews()[0]?.routeSummaryStaffReviewArea).toBe(
      "Packet route-summary-staff-review preview"
    );
    const handoffRouteSummaryFollowUps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps();
    handoffRouteSummaryFollowUps[0] = {
      ...handoffRouteSummaryFollowUps[0],
      routeSummaryFollowUpArea: "Mutated route-summary-follow-up"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps()[0]?.routeSummaryFollowUpArea).toBe(
      "Packet route-summary-follow-up preview"
    );
    const handoffRouteSummaryWatchlists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists();
    handoffRouteSummaryWatchlists[0] = {
      ...handoffRouteSummaryWatchlists[0],
      routeSummaryWatchlistArea: "Mutated route-summary-watchlist"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists()[0]?.routeSummaryWatchlistArea).toBe(
      "Packet route-summary-watchlist preview"
    );
    const handoffRouteSummaryAttentions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions();
    handoffRouteSummaryAttentions[0] = {
      ...handoffRouteSummaryAttentions[0],
      routeSummaryAttentionArea: "Mutated route-summary-attention"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions()[0]?.routeSummaryAttentionArea).toBe(
      "Packet route-summary-attention preview"
    );
    const handoffRouteSummaryEscalations = getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations();
    handoffRouteSummaryEscalations[0] = {
      ...handoffRouteSummaryEscalations[0],
      routeSummaryEscalationArea: "Mutated route-summary-escalation"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations()[0]?.routeSummaryEscalationArea).toBe(
      "Packet route-summary-escalation preview"
    );
    const handoffRouteSummaryResolutions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions();
    handoffRouteSummaryResolutions[0] = {
      ...handoffRouteSummaryResolutions[0],
      routeSummaryResolutionArea: "Mutated route-summary-resolution"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions()[0]?.routeSummaryResolutionArea).toBe(
      "Packet route-summary-resolution preview"
    );
    const handoffRouteSummaryClosures = getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures();
    handoffRouteSummaryClosures[0] = {
      ...handoffRouteSummaryClosures[0],
      routeSummaryClosureArea: "Mutated route-summary-closure"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures()[0]?.routeSummaryClosureArea).toBe(
      "Packet route-summary-closure preview"
    );
    const handoffRouteSummaryRecaps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps();
    handoffRouteSummaryRecaps[0] = {
      ...handoffRouteSummaryRecaps[0],
      routeSummaryRecapArea: "Mutated route-summary-recap"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps()[0]?.routeSummaryRecapArea).toBe(
      "Packet route-summary-recap preview"
    );
    const handoffRouteSummaryReadouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts();
    handoffRouteSummaryReadouts[0] = {
      ...handoffRouteSummaryReadouts[0],
      routeSummaryReadoutArea: "Mutated route-summary-readout"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts()[0]?.routeSummaryReadoutArea).toBe(
      "Packet route-summary-readout preview"
    );
    const handoffRouteSummaryBriefs = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs();
    handoffRouteSummaryBriefs[0] = {
      ...handoffRouteSummaryBriefs[0],
      routeSummaryBriefArea: "Mutated route-summary-brief"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs()[0]?.routeSummaryBriefArea).toBe(
      "Packet route-summary-brief preview"
    );
    const handoffRouteSummaryDigests = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests();
    handoffRouteSummaryDigests[0] = {
      ...handoffRouteSummaryDigests[0],
      routeSummaryDigestArea: "Mutated route-summary-digest"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests()[0]?.routeSummaryDigestArea).toBe(
      "Packet route-summary-digest preview"
    );
    const handoffRouteSummarySnapshots = getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots();
    handoffRouteSummarySnapshots[0] = {
      ...handoffRouteSummarySnapshots[0],
      routeSummarySnapshotArea: "Mutated route-summary-snapshot"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots()[0]?.routeSummarySnapshotArea).toBe(
      "Packet route-summary-snapshot preview"
    );
    const handoffRouteSummaryOverviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews();
    handoffRouteSummaryOverviews[0] = {
      ...handoffRouteSummaryOverviews[0],
      routeSummaryOverviewArea: "Mutated route-summary-overview"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews()[0]?.routeSummaryOverviewArea).toBe(
      "Packet route-summary-overview preview"
    );
    const handoffRouteSummaryStates = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates();
    handoffRouteSummaryStates[0] = {
      ...handoffRouteSummaryStates[0],
      routeSummaryStateArea: "Mutated route-summary-state"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates()[0]?.routeSummaryStateArea).toBe(
      "Packet route-summary-state preview"
    );
    const handoffRouteSummaryQueues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues();
    handoffRouteSummaryQueues[0] = {
      ...handoffRouteSummaryQueues[0],
      routeSummaryQueueArea: "Mutated route-summary-queue"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues()[0]?.routeSummaryQueueArea).toBe(
      "Packet route-summary-queue preview"
    );
    const handoffRouteSummaryBoards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards();
    handoffRouteSummaryBoards[0] = {
      ...handoffRouteSummaryBoards[0],
      routeSummaryBoardArea: "Mutated route-summary-board"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards()[0]?.routeSummaryBoardArea).toBe(
      "Packet route-summary-board preview"
    );
    const handoffRouteSummaryGrids = getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids();
    handoffRouteSummaryGrids[0] = {
      ...handoffRouteSummaryGrids[0],
      routeSummaryGridArea: "Mutated route-summary-grid"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids()[0]?.routeSummaryGridArea).toBe(
      "Packet route-summary-grid preview"
    );
    const handoffRouteSummaryPanels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels();
    handoffRouteSummaryPanels[0] = {
      ...handoffRouteSummaryPanels[0],
      routeSummaryPanelArea: "Mutated route-summary-panel"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels()[0]?.routeSummaryPanelArea).toBe(
      "Packet route-summary-panel preview"
    );
    const handoffRouteSummaryLayouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts();
    handoffRouteSummaryLayouts[0] = {
      ...handoffRouteSummaryLayouts[0],
      routeSummaryLayoutArea: "Mutated route-summary-layout"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts()[0]?.routeSummaryLayoutArea).toBe(
      "Packet route-summary-layout preview"
    );
    const handoffRouteSummaryStacks = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks();
    handoffRouteSummaryStacks[0] = {
      ...handoffRouteSummaryStacks[0],
      routeSummaryStackArea: "Mutated route-summary-stack"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks()[0]?.routeSummaryStackArea).toBe(
      "Packet route-summary-stack preview"
    );
    const handoffRouteSummaryLists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists();
    handoffRouteSummaryLists[0] = {
      ...handoffRouteSummaryLists[0],
      routeSummaryListArea: "Mutated route-summary-list"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists()[0]?.routeSummaryListArea).toBe(
      "Packet route-summary-list preview"
    );
    const handoffRouteSummaryTables = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables();
    handoffRouteSummaryTables[0] = {
      ...handoffRouteSummaryTables[0],
      routeSummaryTableArea: "Mutated route-summary-table"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables()[0]?.routeSummaryTableArea).toBe(
      "Packet route-summary-table preview"
    );
    const handoffRouteSummaryRows = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows();
    handoffRouteSummaryRows[0] = {
      ...handoffRouteSummaryRows[0],
      routeSummaryRowArea: "Mutated route-summary-row"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows()[0]?.routeSummaryRowArea).toBe(
      "Packet route-summary-row preview"
    );
    const handoffRouteSummaryColumns = getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns();
    handoffRouteSummaryColumns[0] = {
      ...handoffRouteSummaryColumns[0],
      routeSummaryColumnArea: "Mutated route-summary-column"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns()[0]?.routeSummaryColumnArea).toBe(
      "Packet route-summary-column preview"
    );
    const handoffRouteSummaryCells = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells();
    handoffRouteSummaryCells[0] = {
      ...handoffRouteSummaryCells[0],
      routeSummaryCellArea: "Mutated route-summary-cell"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells()[0]?.routeSummaryCellArea).toBe(
      "Packet route-summary-cell preview"
    );
    const handoffRouteSummaryFields = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields();
    handoffRouteSummaryFields[0] = {
      ...handoffRouteSummaryFields[0],
      routeSummaryFieldArea: "Mutated route-summary-field"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields()[0]?.routeSummaryFieldArea).toBe(
      "Packet route-summary-field preview"
    );
    const handoffRouteSummaryValues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues();
    handoffRouteSummaryValues[0] = {
      ...handoffRouteSummaryValues[0],
      routeSummaryValueArea: "Mutated route-summary-value"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues()[0]?.routeSummaryValueArea).toBe(
      "Packet route-summary-value preview"
    );
    const handoffRouteSummaryMetrics = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics();
    handoffRouteSummaryMetrics[0] = {
      ...handoffRouteSummaryMetrics[0],
      routeSummaryMetricArea: "Mutated route-summary-metric"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics()[0]?.routeSummaryMetricArea).toBe(
      "Packet route-summary-metric preview"
    );
    const handoffRouteSummaryIndicators = getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators();
    handoffRouteSummaryIndicators[0] = {
      ...handoffRouteSummaryIndicators[0],
      routeSummaryIndicatorArea: "Mutated route-summary-indicator"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators()[0]?.routeSummaryIndicatorArea).toBe(
      "Packet route-summary-indicator preview"
    );
    const handoffRouteSummarySignals = getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals();
    handoffRouteSummarySignals[0] = {
      ...handoffRouteSummarySignals[0],
      routeSummarySignalArea: "Mutated route-summary-signal"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals()[0]?.routeSummarySignalArea).toBe(
      "Packet route-summary-signal preview"
    );
    const handoffRouteSummaryMarkers = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers();
    handoffRouteSummaryMarkers[0] = {
      ...handoffRouteSummaryMarkers[0],
      routeSummaryMarkerArea: "Mutated route-summary-marker"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers()[0]?.routeSummaryMarkerArea).toBe(
      "Packet route-summary-marker preview"
    );
    const handoffRouteSummaryBadges = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges();
    handoffRouteSummaryBadges[0] = {
      ...handoffRouteSummaryBadges[0],
      routeSummaryBadgeArea: "Mutated route-summary-badge"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges()[0]?.routeSummaryBadgeArea).toBe(
      "Packet route-summary-badge preview"
    );
    const handoffRouteSummaryChips = getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips();
    handoffRouteSummaryChips[0] = {
      ...handoffRouteSummaryChips[0],
      routeSummaryChipArea: "Mutated route-summary-chip"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips()[0]?.routeSummaryChipArea).toBe(
      "Packet route-summary-chip preview"
    );
    const handoffRouteSummaryTokens = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens();
    handoffRouteSummaryTokens[0] = {
      ...handoffRouteSummaryTokens[0],
      routeSummaryTokenArea: "Mutated route-summary-token"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens()[0]?.routeSummaryTokenArea).toBe(
      "Packet route-summary-token preview"
    );
    const handoffRouteSummaryTags = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags();
    handoffRouteSummaryTags[0] = {
      ...handoffRouteSummaryTags[0],
      routeSummaryTagArea: "Mutated route-summary-tag"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags()[0]?.routeSummaryTagArea).toBe(
      "Packet route-summary-tag preview"
    );
    const handoffRouteSummaryLabels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels();
    handoffRouteSummaryLabels[0] = {
      ...handoffRouteSummaryLabels[0],
      routeSummaryLabelArea: "Mutated route-summary-label"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels()[0]?.routeSummaryLabelArea).toBe(
      "Packet route-summary-label preview"
    );
    const handoffRouteSummaryPills = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills();
    handoffRouteSummaryPills[0] = {
      ...handoffRouteSummaryPills[0],
      routeSummaryPillArea: "Mutated route-summary-pill"
    };
    expect(getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills()[0]?.routeSummaryPillArea).toBe(
      "Packet route-summary-pill preview"
    );
  });
});
