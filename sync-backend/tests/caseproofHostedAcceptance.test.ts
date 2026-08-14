import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

type AcceptanceModule = typeof import("../../scripts/web-sync-caseproof-hosted-acceptance.mjs");

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const environmentLabel = "caseproof-synthetic-staging-beta";
const webOrigin = "https://caseproof-synthetic-staging-web.example.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.example.com";
const tokenBundlePath = "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-1234.json";
const droppedProcessStatus = [
  "Uid:\t1000\t1000\t1000\t1000",
  "Gid:\t1000\t1000\t1000\t1000",
  "Groups:\t1000",
  "NoNewPrivs:\t1",
  "Seccomp:\t2",
  "CapInh:\t0000000000000000",
  "CapPrm:\t0000000000000000",
  "CapEff:\t0000000000000000",
  "CapBnd:\t0000000000000000",
  "CapAmb:\t0000000000000000"
].join("\n");

function loadAcceptance(): Promise<AcceptanceModule> {
  return import("../../scripts/web-sync-caseproof-hosted-acceptance.mjs") as Promise<AcceptanceModule>;
}

function acceptedEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: "/private/caseproof-state/home",
    TEMP: "/private/caseproof-state/tmp",
    TMP: "/private/caseproof-state/tmp",
    TMPDIR: "/private/caseproof-state/tmp",
    XDG_CACHE_HOME: "/private/caseproof-state/cache",
    XDG_RUNTIME_DIR: "/private/caseproof-state/runtime",
    CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE: "true",
    CASEPROOF_HOSTED_PROCESS_CAGE_PID: "2468",
    CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE: "true",
    CASEPROOF_HOSTED_AF_UNIX_BLOCKED: "true",
    CASEPROOF_HOSTED_OUTPUT_MASK_PROBE: "/masked/github-command-directory",
    CASEPROOF_HOSTED_RUNTIME_MASK_PROBES: "[\"/masked/host-runtime\"]",
    CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT: "/read-only/runner-work",
    CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT: "/read-only/runner-install",
    CASEPROOF_HOSTED_READ_ONLY_HOME_ROOT: "/read-only/runner-home",
    CASEPROOF_HOSTED_PRIVATE_STATE_ROOT: "/private/caseproof-state",
    CASEPROOF_HOSTED_PRIMARY_GID: "1000",
    CASEPROOF_HOSTED_WORKFLOW_PREATTESTED: "true",
    CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN: webOrigin,
    CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN: backendOrigin,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: tokenBundlePath,
    CASEPROOF_MONITOR_MODE: "hosted_synthetic",
    CASEPROOF_MONITOR_ENVIRONMENT_LABEL: environmentLabel,
    CASEPROOF_MONITOR_WEB_URL: webOrigin,
    CASEPROOF_MONITOR_BACKEND_URL: backendOrigin,
    CASEPROOF_MONITOR_HOSTED_APPROVED: "true",
    CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "owner-held-workspace-id",
    CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256: "a".repeat(64),
    CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256: "b".repeat(64),
    CASEPROOF_HOSTED_OIDC_ISSUER: "https://identity.example.invalid/tenant/v2.0"
  };
}

function receiptedEnv(): NodeJS.ProcessEnv {
  const env = acceptedEnv();
  for (const key of Object.keys(env)) {
    if (key.startsWith("CASEPROOF_HOSTED_PROVIDER_") ||
        key === "CASEPROOF_HOSTED_BLUEPRINT_SHA256" ||
        key === "CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256" ||
        key === "CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256" ||
        (key.startsWith("CASEPROOF_HOSTED_OIDC_") &&
          key !== "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH") ||
        key === "CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL" ||
        key === "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256") {
      delete env[key];
    }
  }
  const sha = "a".repeat(40);
  return {
    ...env,
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    GITHUB_JOB: "hosted-acceptance",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_RUN_ID: "123456789",
    GITHUB_SHA: sha,
    CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

const admittedOptions = {
  platform: "linux",
  processPid: 1,
  processParentPid: 0,
  processUid: 1000,
  processGid: 1000,
  processStatus: droppedProcessStatus,
  canReadCageEnvironment: () => false,
  canReadOutputMask: () => false,
  canReadRuntimeMask: () => false,
  canWriteRunnerRoot: () => false,
  canWriteRunnerInstallRoot: () => false,
  canWriteHomeRoot: () => false,
  verifyWorkflowAttestation: vi.fn(async () => ({ ok: true, failures: [] })),
  loadApprovedTargets: vi.fn(async () => approvedTargets())
};

describe("CaseProof hosted synthetic acceptance", () => {
  it("keeps the committed repository blocked before explicit protected acceptance", async () => {
    const { buildHostedAcceptancePlan, formatHostedAcceptancePlan } = await loadAcceptance();
    const loadApprovedTargets = vi.fn(async () => approvedTargets());

    const plan = await buildHostedAcceptancePlan({}, { loadApprovedTargets });

    expect(plan).toMatchObject({
      ok: false,
      failures: ["CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED"]
    });
    expect(loadApprovedTargets).not.toHaveBeenCalled();
    expect(formatHostedAcceptancePlan(plan)).toContain("DECISION=BLOCKED");
  });

  it("builds one fixed admitted monitor API browser sequence", async () => {
    const { buildHostedAcceptancePlan, formatHostedAcceptancePlan } = await loadAcceptance();
    const plan = await buildHostedAcceptancePlan(receiptedEnv(), admittedOptions);
    const output = formatHostedAcceptancePlan(plan);

    expect(plan.ok).toBe(true);
    expect(plan.failures).toEqual([]);
    expect(plan.steps.map((step) => step.id)).toEqual([
      "ADMISSION_PREFLIGHT",
      "PRE_RUNTIME_MONITOR",
      "API_SMOKE",
      "BROWSER_SMOKE"
    ]);
    expect(output).toContain("DECISION=READY");
    expect(output).toContain(
      "STAGES=ADMISSION_PREFLIGHT,PRE_RUNTIME_MONITOR,API_SMOKE,BROWSER_SMOKE"
    );
    expect(output).not.toContain(webOrigin);
    expect(output).not.toContain(backendOrigin);
    expect(output).not.toContain(tokenBundlePath);
  });

  it("accepts an exact workflow-bound admission receipt without raw owner secrets", async () => {
    const { buildHostedAcceptancePlan } = await loadAcceptance();

    const plan = await buildHostedAcceptancePlan(receiptedEnv(), {
      ...admittedOptions,
      verifyWorkflowAttestation: vi.fn(async () => ({ ok: true, failures: [] })),
      loadApprovedTargets: vi.fn(async () => approvedTargets())
    });

    expect(plan.ok).toBe(true);
  });

  it("blocks before target evaluation when signed workflow attestation is unavailable", async () => {
    const { buildHostedAcceptancePlan } = await loadAcceptance();
    const loadApprovedTargets = vi.fn(async () => approvedTargets());

    const plan = await buildHostedAcceptancePlan(receiptedEnv(), {
      ...admittedOptions,
      verifyWorkflowAttestation: vi.fn(async () => ({
        ok: false,
        failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
      })),
      loadApprovedTargets
    });

    expect(plan).toMatchObject({
      ok: false,
      failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
    });
    expect(loadApprovedTargets).not.toHaveBeenCalled();
  });

  it("rejects a receipt mismatch or raw admission secret on the data-plane runner", async () => {
    const { buildHostedAcceptancePlan } = await loadAcceptance();
    const env = receiptedEnv();
    env.CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA = "b".repeat(40);
    env.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID = "must-not-reach-data-plane-runner";

    const plan = await buildHostedAcceptancePlan(env, {
      ...admittedOptions,
      verifyWorkflowAttestation: vi.fn(async () => ({ ok: true, failures: [] })),
      loadApprovedTargets: vi.fn(async () => approvedTargets())
    });

    expect(plan.ok).toBe(false);
    expect(plan.failures).toContain("CASEPROOF_HOSTED_ADMISSION_RECEIPT_SHA");
    expect(plan.failures).toContain("CASEPROOF_HOSTED_ADMISSION_SECRET_ISOLATION");
  });

  it("fails closed when hosted target inputs disagree", async () => {
    const { buildHostedAcceptancePlan } = await loadAcceptance();
    const env = receiptedEnv();
    env.CASEPROOF_MONITOR_WEB_URL = "https://other-synthetic-staging-web.example.com";

    const plan = await buildHostedAcceptancePlan(env, admittedOptions);

    expect(plan.ok).toBe(false);
    expect(plan.failures).toContain("CASEPROOF_HOSTED_ACCEPTANCE_WEB_ORIGIN_AGREEMENT");
    expect(plan.failures).toContain("CASEPROOF_MONITOR_APPROVED_TARGETS");
  });

  it("blocks an accepted hosted run outside the required Linux runner", async () => {
    const { buildHostedAcceptancePlan } = await loadAcceptance();

    const plan = await buildHostedAcceptancePlan(receiptedEnv(), {
      ...admittedOptions,
      platform: "win32"
    });

    expect(plan).toMatchObject({
      ok: false,
      failures: ["CASEPROOF_HOSTED_ACCEPTANCE_PLATFORM"]
    });
  });

  it("stops on the first failed stage and emits fixed stage metadata", async () => {
    const { runHostedAcceptancePlan, CASEPROOF_HOSTED_ACCEPTANCE_STEPS } = await loadAcceptance();
    const calls: string[] = [];
    const events: string[] = [];
    const result = await runHostedAcceptancePlan(
      { ok: true, failures: [], steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS },
      acceptedEnv(),
      {
        executeStep: async (step: { id: string }) => {
          calls.push(step.id);
          return step.id === "API_SMOKE" ? 1 : 0;
        },
        onStage: (event: string) => events.push(event)
      }
    );

    expect(calls).toEqual([
      "PRE_RUNTIME_MONITOR",
      "API_SMOKE"
    ]);
    expect(events).toEqual([
      "ADMISSION_PREFLIGHT=START",
      "ADMISSION_PREFLIGHT=PASS",
      "PRE_RUNTIME_MONITOR=START",
      "PRE_RUNTIME_MONITOR=PASS",
      "API_SMOKE=START",
      "API_SMOKE=FAIL"
    ]);
    expect(result).toMatchObject({
      ok: false,
      blocked: false,
      completed: [
        "ADMISSION_PREFLIGHT",
        "PRE_RUNTIME_MONITOR"
      ],
      failedStages: [{ id: "API_SMOKE", code: 1 }]
    });
  });

  it("stops before mutation on a blocked pre-monitor gate", async () => {
    const { runHostedAcceptancePlan, CASEPROOF_HOSTED_ACCEPTANCE_STEPS } = await loadAcceptance();
    const calls: string[] = [];
    const result = await runHostedAcceptancePlan(
      { ok: true, failures: [], steps: CASEPROOF_HOSTED_ACCEPTANCE_STEPS },
      acceptedEnv(),
      {
        executeStep: async (step: { id: string }) => {
          calls.push(step.id);
          return step.id === "PRE_RUNTIME_MONITOR" ? 2 : 0;
        }
      }
    );

    expect(calls).toEqual(["PRE_RUNTIME_MONITOR"]);
    expect(result).toMatchObject({
      ok: false,
      blocked: true,
      completed: ["ADMISSION_PREFLIGHT"],
      failedStages: [{ id: "PRE_RUNTIME_MONITOR", code: 2 }]
    });
  });

  it("isolates protected environment values to the stage that needs them", async () => {
    const { CASEPROOF_HOSTED_ACCEPTANCE_STEPS, buildHostedAcceptanceStepEnv } = await loadAcceptance();
    const env = receiptedEnv();
    const [admission, preMonitor, api, browser] =
      CASEPROOF_HOSTED_ACCEPTANCE_STEPS.map((step) =>
        buildHostedAcceptanceStepEnv(step, env)
      );

    expect(admission.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID).toBeUndefined();
    expect(admission).toEqual(expect.objectContaining({ PATH: process.env.PATH }));
    expect(admission.CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH).toBeUndefined();
    expect(preMonitor.CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH).toBe(tokenBundlePath);
    expect(preMonitor.CASEPROOF_HOSTED_WORKFLOW_PREATTESTED).toBe("true");
    expect(preMonitor.ACTIONS_ID_TOKEN_REQUEST_TOKEN).toBeUndefined();
    expect(preMonitor.CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP).toBeUndefined();
    expect(preMonitor.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID).toBeUndefined();
    expect(api.SMOKE_WEB_URL).toBe(webOrigin);
    expect(api.CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH).toBe(tokenBundlePath);
    expect(api.ACTIONS_ID_TOKEN_REQUEST_TOKEN).toBeUndefined();
    expect(api.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID).toBeUndefined();
    expect(browser).toEqual(api);
    expect(api.CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA).toBeUndefined();
  });

  it("preserves blocked exit semantics from child stages", async () => {
    const { executeHostedAcceptanceStep, CASEPROOF_HOSTED_ACCEPTANCE_STEPS } =
      await loadAcceptance();
    const child = new EventEmitter() as EventEmitter & { kill: ReturnType<typeof vi.fn> };
    child.kill = vi.fn(() => true);
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => child.emit("exit", 2, null));
      return child;
    });

    await expect(
      executeHostedAcceptanceStep(CASEPROOF_HOSTED_ACCEPTANCE_STEPS[1], acceptedEnv(), {
        spawnImpl
      })
    ).resolves.toBe(2);
  });

  it("waits for timed-out Linux descendants after the direct child exits", async () => {
    vi.useFakeTimers();
    try {
      const { executeHostedAcceptanceStep, CASEPROOF_HOSTED_ACCEPTANCE_STEPS } =
        await loadAcceptance();
      const child = new EventEmitter() as EventEmitter & {
        pid: number;
        kill: ReturnType<typeof vi.fn>;
      };
      child.pid = 4242;
      child.kill = vi.fn(() => true);
      let groupAlive = true;
      const killProcess = vi.fn((pid: number, signal?: string | number) => {
        expect(pid).toBe(-4242);
        if (signal === 0) {
          if (groupAlive) return true;
          const error = Object.assign(new Error("gone"), { code: "ESRCH" });
          throw error;
        }
        if (signal === "SIGTERM") {
          queueMicrotask(() => child.emit("exit", null, "SIGTERM"));
        }
        if (signal === "SIGKILL") groupAlive = false;
        return true;
      });
      const result = executeHostedAcceptanceStep(
        { ...CASEPROOF_HOSTED_ACCEPTANCE_STEPS[1], timeoutMs: 10 },
        acceptedEnv(),
        {
          spawnImpl: () => child,
          platform: "linux",
          killProcess,
          terminateGraceMs: 5,
          reapPollMs: 1
        }
      );

      await vi.advanceTimersByTimeAsync(10);
      expect(killProcess).toHaveBeenCalledWith(-4242, "SIGTERM");
      let resolved = false;
      void result.then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved).toBe(false);

      await vi.advanceTimersByTimeAsync(5);
      await expect(result).resolves.toBe(2);
      expect(killProcess).toHaveBeenCalledWith(-4242, "SIGKILL");
      expect(child.kill).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("blocks and kills a surviving Linux process group after child success", async () => {
    const { executeHostedAcceptanceStep, CASEPROOF_HOSTED_ACCEPTANCE_STEPS } =
      await loadAcceptance();
    const child = new EventEmitter() as EventEmitter & {
      pid: number;
      kill: ReturnType<typeof vi.fn>;
    };
    child.pid = 4343;
    child.kill = vi.fn(() => true);
    let groupAlive = true;
    const killProcess = vi.fn((pid: number, signal?: string | number) => {
      expect(pid).toBe(-4343);
      if (signal === 0) {
        if (groupAlive) return true;
        throw Object.assign(new Error("gone"), { code: "ESRCH" });
      }
      if (signal === "SIGKILL") groupAlive = false;
      return true;
    });
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => child.emit("exit", 0, null));
      return child;
    });

    await expect(
      executeHostedAcceptanceStep(CASEPROOF_HOSTED_ACCEPTANCE_STEPS[1], acceptedEnv(), {
        spawnImpl,
        platform: "linux",
        killProcess
      })
    ).resolves.toBe(2);
    expect(killProcess).toHaveBeenCalledWith(-4343, "SIGKILL");
  });

  it("returns blocked CLI semantics when an accepted child blocks", async () => {
    const { main } = await loadAcceptance();
    const output: string[] = [];
    const code = await main(["--run"], receiptedEnv(), {
      ...admittedOptions,
      executeStep: async (step: { id: string }) => step.id === "API_SMOKE" ? 2 : 0,
      write: (value: string) => output.push(value)
    });

    expect(code).toBe(2);
    expect(output.join("")).toContain("DECISION=BLOCKED");
  });

  it("runs all accepted stages through the explicit CLI mode with sanitized output", async () => {
    const { main } = await loadAcceptance();
    const output: string[] = [];
    const executed: string[] = [];
    const code = await main(["--run"], receiptedEnv(), {
      ...admittedOptions,
      executeStep: async (step: { id: string }) => {
        executed.push(step.id);
        return 0;
      },
      write: (value: string) => output.push(value)
    });
    const rendered = output.join("");

    expect(code).toBe(0);
    expect(executed).toEqual([
      "PRE_RUNTIME_MONITOR",
      "API_SMOKE",
      "BROWSER_SMOKE"
    ]);
    expect(rendered).toContain("DECISION=PASS");
    expect(rendered).toContain(
      "COMPLETED=ADMISSION_PREFLIGHT,PRE_RUNTIME_MONITOR,API_SMOKE,BROWSER_SMOKE"
    );
    expect(rendered).not.toContain(webOrigin);
    expect(rendered).not.toContain(backendOrigin);
    expect(rendered).not.toContain(tokenBundlePath);
  });

  it("keeps the hosted action manual, protected, main-only, and non-deploying", () => {
    const workflow = readFileSync(
      resolve(repoRoot, ".github/workflows/caseproof-hosted-acceptance.yml"),
      "utf8"
    );
    const ci = readFileSync(resolve(repoRoot, ".github/workflows/web-sync-ci.yml"), "utf8");
    const runner = readFileSync(
      resolve(repoRoot, "scripts/web-sync-caseproof-hosted-acceptance.mjs"),
      "utf8"
    );

    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("- automated_acceptance");
    expect(workflow).toContain("- observer_assisted_human_trial");
    expect(workflow).not.toMatch(/\bpush:|\bpull_request:|\bschedule:/u);
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("needs: admission");
    expect(workflow).toContain("needs.admission.result == 'success'");
    expect(workflow).toContain("id-token: write");
    expect(workflow).toContain("environment: caseproof-synthetic-staging-acceptance");
    expect(workflow).toContain(
      "runs-on: [self-hosted, linux, x64, caseproof-synthetic-staging-operator, caseproof-synthetic-staging-ephemeral, caseproof-synthetic-staging-interactive]"
    );
    expect(workflow).toContain("runs-on: ubuntu-latest");
    expect(workflow).toContain(
      "actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4"
    );
    expect(workflow).toContain(
      "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4"
    );
    expect(workflow).not.toMatch(/actions\/(checkout|setup-node)@v\d/iu);
    expect(workflow).toContain("persist-credentials: false");
    expect(workflow).toContain("npm ci --ignore-scripts");
    expect(workflow).toContain("npx playwright install chromium");
    expect(workflow).not.toContain("--with-deps");
    expect(workflow).toContain(
      '"${python_path}" scripts/caseproof-hosted-process-cage.py -- "${node_path}" scripts/web-sync-caseproof-hosted-acceptance.mjs --run'
    );
    expect(workflow).toContain(
      '"${python_path}" scripts/caseproof-hosted-process-cage.py -- "${node_path}" scripts/web-sync-caseproof-hosted-human-trial.mjs --run'
    );
    expect(workflow).toContain('"${node_path}" scripts/web-sync-caseproof-hosted-cleanup.mjs');
    expect(workflow).toContain('"${node_path}" scripts/web-sync-caseproof-runtime-monitor.mjs');
    expect(workflow).toContain('"${node_path}" scripts/caseproof-hosted-workflow-attestation.mjs');
    expect(workflow).not.toContain("cleanup_safe=");
    const mission =
      workflow.split("      - name: Run protected hosted synthetic mission and trusted finalizers")[1] ?? "";
    const cagedMission =
      mission.split('parse_cage_output <<< "${cage_output}"')[0] ?? "";
    expect(cagedMission).not.toContain("GITHUB_OUTPUT}");
    expect(mission).toContain('>> "${GITHUB_OUTPUT}"');
    expect(mission).toContain("caseproof-hosted-process-cage.py");
    expect(mission).toContain("MISSION_EXIT_CODE=");
    expect(mission).toContain("parse_cage_output()");
    expect(mission).toContain(
      '[ "${line1}" = "CASEPROOF_HOSTED_PROCESS_CAGE" ] || return 125'
    );
    expect(mission).toContain('[ "${line2}" = "DECISION=SAFE" ] || return 125');
    expect(mission).toContain(
      "0|[1-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5]"
    );
    expect(mission).not.toContain("grep_path");
    expect(mission).not.toContain("sed_path");
    expect(mission).not.toContain("command -v grep");
    expect(mission).not.toContain("command -v sed");
    expect(mission.indexOf("caseproof-hosted-process-cage.py")).toBeLessThan(
      mission.indexOf('"${node_path}" scripts/web-sync-caseproof-hosted-cleanup.mjs')
    );
    expect(mission.indexOf('"${node_path}" scripts/web-sync-caseproof-hosted-cleanup.mjs')).toBeLessThan(
      mission.lastIndexOf('"${node_path}" scripts/web-sync-caseproof-runtime-monitor.mjs')
    );
    expect(workflow).toContain("if: always()");
    expect(workflow).not.toMatch(/^    timeout-minutes:/mu);
    expect(workflow).toContain("timeout-minutes: 90");
    expect(workflow).not.toContain("CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP");
    expect(workflow).not.toContain("/synthetic-oidc");
    expect(workflow).toContain("caseproof-hosted-oidc-token-bundle-materialize.mjs");
    expect(workflow).toContain("caseproof-hosted-oidc-token-bundle-cleanup.mjs");
    expect(workflow).toContain(
      "CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: ${{ needs.admission.outputs.admitted_sha }}"
    );
    expect(workflow).not.toContain("outputs.admitted-sha");
    expect(workflow).not.toContain("CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN");
    const dataPlaneJob =
      (workflow.split("  hosted-acceptance:")[1] ?? "")
        .split("\n  observation-review:")[0] ?? "";
    const dataPlaneJobHeader = dataPlaneJob.split("    steps:")[0] ?? "";
    expect(dataPlaneJobHeader).not.toContain("runner.temp");
    expect(
      dataPlaneJob.match(
        /PLAYWRIGHT_BROWSERS_PATH: \$\{\{ runner\.temp \}\}\/caseproof-playwright/gu
      )
    ).toHaveLength(2);
    const missionStep = dataPlaneJob
      .split("      - name: Run protected hosted synthetic mission and trusted finalizers")[1]
      ?.split("      - name: Remove protected external OIDC handoff")[0] ?? "";
    expect(missionStep).not.toContain("${{ secrets.");
    expect(dataPlaneJob).toContain(
      "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON: ${{ secrets.CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON }}"
    );
    expect(
      dataPlaneJob.match(/CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED:/gu)
    ).toHaveLength(1);
    expect(dataPlaneJob.match(/CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA:/gu)).toHaveLength(1);
    expect(
      Array.from(
        workflow.matchAll(/\$\{\{\s*secrets\.([A-Z0-9_]+)\s*\}\}/gu),
        (match) => match[1]
      ).sort()
    ).toEqual([
      "CASEPROOF_HOSTED_BLUEPRINT_SHA256",
      "CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_OIDC_AUDIENCE",
      "CASEPROOF_HOSTED_OIDC_CLIENT_ID",
      "CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_OIDC_ISSUER",
      "CASEPROOF_HOSTED_OIDC_JWKS_URL",
      "CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE",
      "CASEPROOF_HOSTED_OIDC_REDIRECT_URI",
      "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON",
      "CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY",
      "CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL",
      "CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID",
      "CASEPROOF_HOSTED_PROVIDER_PROJECT_ID",
      "CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID",
      "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256"
    ]);
    expect(workflow).not.toMatch(/\bcurl\b|\bwget\b|render\s|\bgh\s|terraform|pulumi|kubectl/iu);
    expect(ci).toContain('".github/workflows/caseproof-hosted-acceptance.yml"');
    expect(ci).toContain('".codex/mastermind-packet.md"');
    expect(ci).toContain('"CHATGPT_CODEX_HANDOFF.md"');
    expect(ci).toContain('"docs/caseproof-platform-roadmap.md"');
    expect(ci).toContain('"docs/vision-goal-loop-status.md"');
    expect(ci).toContain('"tmp/**"');
    expect(runner).toContain('stdio: "ignore"');
    expect(runner).toContain("shell: false");
    expect(runner).toContain('detached: platform === "linux"');
    expect(runner).toContain('killProcess(-child.pid, signal)');
    expect(runner).not.toContain('id: "FINAL_CLEANUP"');
    expect(runner).not.toContain('id: "POST_RUNTIME_MONITOR"');
    expect(runner).not.toContain('stdio: "inherit"');
    expect(runner).not.toMatch(/execSync|execFileSync|\bshell:\s*true/iu);
  });
});
