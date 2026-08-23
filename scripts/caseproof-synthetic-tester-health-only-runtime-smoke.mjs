import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TESTER_BLUEPRINT_PATH,
  TESTER_EVIDENCE_PATH,
  validateHealthOnlySyntheticTesterAdmission
} from "./caseproof-synthetic-tester-admission-preflight.mjs";
import { createPinnedHostedFetch } from "./web-sync-caseproof-runtime-monitor.mjs";

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const route = (...segments) => `/${segments.join("/")}`;
const CLOSED_ROUTES = Object.freeze([
  "/v1/me",
  "/v1/internal/caseproof/synthetic-vision/fixtures",
  "/v1/internal/caseproof/synthetic-vision/readiness",
  "/v1/internal/caseproof/synthetic-vision/fixtures/not-a-fixture/assets/not-an-asset",
  "/v1/cdl-cases",
  "/v1/sync/cdl-cases",
  "/v1/sync/patients",
  "/v1/imports/iphone-backup/sessions",
  "/v1/caseproof/account-scopes",
  route("v1", "caseproof", "lab-directory"),
  "/v1/internal/caseproof/runtime-posture",
  "/synthetic-oidc/.well-known/openid-configuration"
]);

function exactKeys(value, keys) {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
  );
}

function endpoint(origin, path = "/") {
  const url = new URL(origin);
  url.pathname = path;
  url.search = "";
  url.hash = "";
  return url;
}

async function readBoundedText(response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) throw new Error("response_too_large");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function readBoundedJson(response) {
  return JSON.parse(await readBoundedText(response));
}

function requestInit(accept) {
  return {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Accept: accept }
  };
}

function requireStatus(response, status) {
  if (response.status !== status || response.headers.get("location")) {
    throw new Error("unexpected_response");
  }
}

function requireExactHealth(body, expectedCommit, now = Date.now()) {
  const parsedTime = typeof body?.time === "string" ? Date.parse(body.time) : Number.NaN;
  if (
    !exactKeys(body, ["ok", "service", "buildCommit", "time"]) ||
    body.ok !== true ||
    body.service !== "caseproof-synthetic-tester-backend" ||
    body.buildCommit !== expectedCommit ||
    typeof body.time !== "string" ||
    Number.isNaN(parsedTime) ||
    new Date(parsedTime).toISOString() !== body.time ||
    Math.abs(now - parsedTime) > 5 * 60 * 1000
  ) throw new Error("health_posture_drift");
}

function requireExactWebPosture(body, expectedCommit) {
  if (
    !exactKeys(body, [
      "buildId",
      "buildCommit",
      "buildTimestamp",
      "caseProofTesterHostEnabled",
      "caseProofSyntheticVisionDemoEnabled"
    ]) ||
    body.buildCommit !== expectedCommit ||
    typeof body.buildId !== "string" ||
    !body.buildId ||
    typeof body.buildTimestamp !== "string" ||
    Number.isNaN(Date.parse(body.buildTimestamp)) ||
    body.caseProofTesterHostEnabled !== true ||
    body.caseProofSyntheticVisionDemoEnabled !== false
  ) throw new Error("web_posture_drift");
}

function requireExactWebSecurityHeaders(response, cacheControl) {
  const expected = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()",
    "x-frame-options": "DENY",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "cache-control": cacheControl
  };
  for (const [name, value] of Object.entries(expected)) {
    if (response.headers.get(name) !== value) throw new Error("web_security_header_drift");
  }
}

function requireHealthOnlyCsp(response, backendOrigin, providerOrigin) {
  const policy = response.headers.get("content-security-policy") ?? "";
  const connectDirectives = policy
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive.startsWith("connect-src "));
  const sources = connectDirectives.length === 1
    ? connectDirectives[0].split(/\s+/u).slice(1)
    : [];
  if (
    JSON.stringify(sources) !== JSON.stringify(["'self'", backendOrigin]) ||
    (providerOrigin && policy.includes(providerOrigin))
  ) throw new Error("web_csp_drift");
}

export function buildHealthOnlyRuntimePlan({ blueprintSource, evidence, expectedCommit }) {
  const validation = validateHealthOnlySyntheticTesterAdmission({ blueprintSource, evidence });
  const failures = [...validation.failures];
  if (typeof expectedCommit !== "string" || !/^[a-f0-9]{40}$/u.test(expectedCommit)) {
    failures.push("EXPECTED_COMMIT");
  }
  let webUrl;
  let backendUrl;
  try {
    webUrl = new URL(evidence?.webOrigin ?? "");
    backendUrl = new URL(evidence?.backendOrigin ?? "");
  } catch {
    failures.push("ADMISSION_ORIGINS");
  }
  return {
    ok: failures.length === 0,
    mode: "hosted_synthetic",
    failures: [...new Set(failures)].sort(),
    expectedCommit,
    webUrl,
    backendUrl,
    providerOrigin: evidence?.auth?.providerOrigin ?? null,
    closedRoutes: [...CLOSED_ROUTES]
  };
}

export async function runHealthOnlyRuntimeSmoke(plan, fetchImpl = globalThis.fetch) {
  if (!plan.ok || !plan.webUrl || !plan.backendUrl) {
    return { ok: false, decision: "BLOCKED", checks: [], failures: ["contract_preflight"] };
  }
  const checks = [];
  const failures = [];
  async function check(name, operation) {
    try {
      await operation();
      checks.push({ name, status: "PASS" });
    } catch {
      checks.push({ name, status: "FAIL" });
      failures.push(name);
    }
  }

  await check("web_root_closed", async () => {
    const response = await fetchImpl(endpoint(plan.webUrl, "/"), requestInit("text/html"));
    requireStatus(response, 200);
    if (!String(response.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
      throw new Error("web_content_type");
    }
    requireHealthOnlyCsp(response, plan.backendUrl.origin, plan.providerOrigin);
    requireExactWebSecurityHeaders(response, "no-store");
    await readBoundedText(response);
  });

  await check("web_activation_closed", async () => {
    const response = await fetchImpl(endpoint(plan.webUrl, "/version.json"), requestInit("application/json"));
    requireStatus(response, 200);
    requireExactWebSecurityHeaders(response, "no-store");
    requireHealthOnlyCsp(response, plan.backendUrl.origin, plan.providerOrigin);
    requireExactWebPosture(await readBoundedJson(response), plan.expectedCommit);
  });

  await check("web_auth_closed", async () => {
    const response = await fetchImpl(endpoint(plan.webUrl, "/auth/callback"), requestInit("text/html"));
    requireStatus(response, 200);
    requireExactWebSecurityHeaders(response, "no-store");
    requireHealthOnlyCsp(response, plan.backendUrl.origin, plan.providerOrigin);
    await readBoundedText(response);
  });

  await check("backend_health_only", async () => {
    const response = await fetchImpl(endpoint(plan.backendUrl, "/health"), requestInit("application/json"));
    requireStatus(response, 200);
    if (response.headers.get("cache-control") !== "no-store") throw new Error("health_cache_drift");
    requireExactHealth(await readBoundedJson(response), plan.expectedCommit);
  });

  for (const [index, path] of plan.closedRoutes.entries()) {
    await check(`closed_route_${String(index + 1).padStart(2, "0")}`, async () => {
      const response = await fetchImpl(endpoint(plan.backendUrl, path), requestInit("application/json"));
      requireStatus(response, 404);
      await readBoundedText(response);
    });
  }

  return {
    ok: failures.length === 0,
    decision: failures.length === 0 ? "PASS" : "BLOCKED",
    checks,
    failures
  };
}

export function formatHealthOnlyRuntimeResult(result, expectedCommit) {
  return [
    "CASEPROOF_SYNTHETIC_TESTER_HEALTH_ONLY_RUNTIME",
    `COMMIT=${/^[a-f0-9]{40}$/u.test(expectedCommit ?? "") ? expectedCommit : "INVALID"}`,
    `DECISION=${result.decision}`,
    `CHECKS=${result.checks.filter((check) => check.status === "PASS").length}/${result.checks.length}`,
    ...(result.failures.length ? [`REASONS=${result.failures.join(",")}`] : [])
  ].join("\n");
}

function parseArguments(argv) {
  if (argv.length !== 2 && argv.length !== 6) return null;
  if (argv[0] !== "--expected-commit") return null;
  if (argv.length === 6 && (argv[2] !== "--blueprint-path" || argv[4] !== "--evidence-path")) {
    return null;
  }
  return {
    expectedCommit: argv[1],
    blueprintPath: argv.length === 6 ? argv[3] : undefined,
    evidencePath: argv.length === 6 ? argv[5] : undefined
  };
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  const parsedArguments = parseArguments(argv);
  if (!parsedArguments) {
    write(formatHealthOnlyRuntimeResult(
      { decision: "BLOCKED", checks: [], failures: ["arguments"] },
      argv[1]
    ));
    return 2;
  }
  const { expectedCommit } = parsedArguments;
  try {
    const read = options.readFile ?? readFile;
    const blueprintSource = await read(
      options.blueprintPath ?? parsedArguments.blueprintPath ?? TESTER_BLUEPRINT_PATH,
      "utf8"
    );
    const evidence = JSON.parse(await read(
      options.evidencePath ?? parsedArguments.evidencePath ?? TESTER_EVIDENCE_PATH,
      "utf8"
    ));
    const plan = buildHealthOnlyRuntimePlan({ blueprintSource, evidence, expectedCommit });
    if (!plan.ok) {
      const result = { decision: "BLOCKED", checks: [], failures: ["contract_preflight"] };
      write(formatHealthOnlyRuntimeResult(result, expectedCommit));
      return 1;
    }
    const fetchImpl = options.fetchImpl ?? await createPinnedHostedFetch(plan);
    const result = await runHealthOnlyRuntimeSmoke(plan, fetchImpl);
    write(formatHealthOnlyRuntimeResult(result, expectedCommit));
    return result.ok ? 0 : 1;
  } catch {
    write(formatHealthOnlyRuntimeResult(
      { decision: "BLOCKED", checks: [], failures: ["runtime_input"] },
      expectedCommit
    ));
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await main();
}
