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
    files: ["fixture-02-source-01-v2.png", "fixture-02-source-02-v2.png", "fixture-02-source-03-v2.png", "fixture-02-source-04-v2.png", "fixture-02-source-05-v2.png"]
  },
  {
    fixtureId: "synthetic-evidence-case-03-v2",
    packetLabel: "Synthetic packet 3",
    assetVersion: "synthetic-evidence-assets-03-v2",
    caseType: "implant_crown",
    files: ["fixture-03-source-01-v2.png", "fixture-03-source-02-v2.png", "fixture-03-source-03-v2.png", "fixture-03-source-04-v2.png", "fixture-03-source-05-v2.png"]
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
  const requirements = [
    { itemKey: "requirement:rx_document", requirementKey: "rx_document", label: "Laboratory Rx", state: "present", confidenceBand: "high", reasonCode: "present", evidenceIds: ["evidence:source-01"], evidenceRegions: evidenceRegions(["evidence:source-01"]), required: true, regions: [] },
    { itemKey: "requirement:bite_registration", requirementKey: "bite", label: "Bite registration", state: completeDenture ? "missing" : "present", confidenceBand: "high", reasonCode: completeDenture ? "required_evidence_absent" : "present", evidenceIds: completeDenture ? ["evidence:source-02", "evidence:source-03"] : ["evidence:source-04"], evidenceRegions: evidenceRegions(completeDenture ? ["evidence:source-02", "evidence:source-03"] : ["evidence:source-04"]), required: true, regions: [] }
  ];
  const qualityFindings = [
    { itemKey: "quality:working_evidence", requirementKey: "working_evidence_quality", label: "Working evidence quality", state: definition.caseType === "single_crown" ? "observed" : "not_observed", confidenceBand: "high", reasonCode: definition.caseType === "single_crown" ? "visible_void" : "not_observed", evidenceIds: ["evidence:source-02"], evidenceRegions: evidenceRegions(["evidence:source-02"], { x: 360, y: 310, width: 180, height: 170 }), required: true, regions: [{ x: 360, y: 310, width: 180, height: 170 }] }
  ];
  const crossChecks = [
    { itemKey: "cross_check:rx_physical", requirementKey: "rx_physical_consistency", label: "Rx and physical evidence", state: deliberateState, confidenceBand: "high", reasonCode: deliberateState, evidenceIds: ["evidence:source-01", "evidence:source-02"], evidenceRegions: evidenceRegions(["evidence:source-01", "evidence:source-02"]), required: true, regions: [] }
  ];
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
    fieldSuggestions: [
      { fieldKey: "tooth_or_arch", label: "Tooth or arch", value: definition.caseType === "complete_denture" ? "Upper and lower arches" : definition.caseType === "partial_denture" ? "Upper arch" : definition.caseType === "single_crown" ? "30" : "19", evidenceIds: ["evidence:source-01"], evidenceRegions: evidenceRegions(["evidence:source-01"], { x: 110, y: 180, width: 390, height: 100 }), confidenceBand: "high", required: true, regions: [{ x: 110, y: 180, width: 390, height: 100 }] },
      { fieldKey: "restoration", label: "Restoration", value: definition.caseType.replaceAll("_", " "), evidenceIds: ["evidence:source-01", "evidence:source-02"], evidenceRegions: evidenceRegions(["evidence:source-01", "evidence:source-02"], { x: 100, y: 300, width: 430, height: 110 }), confidenceBand: "high", required: true, regions: [{ x: 100, y: 300, width: 430, height: 110 }] }
    ],
    qualityFindings,
    crossChecks,
    review: { status: "requires_human_review", requirements, issues: [] },
    telemetry: { providerLabel: "openai", modelLabel: "bounded-browser-proof", durationMs: 120 },
    evaluationBaseline: {
      schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
      fixtureVersion: definition.assetVersion,
      promptVersion: "caseproof.syntheticDentalEvidencePrompt.v5",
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

async function installApiRoutes(page, apiRequests) {
  await page.route("http://localhost:8788/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    apiRequests.push(url.pathname);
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
