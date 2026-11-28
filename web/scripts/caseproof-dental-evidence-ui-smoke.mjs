import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..");
const assetRoot = path.join(repoRoot, "sync-backend", "assets", "caseproof-synthetic-vision");
const port = 5187;
const origin = `http://127.0.0.1:${port}`;
const screenshotDir = process.env.CASEPROOF_UI_SMOKE_SCREENSHOT_DIR
  ? path.resolve(process.env.CASEPROOF_UI_SMOKE_SCREENSHOT_DIR)
  : null;
const observationReceiptId = "00000000-0000-4000-8000-000000000036";
const assetAcceptanceReceiptId = "00000000-0000-4000-8000-000000000038";

const fixtureDefinitions = [
  {
    fixtureId: "synthetic-evidence-case-01-v2",
    packetLabel: "Synthetic packet 1",
    assetVersion: "synthetic-evidence-assets-01-v2",
    caseType: "single_crown",
    files: ["fixture-01-source-01-v2.png", "fixture-01-source-02-v2.png", "fixture-01-source-03-v2.png", "fixture-01-source-04-v2.png", "fixture-01-source-05-v2.png"]
  },
  {
    fixtureId: "synthetic-evidence-case-02-v2",
    packetLabel: "Synthetic packet 2",
    assetVersion: "synthetic-evidence-assets-02-v2",
    caseType: "partial_denture",
    files: ["fixture-02-source-01-v2.png", "fixture-02-source-02-v2.png", "fixture-02-source-03-v2.png", "fixture-02-source-04-v3.png", "fixture-02-source-05-v2.png"]
  },
  {
    fixtureId: "synthetic-evidence-case-03-v2",
    packetLabel: "Synthetic packet 3",
    assetVersion: "synthetic-evidence-assets-03-v2",
    caseType: "implant_crown",
    files: ["fixture-03-source-01-v2.png", "fixture-03-source-02-v2.png", "fixture-03-source-03-v2.png", "fixture-03-source-04-v3.png", "fixture-03-source-05-v2.png"]
  },
  {
    fixtureId: "synthetic-evidence-case-04-v2",
    packetLabel: "Synthetic packet 4",
    assetVersion: "synthetic-evidence-assets-04-v2",
    caseType: "complete_denture",
    files: ["fixture-04-source-01-v2.png", "fixture-04-source-02-v2.png", "fixture-04-source-03-v2.png", "fixture-04-source-04-v2.png", "fixture-04-source-05-v2.png"]
  }
];

const fixtures = fixtureDefinitions.map((fixture) => ({
  fixtureId: fixture.fixtureId,
  packetLabel: fixture.packetLabel,
  assetVersion: fixture.assetVersion,
  assets: fixture.files.map((_, index) => ({
    assetId: `source-${String(index + 1).padStart(2, "0")}`,
    sourceLabel: `Source image ${index + 1}`,
    evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`,
    mediaType: "image/png"
  }))
}));

function makeReview(definition) {
  const fixture = fixtures.find((candidate) => candidate.fixtureId === definition.fixtureId);
  const completeDenture = definition.caseType === "complete_denture";
  const evidenceRegions = (evidenceIds, region = { x: 80, y: 90, width: 760, height: 720 }) =>
    evidenceIds.map((evidenceId) => ({ evidenceId, region }));
  const sourceClassifications = fixture.assets.map((asset, index) => {
    const component = definition.caseType === "implant_crown" && index === 4;
    const bite = index === 3 && !completeDenture;
    const supporting = index === 4 && !component;
    return {
      sourceId: asset.assetId,
      sourceType: index === 0 ? "rx_document" : component ? "component_evidence" : bite ? "bite_registration" : completeDenture && index >= 3 ? "model" : definition.caseType === "partial_denture" ? "model" : "impression",
      arch: index === 0 ? "not_applicable" : component ? "not_applicable" : bite ? "bite" : completeDenture ? (index % 2 === 0 ? "lower" : "upper") : supporting ? (definition.caseType === "single_crown" ? "lower" : "upper") : index === 1 ? (definition.caseType === "single_crown" ? "lower" : "upper") : (definition.caseType === "single_crown" ? "upper" : "lower"),
      role: index === 0 ? "prescription" : component ? "component" : bite ? "bite" : supporting || index === 1 ? "working" : "opposing",
      confidenceBand: component ? "medium" : "high",
      evidenceIds: [asset.evidenceId],
      evidenceRegions: evidenceRegions([asset.evidenceId]),
      regions: [{ x: 80, y: 90, width: 760, height: 720 }]
    };
  });
  const deliberateState = definition.caseType === "partial_denture" ? "conflict" : "consistent";
  const requirementDefinitions = {
    single_crown: [
      ["rx_document", "Laboratory Rx", "present", ["evidence:source-01"]],
      ["requested_return_date", "Requested return date", "missing", ["evidence:source-01"]],
      ["scan_or_impression", "Preparation impression", "present", ["evidence:source-02"]],
      ["opposing", "Opposing impression", "present", ["evidence:source-03"]],
      ["bite", "Bite registration", "present", ["evidence:source-04"]],
      ["impression_quality", "Impression quality", "unclear", ["evidence:source-02"]]
    ],
    partial_denture: [
      ["rx_document", "Laboratory Rx", "present", ["evidence:source-01"]],
      ["requested_return_date", "Requested return date", "present", ["evidence:source-01"]],
      ["working_model_or_impression", "Working model or impression", "present", ["evidence:source-02"]],
      ["opposing", "Opposing model or impression", "present", ["evidence:source-03"]],
      ["bite", "Bite registration", "present", ["evidence:source-04"]],
      ["partial_design", "Partial design", "present", ["evidence:source-05"]],
      ["rx_consistency", "Rx and model consistency", "unclear", ["evidence:source-01", "evidence:source-02"]]
    ],
    implant_crown: [
      ["rx_document", "Laboratory Rx", "present", ["evidence:source-01"]],
      ["requested_return_date", "Requested return date", "present", ["evidence:source-01"]],
      ["scan_or_impression", "Implant impression", "present", ["evidence:source-02"]],
      ["opposing", "Opposing impression", "present", ["evidence:source-03"]],
      ["bite", "Bite registration", "present", ["evidence:source-04"]],
      ["implant_parts_confirmed", "Implant components confirmed", "unclear", ["evidence:source-05"]],
      ["impression_quality", "Impression quality", "present", ["evidence:source-02"]]
    ],
    complete_denture: [
      ["rx_document", "Laboratory Rx", "present", ["evidence:source-01"]],
      ["requested_return_date", "Requested return date", "present", ["evidence:source-01"]],
      ["working_model_or_impression", "Working arch evidence", "present", ["evidence:source-02"]],
      ["opposing", "Opposing arch evidence", "present", ["evidence:source-03"]],
      ["bite", "Bite or jaw relation record", "missing", ["evidence:source-02", "evidence:source-03"]],
      ["complete_design", "Complete denture design", "present", ["evidence:source-04", "evidence:source-05"]],
      ["rx_consistency", "Rx and arch consistency", "present", ["evidence:source-01", "evidence:source-02", "evidence:source-03"]]
    ]
  };
  const requirements = requirementDefinitions[definition.caseType].map(([requirementKey, label, state, citedEvidence]) => ({
    itemKey: `requirement:${requirementKey}`,
    requirementKey,
    label,
    state,
    confidenceBand: state === "unclear" ? "medium" : "high",
    reasonCode: state === "missing" ? "required_evidence_absent" : state === "unclear" ? "insufficient_evidence" : "visible_geometry",
    evidenceIds: citedEvidence,
    evidenceRegions: evidenceRegions(citedEvidence),
    required: true,
    regions: []
  }));
  const qualityFindings = [
    { itemKey: "quality:working_evidence", requirementKey: "working_evidence_quality", label: "Working evidence quality", state: definition.caseType === "single_crown" ? "observed" : "not_observed", confidenceBand: "high", reasonCode: definition.caseType === "single_crown" ? "visible_void" : "not_observed", evidenceIds: ["evidence:source-02"], evidenceRegions: evidenceRegions(["evidence:source-02"], { x: 360, y: 310, width: 180, height: 170 }), required: true, regions: [{ x: 360, y: 310, width: 180, height: 170 }] }
  ];
  const crossCheckEvidence = completeDenture
    ? ["evidence:source-01", "evidence:source-02", "evidence:source-03"]
    : ["evidence:source-01", "evidence:source-02"];
  const crossChecks = [
    { itemKey: "cross_check:rx_arch", requirementKey: definition.caseType === "partial_denture" || completeDenture ? "arch_match" : "case_type_match", label: definition.caseType === "partial_denture" || completeDenture ? "Rx and physical arches" : "Rx and physical evidence", state: deliberateState, confidenceBand: "high", reasonCode: deliberateState === "conflict" ? "sources_conflict" : "sources_consistent", evidenceIds: crossCheckEvidence, evidenceRegions: evidenceRegions(crossCheckEvidence), required: true, regions: [] }
  ];
  const fieldDefinitions = {
    single_crown: [["tooth_or_site", "Tooth or site", "30"], ["shade", "Shade", "A2"], ["return_date_status", "Return date", "Not provided"], ["material_or_design", "Material or design", "Monolithic zirconia"]],
    partial_denture: [["prescribed_arch", "Prescribed arch", "Upper"], ["return_date_status", "Return date", "Provided"], ["material_or_design", "Material or design", "Visible pencil design"]],
    implant_crown: [["tooth_or_site", "Tooth or site", "19"], ["shade", "Shade", "A3"], ["prescribed_arch", "Prescribed arch", "Lower"], ["retention_mode", "Retention", "Screw retained"], ["return_date_status", "Return date", "Provided"], ["material_or_design", "Material or design", "Monolithic zirconia"]],
    complete_denture: [["prescribed_arch", "Prescribed arch", "Upper and lower"], ["return_date_status", "Return date", "Provided"], ["material_or_design", "Material or design", "Complete denture setup"]]
  };
  return {
    schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
    fixtureId: definition.fixtureId,
    assetVersion: definition.assetVersion,
    evidence: fixture.assets.map((asset) => ({ sourceId: asset.assetId, sourceLabel: asset.sourceLabel, evidenceId: asset.evidenceId, mediaType: asset.mediaType })),
    classification: {
      caseType: definition.caseType,
      confidenceBand: "high",
      evidenceIds: ["evidence:source-01", "evidence:source-02"],
      evidenceRegions: evidenceRegions(["evidence:source-01", "evidence:source-02"]),
      reasonCode: "evidence_classified"
    },
    sourceClassifications,
    fieldSuggestions: fieldDefinitions[definition.caseType].map(([fieldKey, label, value]) => ({
      fieldKey,
      label,
      value,
      evidenceIds: ["evidence:source-01"],
      evidenceRegions: evidenceRegions(["evidence:source-01"], { x: 110, y: 180, width: 390, height: 100 }),
      confidenceBand: "high",
      required: true,
      regions: [{ x: 110, y: 180, width: 390, height: 100 }]
    })),
    qualityFindings,
    crossChecks,
    review: { status: "requires_human_review", requirements, issues: [] },
    telemetry: { providerLabel: "openai", modelLabel: "bounded-browser-proof", durationMs: 120 },
    evaluationBaseline: {
      schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
      fixtureVersion: definition.assetVersion,
      promptVersion: "caseproof.syntheticDentalEvidencePrompt.v7",
      modelLabel: "bounded-browser-proof",
      modelPolicyVersion: "caseproof.syntheticVisionModelPolicy.v2",
      evaluatorVersion: "caseproof.packetCompletenessEvaluator.v2",
      configurationVersion: "caseproof.syntheticVisionDemo.v2"
    },
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  };
}

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(origin);
      if (response.ok) return;
    } catch {
      // Vite has not bound the port yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Vite did not start for the CaseProof browser proof");
}

async function installApiRoutes(
  page,
  apiRequests,
  observationWrites = [],
  apiEvents = [],
  observationState = { receipt: null },
  assetAcceptanceWrites = [],
  assetAcceptanceState = { receipt: null }
) {
  await page.route("http://localhost:8788/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    apiRequests.push(url.pathname);
    apiEvents.push({ method: request.method(), path: url.pathname, hasBody: Boolean(request.postData()) });
    if (
      url.pathname === "/v1/internal/caseproof/synthetic-vision/asset-acceptance" &&
      request.method() === "GET"
    ) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt: assetAcceptanceState.receipt }) });
      return;
    }
    if (url.pathname === "/v1/internal/caseproof/synthetic-vision/readiness") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1",
          status: "ready",
          syntheticOnly: true,
          providerCallMade: false
        })
      });
      return;
    }
    if (
      url.pathname === "/v1/internal/caseproof/synthetic-vision/asset-acceptance" &&
      request.method() === "PUT"
    ) {
      const input = request.postDataJSON();
      assetAcceptanceWrites.push(input);
      const outcome = input.assetAssessmentCounts.notAssessed > 0
        ? "incomplete"
        : input.assetAssessmentCounts.needsRevision > 0
          ? "needs_revision"
          : "accepted";
      assetAcceptanceState.receipt = {
        receiptId: assetAcceptanceReceiptId,
        ...input,
        assetManifestSha256: "a".repeat(64),
        fixtureCount: 4,
        assetCount: 20,
        outcome,
        recordedAt: "2026-08-22T11:55:00.000Z",
        acceptanceScope: "synthetic_assets_only",
        evidenceBasis: "owner_attested_aggregate_manifest_bound",
        unfamiliarUserValidation: "not_claimed",
        outsideLabValidation: "not_claimed",
        production: "closed",
        phi: "excluded"
      };
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ receipt: assetAcceptanceState.receipt }) });
      return;
    }
    if (
      url.pathname.startsWith("/v1/internal/caseproof/synthetic-vision/facilitated-observation") &&
      request.method() !== "GET"
    ) observationWrites.push({
      method: request.method(),
      path: url.pathname,
      body: request.postDataJSON(),
      ifMatch: request.headers()["if-match"] ?? null
    });
    if (
      url.pathname === "/v1/internal/caseproof/synthetic-vision/facilitated-observation" &&
      request.method() === "GET"
    ) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt: observationState.receipt }) });
      return;
    }
    if (
      url.pathname === "/v1/internal/caseproof/synthetic-vision/facilitated-observation" &&
      request.method() === "PUT"
    ) {
      const input = request.postDataJSON();
      observationState.receipt = {
        receiptId: observationReceiptId,
        schemaVersion: 1,
        fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
        fixtureCount: 4,
        assetCount: 20,
        assetAssessmentCounts: input.assetAssessmentCounts,
        comprehensionAssessmentCounts: input.comprehensionAssessmentCounts,
        sessionContext: input.sessionContext,
        sessionConditions: input.sessionConditions,
        status: "recorded",
        revision: 1,
        recordedAt: "2026-08-22T12:00:00.000Z",
        closedAt: null,
        observationScope: "facilitated_internal_synthetic",
        independentHumanIdentity: "not_proven",
        outsideLabValidation: "not_claimed",
        approval: "not_granted",
        production: "closed",
        phi: "excluded",
        evidenceBasis: "owner_attested_aggregate_only",
        workflowCompletionProof: "not_server_verified"
      };
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ receipt: observationState.receipt }) });
      return;
    }
    if (
      url.pathname === `/v1/internal/caseproof/synthetic-vision/facilitated-observation/${observationReceiptId}/closeout` &&
      request.method() === "PUT" &&
      observationState.receipt?.status === "recorded"
    ) {
      observationState.receipt = { ...observationState.receipt, status: "closed_synthetic_only", revision: 2, closedAt: "2026-08-22T12:05:00.000Z" };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ receipt: observationState.receipt }) });
      return;
    }
    if (url.pathname === "/v1/internal/caseproof/synthetic-vision/fixtures") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
          fixtures: fixtures.map((fixture) => ({
            fixtureId: fixture.fixtureId,
            packetLabel: fixture.packetLabel,
            assetVersion: fixture.assetVersion,
            evidenceAssets: fixture.assets.map((asset) => ({ sourceId: asset.assetId, sourceLabel: asset.sourceLabel, evidenceId: asset.evidenceId, mediaType: asset.mediaType }))
          }))
        })
      });
      return;
    }
    if (url.pathname === "/v1/internal/caseproof/synthetic-vision/reviews") {
      const payload = JSON.parse(request.postData() ?? "{}");
      const definition = fixtureDefinitions.find((fixture) => fixture.fixtureId === payload.fixtureId);
      await route.fulfill(definition
        ? { status: 200, contentType: "application/json", body: JSON.stringify(makeReview(definition)) }
        : { status: 404, contentType: "application/json", body: "{}" });
      return;
    }
    const assetMatch = url.pathname.match(/^\/v1\/internal\/caseproof\/synthetic-vision\/fixtures\/([^/]+)\/assets\/(source-\d{2})$/u);
    if (assetMatch) {
      const definition = fixtureDefinitions.find((fixture) => fixture.fixtureId === decodeURIComponent(assetMatch[1]));
      const index = Number(assetMatch[2].slice(-2)) - 1;
      if (definition?.files[index]) {
        await route.fulfill({ status: 200, contentType: "image/png", body: await readFile(path.join(assetRoot, definition.files[index])) });
        return;
      }
    }
    if (url.pathname === "/health") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }
    if (url.pathname === "/v1/cdl-cases") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [] }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

async function completeReview(page, packetIndex, humanReviewScreenshotPath = null, observed = false, resumed = false) {
  if (observed) {
    await page.getByRole("region", { name: "Facilitated usability session status" }).getByText(`Packet ${packetIndex + 1} of 4`).waitFor();
  } else if (!resumed) {
    await page.getByRole("button", { name: `Start Packet ${packetIndex + 1}` }).waitFor({ state: "visible", timeout: 10_000 }).catch(async () => {
      throw new Error(`Packet queue did not render at ${page.url()}: ${await page.locator("body").innerText()}`);
    });
    await page.getByRole("button", { name: `Start Packet ${packetIndex + 1}` }).click();
  }
  await page.getByRole("button", { name: "Run AI review" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Run AI review" }).click();
  await page.getByRole("heading", { name: "Model classification needs human confirmation" }).waitFor();

  const imageMetrics = await page.locator(".caseproof-evidence-image img").evaluateAll((images) => images.map((image) => ({ naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight })));
  if (!imageMetrics.length || imageMetrics.some((image) => image.naturalWidth < 1 || image.naturalHeight < 1)) {
    throw new Error(`Packet ${packetIndex + 1} did not render its evidence image`);
  }
  const thumbnailFit = await page.locator(".caseproof-evidence-queue img").evaluateAll((images) =>
    images.map((image) => getComputedStyle(image).objectFit)
  );
  if (thumbnailFit.length !== 5 || thumbnailFit.some((fit) => fit !== "contain")) {
    throw new Error(`Packet ${packetIndex + 1} evidence thumbnails can crop source content`);
  }

  if (packetIndex === 0) {
    await page.getByRole("button", { name: "Open Source image 1 full size" }).click();
    const inspector = page.getByRole("dialog", { name: "Source image 1" });
    await inspector.waitFor();
    const fullSizeImage = inspector.getByRole("img", { name: "Source image 1, full-size synthetic evidence" });
    await fullSizeImage.evaluate((image) => image.complete && image.naturalWidth > 0
      ? undefined
      : new Promise((resolve, reject) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", reject, { once: true });
      }));
    const fullSizeMetrics = await fullSizeImage.evaluate((image) => ({
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight
    }));
    if (fullSizeMetrics.naturalWidth < 1 || fullSizeMetrics.naturalHeight < 1) {
      throw new Error("Full-size evidence inspector did not render its source image");
    }
    await page.keyboard.press("Shift+Tab");
    if (await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) !== "Zoom in") {
      throw new Error("Evidence inspector did not contain reverse tab focus");
    }
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) !== "Close full-size source") {
      throw new Error("Evidence inspector did not contain forward tab focus");
    }
    await inspector.getByRole("button", { name: "Zoom in" }).click();
    await inspector.getByRole("button", { name: "Zoom in" }).click();
    await inspector.getByText("200%").waitFor();
    const scrollMetrics = await inspector.locator(".caseproof-evidence-inspector-viewport").evaluate((viewport) => ({
      clientWidth: viewport.clientWidth,
      scrollWidth: viewport.scrollWidth
    }));
    if (scrollMetrics.scrollWidth <= scrollMetrics.clientWidth) {
      throw new Error(`Evidence inspector did not provide scrollable 200% detail at ${page.viewportSize().width}px`);
    }
    const inspectorBox = await inspector.boundingBox();
    if (!inspectorBox || inspectorBox.x < -1 || inspectorBox.y < -1 ||
        inspectorBox.x + inspectorBox.width > page.viewportSize().width + 1 ||
        inspectorBox.y + inspectorBox.height > page.viewportSize().height + 1) {
      throw new Error(`Evidence inspector overflows at ${page.viewportSize().width}px`);
    }
    await page.keyboard.press("Escape");
    await inspector.waitFor({ state: "hidden" });
  }

  const classificationEvidenceLinks = page.locator(".caseproof-vision-classification .caseproof-vision-evidence-link");
  for (let index = 0; index < await classificationEvidenceLinks.count(); index += 1) {
    await classificationEvidenceLinks.nth(index).click();
  }
  await page.getByRole("button", { name: "Confirm case type" }).click();
  await page.getByRole("button", { name: "Continue to inspect" }).click();
  await page.getByRole("button", { name: "Continue to cross-check" }).click();
  await page.getByRole("button", { name: "Continue to human review" }).click();
  const progress = page.getByRole("region", { name: "Human review progress" });
  await progress.getByText(/1 of \d+ reviewed/u).waitFor();
  const inspectionProgress = page.getByRole("region", { name: "Evidence inspection progress" });
  const sourceQueue = page.getByRole("list", { name: "Packet source images" });
  const sourceButtons = sourceQueue.getByRole("button");
  for (let index = 0; index < await sourceButtons.count(); index += 1) {
    await sourceButtons.nth(index).click();
    const sourceImage = page.getByRole("img", { name: `Source image ${index + 1}, synthetic evidence source` });
    await sourceImage.evaluate((image) => image.complete && image.naturalWidth > 0
      ? undefined
      : new Promise((resolve, reject) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", reject, { once: true });
      }));
  }
  await inspectionProgress.getByText("5 of 5 sources inspected").waitFor();
  const evidenceLinks = page.locator(".caseproof-vision-step .caseproof-vision-evidence-link");
  for (let index = 0; index < await evidenceLinks.count(); index += 1) {
    await evidenceLinks.nth(index).click();
  }
  await inspectionProgress.getByText(/Every cited blocker has been opened\./u).waitFor();
  await page.getByRole("article", { name: "Source 02 classification" }).getByRole("button", { name: "Inspect Source 2" }).click();
  const citedImage = page.getByRole("img", { name: /Source image 2, synthetic evidence source/u });
  await citedImage.waitFor();
  await citedImage.evaluate((image) => image.complete && image.naturalWidth > 0
    ? undefined
    : new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", reject, { once: true });
    }));
  if (packetIndex === 0) {
    await page.getByRole("button", { name: "Open Source image 2 full size" }).click();
    const citedInspector = page.getByRole("dialog", { name: "Source image 2" });
    await citedInspector.getByLabel("Selected finding evidence region 1").waitFor();
    await citedInspector.getByRole("button", { name: "Close full-size source" }).click();
    await citedInspector.waitFor({ state: "hidden" });
  }
  if (humanReviewScreenshotPath) {
    await page.screenshot({ path: humanReviewScreenshotPath, fullPage: true });
  }
  const fieldsets = page.locator(".caseproof-vision-step fieldset");
  for (let index = 0; index < await fieldsets.count(); index += 1) {
    const controls = fieldsets.nth(index).getByRole("button");
    const confirm = controls.first();
    if (await confirm.isEnabled()) await confirm.click();
    else await controls.getByRole("button", { name: "Missing" }).click();
  }
  await progress.getByText("All decisions are selected for this session.").waitFor();
  await page.getByRole("button", { name: "Continue to packet status" }).click();
  await page.getByRole("heading", { name: /Packet (ready|remains blocked)/u }).waitFor();

  return {
    packet: packetIndex + 1,
    classification: fixtureDefinitions[packetIndex].caseType,
    image: imageMetrics[0],
    status: await page.getByRole("heading", { name: /Packet (ready|remains blocked)/u }).textContent()
  };
}

async function verifyFacilitatedAssetPreflight(page, viewport, observationWrites, apiEvents, assetAcceptanceWrites) {
  await page.getByRole("button", { name: "Run facilitated tester session" }).waitFor();
  await page.getByRole("button", { name: "Run facilitated tester session" }).click();
  const preflight = page.getByRole("group", { name: "Visual asset preflight" });
  await preflight.waitFor();
  const startButton = page.getByRole("button", { name: "Start facilitated session" });
  await page.getByText("Step 2 of 4: 20 images remain. Review and record the synthetic asset set.").waitFor();
  if (await startButton.isEnabled()) throw new Error("Facilitated session started before visual preflight completion");
  if ((await startButton.getAttribute("aria-describedby")) !== "caseproof-facilitated-start-status") {
    throw new Error("Facilitated start action is not linked to its gate explanation");
  }
  const storageBefore = await page.evaluate(() => ({
    local: Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(Boolean).map((key) => [key, localStorage.getItem(key)]).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    session: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index)).filter(Boolean).map((key) => [key, sessionStorage.getItem(key)]))
  }));

  const firstImage = preflight.getByRole("img", { name: "Packet 1, source 1, synthetic image under acceptance review" });
  await firstImage.waitFor();
  await firstImage.evaluate((image) => image.complete && image.naturalWidth > 0
    ? undefined
    : new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", reject, { once: true });
    }));
  const firstMetrics = await firstImage.evaluate((image) => ({ naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight }));
  if (firstMetrics.naturalWidth < 1 || firstMetrics.naturalHeight < 1) {
    throw new Error(`Facilitated preflight did not decode its first image at ${viewport.width}px`);
  }
  for (let index = 0; index < 20; index += 1) {
    const packetNumber = Math.floor(index / 5) + 1;
    const sourceNumber = (index % 5) + 1;
    const sourceName = `Packet ${packetNumber}, source ${sourceNumber}`;
    const image = preflight.getByRole("img", { name: `${sourceName}, synthetic image under acceptance review` });
    await image.waitFor();
    await image.evaluate((node) => node.complete && node.naturalWidth > 0
      ? undefined
      : new Promise((resolve, reject) => {
        node.addEventListener("load", resolve, { once: true });
        node.addEventListener("error", reject, { once: true });
      }));
    const metrics = await image.evaluate((node) => ({ naturalWidth: node.naturalWidth, naturalHeight: node.naturalHeight }));
    if (metrics.naturalWidth < 1 || metrics.naturalHeight < 1) {
      throw new Error(`${sourceName} did not decode during facilitated preflight at ${viewport.width}px`);
    }
    const assessment = preflight.getByRole("group", { name: `${sourceName} image assessment` });
    await assessment.getByRole("button", { name: "Acceptable" }).click();
    if (index === 18) await page.getByText("Step 2 of 4: 1 image remains. Review and record the synthetic asset set.").waitFor();
    if (index < 19) await preflight.getByText(`Image ${index + 2} of 20`).waitFor();
  }
  await preflight.getByText("20 of 20 assessed").waitFor();
  await page.getByText("Step 2 of 4: 0 images remain. Review and record the synthetic asset set.").waitFor();
  if (await startButton.isEnabled()) throw new Error("Facilitated session started without recorded asset acceptance");
  await preflight.getByRole("button", { name: "Previous image" }).click();
  await preflight.getByText("Image 19 of 20").waitFor();
  const revisitedDecision = preflight.getByRole("group", { name: "Packet 4, source 4 image assessment" }).getByRole("button", { name: "Acceptable" });
  if ((await revisitedDecision.getAttribute("aria-pressed")) !== "true") throw new Error("Facilitated preflight did not retain its source-bound fixed choice in browser memory");

  if (await preflight.locator('input[type="file"], input[type="text"], input[type="email"], textarea, [contenteditable="true"]').count()) {
    throw new Error("Facilitated visual preflight exposed an upload, identity, or free-text control");
  }
  if (observationWrites.length) {
    throw new Error(`Facilitated visual preflight persisted per-image state: ${JSON.stringify(observationWrites)}`);
  }
  const preflightApiWrites = apiEvents.filter((event) => event.method !== "GET");
  if (preflightApiWrites.length) throw new Error(`Facilitated visual preflight issued an API write: ${JSON.stringify(preflightApiWrites)}`);
  const storageAfter = await page.evaluate(() => ({
    local: Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(Boolean).map((key) => [key, localStorage.getItem(key)]).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    session: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index)).filter(Boolean).map((key) => [key, sessionStorage.getItem(key)]))
  }));
  if (JSON.stringify(storageAfter) !== JSON.stringify(storageBefore)) {
    throw new Error("Facilitated visual preflight changed browser storage");
  }
  const layout = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    preflightScrollWidth: document.querySelector(".caseproof-vision-asset-reviewer")?.scrollWidth ?? 0,
    preflightClientWidth: document.querySelector(".caseproof-vision-asset-reviewer")?.clientWidth ?? 0
  }));
  if (
    layout.documentScrollWidth > layout.viewportWidth + 1 ||
    layout.bodyScrollWidth > layout.viewportWidth + 1 ||
    layout.preflightScrollWidth > layout.preflightClientWidth + 1
  ) throw new Error(`Facilitated visual preflight overflows at ${viewport.width}px: ${JSON.stringify(layout)}`);
  const overflowingDescendants = await page.locator(".caseproof-vision-asset-reviewer button, .caseproof-vision-asset-reviewer img, .caseproof-vision-asset-reviewer [role='group']").evaluateAll((nodes) => nodes.flatMap((node) => {
    const rect = node.getBoundingClientRect();
    return rect.left < -1 || rect.right > window.innerWidth + 1 || rect.width > window.innerWidth + 1
      ? [{ label: node.getAttribute("aria-label") ?? node.textContent?.trim() ?? node.tagName, left: rect.left, right: rect.right, width: rect.width }]
      : [];
  }));
  if (overflowingDescendants.length) throw new Error(`Facilitated visual preflight descendants overflow at ${viewport.width}px: ${JSON.stringify(overflowingDescendants)}`);
  if (screenshotDir) {
    await page.screenshot({ path: path.join(screenshotDir, `caseproof-facilitated-preflight-${viewport.width}.png`), fullPage: true });
  }
  const acceptance = page.getByRole("region", { name: "Synthetic asset-set acceptance" });
  await acceptance.getByRole("checkbox", { name: /I attest that these fixed choices/u }).check();
  await acceptance.getByRole("button", { name: "Record synthetic asset assessment" }).click();
  await acceptance.getByText("Accepted for synthetic usability testing").waitFor();
  if (await startButton.isEnabled()) throw new Error("Asset acceptance bypassed the separate facilitated-session attestation");
  if (assetAcceptanceWrites.length !== 1) throw new Error("Synthetic asset acceptance was not written exactly once");
  const acceptanceWrite = assetAcceptanceWrites[0];
  const expectedAcceptanceKeys = ["assetAssessmentCounts", "fixtureSetVersion", "ownerAttestedAssetAssessment", "schemaVersion"];
  if (JSON.stringify(Object.keys(acceptanceWrite).sort()) !== JSON.stringify(expectedAcceptanceKeys)) {
    throw new Error(`Synthetic asset acceptance exposed unexpected fields: ${JSON.stringify(Object.keys(acceptanceWrite).sort())}`);
  }
  if (JSON.stringify(acceptanceWrite.assetAssessmentCounts) !== JSON.stringify({ acceptable: 20, needsRevision: 0, notAssessed: 0 })) {
    throw new Error("Synthetic asset acceptance did not bind the all-acceptable assessment counts");
  }
  return { viewport: viewport.width, firstImage: firstMetrics, assessed: 20, assetAcceptanceWrites: assetAcceptanceWrites.length };
}

async function completeFacilitatedSession(page, viewport, observationWrites) {
  const attestation = page.getByRole("checkbox", { name: /I attest that this fixed context/u });
  await attestation.check();
  await page.getByText("Step 4 of 4: the accepted asset set and owner attestation are ready. Launch the session.").waitFor();
  const startButton = page.getByRole("button", { name: "Start facilitated session" });
  if (!(await startButton.isEnabled())) throw new Error("Completed preflight did not unlock the facilitated session");
  await startButton.click();

  const packetResults = [];
  for (let packetIndex = 0; packetIndex < fixtureDefinitions.length; packetIndex += 1) {
    packetResults.push(await completeReview(page, packetIndex, null, true, packetIndex > 0));
    if (packetIndex < fixtureDefinitions.length - 1) await page.getByRole("button", { name: "Review next packet" }).click();
  }

  const readout = page.getByRole("region", { name: "Four-packet trial readout" });
  await readout.getByRole("heading", { name: "Facilitated session review" }).waitFor();
  const checklist = readout.getByRole("region", { name: "Facilitated session checklist" });
  await checklist.getByRole("region", { name: "Accepted synthetic asset set" }).getByText("Accepted asset set remains fixed").waitFor();
  if (await checklist.getByRole("group", { name: /image assessment$/u }).count()) {
    throw new Error("Immutable synthetic asset acceptance became editable during facilitated observation");
  }
  const comprehensionAssessments = checklist.getByRole("combobox");
  if (await comprehensionAssessments.count() !== 6) throw new Error("Facilitated readout did not expose six fixed comprehension checks");
  for (let index = 0; index < 6; index += 1) {
    await comprehensionAssessments.nth(index).selectOption(index === 0 ? "needs_review" : index === 1 ? "not_assessed" : "demonstrated");
  }
  await checklist.getByRole("button", { name: "Record facilitated outcome" }).click();
  const summary = readout.getByRole("region", { name: "Facilitated session summary" });
  await summary.getByText("Owner-attested synthetic observation recorded").waitFor();
  await summary.getByText("Workflow completion was not server-verified").waitFor();
  await summary.getByText("Tester identity is not verified or recorded").waitFor();
  await summary.getByText("Outside-lab validation is not claimed").waitFor();

  const recordWrites = observationWrites.filter((write) => write.path === "/v1/internal/caseproof/synthetic-vision/facilitated-observation");
  const recordWrite = recordWrites[0];
  if (recordWrites.length !== 1 || recordWrite.method !== "PUT") throw new Error("Facilitated aggregate receipt was not written exactly once");
  const expectedRecordKeys = ["assetAssessmentCounts", "comprehensionAssessmentCounts", "fixtureSetVersion", "schemaVersion", "sessionConditions", "sessionContext"];
  if (JSON.stringify(Object.keys(recordWrite.body).sort()) !== JSON.stringify(expectedRecordKeys)) {
    throw new Error(`Facilitated aggregate write exposed unexpected fields: ${JSON.stringify(Object.keys(recordWrite.body).sort())}`);
  }
  if (JSON.stringify(recordWrite.body.assetAssessmentCounts) !== JSON.stringify({ acceptable: 20, needsRevision: 0, notAssessed: 0 })) {
    throw new Error("Facilitated aggregate receipt did not preserve the preflight counts");
  }
  if (await page.locator('input[type="file"], input[type="text"], input[type="email"], textarea, [contenteditable="true"]').count()) {
    throw new Error("Facilitated readout exposed an upload, identity, or free-text control");
  }
  const layout = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    demoScrollWidth: document.querySelector(".caseproof-vision-demo")?.scrollWidth ?? 0,
    demoClientWidth: document.querySelector(".caseproof-vision-demo")?.clientWidth ?? 0
  }));
  if (layout.documentScrollWidth > layout.viewportWidth + 1 || layout.bodyScrollWidth > layout.viewportWidth + 1 || layout.demoScrollWidth > layout.demoClientWidth + 1) {
    throw new Error(`Facilitated final readout overflows at ${viewport.width}px: ${JSON.stringify(layout)}`);
  }

  await page.getByRole("button", { name: "Close synthetic review" }).click();
  await summary.getByText("Closed synthetic-only").waitFor();
  const closeWrites = observationWrites.filter((write) => write.path.endsWith("/closeout"));
  if (closeWrites.length !== 1 || closeWrites[0].method !== "PUT") throw new Error("Facilitated observation was not closed exactly once");
  if (JSON.stringify(closeWrites[0].body) !== JSON.stringify({ schemaVersion: 1, closeoutChoice: "closed_synthetic_only" })) {
    throw new Error(`Facilitated closeout body drifted: ${JSON.stringify(closeWrites[0].body)}`);
  }
  if (closeWrites[0].ifMatch !== `"${observationReceiptId}:1"`) {
    throw new Error(`Facilitated closeout omitted the exact receipt revision: ${String(closeWrites[0].ifMatch)}`);
  }
  await page.getByRole("button", { name: "End and clear facilitated session" }).click();
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("region", { name: "Latest facilitated observation receipt" }).getByText("Closed synthetic-only").waitFor();
  await page.getByRole("button", { name: "Run facilitated tester session" }).click();
  const acceptance = page.getByRole("region", { name: "Synthetic asset-set acceptance" });
  await acceptance.getByText("Accepted for synthetic usability testing").waitFor();
  if (await page.getByRole("group", { name: "Visual asset preflight" }).count()) {
    throw new Error("Per-image choices survived after the immutable acceptance receipt was recorded");
  }
  return { viewport: viewport.width, packets: packetResults.length, aggregateWrites: recordWrites.length, closeoutWrites: closeWrites.length, receiptPersisted: true, perImageChoicesCleared: true };
}

const vite = spawn(process.execPath, [path.join(webRoot, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
  cwd: webRoot,
  env: {
    ...process.env,
    VITE_API_BASE_URL: "http://localhost:8788",
    VITE_DEV_AUTH_ENABLED: "true",
    VITE_AUTH_MODE: "token",
    VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true"
  },
  stdio: "ignore"
});

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const results = [];
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
    const adminContext = await browser.newContext({ viewport });
    await adminContext.addInitScript(() => {
      window.localStorage.setItem("clinic-case-manager-web-token-session", JSON.stringify({ userId: "synthetic-browser-owner", role: "admin", authMode: "dev", backendVerified: true }));
    });
    const adminPage = await adminContext.newPage();
    const adminApiRequests = [];
    const observationWrites = [];
    const adminApiEvents = [];
    const observationState = { receipt: null };
    const assetAcceptanceWrites = [];
    const assetAcceptanceState = { receipt: null };
    await installApiRoutes(adminPage, adminApiRequests, observationWrites, adminApiEvents, observationState, assetAcceptanceWrites, assetAcceptanceState);
    await adminPage.goto(`${origin}/caseproof/internal-test`, { waitUntil: "networkidle" });
    results.push({ facilitatedPreflight: await verifyFacilitatedAssetPreflight(adminPage, viewport, observationWrites, adminApiEvents, assetAcceptanceWrites) });
    results.push({ facilitatedSession: await completeFacilitatedSession(adminPage, viewport, observationWrites) });
    await adminContext.close();

    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => {
      window.localStorage.setItem("clinic-case-manager-web-token-session", JSON.stringify({ userId: "synthetic-browser-tester", role: "caseproof_tester", authMode: "dev", backendVerified: true }));
    });
    const page = await context.newPage();
    const apiRequests = [];
    await installApiRoutes(page, apiRequests);
    await page.goto(`${origin}/caseproof/internal-test`, { waitUntil: "networkidle" });
    await page.getByText("Synthetic evidence test").waitFor();
    await page.getByRole("region", { name: "How this test works" }).waitFor();
    await page.getByRole("region", { name: "Synthetic evidence test status" }).getByText("Packet 1 of 4").waitFor();
    if (await page.getByRole("button", { name: /^Start Packet /u }).count() !== 1) {
      throw new Error("Restricted tester did not receive exactly one primary packet action");
    }
    if (await page.getByText("Dashboard", { exact: true }).count()) throw new Error("Restricted tester rendered the CCM Dashboard navigation");
    if (await page.getByText("Patients", { exact: true }).count()) throw new Error("Restricted tester rendered patient navigation");
    if (apiRequests.some((requestPath) => !requestPath.startsWith("/v1/internal/caseproof/synthetic-vision/"))) {
      throw new Error(`Restricted tester requested a non-vision API: ${JSON.stringify(apiRequests)}`);
    }
    const packetIndexes = [0, 1, 2, 3];
    for (const packetIndex of packetIndexes) {
      const firstPacketAtViewport = packetIndex === packetIndexes[0];
      const humanReviewScreenshotPath = screenshotDir && firstPacketAtViewport
        ? path.join(screenshotDir, `caseproof-dental-evidence-human-review-${viewport.width}.png`)
        : null;
      results.push({ viewport: viewport.width, ...(await completeReview(page, packetIndex, humanReviewScreenshotPath, false, packetIndex > 0)) });
      if (screenshotDir && firstPacketAtViewport) {
        await page.screenshot({ path: path.join(screenshotDir, `caseproof-dental-evidence-${viewport.width}.png`), fullPage: true });
      }
      if (packetIndex === packetIndexes.at(-1)) {
        const readout = page.getByRole("region", { name: "Four-packet trial readout" });
        await readout.getByRole("heading", { name: "Four-packet trial complete" }).waitFor();
        if (await page.locator('input, textarea, [contenteditable="true"]').count()) throw new Error("Facilitated session exposed a free-text or identity control");
        const reviewedRows = readout.getByRole("button", { name: "Open reviewed packet" });
        if (await reviewedRows.count() !== 4) throw new Error("Four-packet readout did not retain all reviewed packets");
        if (screenshotDir) {
          await page.screenshot({ path: path.join(screenshotDir, `caseproof-dental-evidence-readout-${viewport.width}.png`), fullPage: true });
        }
        const readoutLayout = await page.evaluate(() => ({
          viewportWidth: window.innerWidth,
          documentScrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          demoScrollWidth: document.querySelector(".caseproof-vision-demo")?.scrollWidth ?? 0,
          demoClientWidth: document.querySelector(".caseproof-vision-demo")?.clientWidth ?? 0
        }));
        if (
          readoutLayout.documentScrollWidth > readoutLayout.viewportWidth + 1 ||
          readoutLayout.bodyScrollWidth > readoutLayout.viewportWidth + 1 ||
          readoutLayout.demoScrollWidth > readoutLayout.demoClientWidth + 1
        ) throw new Error(`CaseProof readout overflows at ${viewport.width}px: ${JSON.stringify(readoutLayout)}`);
        await page.getByRole("button", { name: "Return to packet queue" }).click();
        await page.getByRole("heading", { name: "Four-packet trial complete" }).waitFor();
        await page.getByRole("button", { name: "Open final readout" }).waitFor();
        await page.getByRole("button", { name: "Reset four-packet trial" }).click();
        await page.getByRole("heading", { name: "Review four synthetic dental packets" }).waitFor();
      } else {
        await page.getByRole("button", { name: "Review next packet" }).click();
      }
    }
    const layout = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      demoScrollWidth: document.querySelector(".caseproof-vision-demo")?.scrollWidth ?? 0,
      demoClientWidth: document.querySelector(".caseproof-vision-demo")?.clientWidth ?? 0
    }));
    if (
      layout.documentScrollWidth > layout.viewportWidth + 1 ||
      layout.bodyScrollWidth > layout.viewportWidth + 1 ||
      layout.demoScrollWidth > layout.demoClientWidth + 1
    ) throw new Error(`CaseProof overflows at ${viewport.width}px: ${JSON.stringify(layout)}`);
    if (apiRequests.some((requestPath) => !requestPath.startsWith("/v1/internal/caseproof/synthetic-vision/"))) {
      throw new Error(`Restricted tester requested a non-vision API: ${JSON.stringify(apiRequests)}`);
    }
    await context.close();
  }
  process.stdout.write(`${JSON.stringify({ status: "passed", results }, null, 2)}\n`);
} finally {
  await browser?.close();
  vite.kill();
}
