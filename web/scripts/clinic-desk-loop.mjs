// Clinic desk loop browser check (readiness Stage 1).
//
// A coordinator (user A) creates a fictional CDL case at CDL in one browser
// context. A second, distinct operator (user B) in an isolated context opens it,
// receives it ("Receive + close" or "Receive + rework"), refreshes, and sees the
// correct status, direction, timestamps, and Sync / Activity history. The
// coordinator then refreshes and sees the same result. Each receive runs twice:
// once with optional tracking responding (a stubbed, valid receipt) and once with
// optional tracking unavailable (held pending, with the receiver's browser clock
// paused so no timer Playwright's clock controls can fire, until the case save
// and visible status complete; the save must also follow the held tracking
// within a real-time bound; then the clock resumes and tracking fails with 503).
//
// Targets only the isolated local synthetic staging stack started by
// scripts/web-sync-caseproof-synthetic-staging.mjs up. Fictional data only.
// Output is step labels and PASS lines; case values, actor ids, and tokens are
// never printed. A failure screenshot is written only under $RUNNER_TEMP and is
// never uploaded.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);

export const DESK_LOOP_STAGING_LABEL = "ccm-caseproof-synthetic-staging";
export const DESK_LOOP_DEFAULT_WEB_URL = "http://localhost:5174";
export const DESK_LOOP_DEFAULT_BACKEND_URL = "http://localhost:8789";
export const DESK_LOOP_TRACKING_PATH = "/v1/improvement/events/batch";
export const DESK_LOOP_TRACKING_SCHEMA_VERSION = "ccm.improvementEventBatch.v1";
const SESSION_STORAGE_KEY = "clinic-case-manager-web-oidc-session";
const ACTION_TIMEOUT_MS = 20_000;
const REACHABILITY_TIMEOUT_MS = 5_000;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);
const SUPPORTED_CHANNELS = new Set(["", "chrome"]);
/** Real-time bound on a receive while the receiver's browser clock is paused. */
const PAUSED_RECEIVE_TIMEOUT_MS = 10_000;
/**
 * Real-time (Node) bound from the first held optional tracking request of a
 * receive to its case save request. Independent of the browser clock, so it also
 * catches a fallback on a timer source the paused clock does not control.
 */
export const DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS = 500;
/**
 * Real-time (Node) bound from the successful case save response to the visible
 * receive status while tracking is held. Covers a fallback placed after the save
 * (before the status is published) on a timer source the paused clock does not
 * control. Includes the status poll interval.
 */
export const DESK_LOOP_STATUS_AFTER_SAVE_MAX_MS = 750;

export const DESK_LOOP_SCENARIOS = Object.freeze([
  Object.freeze({
    key: "close-tracking-responding",
    title: "Receive + close with optional tracking responding",
    action: "Receive + close",
    status: "completed",
    statusLabel: "Completed",
    tracking: "responding"
  }),
  Object.freeze({
    key: "rework-tracking-responding",
    title: "Receive + rework with optional tracking responding",
    action: "Receive + rework",
    status: "rework",
    statusLabel: "Rework",
    tracking: "responding"
  }),
  Object.freeze({
    key: "close-tracking-unavailable",
    title: "Receive + close with optional tracking unavailable",
    action: "Receive + close",
    status: "completed",
    statusLabel: "Completed",
    tracking: "unavailable"
  }),
  Object.freeze({
    key: "rework-tracking-unavailable",
    title: "Receive + rework with optional tracking unavailable",
    action: "Receive + rework",
    status: "rework",
    statusLabel: "Rework",
    tracking: "unavailable"
  })
]);

export class DeskLoopConfigError extends Error {}

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function loopbackOrigin(name, value, fallback) {
  const raw = trim(value) || fallback;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new DeskLoopConfigError(`${name} is not a valid URL.`);
  }
  if (url.protocol !== "http:" || !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new DeskLoopConfigError(`${name} must be an http loopback origin (localhost or 127.0.0.1).`);
  }
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new DeskLoopConfigError(`${name} must be a bare origin.`);
  }
  return url.origin;
}

/** Validates the environment. Throws DeskLoopConfigError with a printable reason. */
export function resolveDeskLoopConfig(env = process.env) {
  if (trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL) !== DESK_LOOP_STAGING_LABEL) {
    throw new DeskLoopConfigError(
      `Set CASEPROOF_SYNTHETIC_STAGING_LABEL exactly to ${DESK_LOOP_STAGING_LABEL}; this check only targets the isolated synthetic staging stack.`
    );
  }
  if (trim(env.NODE_ENV).toLowerCase() === "production") {
    throw new DeskLoopConfigError("This check refuses NODE_ENV=production.");
  }
  const channel = trim(env.CLINIC_DESK_LOOP_BROWSER_CHANNEL).toLowerCase();
  if (!SUPPORTED_CHANNELS.has(channel)) {
    throw new DeskLoopConfigError(
      "CLINIC_DESK_LOOP_BROWSER_CHANNEL must be unset (managed Chromium) or chrome."
    );
  }
  const webOrigin = loopbackOrigin("CLINIC_DESK_LOOP_WEB_URL", env.CLINIC_DESK_LOOP_WEB_URL, DESK_LOOP_DEFAULT_WEB_URL);
  const backendOrigin = loopbackOrigin(
    "CLINIC_DESK_LOOP_BACKEND_URL",
    env.CLINIC_DESK_LOOP_BACKEND_URL,
    DESK_LOOP_DEFAULT_BACKEND_URL
  );
  if (webOrigin === backendOrigin) {
    throw new DeskLoopConfigError("The web and backend origins must differ.");
  }
  const runnerTemp = trim(env.RUNNER_TEMP);
  return Object.freeze({
    webOrigin,
    backendOrigin,
    channel: channel || null,
    failureScreenshotDir: runnerTemp ? join(runnerTemp, "clinic-desk-loop") : null
  });
}

/** Fictional, uniquely identifiable case values for one scenario. */
export function buildFictionalDeskCase(runTag, index) {
  assert.match(runTag, /^[A-Z0-9]{6}$/u, "Run tag must be six uppercase letters or digits.");
  assert.ok(Number.isSafeInteger(index) && index >= 1 && index <= 9, "Scenario index must be 1-9.");
  const digits = String(1000 + ((parseInt(runTag.slice(0, 4), 36) * 7 + index) % 9000)).padStart(4, "0");
  return Object.freeze({
    patientIdentifier: `DESKLOOP ${runTag}${index}, Q${digits}`,
    providerName: "Dr. Fictional Deskloop",
    doctorCaseId: `DL-${runTag}-${index}`,
    caseType: "Single Crown"
  });
}

export function newRunTag(bytes = randomBytes(6)) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(bytes.subarray(0, 6), (byte) => alphabet[byte % alphabet.length]).join("");
}

/**
 * Counts the events in an optional-tracking batch body, or returns null when
 * the body is not a well-formed batch.
 */
export function trackingBatchEventCount(postData) {
  let parsed;
  try {
    parsed = JSON.parse(postData ?? "");
  } catch {
    return null;
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.schemaVersion !== DESK_LOOP_TRACKING_SCHEMA_VERSION ||
    !Array.isArray(parsed.events) ||
    parsed.events.length === 0
  ) {
    return null;
  }
  return parsed.events.length;
}

/**
 * The events (eventType, workflow, workflowRunId) of an optional-tracking
 * batch body, or null when the body is not a well-formed batch.
 */
export function trackingBatchEvents(postData) {
  if (trackingBatchEventCount(postData) === null) return null;
  return JSON.parse(postData).events.map((event) => ({
    eventType: typeof event?.eventType === "string" ? event.eventType : null,
    workflow: typeof event?.workflow === "string" ? event.workflow : null,
    workflowRunId: typeof event?.workflowRunId === "string" ? event.workflowRunId : null
  }));
}

/**
 * The improvement event types one successful web receive records (App.tsx
 * receiveCase): workflow_started before the case save, then the status event
 * and workflow_completed after it. The transport may batch and resend them in
 * any number of requests.
 */
export function receiveTrackingEventTypes(status) {
  assert.ok(status === "completed" || status === "rework", "Receive status must be completed or rework.");
  return Object.freeze([
    "workflow_started",
    status === "rework" ? "case_rework_recorded" : "case_status_changed",
    "workflow_completed"
  ]);
}

/**
 * Finds the receive's case_management run among tracking batches (a run id
 * not in priorRunIds that posted workflow_started) and lists the expected
 * receive event types it has not posted yet, across every batch.
 */
export function receiveTrackingProgress(batches, { status, priorRunIds }) {
  const expected = receiveTrackingEventTypes(status);
  const posted = new Map();
  for (const events of batches) {
    for (const event of events ?? []) {
      if (event?.workflow !== "case_management" || !event.workflowRunId || priorRunIds.has(event.workflowRunId)) continue;
      if (!posted.has(event.workflowRunId)) posted.set(event.workflowRunId, new Set());
      posted.get(event.workflowRunId).add(event.eventType);
    }
  }
  const runIds = [...posted.keys()].filter((runId) => posted.get(runId).has("workflow_started"));
  assert.ok(runIds.length <= 1, "More than one new case workflow posted optional tracking during the receive.");
  const types = runIds.length === 1 ? posted.get(runIds[0]) : new Set();
  return { runId: runIds[0] ?? null, missing: expected.filter((type) => !types.has(type)) };
}

/**
 * Real-time milliseconds from the earliest optional tracking request held
 * before the case save request to that save request, or null when no tracking
 * request was held before it. Both times are Node performance.now() readings.
 */
export function heldTrackingToSaveMs(heldAts, saveIssuedAt) {
  assert.ok(Number.isFinite(saveIssuedAt), "The case save request time is missing.");
  const before = heldAts.filter((heldAt) => Number.isFinite(heldAt) && heldAt <= saveIssuedAt);
  return before.length === 0 ? null : saveIssuedAt - Math.min(...before);
}

/** A valid receipt for a batch of eventCount events: every event accepted. */
export function trackingReceiptFor(eventCount) {
  assert.ok(Number.isSafeInteger(eventCount) && eventCount > 0, "Receipt needs a positive event count.");
  return {
    schemaVersion: DESK_LOOP_TRACKING_SCHEMA_VERSION,
    accepted: eventCount,
    duplicates: 0,
    expiredPruned: 0
  };
}

/**
 * Checks the per-case audit trail: exactly one create by the coordinator and
 * one update by the receiver, both with the operator role. Messages never
 * include actor ids.
 */
export function assertDeskLoopAudit(events, { creatorId, receiverId }) {
  assert.ok(Array.isArray(events), "Audit API did not return an event list.");
  assert.notEqual(creatorId, receiverId, "Coordinator and receiver must be distinct actors.");
  const creates = events.filter((event) => event?.action === "create");
  const updates = events.filter((event) => event?.action === "update");
  assert.equal(events.length, 2, "Audit trail should hold exactly the create and the receive update.");
  assert.equal(creates.length, 1, "Audit trail should hold exactly one create.");
  assert.equal(updates.length, 1, "Audit trail should hold exactly one update.");
  assert.ok(creates[0].actorId === creatorId, "Create audit entry is not attributed to the coordinator.");
  assert.ok(updates[0].actorId === receiverId, "Update audit entry is not attributed to the receiver.");
  assert.equal(creates[0].role, "operator", "Create audit entry does not carry the operator role.");
  assert.equal(updates[0].role, "operator", "Update audit entry does not carry the operator role.");
  for (const field of ["status", "direction", "receivedFromCdlAt"]) {
    assert.ok(
      Array.isArray(updates[0].changedFields) && updates[0].changedFields.includes(field),
      `Update audit entry does not list ${field} as changed.`
    );
  }
}

/**
 * Checks the received case as the API returns it after the receive.
 */
export function assertReceivedCase(envelope, { status, receiverId, notBefore, notAfter }) {
  const record = envelope?.record;
  const sync = envelope?.sync;
  assert.ok(record && sync, "Case API did not return a case envelope.");
  assert.equal(record.status, status, "Saved status does not match the receive action.");
  assert.equal(record.direction, "Incoming", "Saved direction is not Incoming.");
  const receivedAt = Date.parse(record.receivedFromCdlAt ?? "");
  assert.ok(Number.isFinite(receivedAt), "Saved case has no receipt timestamp.");
  assert.ok(
    receivedAt >= notBefore - 60_000 && receivedAt <= notAfter + 60_000,
    "Saved receipt timestamp is outside the receive window."
  );
  if (status === "completed") {
    assert.equal(record.completedAt, record.receivedFromCdlAt, "Completed case should be completed at receipt.");
  } else {
    assert.equal(record.completedAt, null, "A rework case must not carry a completion timestamp.");
  }
  assert.equal(sync.syncVersion, 2, "Receive should be the second saved version.");
  assert.ok(sync.updatedByUserId === receiverId, "Saved case is not attributed to the receiver.");
  assert.equal(sync.deletedAt, null, "Received case must stay active.");
}

/** Removes every known sensitive value from a message before it is printed. */
export function redactDeskLoopMessage(message, sensitiveValues) {
  let text = String(message ?? "");
  const values = [...sensitiveValues].filter((value) => typeof value === "string" && value.length >= 4);
  values.sort((left, right) => right.length - left.length);
  for (const value of values) text = text.split(value).join("[redacted]");
  text = text.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/gu, "[redacted-token]");
  text = text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[redacted-email]");
  text = text.replace(/\bsynthetic[-_:][a-z0-9_:-]+/giu, "[redacted-actor]");
  return text.split("\n")[0].slice(0, 300);
}

// ---------------------------------------------------------------------------
// Browser helpers
// ---------------------------------------------------------------------------

const sensitive = new Set();

function step(label) {
  process.stdout.write(`Clinic desk loop: ${label}\n`);
}

function pass(label) {
  process.stdout.write(`PASS ${label}\n`);
}

async function delay(ms) {
  await new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

export async function waitFor(predicate, message, timeout = ACTION_TIMEOUT_MS) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      if (await predicate()) return;
    } catch (error) {
      lastError = error;
    }
    await delay(150);
  }
  const error = new Error(`${message} (timed out)`);
  error.cause = lastError;
  throw error;
}

export async function waitForVisible(locator, message, timeout = ACTION_TIMEOUT_MS) {
  try {
    await locator.waitFor({ state: "visible", timeout });
  } catch {
    throw new Error(`${message} (not visible)`);
  }
  return locator;
}

async function textOf(locator) {
  if ((await locator.count()) === 0) return null;
  return ((await locator.first().textContent()) ?? "").trim();
}

// The status counts only when the pill is actually rendered (non-empty box, not
// hidden): a matching string in an invisible case detail must not pass.
async function headerStatus(page) {
  const pill = page.locator(".page-header .status-cluster .status-pill").first();
  if ((await pill.count()) === 0 || !(await pill.isVisible())) return null;
  return ((await pill.textContent()) ?? "").trim();
}

async function detailFieldValue(page, sectionLabel, fieldLabel) {
  return page.evaluate(
    ({ sectionLabel: section, fieldLabel: label }) => {
      const root = document.querySelector(`section[aria-label="${section}"]`);
      if (!root) return null;
      for (const field of root.querySelectorAll(".detail-field")) {
        const name = field.querySelector("span")?.textContent?.trim();
        if (name === label) return field.querySelector("strong")?.textContent?.trim() ?? null;
      }
      return null;
    },
    { sectionLabel, fieldLabel }
  );
}

async function timelineStep(page, label) {
  return page.evaluate((stepLabel) => {
    for (const step of document.querySelectorAll(".case-timeline .timeline-step")) {
      const spans = step.querySelectorAll(":scope > span");
      const name = spans[1]?.textContent?.trim();
      if (name !== stepLabel) continue;
      const state = [...step.classList].find((name) => name.startsWith("timeline-step--"))?.slice("timeline-step--".length) ?? null;
      return { state, value: step.querySelector("strong")?.textContent?.trim() ?? null };
    }
    return null;
  }, label);
}

async function activitySummary(page) {
  return page.evaluate(() => {
    const band = [...document.querySelectorAll("section.content-band")].find(
      (section) => section.querySelector(".section-heading h2")?.textContent?.trim() === "Sync / Activity"
    );
    if (!band) return null;
    return {
      countLabel: band.querySelector(".section-heading span")?.textContent?.trim() ?? null,
      actions: [...band.querySelectorAll(".activity-list > div > strong")].map((node) => node.textContent?.trim() ?? ""),
      warning: band.querySelector(".activity-warning")?.textContent?.trim() ?? null
    };
  });
}

export async function readVerifiedSession(page) {
  return page.evaluate((key) => {
    try {
      return JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  }, SESSION_STORAGE_KEY);
}

/**
 * Synthetic OIDC sign-in (same flow as the CaseProof synthetic staging browser
 * smoke): the role link picks the role claim; identityRole, when set, picks a
 * different synthetic subject for that same role.
 */
export async function signIn(page, config, role, identityRole) {
  await page.goto(config.webOrigin, { waitUntil: "domcontentloaded" });
  await (await waitForVisible(page.getByRole("button", { name: "Sign in", exact: true }), "Sign-in button")).click();
  await chooseSyntheticRole(page, config, role, identityRole);
  await page.waitForURL(
    (url) => url.origin === config.webOrigin && url.pathname === "/",
    { timeout: ACTION_TIMEOUT_MS }
  );
  await waitForVisible(page.getByRole("button", { name: "New Case", exact: true }), "Operator New Case action");
  let session = null;
  await waitFor(async () => {
    session = await readVerifiedSession(page);
    return session?.backendVerified === true;
  }, "Backend-verified OIDC session");
  assert.equal(session.authMode, "oidc", "Session is not OIDC.");
  assert.equal(session.role, role, "Session role does not match the requested role.");
  assert.ok(typeof session.userId === "string" && session.userId.length > 0, "Verified actor id is missing.");
  assert.ok(typeof session.accessToken === "string" && session.accessToken.length > 0, "Access token is missing.");
  sensitive.add(session.userId);
  sensitive.add(session.accessToken);
  if (session.email) sensitive.add(session.email);
  return { userId: session.userId, accessToken: session.accessToken };
}

export async function chooseSyntheticRole(page, config, role, identityRole) {
  const roleLink = await waitForVisible(
    page.getByRole("link", { name: `Sign in as ${role}`, exact: true }),
    "Synthetic OIDC role link"
  );
  if (identityRole) {
    const href = await roleLink.getAttribute("href");
    assert.ok(href, "Synthetic OIDC role link did not expose an OIDC URL.");
    const distinctActorUrl = new URL(href, config.backendOrigin);
    distinctActorUrl.searchParams.set("identity_role", identityRole);
    await page.goto(distinctActorUrl.toString(), { waitUntil: "domcontentloaded" });
  } else {
    await roleLink.click();
  }
}

async function backendJson(context, config, actor, path) {
  const response = await context.request.get(`${config.backendOrigin}${path}`, {
    headers: { authorization: `Bearer ${actor.accessToken}` },
    timeout: ACTION_TIMEOUT_MS
  });
  assert.equal(response.status(), 200, `Backend read failed for ${path.replace(/[0-9a-f-]{36}/giu, ":id")}.`);
  return response.json();
}

function isTrackingUrl(config, value) {
  const url = new URL(value);
  return url.origin === config.backendOrigin && url.pathname === DESK_LOOP_TRACKING_PATH;
}

/**
 * Routes optional tracking in one browser context. The Compose stack disables
 * tracking server-side, so "responding" is a stubbed valid receipt; "hold"
 * leaves requests pending until release(); "fail" answers 503. No tracking
 * request reaches the backend.
 */
async function installTrackingRoute(context, config, initialMode) {
  const cors = {
    "access-control-allow-origin": config.webOrigin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-max-age": "60",
    vary: "Origin"
  };
  const state = {
    mode: initialMode,
    posts: 0,
    receipts: 0,
    malformed: 0,
    unavailableResponses: 0,
    batches: [],
    held: [],
    abortedWhileHeld: 0,
    settled: 0,
    clientAborted: new Set()
  };
  const isTrackingPost = (request) => request.method() === "POST" && isTrackingUrl(config, request.url());
  context.on("requestfinished", (request) => {
    if (isTrackingPost(request)) state.settled += 1;
  });
  context.on("requestfailed", (request) => {
    if (!isTrackingPost(request)) return;
    state.settled += 1;
    state.clientAborted.add(request);
  });
  await context.route((url) => isTrackingUrl(config, url.toString()), async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      const requestedHeaders = (await request.headerValue("access-control-request-headers").catch(() => null)) ?? "";
      await route
        .fulfill({
          status: 204,
          headers: requestedHeaders ? { ...cors, "access-control-allow-headers": requestedHeaders } : cors
        })
        .catch(() => {});
      return;
    }
    if (request.method() !== "POST") {
      await route.abort().catch(() => {});
      return;
    }
    state.posts += 1;
    const events = trackingBatchEvents(request.postData());
    if (events === null) state.malformed += 1;
    else state.batches.push(events);
    if (state.mode === "responding") {
      if (events === null) {
        await route.fulfill({ status: 400, headers: cors, contentType: "application/json", body: "{\"error\":\"invalid_improvement_event_batch\"}" }).catch(() => {});
        return;
      }
      state.receipts += 1;
      await route
        .fulfill({ status: 202, headers: cors, contentType: "application/json", body: JSON.stringify(trackingReceiptFor(events.length)) })
        .catch(() => {});
      return;
    }
    if (state.mode === "hold") {
      state.held.push({ route, request, heldAt: performance.now() });
      return;
    }
    state.unavailableResponses += 1;
    await route
      .fulfill({ status: 503, headers: cors, contentType: "application/json", body: "{\"error\":\"improvement_store_unavailable\"}" })
      .catch(() => {});
  });
  state.runIds = () => new Set(state.batches.flatMap((events) => events.map((event) => event.workflowRunId)));
  state.pendingHeld = () => state.held.filter(({ request }) => !state.clientAborted.has(request)).length;
  state.release = async () => {
    state.mode = "fail";
    const held = state.held.splice(0);
    for (const { route, request } of held) {
      try {
        await route.fulfill({
          status: 503,
          headers: cors,
          contentType: "application/json",
          body: "{\"error\":\"improvement_store_unavailable\"}"
        });
        if (state.clientAborted.has(request)) state.abortedWhileHeld += 1;
      } catch {
        state.abortedWhileHeld += 1;
      }
    }
    return held.length;
  };
  return state;
}

export async function newContext(browser) {
  return browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: "block" });
}

async function createCaseAsCoordinator(page, config, fictional) {
  await (await waitForVisible(page.getByRole("button", { name: "New Case", exact: true }), "New Case action")).click();
  await page.waitForURL((url) => url.pathname === "/cases/new", { timeout: ACTION_TIMEOUT_MS });
  // The case form grid is a fieldset (disabled while a saved draft offer is pending); match the class only.
  const form = page.locator(".form-grid");
  await waitForVisible(form, "New case form");
  await form.getByLabel("Patient identifier", { exact: true }).fill(fictional.patientIdentifier);
  await form.getByLabel("Provider", { exact: true }).fill(fictional.providerName);
  await form.getByLabel("Doctor case ID", { exact: true }).fill(fictional.doctorCaseId);
  await form.getByLabel("Case type", { exact: true }).fill(fictional.caseType);
  // A <select> wrapped in its <label> folds its option text into the label's
  // accessible name, so select by the label's own leading text instead.
  const labelledSelect = (label) => form.locator(`xpath=.//label[normalize-space(text()[1])="${label}"]/select`);
  await labelledSelect("Status").selectOption("at-CDL");
  const direction = await labelledSelect("Direction").inputValue();
  assert.equal(direction, "Outgoing", "New case should start Outgoing.");
  const createResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).origin === config.backendOrigin &&
      new URL(response.url()).pathname === "/v1/cdl-cases",
    { timeout: ACTION_TIMEOUT_MS }
  );
  // Handled now so a failed click cannot leave it to reject unhandled when the
  // context closes; it is still awaited below on the success path.
  createResponse.catch(() => {});
  await page.locator(".form-actions").getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await createResponse).status(), 201, "Coordinator case create was not accepted.");
  await page.waitForURL((url) => /^\/cases\/[0-9a-f-]{36}$/u.test(url.pathname), { timeout: ACTION_TIMEOUT_MS });
  const caseId = decodeURIComponent(new URL(page.url()).pathname.slice("/cases/".length));
  await waitFor(async () => (await headerStatus(page)) === "At CDL", "Coordinator sees the new case At CDL");
  assert.equal(await textOf(page.locator(".page-header h1")), fictional.patientIdentifier, "Coordinator detail shows a different patient.");
  return caseId;
}

async function openCase(page, config, caseId) {
  await page.goto(`${config.webOrigin}/cases/${encodeURIComponent(caseId)}`, { waitUntil: "domcontentloaded" });
  await waitFor(async () => (await textOf(page.locator(".page-header h1"))) !== null && (await headerStatus(page)) !== null, "Case detail loaded");
}

async function assertDetailAfterReceive(page, scenario, fictional, label) {
  await waitFor(async () => (await headerStatus(page)) === scenario.statusLabel, `${label} status ${scenario.statusLabel}`);
  assert.equal(await textOf(page.locator(".page-header h1")), fictional.patientIdentifier, `${label} shows a different patient.`);
  const overview = await page.locator(".page-header p").first().textContent();
  assert.ok((overview ?? "").includes(fictional.doctorCaseId), `${label} does not show the case's doctor case ID.`);
  for (const action of ["Receive + close", "Receive + rework"]) {
    assert.equal(
      await page.getByRole("button", { name: action, exact: true }).count(),
      0,
      `${label} still offers ${action} after receipt.`
    );
  }
  assert.equal(await detailFieldValue(page, "Case overview", "Direction"), "Incoming", `${label} direction is not Incoming.`);
  const received = await timelineStep(page, "Received from CDL");
  const completed = await timelineStep(page, "Completed");
  assert.ok(received && completed, `${label} timeline is missing receipt or completion milestones.`);
  assert.notEqual(received.state, "missing", `${label} shows no receipt timestamp.`);
  assert.ok(received.value && received.value !== "Not set", `${label} receipt timestamp is not rendered.`);
  if (scenario.status === "completed") {
    assert.equal(received.state, "done", `${label} receipt milestone should be done.`);
    assert.equal(completed.state, "done", `${label} shows no completion timestamp.`);
    assert.ok(completed.value && completed.value !== "Not set", `${label} completion timestamp is not rendered.`);
  } else {
    assert.equal(received.state, "current", `${label} receipt milestone should be current for rework.`);
    assert.equal(completed.state, "missing", `${label} shows a completion timestamp for rework.`);
    assert.equal(completed.value, "Not set", `${label} renders a completion timestamp for rework.`);
  }
  let activity = null;
  await waitFor(async () => {
    activity = await activitySummary(page);
    return activity?.countLabel === "2 events";
  }, `${label} Sync / Activity shows two events`);
  assert.equal(activity.warning, null, `${label} could not load activity.`);
  assert.equal(activity.actions.filter((action) => action === "Web user created case").length, 1, `${label} history lacks the create entry.`);
  assert.equal(activity.actions.filter((action) => action === "Web user updated case").length, 1, `${label} history lacks the receive update entry.`);
}

async function runScenario(browser, coordinator, config, scenario, index, runTag) {
  const fictional = buildFictionalDeskCase(runTag, index);
  for (const value of Object.values(fictional)) sensitive.add(value);
  step(`${scenario.title}: coordinator creates a fictional case at CDL`);
  await coordinator.page.goto(config.webOrigin, { waitUntil: "domcontentloaded" });
  const caseId = await createCaseAsCoordinator(coordinator.page, config, fictional);
  sensitive.add(caseId);

  const receiverContext = await newContext(browser);
  receiverContext.setDefaultTimeout(ACTION_TIMEOUT_MS);
  // Fake browser clock for the whole receiver context, installed before its
  // first navigation so every page script (and the app's tracking deadline)
  // uses it. It runs at real-time rate until the receive pauses it.
  await receiverContext.clock.install();
  const receiverPage = await receiverContext.newPage();
  const pageErrors = [];
  receiverPage.on("pageerror", () => pageErrors.push(1));
  try {
    // Unavailable tracking answers 503 throughout; only the receive itself is
    // held pending, so the ordering proof covers exactly the receive's calls.
    const tracking = await installTrackingRoute(
      receiverContext,
      config,
      scenario.tracking === "responding" ? "responding" : "fail"
    );
    step(`${scenario.title}: second operator signs in`);
    const receiver = await signIn(receiverPage, config, "operator", "viewer");
    assert.ok(receiver.userId !== coordinator.actor.userId, "Second operator resolved to the coordinator's actor id.");

    step(`${scenario.title}: second operator opens the case and receives it`);
    await openCase(receiverPage, config, caseId);
    assert.equal(await headerStatus(receiverPage), "At CDL", "Second operator does not see the case At CDL.");
    assert.equal(await textOf(receiverPage.locator(".page-header h1")), fictional.patientIdentifier, "Second operator opened a different case.");
    const receiveButton = await waitForVisible(
      receiverPage.getByRole("button", { name: scenario.action, exact: true }),
      `${scenario.action} action`
    );
    const errorsBefore = pageErrors.length;
    const abortedBefore = tracking.clientAborted.size;
    const priorRunIds = tracking.runIds();
    const receiveTracking = () => receiveTrackingProgress(tracking.batches, { status: scenario.status, priorRunIds });
    const receiveTrackingSettled = () => receiveTracking().missing.length === 0 && tracking.settled === tracking.posts;
    const unavailable = scenario.tracking === "unavailable";
    let pausedAt = null;
    if (unavailable) {
      // Freeze the page timer sources Playwright's clock controls
      // (setTimeout/setInterval, requestAnimationFrame/requestIdleCallback,
      // Date, performance, AbortSignal.timeout) before the click. Held tracking
      // then cannot time out, and a receive that waits on tracking or on one of
      // those timers cannot reach its save. The jump to the pause point happens
      // before the receive starts, so it advances nothing the receive schedules.
      // The paused clock does NOT control scheduler.postTask delays, Web
      // Animations or CSS animation events, MessageChannel/postMessage loops, or
      // Worker timers; a fallback on those is caught only by the real-time
      // bound below (DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS), so a fallback
      // shorter than that bound would go unnoticed.
      const pageNow = await receiverPage.evaluate(() => Date.now());
      await receiverContext.clock.pauseAt(pageNow + 1_000);
      pausedAt = await receiverPage.evaluate(() => Date.now());
      tracking.mode = "hold";
    }
    const putResponse = receiverPage.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        new URL(response.url()).origin === config.backendOrigin &&
        new URL(response.url()).pathname === `/v1/cdl-cases/${caseId}`,
      { timeout: unavailable ? PAUSED_RECEIVE_TIMEOUT_MS : ACTION_TIMEOUT_MS }
    );
    // Handled now so a failed click cannot leave it to reject unhandled when the
    // context closes; it is still awaited below on the success path.
    putResponse.catch(() => {});
    let saveIssuedAt = null;
    const onSaveRequest = (request) => {
      if (
        saveIssuedAt === null &&
        request.method() === "PUT" &&
        new URL(request.url()).origin === config.backendOrigin &&
        new URL(request.url()).pathname === `/v1/cdl-cases/${caseId}`
      ) {
        saveIssuedAt = performance.now();
      }
    };
    receiverPage.on("request", onSaveRequest);
    const startedAt = Date.now();
    await receiveButton.click();
    let put;
    try {
      put = await putResponse;
    } catch (error) {
      if (!unavailable) throw error;
      throw new Error(
        "The receive save was not sent while optional tracking was held and browser timers were paused; Receive waits on optional tracking or a timer.",
        { cause: error }
      );
    }
    const saveRespondedAt = performance.now();
    receiverPage.off("request", onSaveRequest);
    assert.equal(put.status(), 200, "Receive save was not accepted.");
    if (unavailable) {
      // Real-time check, independent of the browser clock: the save must
      // follow the receive's held tracking promptly.
      const heldToSaveMs = heldTrackingToSaveMs(tracking.held.map(({ heldAt }) => heldAt), saveIssuedAt);
      assert.ok(
        heldToSaveMs === null || heldToSaveMs <= DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS,
        `The receive save was sent ${Math.round(heldToSaveMs ?? 0)} ms (real time) after optional tracking was held, over the ${DESK_LOOP_SAVE_AFTER_HELD_TRACKING_MAX_MS} ms bound; Receive waits on optional tracking or a real-time fallback.`
      );
      const browserNow = () => receiverPage.evaluate(() => Date.now());
      const sentAt = JSON.parse(put.request().postData() ?? "null")?.record?.receivedFromCdlAt;
      assert.equal(sentAt, new Date(pausedAt).toISOString(), "The receive save was built after the browser clock advanced.");
      assert.equal(await browserNow(), pausedAt, "The browser clock advanced before the receive save completed.");
      try {
        await waitFor(
          async () => (await headerStatus(receiverPage)) === scenario.statusLabel,
          `Visible status ${scenario.statusLabel} after receive`,
          PAUSED_RECEIVE_TIMEOUT_MS
        );
      } catch (error) {
        throw new Error(
          `Visible status ${scenario.statusLabel} did not appear while optional tracking was held and browser timers were paused.`,
          { cause: error }
        );
      }
      const saveToStatusMs = performance.now() - saveRespondedAt;
      assert.ok(
        saveToStatusMs <= DESK_LOOP_STATUS_AFTER_SAVE_MAX_MS,
        `The visible status appeared ${Math.round(saveToStatusMs)} ms (real time) after the receive save succeeded, over the ${DESK_LOOP_STATUS_AFTER_SAVE_MAX_MS} ms bound; Receive delays its status on optional tracking or a real-time fallback.`
      );
      await waitFor(
        async () => receiveTracking().missing.length === 0,
        "Every receive optional tracking event was posted while tracking was held",
        PAUSED_RECEIVE_TIMEOUT_MS
      );
      assert.equal(await browserNow(), pausedAt, "The browser clock advanced before the visible status completed.");
      assert.ok(tracking.pendingHeld() >= 1, "The visible status did not complete while optional tracking was still pending.");
      assert.equal(tracking.settled, tracking.posts - tracking.held.length, "A held optional tracking request settled before it was released.");
      assert.equal(tracking.clientAborted.size - abortedBefore, 0, "Optional tracking was abandoned before the visible status completed.");
      pass(
        `${scenario.title}: case save and visible status completed while optional tracking was held and browser timers were paused ` +
          `(save ${heldToSaveMs === null ? "sent before any tracking was held" : `sent ${Math.round(heldToSaveMs)} ms real time after tracking was held`}; ` +
          `status ${Math.round(saveToStatusMs)} ms after the save)`
      );
      await receiverContext.clock.resume();
      const heldCount = await tracking.release();
      assert.ok(heldCount >= 1, "No held optional tracking request to fail.");
      assert.equal(tracking.abortedWhileHeld, 0, "A held optional tracking request timed out before it was failed.");
      await waitFor(async () => receiveTrackingSettled(), "Every optional tracking request of the receive finished");
      assert.equal(tracking.clientAborted.size - abortedBefore, 0, "An optional tracking request was abandoned instead of answered.");
      assert.equal(await receiverPage.getByText("Receive failed", { exact: false }).count(), 0, "Receive showed a failure after tracking failed.");
      assert.equal(await headerStatus(receiverPage), scenario.statusLabel, "Status changed after optional tracking failed.");
      pass(`${scenario.title}: optional tracking failed with 503 after the receive without affecting it`);
    } else {
      await waitFor(async () => (await headerStatus(receiverPage)) === scenario.statusLabel, `Visible status ${scenario.statusLabel} after receive`);
      await waitFor(async () => receiveTrackingSettled(), "Every optional tracking request of the receive finished");
      assert.equal(tracking.receipts, tracking.posts, "Not every optional tracking request got a receipt.");
      assert.equal(tracking.clientAborted.size - abortedBefore, 0, "An optional tracking request was abandoned instead of answered.");
      pass(`${scenario.title}: optional tracking responded with valid receipts`);
    }
    assert.equal(tracking.malformed, 0, "Optional tracking sent a malformed batch.");
    const finishedAt = Date.now();
    assert.equal(pageErrors.length, errorsBefore, "The receive raised an uncaught page error.");

    step(`${scenario.title}: second operator refreshes`);
    await receiverPage.reload({ waitUntil: "domcontentloaded" });
    await assertDetailAfterReceive(receiverPage, scenario, fictional, "Second operator after refresh");
    pass(`${scenario.title}: second operator sees status, direction, timestamps, and history after refresh`);

    step(`${scenario.title}: audit and saved case attribute create and receive to distinct actors`);
    const saved = await backendJson(receiverContext, config, receiver, `/v1/cdl-cases/${caseId}`);
    assertReceivedCase(saved, {
      status: scenario.status,
      receiverId: receiver.userId,
      notBefore: startedAt,
      notAfter: finishedAt
    });
    assert.equal(saved.record.patientIdentifier, fictional.patientIdentifier, "Saved case lost its patient identifier.");
    assert.equal(saved.record.doctorCaseId, fictional.doctorCaseId, "Saved case lost its doctor case ID.");
    const audit = await backendJson(receiverContext, config, receiver, `/v1/audit/cdl-cases/${caseId}`);
    assertDeskLoopAudit(audit?.data, { creatorId: coordinator.actor.userId, receiverId: receiver.userId });
    pass(`${scenario.title}: audit holds one create by the coordinator and one update by the second operator`);

    step(`${scenario.title}: coordinator refreshes`);
    await openCase(coordinator.page, config, caseId);
    await assertDetailAfterReceive(coordinator.page, scenario, fictional, "Coordinator after refresh");
    pass(`${scenario.title}: coordinator sees the received status and history after refresh`);
  } catch (error) {
    // Captured here, before the receiver context closes, so a receiver failure
    // keeps its own screenshot (only when RUNNER_TEMP is set).
    await saveFailureScreenshot(config, receiverPage.isClosed() ? coordinator.page : receiverPage);
    if (error && typeof error === "object") error.deskLoopScreenshotTaken = true;
    throw error;
  } finally {
    await receiverContext.close().catch(() => {});
  }
}

export async function assertReachable(config, fetchImpl = fetch) {
  const targets = [
    { name: "web", url: `${config.webOrigin}/` },
    { name: "backend", url: `${config.backendOrigin}/health` }
  ];
  for (const target of targets) {
    let ok = false;
    try {
      const response = await fetchImpl(target.url, { signal: AbortSignal.timeout(REACHABILITY_TIMEOUT_MS), redirect: "manual" });
      ok = response.status >= 200 && response.status < 400;
    } catch {
      ok = false;
    }
    if (!ok) {
      throw new DeskLoopConfigError(
        `synthetic staging stack not reachable (${target.name} at ${new URL(target.url).origin}). ` +
          "Start it first: node scripts/web-sync-caseproof-synthetic-staging.mjs up"
      );
    }
  }
}

export async function saveFailureScreenshot(config, page, label = "Clinic desk loop") {
  if (!config?.failureScreenshotDir || !page || page.isClosed()) return;
  try {
    mkdirSync(config.failureScreenshotDir, { recursive: true });
    const path = join(config.failureScreenshotDir, `failure-${Date.now()}.png`);
    await page.screenshot({ path, fullPage: true, timeout: 5_000 });
    process.stdout.write(label + ": failure screenshot written under RUNNER_TEMP (not uploaded).\n");
  } catch {
    // Screenshots are optional diagnostics.
  }
}

export async function runClinicDeskLoop(config, { chromium }) {
  const runTag = newRunTag();
  const browser = await chromium.launch({
    headless: true,
    ...(config.channel ? { channel: config.channel } : {})
  });
  let coordinatorPage = null;
  try {
    step(`browser ${config.channel ? "Google Chrome (stable channel)" : "managed Chromium"} ${browser.version()}`);
    const coordinatorContext = await newContext(browser);
    coordinatorContext.setDefaultTimeout(ACTION_TIMEOUT_MS);
    coordinatorPage = await coordinatorContext.newPage();
    step("coordinator signs in");
    const coordinatorActor = await signIn(coordinatorPage, config, "operator");
    pass("coordinator signed in with a backend-verified operator session");
    const coordinator = { context: coordinatorContext, page: coordinatorPage, actor: coordinatorActor };
    for (const [offset, scenario] of DESK_LOOP_SCENARIOS.entries()) {
      await runScenario(browser, coordinator, config, scenario, offset + 1, runTag);
      pass(scenario.title);
    }
  } catch (error) {
    if (!error?.deskLoopScreenshotTaken) await saveFailureScreenshot(config, coordinatorPage);
    throw error;
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function main(env = process.env) {
  let config;
  try {
    config = resolveDeskLoopConfig(env);
    step("checking the isolated synthetic staging stack");
    await assertReachable(config);
  } catch (error) {
    const reason = error instanceof DeskLoopConfigError ? error.message : "configuration check failed";
    process.stderr.write(`Clinic desk loop: FAIL ${reason}\n`);
    return 1;
  }
  try {
    const { chromium } = await import("playwright");
    await runClinicDeskLoop(config, { chromium });
    pass(`clinic desk loop: ${DESK_LOOP_SCENARIOS.length} scenarios with two distinct operators`);
    return 0;
  } catch (error) {
    const message = redactDeskLoopMessage(error?.message ?? "unknown failure", sensitive);
    process.stderr.write(`Clinic desk loop: FAIL ${message}\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  });
}
