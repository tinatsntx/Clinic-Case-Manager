import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { buildCaseProofBrowserSmokePlan } from "./caseproof-synthetic-staging-browser-smoke.mjs";

const currentFile = fileURLToPath(import.meta.url);
const ACTION_TIMEOUT_MS = 20_000;
const SESSION_TIMEOUT_MS = 45 * 60 * 1000;
const READOUT_GRACE_MS = 15 * 60 * 1000;
const MINIMUM_SESSION_REMAINING_MS = SESSION_TIMEOUT_MS + 5 * 60 * 1000;
const EXACT_WEB_ORIGIN = "http://localhost:5174";
const EXACT_BACKEND_ORIGIN = "http://localhost:8789";
const CLAIM_CODE_PATTERN = /^CPTRIAL-[A-Z2-9]{24}$/u;
const AUTH_SESSION_STORAGE_KEY = "clinic-case-manager-web-oidc-session";
const LOCAL_HUMAN_TRIAL_LOCK_PATH = resolve(tmpdir(), "ccm-caseproof-local-human-trial.lock");
const LOCAL_HUMAN_TRIAL_SESSION_NONCE_ENV = "CASEPROOF_LOCAL_TRIAL_SESSION_NONCE";
const LOCAL_HUMAN_TRIAL_PARENT_PID_ENV = "CASEPROOF_LOCAL_TRIAL_PARENT_PID";
const LOCAL_HUMAN_TRIAL_NONCE_PATTERN = /^[a-f0-9]{64}$/u;
export const OBSERVED_TRIAL_ATTESTATION_ITEMS = Object.freeze([
  Object.freeze({
    id: "external-unfamiliar-participant",
    label: "The participant was external to the CaseProof build team and unfamiliar with this trial."
  }),
  Object.freeze({
    id: "participant-controlled-browser",
    label: "The participant controlled the visible browser from Join workspace through Evaluation recorded."
  }),
  Object.freeze({
    id: "visible-guidance-only",
    label: "The participant used the visible in-app guidance without private workflow coaching."
  }),
  Object.freeze({
    id: "synthetic-no-phi",
    label: "The session used synthetic data only and no PHI or real patient identifier was entered."
  })
]);
const PROHIBITED_DEBUG_ENV_KEYS = Object.freeze([
  "DEBUG",
  "DEBUG_COLORS",
  "DEBUG_FD",
  "DEBUG_FILE",
  "NODE_DEBUG",
  "NODE_OPTIONS",
  "PWDEBUG"
]);
const SYNTHETIC_END_SESSION_PATH = "/synthetic-oidc/end-session";
const BACKEND_READ_PATH_LIST = Object.freeze([
  "/health",
  "/synthetic-oidc/.well-known/openid-configuration",
  "/synthetic-oidc/jwks",
  "/synthetic-oidc/authorize",
  "/synthetic-oidc/authorize/complete",
  SYNTHETIC_END_SESSION_PATH,
  "/v1/me",
  "/v1/cdl-cases",
  "/v1/sync/iphone-dashboard",
  "/v1/sync/doctor-contacts",
  "/v1/settings/clinic",
  "/v1/caseproof/account-scopes",
  "/v1/caseproof/lab-directory",
  "/v1/internal/caseproof/runtime-posture",
  "/v1/caseproof/synthetic-trial-workspace",
  "/v1/caseproof/synthetic-trial-workspace/snapshot",
  "/v1/caseproof/synthetic-trial-workspace/invite-preview",
  "/v1/caseproof/synthetic-trial-workspace/invitation",
  "/v1/caseproof/synthetic-trial-workspace/case-summaries",
  "/v1/caseproof/synthetic-trial-workspace/lab-route",
  "/v1/caseproof/synthetic-trial-workspace/onboarding-progress",
  "/v1/caseproof/synthetic-trial-workspace/participant-report-back",
  "/v1/caseproof/synthetic-trial-workspace/report-back",
  "/v1/caseproof/synthetic-trial-workspace/evaluation-receipt",
  "/v1/caseproof/synthetic-trial-workspace/review-progress",
  "/v1/caseproof/synthetic-trial-workspace/handoff-rehearsals"
]);
const BACKEND_READ_PATHS = new Set(BACKEND_READ_PATH_LIST);
const OWNER_MUTATIONS = new Set([
  "POST /synthetic-oidc/token",
  "POST /v1/caseproof/synthetic-trial-workspace",
  "DELETE /v1/caseproof/synthetic-trial-workspace",
  "POST /v1/caseproof/synthetic-trial-workspace/invitation"
]);
const PARTICIPANT_PREPARATION_MUTATION_LIST = Object.freeze([
  "POST /synthetic-oidc/token",
  "DELETE /v1/caseproof/synthetic-trial-workspace"
]);
const PARTICIPANT_JOURNEY_MUTATION_LIST = Object.freeze([
  "POST /v1/caseproof/synthetic-trial-invitations/accept",
  "PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress",
  "PUT /v1/caseproof/synthetic-trial-workspace/report-back",
  "PUT /v1/caseproof/synthetic-trial-workspace/evaluation-receipt"
]);
const PARTICIPANT_DYNAMIC_MUTATION_LIST = Object.freeze([
  "PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId",
  "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"
]);
const PARTICIPANT_PREPARATION_MUTATIONS = new Set(PARTICIPANT_PREPARATION_MUTATION_LIST);
const PARTICIPANT_JOURNEY_MUTATIONS = new Set(PARTICIPANT_JOURNEY_MUTATION_LIST);
const PARTICIPANT_HANDOFF_MUTATIONS = new Set([
  ...PARTICIPANT_PREPARATION_MUTATION_LIST,
  ...PARTICIPANT_JOURNEY_MUTATION_LIST
]);
const PARTICIPANT_JOURNEY_MUTATION_PATTERNS = Object.freeze([
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/review-progress\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/handoff-rehearsals\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
]);

export const LOCAL_HUMAN_TRIAL_CONTRACT = Object.freeze({
  contractVersion: 1,
  sessionMode: "observer_assisted_local_trial",
  dataBoundary: "synthetic_only",
  participantStart: "manual_code_prefilled_not_submitted",
  guidanceSource: "visible_in_app_only",
  externalDelivery: "none",
  independentHumanCompletion: false
});

export const LOCAL_HUMAN_TRIAL_PARTICIPANT_MUTATION_CONTRACT = Object.freeze({
  preparation: PARTICIPANT_PREPARATION_MUTATION_LIST,
  journey: PARTICIPANT_JOURNEY_MUTATION_LIST,
  dynamicJourney: PARTICIPANT_DYNAMIC_MUTATION_LIST
});

export const LOCAL_HUMAN_TRIAL_BACKEND_READ_CONTRACT = BACKEND_READ_PATH_LIST;

export function buildObservedTrialAttestationHtml() {
  const items = OBSERVED_TRIAL_ATTESTATION_ITEMS.map(
    ({ id, label }) =>
      `<label class="attestation-item"><input type="checkbox" name="${id}" required><span>${label}</span></label>`
  ).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CaseProof observer confirmation</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #f2f5f7; color: #172026; font-family: Arial, sans-serif; }
    main { width: min(680px, 100%); background: #ffffff; border: 1px solid #cbd5dc; border-top: 5px solid #087f5b; border-radius: 8px; padding: 28px; box-shadow: 0 12px 30px rgba(23, 32, 38, 0.12); }
    .kicker { margin: 0 0 8px; color: #087f5b; font-size: 14px; font-weight: 700; text-transform: uppercase; }
    h1 { margin: 0 0 10px; font-size: 28px; line-height: 1.2; }
    .intro, .boundary { color: #46545d; line-height: 1.5; }
    form { display: grid; gap: 12px; margin-top: 22px; }
    .attestation-item { display: grid; grid-template-columns: 22px 1fr; gap: 12px; align-items: start; padding: 14px; border: 1px solid #d7e0e5; border-radius: 6px; background: #f8fafb; line-height: 1.4; }
    input { width: 18px; height: 18px; margin: 1px 0 0; accent-color: #087f5b; }
    button { min-height: 44px; margin-top: 6px; border: 0; border-radius: 6px; background: #087f5b; color: #ffffff; font-size: 16px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #9aa7af; cursor: not-allowed; }
    #status { min-height: 24px; margin: 0; color: #087f5b; font-weight: 700; }
    .boundary { margin: 18px 0 0; padding-top: 16px; border-top: 1px solid #d7e0e5; font-size: 14px; }
  </style>
</head>
<body>
  <main>
    <p class="kicker">Observed synthetic trial</p>
    <h1>Observer confirmation</h1>
    <p class="intro">The designated observer, not the trial participant, must complete this fixed checklist after the participant reaches Evaluation recorded.</p>
    <form id="observer-attestation">
      ${items}
      <button type="submit" disabled>Confirm observed trial</button>
      <p id="status" role="status" aria-live="polite"></p>
    </form>
    <p class="boundary">Do not enter names, contact details, screenshots, case information, or free-text feedback. This confirms observation only; it does not prove identity or approve production.</p>
  </main>
  <script>
    const form = document.getElementById("observer-attestation");
    const boxes = Array.from(form.querySelectorAll('input[type="checkbox"]'));
    const button = form.querySelector("button");
    const status = document.getElementById("status");
    const update = () => { button.disabled = !boxes.every((box) => box.checked); };
    boxes.forEach((box) => box.addEventListener("change", update));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!boxes.every((box) => box.checked)) return;
      boxes.forEach((box) => { box.disabled = true; });
      button.disabled = true;
      status.textContent = "Observation confirmed. The protected workflow will verify cleanup and monitoring.";
      document.body.dataset.caseproofObserverAttestation = "confirmed";
    });
  </script>
</body>
</html>`;
}

export function hasValidLocalHumanTrialParent(
  inputEnv = process.env,
  actualParentPid = process.ppid,
  readLock = readFileSync
) {
  const nonce = String(inputEnv[LOCAL_HUMAN_TRIAL_SESSION_NONCE_ENV] ?? "").trim();
  const parentPid = Number.parseInt(
    String(inputEnv[LOCAL_HUMAN_TRIAL_PARENT_PID_ENV] ?? ""),
    10
  );
  if (
    !LOCAL_HUMAN_TRIAL_NONCE_PATTERN.test(nonce) ||
    !Number.isSafeInteger(parentPid) ||
    parentPid <= 0 ||
    parentPid !== actualParentPid
  ) {
    return false;
  }
  try {
    const record = JSON.parse(readLock(LOCAL_HUMAN_TRIAL_LOCK_PATH, "utf8"));
    return (
      record?.version === 1 &&
      record?.pid === parentPid &&
      record?.nonce === nonce &&
      Object.keys(record).sort().join(",") === "nonce,pid,version"
    );
  } catch {
    return false;
  }
}

function fixedFailure(name) {
  return { name };
}

export function buildLocalHumanTrialBrowserPlan(
  inputEnv = process.env,
  argv = ["--run"],
  verifyParent = hasValidLocalHumanTrialParent
) {
  const mode = argv.length === 0 ? "--run" : argv[0];
  const smokePlan = buildCaseProofBrowserSmokePlan(inputEnv);
  const failures = smokePlan.failures.map((failure) => fixedFailure(failure.name));
  if (
    argv.length > 1 ||
    ![
      "--run",
      "--verify-preparation",
      "--verify-abort-cleanup",
      "--cleanup-owner-workspace"
    ].includes(mode)
  ) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_MODE"));
  }
  if (smokePlan.mode !== "exact_local") {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_LOOPBACK_ONLY"));
  }
  if (
    smokePlan.webUrl?.origin !== EXACT_WEB_ORIGIN ||
    smokePlan.backendUrl?.origin !== EXACT_BACKEND_ORIGIN ||
    smokePlan.allowedOrigins.length !== 2
  ) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_EXACT_ORIGINS"));
  }
  if (PROHIBITED_DEBUG_ENV_KEYS.some((key) => String(inputEnv[key] ?? "").trim())) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_DEBUG_OUTPUT"));
  }
  if (!verifyParent(inputEnv)) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_PARENT_ATTESTATION"));
  }
  return {
    ok: failures.length === 0,
    failures,
    mode,
    headless: mode !== "--run",
    webOrigin: smokePlan.webUrl?.origin,
    backendOrigin: smokePlan.backendUrl?.origin,
    allowedOrigins: smokePlan.allowedOrigins,
    checks: [
      "exact loopback-only synthetic staging identity",
      "owner-bound parent session attestation",
      "owner workspace reset and creation through the visible Trial UI",
      "owner review gate completed through the visible UI before manual claim-code creation",
      "fresh distinct synthetic participant OIDC/MFA session",
      "synthetic session lifetime exceeds the complete evaluator window",
      "manual claim code prefilled without submission, URL, storage, or log exposure",
      "participant retains control of the real visible invite-to-readout journey",
      "independent human completion remains not proven by automation"
    ]
  };
}

function isAllowedUrl(value, origins) {
  const url = new URL(value);
  return ["about:", "blob:", "data:"].includes(url.protocol) || origins.includes(url.origin);
}

function isNonNetworkUrl(value) {
  return ["about:", "blob:", "data:"].includes(new URL(value).protocol);
}

function mutationSignature(request) {
  const url = new URL(request.url());
  return `${request.method()} ${url.pathname}`;
}

async function installRequestGuard(
  context,
  origins,
  mutationOrigin,
  allowedMutations,
  allowedMutationPatterns = []
) {
  let currentAllowedMutations = allowedMutations;
  let currentAllowedMutationPatterns = allowedMutationPatterns;
  const state = {
    blockedRequests: 0,
    blockedMutations: 0,
    replaceMutationPolicy(nextMutations, nextPatterns = []) {
      currentAllowedMutations = nextMutations;
      currentAllowedMutationPatterns = nextPatterns;
    }
  };
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (!isAllowedUrl(request.url(), origins)) {
      state.blockedRequests += 1;
      await route.abort("blockedbyclient");
      return;
    }
    if (isNonNetworkUrl(request.url())) {
      await route.continue();
      return;
    }

    const requestUrl = new URL(request.url());
    const method = request.method();
    if (requestUrl.origin !== mutationOrigin) {
      if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
        state.blockedMutations += 1;
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
      return;
    }

    const allowedMutation = (signature) =>
      currentAllowedMutations.has(signature) ||
      currentAllowedMutationPatterns.some((pattern) => pattern.test(signature));
    if (method === "GET" || method === "HEAD") {
      if (!BACKEND_READ_PATHS.has(requestUrl.pathname) ||
          (requestUrl.pathname === SYNTHETIC_END_SESSION_PATH && method !== "GET")) {
        state.blockedRequests += 1;
        await route.abort("blockedbyclient");
        return;
      }
    } else if (method === "OPTIONS") {
      const requestedMethod = String(
        request.headers()["access-control-request-method"] ?? ""
      ).toUpperCase();
      const readPreflight =
        ["GET", "HEAD"].includes(requestedMethod) && BACKEND_READ_PATHS.has(requestUrl.pathname) &&
        requestUrl.pathname !== SYNTHETIC_END_SESSION_PATH;
      if (!readPreflight && !allowedMutation(`${requestedMethod} ${requestUrl.pathname}`)) {
        state.blockedRequests += 1;
        await route.abort("blockedbyclient");
        return;
      }
    } else if (!allowedMutation(mutationSignature(request))) {
      state.blockedMutations += 1;
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return state;
}

async function waitForVisible(locator) {
  await locator.waitFor({ state: "visible", timeout: ACTION_TIMEOUT_MS });
  return locator;
}

async function waitForEnabled(locator) {
  await waitForVisible(locator);
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (await locator.isDisabled()) {
    if (Date.now() >= deadline) throw new Error("control_not_enabled");
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  return locator;
}

async function signIn(
  page,
  webOrigin,
  backendOrigin,
  role,
  identityRole,
  expectedHostedTrialWindowExpiresAt,
  authenticatePage
) {
  if (authenticatePage) {
    const actorId = await authenticatePage(page, role, identityRole);
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    return actorId;
  }
  await page.goto(webOrigin, { waitUntil: "domcontentloaded" });
  await (await waitForVisible(page.getByRole("button", { name: "Sign in", exact: true }))).click();
  const roleLink = await waitForVisible(
    page.getByRole("link", { name: `Sign in as ${role}`, exact: true })
  );
  if (identityRole) {
    const href = await roleLink.getAttribute("href");
    assert.ok(href, "synthetic_role_link_missing");
    const distinctActorUrl = new URL(href, backendOrigin);
    distinctActorUrl.searchParams.set("identity_role", identityRole);
    await page.goto(distinctActorUrl.toString(), { waitUntil: "domcontentloaded" });
  } else {
    await roleLink.click();
  }
  await page.waitForURL(
    (url) => url.origin === webOrigin && url.pathname === "/",
    { timeout: ACTION_TIMEOUT_MS }
  );
  await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
  await assertSyntheticSessionWindow(page, expectedHostedTrialWindowExpiresAt);
  return undefined;
}

export function assertHostedTrialActorSeparation(
  ownerActorId,
  refreshedOwnerActorId,
  participantActorId
) {
  assert.ok(typeof ownerActorId === "string" && ownerActorId.length > 0, "hosted_owner_actor_missing");
  assert.equal(refreshedOwnerActorId, ownerActorId, "hosted_owner_actor_changed_after_refresh");
  assert.ok(
    typeof participantActorId === "string" && participantActorId.length > 0,
    "hosted_participant_actor_missing"
  );
  assert.notEqual(participantActorId, ownerActorId, "hosted_participant_must_be_distinct");
}

export async function prepareParticipantHandoffWithActorGuard({
  requireDistinctAuthenticatedActors,
  ownerActorId,
  refreshedOwnerActorId,
  participantActorId,
  prepare
}) {
  if (requireDistinctAuthenticatedActors) {
    assertHostedTrialActorSeparation(ownerActorId, refreshedOwnerActorId, participantActorId);
  }
  return prepare();
}

async function assertSyntheticSessionWindow(page, expectedHostedTrialWindowExpiresAt) {
  const sessionWindow = await page.evaluate((storageKey) => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      const tokenParts = typeof parsed?.accessToken === "string"
        ? parsed.accessToken.split(".")
        : [];
      let hostedTrialWindowExpiresAt = null;
      if (tokenParts.length === 3) {
        const encoded = tokenParts[1].replace(/-/gu, "+").replace(/_/gu, "/");
        const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
        const claims = JSON.parse(window.atob(padded));
        hostedTrialWindowExpiresAt =
          typeof claims?.caseproof_hosted_human_trial_window_expires_at === "string"
            ? claims.caseproof_hosted_human_trial_window_expires_at
            : null;
      }
      return {
        expiresAt: typeof parsed?.expiresAt === "number" ? parsed.expiresAt : null,
        hostedTrialWindowExpiresAt
      };
    } catch {
      return { expiresAt: null, hostedTrialWindowExpiresAt: null };
    }
  }, AUTH_SESSION_STORAGE_KEY);
  assert.ok(
    typeof sessionWindow.expiresAt === "number" &&
      sessionWindow.expiresAt * 1000 - Date.now() >= MINIMUM_SESSION_REMAINING_MS,
    "synthetic_session_window_too_short"
  );
  assert.equal(
    sessionWindow.hostedTrialWindowExpiresAt,
    expectedHostedTrialWindowExpiresAt ?? null,
    "hosted_trial_window_binding_mismatch"
  );
}

async function newOwnerPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);
  page.setDefaultNavigationTimeout(ACTION_TIMEOUT_MS);
  return page;
}

export async function refreshOwnerSession(
  page,
  webOrigin,
  backendOrigin,
  expectedHostedTrialWindowExpiresAt,
  authenticatePage
) {
  if (authenticatePage) {
    // Hosted sessions are injected per tab. Use fresh session storage inside
    // the same guarded context without starting an external IdP logout.
    const freshPage = await newOwnerPage(page.context());
    try {
      const actorId = await signIn(
        freshPage, webOrigin, backendOrigin, "operator", undefined,
        expectedHostedTrialWindowExpiresAt, authenticatePage
      );
      await page.close();
      return { page: freshPage, actorId };
    } catch (error) {
      await freshPage.close().catch(() => {});
      throw error;
    }
  }

  const signOut = await waitForVisible(
    page.getByRole("button", { name: "Sign out", exact: true })
  );
  await Promise.all([
    page.waitForResponse((response) => {
      const request = response.request();
      return request.isNavigationRequest() && request.frame() === page.mainFrame() &&
        new URL(response.url()).origin === webOrigin;
    }, { timeout: ACTION_TIMEOUT_MS }),
    signOut.click()
  ]);
  await waitForVisible(page.getByRole("heading", { name: "You are signed out", exact: true }));
  await waitForEnabled(page.getByRole("button", { name: "Sign in", exact: true }));
  await signIn(
    page,
    webOrigin,
    backendOrigin,
    "operator",
    undefined,
    expectedHostedTrialWindowExpiresAt
  );
  return { page, actorId: undefined };
}

async function openCaseProof(page, onStage = () => undefined) {
  onStage("navigate");
  await page.getByRole("button", { name: "CaseProof", exact: true }).click();
  onStage("heading");
  await waitForVisible(page.getByRole("heading", { name: "CaseProof", exact: true }));
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  await caseProofView.getByRole("button", { name: "Reference", exact: true }).click();
  const reference = page.getByRole("region", { name: "CaseProof reference", exact: true });
  onStage("compact_reference");
  await waitForVisible(reference);
  const cards = reference.getByRole("article");
  if ((await cards.count()) !== 6) {
    throw new Error("CaseProof Reference must expose exactly six clinic-facing cards.");
  }
  for (const title of [
    "What CaseProof does",
    "What makes a packet complete",
    "Route types",
    "Is CaseProof on here?",
    "FAQ",
    "Support"
  ]) {
    await waitForVisible(reference.getByRole("heading", { name: title, exact: true }));
  }
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  return waitForVisible(page.getByRole("region", { name: "CaseProof Trial Home", exact: true }));
}

async function resetOwnedWorkspaceIfPresent(page) {
  const workspace = page.getByLabel("Synthetic workspace runtime");
  await waitForVisible(workspace);
  const reset = workspace.getByRole("button", { name: "Reset workspace", exact: true });
  if ((await reset.count()) === 0 || !(await reset.isVisible())) return false;
  await (await waitForEnabled(reset)).click();
  await waitForVisible(workspace.getByText(/^Ready to create(?: or join)?$/u));
  return true;
}

async function createOwnerClaimCode(
  page,
  onWorkspaceCreated = () => undefined,
  onStage = () => undefined
) {
  onStage("open_caseproof");
  const trialHome = await openCaseProof(page, (stage) => onStage(`open_caseproof_${stage}`));
  onStage("reset_existing_workspace");
  await resetOwnedWorkspaceIfPresent(page);
  onStage("create_workspace");
  const create = await waitForEnabled(
    trialHome.getByRole("button", { name: "Create synthetic workspace", exact: true })
  );
  onWorkspaceCreated();
  await create.click();
  await waitForVisible(
    trialHome.getByRole("heading", { name: "Continue Getting Started", exact: true })
  );

  const workspace = page.getByLabel("Synthetic workspace runtime");
  onStage("open_claim_handoff");
  await (await waitForEnabled(
    workspace.getByRole("button", { name: "Claim handoff", exact: true })
  )).click();
  const claimHandoff = await waitForVisible(
    page.getByRole("region", { name: "Internal synthetic claim handoff", exact: true })
  );
  onStage("prepare_owner_review");
  await (await waitForEnabled(
    claimHandoff.getByRole("button", { name: "Prepare owner review", exact: true })
  )).click();
  await waitForVisible(claimHandoff.getByLabel("Internal invite preview facts"));
  onStage("mark_preview_reviewed");
  await (await waitForEnabled(
    claimHandoff.getByRole("button", { name: "Mark preview reviewed", exact: true })
  )).click();
  onStage("create_claim_code");
  await (await waitForEnabled(
    claimHandoff.getByRole("button", { name: "Create claim code", exact: true })
  )).click();

  const codeValue = claimHandoff.locator(".caseproof-invite-code-value strong");
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const code = (await codeValue.textContent())?.trim();
    if (typeof code === "string" && CLAIM_CODE_PATTERN.test(code)) return code;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error("manual_claim_code_unavailable");
}

async function prepareParticipantHandoff(page, claimCode) {
  const trialHome = await openCaseProof(page);
  await resetOwnedWorkspaceIfPresent(page);
  const path = await waitForVisible(
    trialHome.getByRole("group", { name: "Trial workspace path", exact: true })
  );
  await path.getByRole("button", { name: "Join with code", exact: true }).click();
  const joinGroup = await waitForVisible(
    trialHome.getByRole("group", { name: "Join synthetic trial code", exact: true })
  );
  const input = joinGroup.getByRole("textbox", { name: "Synthetic trial code", exact: true });
  await input.fill(claimCode);
  assert.equal(await input.inputValue(), claimCode, "claim_code_not_prefilled");
  await waitForEnabled(joinGroup.getByRole("button", { name: "Join workspace", exact: true }));
  const browserState = await page.evaluate((code) => ({
    urlContainsCode: window.location.href.includes(code),
    localStorageContainsCode: Object.values(window.localStorage).some((value) => value.includes(code)),
    sessionStorageContainsCode: Object.values(window.sessionStorage).some((value) => value.includes(code))
  }), claimCode);
  assert.equal(browserState.urlContainsCode, false, "claim_code_in_url");
  assert.equal(browserState.localStorageContainsCode, false, "claim_code_in_local_storage");
  assert.equal(browserState.sessionStorageContainsCode, false, "claim_code_in_session_storage");
  await input.focus();
}

export async function finalizeLocalTrialOwnerWorkspace(
  {
    ownerPage,
    workspacePrepared,
    workspacePreserved,
    cleanupVerified
  },
  cleanup = cleanupOwnerWorkspace
) {
  if (!workspacePrepared || workspacePreserved || cleanupVerified || !ownerPage) return true;
  try {
    await cleanup(ownerPage);
    return true;
  } catch {
    return false;
  }
}

async function cleanupOwnerWorkspace(page) {
  await openCaseProof(page);
  const workspace = page.getByLabel("Synthetic workspace runtime");
  await waitForVisible(workspace);
  const reset = workspace.getByRole("button", { name: "Reset workspace", exact: true });
  if ((await reset.count()) > 0 && (await reset.isVisible())) {
    await (await waitForEnabled(reset)).click();
  }
  await waitForVisible(workspace.getByText(/^Ready to create(?: or join)?$/u));
}

function pageCloseResult(page) {
  return new Promise((resolveClose) => {
    page.once("close", () => resolveClose("closed"));
  });
}

export async function collectObservedTrialAttestation(context, options = {}) {
  let page;
  try {
    page = await context.newPage();
    page.setDefaultTimeout(options.timeoutMs ?? SESSION_TIMEOUT_MS);
    await page.setContent(buildObservedTrialAttestationHtml(), {
      waitUntil: "domcontentloaded"
    });
    await page.bringToFront();
    await page.waitForFunction(
      () => document.body.dataset.caseproofObserverAttestation === "confirmed",
      undefined,
      { timeout: options.timeoutMs ?? SESSION_TIMEOUT_MS }
    );
    await page.close();
    return true;
  } catch {
    try {
      await page?.close();
    } catch {
      // The enclosing browser shutdown remains the final process-tree check.
    }
    return false;
  }
}

async function waitForParticipantCompletion(page) {
  const recorded = page
    .getByRole("region", { name: "CaseProof trial readout section", exact: true })
    .getByText("Evaluation recorded", { exact: true })
    .waitFor({ state: "visible", timeout: SESSION_TIMEOUT_MS })
    .then(() => "completed")
    .catch(() => "timed_out");
  return Promise.race([recorded, pageCloseResult(page)]);
}

function safeResult(ok, status, checks, failures = []) {
  return { ok, status, checks: [...checks], failures: [...failures] };
}

export function requestGuardsClean(...guards) {
  return guards.every((guard) =>
    !guard || (guard.blockedRequests === 0 && guard.blockedMutations === 0)
  );
}

export async function runObserverAssistedHumanTrialBrowser(
  plan,
  browserType = chromium,
  options = {}
) {
  if (!plan.ok) {
    return safeResult(false, "blocked", [], plan.failures.map((failure) => failure.name));
  }

  const failurePrefix = String(options.failurePrefix ?? "local").replace(/[^a-z0-9_]/giu, "");
  const ownerLaunchOptions = options.ownerLaunchOptions ?? { headless: true };
  const participantLaunchOptions = options.participantLaunchOptions ?? {
    headless: plan.headless
  };
  const observerLaunchOptions =
    options.observerLaunchOptions ?? participantLaunchOptions;
  const preserveCompletedWorkspace = options.preserveCompletedWorkspace ?? true;
  const deferOwnerCleanup = options.deferOwnerCleanup ?? false;
  const requireObservedTrialAttestation =
    options.requireObservedTrialAttestation ?? false;
  const collectObserverAttestation =
    options.collectObservedTrialAttestation ?? collectObservedTrialAttestation;
  const authenticatePage = options.authenticatePage;
  const requireDistinctAuthenticatedActors = options.requireDistinctAuthenticatedActors ?? false;

  const stage = { value: "owner_browser_launch" };
  let ownerBrowser;
  let ownerPage;
  let ownerGuard;
  let participantBrowser;
  let participantGuard;
  let observerBrowser;
  let workspacePrepared = false;
  let workspacePreserved = false;
  let cleanupVerified = false;
  let result = safeResult(false, "failed", [], [`${failurePrefix}_trial_not_started`]);
  try {
    ownerBrowser = await browserType.launch(ownerLaunchOptions);
    const ownerContext = await ownerBrowser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "light",
      reducedMotion: "reduce",
      serviceWorkers: "block"
    });
    ownerGuard = await installRequestGuard(
      ownerContext,
      plan.allowedOrigins,
      plan.backendOrigin,
      OWNER_MUTATIONS
    );
    ownerPage = await newOwnerPage(ownerContext);

    stage.value = "owner_sign_in";
    const ownerActorId = await signIn(
      ownerPage,
      plan.webOrigin,
      plan.backendOrigin,
      "operator",
      undefined,
      plan.hostedTrialWindowExpiresAt,
      authenticatePage
    );
    if (plan.mode === "--cleanup-owner-workspace") {
      stage.value = "fallback_owner_cleanup";
      await cleanupOwnerWorkspace(ownerPage);
      assert.equal(requestGuardsClean(ownerGuard), true, "owner_cleanup_request_guard_blocked");
      cleanupVerified = true;
      result = safeResult(true, "cleanup_verified", plan.checks);
    } else {
      stage.value = "owner_workspace_and_claim_handoff";
      const claimCode = await createOwnerClaimCode(
        ownerPage,
        () => {
          workspacePrepared = true;
        },
        (ownerStage) => {
          stage.value = `owner_${ownerStage}`;
        }
      );
      assert.equal(ownerGuard.blockedRequests, 0, "owner_external_request_blocked");
      assert.equal(ownerGuard.blockedMutations, 0, "owner_unapproved_mutation_blocked");

      stage.value = "owner_session_refresh";
      const ownerRefresh = await refreshOwnerSession(
        ownerPage,
        plan.webOrigin,
        plan.backendOrigin,
        plan.hostedTrialWindowExpiresAt,
        authenticatePage
      );
      ownerPage = ownerRefresh.page;
      const refreshedOwnerActorId = ownerRefresh.actorId;
      assert.equal(ownerGuard.blockedRequests, 0, "owner_external_request_blocked");
      assert.equal(ownerGuard.blockedMutations, 0, "owner_unapproved_mutation_blocked");

      stage.value = "participant_browser_launch";
      participantBrowser = await browserType.launch(participantLaunchOptions);
      const participantContext = await participantBrowser.newContext({
        viewport: { width: 1280, height: 800 },
        colorScheme: "light",
        reducedMotion: "reduce",
        serviceWorkers: "block"
      });
      participantGuard = await installRequestGuard(
        participantContext,
        plan.allowedOrigins,
        plan.backendOrigin,
        PARTICIPANT_PREPARATION_MUTATIONS
      );
      const participantPage = await participantContext.newPage();
      participantPage.setDefaultTimeout(ACTION_TIMEOUT_MS);
      participantPage.setDefaultNavigationTimeout(ACTION_TIMEOUT_MS);

      stage.value = "participant_sign_in";
      const participantActorId = await signIn(
        participantPage,
        plan.webOrigin,
        plan.backendOrigin,
        "operator",
        "viewer",
        plan.hostedTrialWindowExpiresAt,
        authenticatePage
      );
      stage.value = "participant_handoff_preparation";
      if (plan.mode === "--run") {
        participantGuard.replaceMutationPolicy(
          PARTICIPANT_HANDOFF_MUTATIONS,
          PARTICIPANT_JOURNEY_MUTATION_PATTERNS
        );
      }
      await prepareParticipantHandoffWithActorGuard({
        requireDistinctAuthenticatedActors,
        ownerActorId,
        refreshedOwnerActorId,
        participantActorId,
        prepare: () => prepareParticipantHandoff(participantPage, claimCode)
      });
      if (plan.mode === "--run") {
        participantGuard.replaceMutationPolicy(
          PARTICIPANT_JOURNEY_MUTATIONS,
          PARTICIPANT_JOURNEY_MUTATION_PATTERNS
        );
      }
      assert.equal(participantGuard.blockedRequests, 0, "participant_external_request_blocked");
      assert.equal(participantGuard.blockedMutations, 0, "participant_unapproved_mutation_blocked");

      if (plan.mode === "--verify-preparation") {
        stage.value = "verification_cleanup";
        result = safeResult(true, "prepared", plan.checks);
      } else if (plan.mode === "--verify-abort-cleanup") {
        stage.value = "verification_abort_cleanup";
        await participantPage.close();
        result = safeResult(true, "abort_cleaned", plan.checks);
      } else {
        await participantPage.bringToFront();
        process.stdout.write(
          "READY: CaseProof opened a fresh synthetic participant at the unsubmitted Join workspace step.\n"
        );
        process.stdout.write(
          "- The evaluator controls the visible journey; this command does not prove who used it.\n"
        );

        stage.value = "participant_visible_journey";
        const outcome = await waitForParticipantCompletion(participantPage);
        if (participantGuard.blockedRequests !== 0 || participantGuard.blockedMutations !== 0) {
          result = safeResult(false, "blocked", [], ["participant_request_guard_blocked"]);
        } else if (outcome !== "completed") {
          result = safeResult(false, outcome, [], ["participant_terminal_readout_not_observed"]);
        } else {
          stage.value = "observer_attestation";
          let observationConfirmed = !requireObservedTrialAttestation;
          if (requireObservedTrialAttestation) {
            stage.value = "observer_browser_launch";
            observerBrowser = await browserType.launch(observerLaunchOptions);
            const observerContext = await observerBrowser.newContext({
              viewport: { width: 720, height: 820 },
              colorScheme: "light",
              reducedMotion: "reduce",
              serviceWorkers: "block"
            });
            await observerContext.route("**/*", (route) =>
              route.abort("blockedbyclient")
            );
            stage.value = "observer_attestation";
            observationConfirmed = await collectObserverAttestation(
              observerContext
            );
          }
          if (!observationConfirmed) {
            result = safeResult(false, "blocked", [], [
              "observer_attestation_not_confirmed"
            ]);
          } else {
            workspacePreserved = preserveCompletedWorkspace;
            process.stdout.write(
              "PASS: The participant browser reached a durable synthetic evaluation receipt.\n"
            );
            process.stdout.write(
              requireObservedTrialAttestation
                ? "- Fixed observer conditions were confirmed; independent identity remains not proven.\n"
                : "- Independent human completion remains not proven and must be observed separately.\n"
            );
            await Promise.race([
              pageCloseResult(participantPage),
              new Promise((resolveGrace) => setTimeout(resolveGrace, READOUT_GRACE_MS))
            ]);
            result = safeResult(
              true,
              requireObservedTrialAttestation ? "observed_completed" : "completed",
              plan.checks
            );
          }
        }
      }
    }
  } catch {
    result = safeResult(false, "failed", [], [`${failurePrefix}_trial_failed_at_${stage.value}`]);
  } finally {
    let participantCloseVerified = true;
    try {
      await participantBrowser?.close();
    } catch {
      participantCloseVerified = false;
    }
    let observerCloseVerified = true;
    try {
      await observerBrowser?.close();
    } catch {
      observerCloseVerified = false;
    }
    const cleanupSucceeded = participantCloseVerified
      ? deferOwnerCleanup
        ? true
        : await finalizeLocalTrialOwnerWorkspace({
            ownerPage,
            workspacePrepared,
            workspacePreserved,
            cleanupVerified
          })
      : false;
    let ownerCloseVerified = true;
    try {
      await ownerBrowser?.close();
    } catch {
      ownerCloseVerified = false;
    }
    const guardsClean = requestGuardsClean(ownerGuard, participantGuard);
    if (
      !participantCloseVerified ||
      !observerCloseVerified ||
      !cleanupSucceeded ||
      !ownerCloseVerified ||
      !guardsClean
    ) {
      result = safeResult(false, "failed", [], [
        ...new Set([
            ...result.failures,
            ...(participantCloseVerified ? [] : ["participant_browser_close_unverified"]),
            ...(observerCloseVerified ? [] : ["observer_browser_close_unverified"]),
          ...(cleanupSucceeded ? [] : ["owner_workspace_cleanup_unverified"]),
          ...(ownerCloseVerified ? [] : ["owner_browser_close_unverified"]),
          ...(guardsClean ? [] : ["request_guard_cleanup_unverified"])
        ])
      ]);
    } else {
      cleanupVerified = true;
    }
  }
  return result;
}

export async function runLocalHumanTrialBrowser(
  inputEnv = process.env,
  argv = ["--run"],
  browserType = chromium
) {
  const plan = buildLocalHumanTrialBrowserPlan(inputEnv, argv);
  return runObserverAssistedHumanTrialBrowser(plan, browserType, {
    failurePrefix: "local",
    ownerLaunchOptions: { headless: true },
    participantLaunchOptions: { headless: plan.headless },
    preserveCompletedWorkspace: true
  });
}

export function formatLocalHumanTrialBrowserResult(result) {
  const headline = result.ok
    ? result.status === "prepared"
      ? "PASS: CaseProof local participant handoff preparation passed."
      : result.status === "abort_cleaned"
        ? "PASS: CaseProof local participant abort cleanup passed."
        : result.status === "cleanup_verified"
          ? "PASS: CaseProof local owner cleanup verification passed."
        : "PASS: CaseProof observer-assisted local trial completed."
    : "FAIL: CaseProof observer-assisted local trial did not complete.";
  return `${[
    headline,
    ...result.checks.map((check) => `- ${check}`),
    ...result.failures.map((failure) => `- ${failure}`)
  ].join("\n")}\n`;
}

export async function main(argv = process.argv.slice(2), inputEnv = process.env) {
  const result = await runLocalHumanTrialBrowser(inputEnv, argv);
  process.stdout.write(formatLocalHumanTrialBrowserResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  });
}
