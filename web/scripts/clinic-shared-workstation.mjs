// D12 acceptance scripts 8 and 15 against the isolated synthetic OIDC stack.
import assert from "node:assert/strict";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertReachable, buildFictionalDeskCase, chooseSyntheticRole, DeskLoopConfigError,
  newContext, newRunTag, readVerifiedSession, resolveDeskLoopConfig,
  saveFailureScreenshot, signIn, waitFor, waitForVisible
} from "./clinic-desk-loop.mjs";

export const SHARED_WORKSTATION_PLAN = Object.freeze([
  "8: switch accounts from an idle lock and recover the original account's draft",
  "8: confirm explicit sign-out warns and deletes the original account's draft",
  "15: expire an active session mid-edit and resume after fresh sign-in"
]);

// Advance only the browser clock through the real ten-minute idle deadline.
const IDLE_MS = 10 * 60_000;
const SHORT_SESSION_SECONDS = 120;
const RETURN_PATH_KEY = "ccm.auth.return-path";
const OIDC = "/synthetic-oidc";
const TOKEN = OIDC + "/token";
const END_SESSION = OIDC + "/end-session";
const AUTHORIZE = OIDC + "/authorize";
const AUTH_PATHS = new Set([
  AUTHORIZE, AUTHORIZE + "/complete", END_SESSION,
  OIDC + "/.well-known/openid-configuration", OIDC + "/jwks", OIDC + "/userinfo"
]);
const READ_PATHS = new Set([
  "/health", "/v1/me", "/v1/cdl-cases", "/v1/settings/clinic", "/v1/sync/iphone-dashboard",
  "/v1/sync/doctor-contacts", "/v1/internal/caseproof/runtime-posture",
  "/v1/caseproof/account-scopes", "/v1/caseproof/lab-directory",
  "/v1/caseproof/synthetic-trial-workspace", "/v1/caseproof/synthetic-trial-workspace/lab-route"
]);

export function resolveSharedWorkstationConfig(env) {
  const config = resolveDeskLoopConfig({ ...env, CLINIC_DESK_LOOP_BROWSER_CHANNEL: "chrome" });
  const runnerTemp = env.RUNNER_TEMP?.trim();
  return { ...config, failureScreenshotDir: runnerTemp && isAbsolute(runnerTemp)
    ? join(runnerTemp, "clinic-shared-workstation")
    : null };
}

// The browser may read the desk and use OIDC. No case mutation is expected.
// The form's built-in AI availability probe can send only an empty JSON object.
export function allowsWorkstationRequest(config, method, value, body) {
  const url = new URL(value);
  const path = url.pathname;
  if (url.origin === config.webOrigin) {
    return method === "GET" && (
      ["/", "/auth/callback", "/signed-out", "/cases/new", "/manifest.webmanifest", "/ccm-logo.png", "/favicon.svg", "/version.json", "/sw.js"].includes(path) ||
      /^\/assets\/[A-Za-z0-9_.-]+$/u.test(path)
    );
  }
  if (url.origin !== config.backendOrigin) return false;
  if (READ_PATHS.has(path)) return method === "GET" || method === "OPTIONS";
  if (AUTH_PATHS.has(path)) return method === "GET" || method === "OPTIONS" || (path === END_SESSION && method === "POST");
  if (path === TOKEN || path === "/v1/improvement/events/batch") return method === "POST" || method === "OPTIONS";
  return path === "/v1/ai/extract-case" && (method === "OPTIONS" || (method === "POST" && body === "{}"));
}

// Only fixed labels make it to stdout/stderr. A Playwright error can contain
// inputs, URLs, and cookies, so even unknown error text is deliberately excluded.
export function workstationFailure(stage) {
  return "Clinic shared workstation: FAIL " +
    (SHARED_WORKSTATION_PLAN[stage] ?? "synthetic stack or browser setup") + "\n";
}

async function guardRequests(context, config) {
  let unexpected = false;
  let shortenNextToken = false;
  await context.routeWebSocket("**/*", (socket) => {
    unexpected = true;
    void socket.close();
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    if (!allowsWorkstationRequest(config, method, url.href, request.postData())) {
      unexpected = true;
      await route.abort("blockedbyclient");
      return;
    }
    // Inspect redirects before following them. This also prevents Playwright's
    // route.fetch from following a redirect with bearer or OIDC credentials.
    try {
      const response = await route.fetch({ maxRedirects: 0, timeout: 15_000 });
      const location = response.headers().location;
      if (response.status() >= 300 && response.status() < 400 && location) {
        const destination = new URL(location, url);
        if (destination.origin !== config.webOrigin || !allowsWorkstationRequest(config, "GET", destination.href)) {
          unexpected = true;
          await route.abort("blockedbyclient");
          return;
        }
      }
      if (url.origin === config.backendOrigin && url.pathname === TOKEN && method === "POST" && shortenNextToken) {
        assert.ok(response.ok(), "Synthetic token request failed.");
        const token = await response.json();
        assert.ok(token.expires_in > SHORT_SESSION_SECONDS, "Expected a longer synthetic session.");
        shortenNextToken = false;
        // Keep the real signed synthetic token, but exercise the desk's shorter
        // local session deadline using the lifetime returned by the provider.
        const headers = response.headers();
        delete headers["content-length"];
        delete headers["content-encoding"];
        await route.fulfill({ response, headers, json: { ...token, expires_in: SHORT_SESSION_SECONDS } });
      } else {
        await route.fulfill({ response });
      }
    } catch {
      unexpected = true;
      await route.abort("failed").catch(() => {});
    }
  });
  return {
    shortenNextSession() { shortenNextToken = true; },
    assertClean() { assert.ok(!unexpected, "Unexpected browser request or routing failure."); }
  };
}

async function openNewCase(page) {
  await page.getByRole("button", { name: "New Case", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/cases/new");
  return waitForVisible(page.getByLabel("Patient identifier", { exact: true }), "New case identifier field");
}

async function containsDraftValue(page, value) {
  return page.evaluate((text) =>
    document.body.textContent.includes(text) ||
    [...document.querySelectorAll("input, textarea")].some((input) => input.value.includes(text)), value);
}

async function waitForDraftWrite(page, value) {
  // Read-only, boolean proof of an IndexedDB commit before leaving account A.
  await waitFor(() => page.evaluate(async (identifier) => {
    const drafts = (await indexedDB.databases()).filter(({ name }) => name?.startsWith("ccm-case-drafts-"));
    for (const { name, version } of drafts) {
      const exists = await new Promise((resolveRead) => {
        const request = indexedDB.open(name, version);
        request.onupgradeneeded = () => request.transaction.abort();
        request.onerror = () => resolveRead(false);
        request.onsuccess = () => {
          const db = request.result;
          try {
            const tx = db.transaction("drafts", "readonly");
            const read = tx.objectStore("drafts").get("new");
            tx.oncomplete = () => resolveRead(read.result?.record.patientIdentifier === identifier);
            tx.onabort = () => resolveRead(false);
          } finally {
            db.close();
          }
        };
      });
      if (exists) return true;
    }
    return false;
  }, value), "Fictional draft committed in IndexedDB");
}

async function assertDraftHidden(page, value) {
  assert.ok(!(await containsDraftValue(page, value)), "A private draft value remains in the desk.");
  assert.equal(await page.getByRole("region", { name: "Saved case draft" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Resume your unsaved edit" }).count(), 0);
}

async function reauthenticate(page, context, config, identityRole) {
  const opened = page.waitForEvent("popup");
  const authorized = context.waitForEvent("request", (request) => {
    const url = new URL(request.url());
    return url.origin === config.backendOrigin && url.pathname === AUTHORIZE;
  });
  opened.catch(() => {});
  authorized.catch(() => {});
  await page.getByRole("button", { name: "Sign in again", exact: true }).click();
  const [popup, request] = await Promise.all([opened, authorized]);
  const params = new URL(request.url()).searchParams;
  assert.equal(params.has("login_hint"), false, "Account selection must omit the locked operator's login hint.");
  const prompts = params.get("prompt")?.split(" ") ?? [];
  assert.ok(prompts.includes("login"), "Lock must require a fresh login.");
  assert.ok(prompts.includes("select_account"), "Recovery must allow choosing the clinic account.");
  const closed = popup.waitForEvent("close");
  closed.catch(() => {});
  // A callback closes the popup, which can race the navigation promise.
  await chooseSyntheticRole(popup, config, "operator", identityRole).catch((error) => {
    if (!popup.isClosed()) throw error;
  });
  await closed;
  let session;
  await waitFor(async () => {
    session = await readVerifiedSession(page);
    return session?.backendVerified === true;
  }, "Fresh sign-in verified by the backend");
  return session;
}

async function explicitSignOut(page, config, expectDraftWarning) {
  let warned = false;
  let unexpectedDialog = false;
  const onDialog = async (dialog) => {
    warned = dialog.type() === "confirm" && dialog.message().includes("Your saved case drafts will be removed.");
    unexpectedDialog = !expectDraftWarning || !warned;
    if (unexpectedDialog) await dialog.dismiss();
    else await dialog.accept();
  };
  page.on("dialog", onDialog);
  try {
    const providerResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === config.backendOrigin && url.pathname === END_SESSION;
    });
    providerResponse.catch(() => {});
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    const response = await providerResponse;
    assert.equal(response.status(), 302, "Provider end-session must redirect to the desk.");
    const returnedTo = new URL(await response.headerValue("location"), config.backendOrigin);
    assert.ok(returnedTo.origin === config.webOrigin && returnedTo.pathname === "/signed-out", "Provider redirect must return to the signed-out desk.");
    await waitForVisible(page.getByRole("heading", { name: "You are signed out", exact: true }), "Confirmed desk sign-out");
    assert.equal(warned, expectDraftWarning, "Draft warning did not match the sign-out state.");
    assert.ok(!unexpectedDialog, "Sign-out showed an unexpected dialog.");
    await waitFor(() => page.evaluate(() => location.pathname === "/" &&
      !sessionStorage.getItem("ccm.auth.post-logout-redirect")), "Confirmed sign-out return processed by the desk");
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), RETURN_PATH_KEY), null);
    assert.equal(await readVerifiedSession(page), null);
  } finally {
    page.off("dialog", onDialog);
  }
}

export async function main(env = process.env) {
  let config;
  let browser;
  let page;
  let stage = -1;
  try {
    config = resolveSharedWorkstationConfig(env);
    await assertReachable(config);
    const { chromium } = await import("playwright");
    browser = await chromium.launch({ channel: config.channel, headless: true });
    const context = await newContext(browser);
    context.setDefaultTimeout(20_000);
    context.setDefaultNavigationTimeout(20_000);
    const guard = await guardRequests(context, config);
    await context.clock.install();
    page = await context.newPage();
    let pageErrors = 0;
    context.on("weberror", () => { pageErrors += 1; });
    const tag = newRunTag();
    const first = buildFictionalDeskCase(tag, 1).patientIdentifier;
    const second = buildFictionalDeskCase(tag, 2).patientIdentifier;

    stage = 0;
    const accountA = await signIn(page, config, "operator");
    await (await openNewCase(page)).fill(first);
    await waitForDraftWrite(page, first);
    await context.clock.fastForward(IDLE_MS - 30_000);
    assert.ok(await page.getByLabel("Patient identifier", { exact: true }).isVisible(), "The desk locked early.");
    await context.clock.fastForward(31_000);
    await waitForVisible(page.getByText("Locked after 10 minutes without activity. Sign in again to continue.", { exact: true }), "Idle lock");
    await assertDraftHidden(page, first);
    assert.equal(await page.getByLabel("Patient identifier", { exact: true }).count(), 0);
    // D12 clears drafts on explicit sign-out, so switch from the lock prompt.
    const accountB = await reauthenticate(page, context, config, "viewer");
    assert.ok(accountB.userId !== accountA.userId, "The accounts must be distinct.");
    await waitForVisible(page.getByRole("button", { name: "New Case", exact: true }), "Second operator desk");
    assert.equal(new URL(page.url()).pathname, "/");
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), RETURN_PATH_KEY), null);
    await assertDraftHidden(page, first);
    const secondOperatorForm = await openNewCase(page);
    await waitFor(() => secondOperatorForm.isEnabled(), "Second operator blank form");
    await assertDraftHidden(page, first);
    assert.equal(await secondOperatorForm.inputValue(), "");
    // The blank form is safe to leave. Sign out without creating a draft for B.
    await explicitSignOut(page, config, false);
    assert.ok((await signIn(page, config, "operator")).userId === accountA.userId);
    const recovered = await openNewCase(page);
    await page.getByRole("button", { name: "Restore saved draft", exact: true }).click();
    assert.ok((await recovered.inputValue()) === first, "The original account's durable draft did not recover.");
    guard.assertClean();
    process.stdout.write("PASS " + SHARED_WORKSTATION_PLAN[stage] + "\n");

    stage = 1;
    await explicitSignOut(page, config, true);
    guard.shortenNextSession();
    assert.ok((await signIn(page, config, "operator")).userId === accountA.userId);
    const blank = await openNewCase(page);
    await waitFor(() => blank.isEnabled(), "Clean form after explicit sign-out");
    assert.equal(await blank.inputValue(), "");
    await assertDraftHidden(page, first);
    guard.assertClean();
    process.stdout.write("PASS " + SHARED_WORKSTATION_PLAN[stage] + "\n");

    stage = 2;
    await blank.fill(second);
    await waitForDraftWrite(page, second);
    const session = await readVerifiedSession(page);
    const remaining = session.expiresAt * 1000 - await page.evaluate(() => Date.now());
    assert.ok(remaining > 0 && remaining <= SHORT_SESSION_SECONDS * 1000, "Short session deadline was not applied.");
    await context.clock.fastForward(remaining + 1_000);
    await waitForVisible(page.getByText("Session expired. Sign in again.", { exact: true }), "Expired session sign-in prompt");
    await waitForVisible(page.getByText("Your draft is held in this tab.", { exact: true }), "Unsaved work held during expiry");
    await assertDraftHidden(page, second);
    assert.ok((await reauthenticate(page, context, config)).userId === accountA.userId);
    await page.getByRole("button", { name: "Resume your unsaved edit", exact: true }).click();
    await page.waitForURL((url) => url.pathname === "/cases/new");
    const resumed = await waitForVisible(page.getByLabel("Patient identifier", { exact: true }), "Resumed form");
    assert.ok((await resumed.inputValue()) === second, "The expired session's unsaved edit did not resume.");
    guard.assertClean();
    assert.equal(pageErrors, 0, "The desk reported an unexpected page error.");
    process.stdout.write("PASS " + SHARED_WORKSTATION_PLAN[stage] + "\n");
    return 0;
  } catch (error) {
    await saveFailureScreenshot(config, page, "Clinic shared workstation");
    if (error instanceof DeskLoopConfigError && stage === -1) {
      process.stderr.write("Clinic shared workstation: FAIL " + error.message + "\n");
    } else {
      process.stderr.write(workstationFailure(stage));
    }
    return 1;
  } finally {
    await browser?.close().catch(() => {});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; });
}
