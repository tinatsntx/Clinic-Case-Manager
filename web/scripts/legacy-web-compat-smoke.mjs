import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const seedPatient = "SYNTHETIC, S0000";
const newPatient = "SYNTHETIC, W0010";
const seedCasePath = "/v1/cdl-cases/00000000-0000-0000-0000-000000000101";
const editedCaseType = "Synthetic crown - WEB-10 edit";
const timeout = 15_000;
const quietPeriod = 500;
const doctorContactsPath = "/v1/sync/doctor-contacts";
const photoProbePath = "/v1/ai/extract-case";
const featureOffBody = '{"error":"not_found"}';

const knownPaths = new Set([
  "/health", "/v1/me", "/v1/cdl-cases", "/v1/sync/iphone-dashboard",
  doctorContactsPath, photoProbePath, "/v1/internal/caseproof/runtime-posture"
]);

function routeLabel(path) {
  if (knownPaths.has(path)) return path;
  if (/^\/v1\/(?:audit\/)?cdl-cases\/[0-9a-f-]{36}$/u.test(path)) {
    return path.replace(/[0-9a-f-]{36}$/u, ":id");
  }
  return "unrecognized route";
}

function loopbackOrigin(name) {
  const url = new URL(process.env[name]);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.href !== `${url.origin}/`) {
    throw new Error("Expected a local HTTP origin");
  }
  return url.origin;
}

async function main() {
  let stage = "initialize browser and synthetic configuration";
  let browser;
  let httpFailure;
  let pageFailed = false;
  let failure;
  const monitors = [];
  const photoProbe404s = [];
  const inFlight = new Set();
  let lastApiActivity;

  function recordHttpFailure(message, failureStage = stage) {
    httpFailure ??= `${message} during ${failureStage}`;
  }

  try {
    const webOrigin = loopbackOrigin("LEGACY_WEB_ORIGIN");
    const apiOrigin = loopbackOrigin("LEGACY_WEB_API_ORIGIN");
    const token = process.env.SYNC_API_TOKEN;
    if (!token) throw new Error("Missing synthetic token");
    browser = await chromium.launch({ channel: process.env.LEGACY_WEB_BROWSER_CHANNEL, headless: true });

    async function openPage() {
      const context = await browser.newContext({ serviceWorkers: "block" });
      const page = await context.newPage();
      page.setDefaultTimeout(timeout);
      page.setDefaultNavigationTimeout(timeout);
      const expectedConsole = new Set();
      const resourceErrors = new Set();
      const monitor = { page, staleSavePending: false, unexpectedConsole: false, expectedConsole, resourceErrors };
      monitors.push(monitor);
      page.on("request", (request) => {
        if (new URL(request.url()).origin !== apiOrigin) return;
        inFlight.add(request);
        lastApiActivity = performance.now();
      });
      function settleRequest(request) {
        if (!inFlight.delete(request)) return;
        lastApiActivity = performance.now();
      }
      page.on("requestfinished", settleRequest);
      page.on("requestfailed", (request) => {
        if (!inFlight.has(request)) return;
        settleRequest(request);
        recordHttpFailure(`request failed ${request.method()} ${routeLabel(new URL(request.url()).pathname)}`);
      });
      page.on("pageerror", () => { pageFailed = true; });
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const resource = /^Failed to load resource: the server responded with a status of (404|409)(?: \([^)]*\))?$/u
          .exec(message.text());
        if (resource) resourceErrors.add(`${resource[1]} ${message.location().url}`);
        else monitor.unexpectedConsole = true;
      });
      page.on("response", (response) => {
        const status = response.status();
        if (status < 400) return;
        const { origin, pathname } = new URL(response.url());
        const method = response.request().method();
        if (origin === apiOrigin) {
          if (status === 404 && method === "POST" && pathname === photoProbePath) {
            photoProbe404s.push({ response, expectedConsole, probeStage: stage });
            return;
          }
          if (status === 409 && monitor.staleSavePending && method === "PUT" && pathname === seedCasePath) {
            monitor.staleSavePending = false;
            expectedConsole.add(`${status} ${response.url()}`);
            return;
          }
        }
        const safeMethod = ["GET", "POST", "PUT", "DELETE", "OPTIONS", "HEAD"].includes(method) ? method : "HTTP";
        const route = origin === apiOrigin ? routeLabel(pathname) : "web resource";
        recordHttpFailure(`unexpected ${status} ${safeMethod} ${route}`);
      });
      return monitor;
    }

    function apiResponse(page, method, path) {
      return page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === apiOrigin && url.pathname === path && response.request().method() === method;
      });
    }

    function requireStatus(response, status) {
      if (response.status() !== status) {
        const path = routeLabel(new URL(response.url()).pathname);
        recordHttpFailure(`expected ${status}, got ${response.status()} ${response.request().method()} ${path}`);
        throw new Error("Unexpected HTTP status");
      }
    }

    const button = (page, name) => page.getByRole("button", { name, exact: true });
    const heading = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();
    const version = (page, value) => page.locator(".case-hero-card").filter({ hasText: "Web sync" })
      .getByText(`v${value}`, { exact: true }).waitFor();

    async function signInAndList(page) {
      await page.goto(webOrigin);
      await page.getByLabel("API token", { exact: true }).fill(token);
      const [actor, cases, doctorContacts] = await Promise.all([
        apiResponse(page, "GET", "/v1/me"),
        apiResponse(page, "GET", "/v1/cdl-cases"),
        apiResponse(page, "GET", doctorContactsPath),
        button(page, "Enter dashboard").click()
      ]);
      requireStatus(actor, 200);
      requireStatus(cases, 200);
      requireStatus(doctorContacts, 200);
      await button(page, "CDL Cases").click();
      await heading(page, "CDL Cases");
      await button(page, "All").click();
      await button(page, seedPatient).waitFor();
    }

    async function openSeed(page) {
      const [detail] = await Promise.all([
        apiResponse(page, "GET", seedCasePath),
        button(page, seedPatient).click()
      ]);
      requireStatus(detail, 200);
      await heading(page, seedPatient);
      await version(page, 1);
    }

    const save = (page, method, path) => Promise.all([
      apiResponse(page, method, path), button(page, "Save").click()
    ]).then(([response]) => response);

    const { page } = await openPage();
    stage = "sign in and list the synthetic cases";
    await signInAndList(page);
    stage = "open the seeded case at version one";
    await openSeed(page);

    // A separate signed-in context keeps its own copy of the original version.
    stage = "prepare a stale edit in a second session";
    const stale = await openPage();
    await signInAndList(stale.page);
    await openSeed(stale.page);
    await button(stale.page, "Edit").click();
    await stale.page.getByText("Base version 1", { exact: true }).waitFor();
    await stale.page.getByLabel("Case type", { exact: true }).fill("Synthetic stale edit");

    stage = "save the case and display the new version";
    await button(page, "Edit").click();
    await page.getByText("Base version 1", { exact: true }).waitFor();
    await page.getByLabel("Case type", { exact: true }).fill(editedCaseType);
    requireStatus(await save(page, "PUT", seedCasePath), 200);
    await heading(page, seedPatient);
    await version(page, 2);
    await page.getByText(editedCaseType, { exact: true }).waitFor();

    stage = "display the stale-edit conflict";
    stale.staleSavePending = true;
    requireStatus(await save(stale.page, "PUT", seedCasePath), 409);
    const conflict = stale.page.getByRole("alert").filter({ hasText: "Sync conflict" });
    await conflict.getByText(/Server version 2 no longer matches base version 1/u).waitFor();

    stage = "create a case and see it in the case list";
    const [photoProbe] = await Promise.all([
      apiResponse(page, "POST", photoProbePath), button(page, "New Case").click()
    ]);
    requireStatus(photoProbe, 404);
    await heading(page, "New CDL Case");
    await page.getByLabel("Patient identifier", { exact: true }).fill(newPatient);
    await page.getByLabel("Provider", { exact: true }).fill("Synthetic WEB-10 Provider");
    await page.getByLabel("Case type", { exact: true }).fill("Synthetic crown");
    requireStatus(await save(page, "POST", "/v1/cdl-cases"), 201);
    await heading(page, newPatient);
    await version(page, 1);
    await button(page, "CDL Cases").click();
    await button(page, "All").click();
    await button(page, newPatient).waitFor();

    stage = "drain desk requests";
    lastApiActivity = performance.now();
    const drainDeadline = lastApiActivity + timeout;
    while (true) {
      const now = performance.now();
      if (now >= drainDeadline) {
        stage = `drain desk requests (no ${quietPeriod} ms API quiet period within ${timeout} ms)`;
        throw new Error("API requests did not become idle");
      }
      if (inFlight.size === 0 && now - lastApiActivity >= quietPeriod) break;
      await delay(50);
    }
    // The feature-off response identifies the registered route with its flag disabled.
    for (const { response, expectedConsole, probeStage } of photoProbe404s) {
      const body = await response.text().catch(() => undefined);
      if (body === featureOffBody) {
        expectedConsole.add(`404 ${response.url()}`);
      } else {
        recordHttpFailure(`unexpected 404 body POST ${photoProbePath}`, probeStage);
      }
    }
    stage = undefined;
  } catch {
    // Playwright errors can contain selectors, input values, URLs and response details.
  } finally {
    const consoleFailed = monitors.some(({ unexpectedConsole, resourceErrors, expectedConsole }) =>
      unexpectedConsole || [...resourceErrors].some((error) => !expectedConsole.has(error))
    );
    failure = httpFailure ?? stage ?? (pageFailed ? "unexpected browser page error" : undefined)
      ?? (consoleFailed ? "unexpected browser console error" : undefined);
    if (browser) await browser.close().catch(() => { failure ??= "close browser"; });
  }

  if (failure) {
    console.error(`FAIL WEB-10 ${failure}`);
    process.exitCode = 1;
  } else {
    console.log("PASS WEB-10 token sign-in, list and case detail");
    console.log("PASS WEB-10 doctor contacts returned 200 in both rollback web sessions");
    console.log("PASS WEB-10 case update returned 200 and advanced the displayed version");
    console.log("PASS WEB-10 stale edit returned 409 and displayed the sync conflict");
    console.log("PASS WEB-10 case create returned 201 and appeared in the list");
    console.log("PASS WEB-10 AI extract probe returned the exact feature-off 404 body");
    console.log("PASS WEB-10 all API requests drained with no unexpected responses");
  }
}

await main();
