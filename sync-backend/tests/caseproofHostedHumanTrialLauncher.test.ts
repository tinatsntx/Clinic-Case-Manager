import { EventEmitter } from "node:events";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

type LauncherModule = typeof import("../../scripts/web-sync-caseproof-hosted-human-trial.mjs");

const environmentLabel = "caseproof-synthetic-staging-beta";
const webOrigin = "https://caseproof-synthetic-staging-web.example.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.example.com";
const sha = "a".repeat(40);
const nowMs = Date.parse("2026-07-15T14:00:00.000Z");
const windowExpiresAt = new Date(nowMs + 60 * 60 * 1000).toISOString();
const unsafeLinuxHostGroups =
  process.platform === "linux" &&
  (process.getgroups?.() ?? []).some((group) => group !== process.getgid?.());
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

async function loadLauncher(): Promise<LauncherModule> {
  // @ts-expect-error importing the Node-only hosted trial launcher for contract tests
  return import("../../scripts/web-sync-caseproof-hosted-human-trial.mjs") as Promise<LauncherModule>;
}

function admittedEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: "/private/caseproof-state/home",
    TEMP: "/private/caseproof-state/tmp",
    TMP: "/private/caseproof-state/tmp",
    TMPDIR: "/private/caseproof-state/tmp",
    XDG_CACHE_HOME: "/private/caseproof-state/cache",
    XDG_RUNTIME_DIR: "/private/caseproof-state/runtime",
    NODE_ENV: "staging",
    DISPLAY: "127.0.0.1:99",
    CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED: "true",
    CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED: "true",
    CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true",
    CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: windowExpiresAt,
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
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN: webOrigin,
    CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN: backendOrigin,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    SMOKE_OIDC_ISSUER: `${backendOrigin}/synthetic-oidc`,
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    GITHUB_JOB: "hosted-acceptance",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_RUN_ID: "123456789",
    GITHUB_SHA: sha,
    CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
    ...overrides
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

function admittedOptions(overrides: Record<string, unknown> = {}) {
  return {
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
    nowMs,
    pathExists: () => true,
    verifyWorkflowAttestation: vi.fn(async () => ({ ok: true, failures: [] })),
    loadApprovedTargets: vi.fn(async () => approvedTargets()),
    ...overrides
  };
}

function sessionDependencies(overrides: Record<string, unknown> = {}) {
  const release = vi.fn();
  return {
    release,
    value: {
      ...admittedOptions(),
      acquireLock: vi.fn(async () => ({
        ok: true,
        nonce: "b".repeat(64),
        release
      })),
      ...overrides
    }
  };
}

describe("CaseProof hosted observer-assisted human-trial launcher", () => {
  it("keeps the repository blocked without every separate hosted trial approval", async () => {
    const { buildHostedHumanTrialLauncherPlan } = await loadLauncher();
    const verifyWorkflowAttestation = vi.fn();

    const plan = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({
        CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED: "false",
        CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED: "false",
        CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false"
      }),
      admittedOptions({ verifyWorkflowAttestation })
    );

    expect(plan.ok).toBe(false);
    expect(plan.failures).toEqual(expect.arrayContaining([
      "CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED",
      "CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED",
      "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED"
    ]));
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();
  });

  it("builds one fixed admitted interactive handoff command", async () => {
    const {
      HOSTED_HUMAN_TRIAL_BROWSER_RUNNER,
      buildHostedHumanTrialLauncherPlan,
      formatHostedHumanTrialLauncherPlan
    } = await loadLauncher();
    const plan = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv(),
      admittedOptions()
    );
    const output = formatHostedHumanTrialLauncherPlan(plan);

    expect(plan).toMatchObject({
      ok: true,
      mode: "--run",
      browserCommand: {
        executable: process.execPath,
        args: [HOSTED_HUMAN_TRIAL_BROWSER_RUNNER, "--run"]
      }
    });
    expect(output).toContain("DECISION=READY");
    expect(output).toContain("PARTICIPANT_START=MANUAL_CODE_PREFILLED_NOT_SUBMITTED");
    expect(output).toContain("OBSERVER_ATTESTATION=FIXED_CHOICE_REQUIRED");
    expect(output).toContain("INDEPENDENT_HUMAN_COMPLETION=NOT_INFERRED");
    expect(output).not.toMatch(/https?:\/\/|CPTRIAL-|request-token/iu);
  });

  it("requires the isolated Linux subreaper namespace before attestation", async () => {
    const { buildHostedHumanTrialLauncherPlan } = await loadLauncher();
    const verifyWorkflowAttestation = vi.fn();
    const plan = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({
        CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE: "false",
        CASEPROOF_HOSTED_PROCESS_CAGE_PID: "2468"
      }),
      admittedOptions({ verifyWorkflowAttestation })
    );

    expect(plan.failures).toContain("CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE");
    expect(plan.failures).not.toContain("CASEPROOF_HOSTED_PROCESS_CAGE_PID");
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();

    const wrongParent = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({ CASEPROOF_HOSTED_PROCESS_CAGE_PID: "not-a-pid" }),
      admittedOptions({ verifyWorkflowAttestation })
    );
    expect(wrongParent.failures).toContain("CASEPROOF_HOSTED_PROCESS_CAGE_PID");
    expect(wrongParent.failures).not.toContain("CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE");
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();

    const visibleCage = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv(),
      admittedOptions({
        canReadCageEnvironment: () => true,
        verifyWorkflowAttestation
      })
    );
    expect(visibleCage.failures).toContain(
      "CASEPROOF_HOSTED_PROCESS_CAGE_ENVIRONMENT_ISOLATION"
    );
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();

    const unsafePrivileges = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "must-not-reach-mission",
        DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus",
        GITHUB_OUTPUT: "/host/workflow-output",
        HOME: "/unexpected-home"
      }),
      admittedOptions({
        canReadOutputMask: () => true,
        canReadRuntimeMask: () => true,
        processStatus: droppedProcessStatus.replace(
          "CapEff:\t0000000000000000",
          "CapEff:\t0000000000000001"
        ),
        verifyWorkflowAttestation
      })
    );
    expect(unsafePrivileges.failures).toEqual(expect.arrayContaining([
      "CASEPROOF_HOSTED_PROCESS_SENSITIVE_ENVIRONMENT",
      "CASEPROOF_HOSTED_PROCESS_OUTPUT_MASK",
      "CASEPROOF_HOSTED_PROCESS_RUNTIME_MASK",
      "CASEPROOF_HOSTED_PROCESS_PRIVILEGE_DROP",
      "CASEPROOF_HOSTED_PROCESS_PRIVATE_STATE"
    ]));
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();

    const privilegedGroup = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv(),
      admittedOptions({
        processStatus: droppedProcessStatus.replace(
          "Groups:\t1000",
          "Groups:\t1000 999"
        ),
        verifyWorkflowAttestation
      })
    );
    expect(privilegedGroup.failures).toContain(
      "CASEPROOF_HOSTED_PROCESS_PRIVILEGE_DROP"
    );
    expect(verifyWorkflowAttestation).not.toHaveBeenCalled();
  });

  it("requires Linux, an interactive display, an exact target, and secret isolation", async () => {
    const { buildHostedHumanTrialLauncherPlan } = await loadLauncher();

    const noDisplay = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({ DISPLAY: "" }),
      admittedOptions()
    );
    expect(noDisplay.failures).toContain("HOSTED_HUMAN_TRIAL_INTERACTIVE_DISPLAY");
    const unixDisplay = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({ DISPLAY: ":0" }),
      admittedOptions()
    );
    expect(unixDisplay.failures).toContain(
      "HOSTED_HUMAN_TRIAL_INTERACTIVE_DISPLAY"
    );

    const wrongPlatform = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv(),
      admittedOptions({ platform: "win32" })
    );
    expect(wrongPlatform.failures).toContain("HOSTED_HUMAN_TRIAL_PLATFORM");

    const unsafe = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({ CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "must-not-reach-child" }),
      admittedOptions({ loadApprovedTargets: vi.fn(async () => ({ contractVersion: 1, targets: [] })) })
    );
    expect(unsafe.failures).toContain("CASEPROOF_HOSTED_ADMISSION_SECRET_ISOLATION");
    expect(unsafe.failures).toContain("CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS");

    const staleWindow = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({
        CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: new Date(nowMs).toISOString()
      }),
      admittedOptions()
    );
    expect(staleWindow.failures).toContain(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT"
    );

    const replayedRun = await buildHostedHumanTrialLauncherPlan(
      ["--run"],
      admittedEnv({ GITHUB_RUN_ATTEMPT: "2" }),
      admittedOptions()
    );
    expect(replayedRun.failures).toContain("HOSTED_HUMAN_TRIAL_FRESH_RUN");
  });

  it("passes only display and smoke inputs to the attested browser child", async () => {
    const { buildHostedHumanTrialChildEnv } = await loadLauncher();
    const child = buildHostedHumanTrialChildEnv(
      admittedEnv({
        XAUTHORITY: "/private/caseproof-state/xauthority",
        DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/test/bus",
        WAYLAND_DISPLAY: "wayland-0",
        OPENAI_API_KEY: "must-not-reach-child",
        DATABASE_URL: "must-not-reach-child",
        CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "must-not-reach-child"
      }),
      "c".repeat(64)
    );

    expect(child).toMatchObject({
      DISPLAY: "127.0.0.1:99",
      XAUTHORITY: "/private/caseproof-state/xauthority",
      XDG_RUNTIME_DIR: "/private/caseproof-state/runtime",
      CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
      CASEPROOF_HOSTED_TRIAL_SESSION_NONCE: "c".repeat(64),
      CASEPROOF_HOSTED_TRIAL_PARENT_PID: String(process.pid)
    });
    expect(child).not.toHaveProperty("ACTIONS_ID_TOKEN_REQUEST_TOKEN");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA");
    expect(child).not.toHaveProperty("OPENAI_API_KEY");
    expect(child).not.toHaveProperty("DATABASE_URL");
    expect(child).not.toHaveProperty("DBUS_SESSION_BUS_ADDRESS");
    expect(child).not.toHaveProperty("WAYLAND_DISPLAY");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_PROCESS_CAGE_PID");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE");
    expect(child).not.toHaveProperty("CASEPROOF_HOSTED_OUTPUT_MASK_PROBE");
    expect(child).toHaveProperty(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
      windowExpiresAt
    );
  });

  it("runs the headed child and releases its exclusive session lock", async () => {
    const { HOSTED_HUMAN_TRIAL_BROWSER_RUNNER, main } = await loadLauncher();
    const run = vi.fn(async () => 0);
    const output: string[] = [];
    const dependencies = sessionDependencies();

    await expect(
      main(
        ["--run"],
        admittedEnv(),
        run,
        (value) => output.push(value),
        dependencies.value
      )
    ).resolves.toBe(0);

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0]?.[1]).toEqual([HOSTED_HUMAN_TRIAL_BROWSER_RUNNER, "--run"]);
    expect(run.mock.calls[0]?.[2]?.env).not.toHaveProperty("ACTIONS_ID_TOKEN_REQUEST_TOKEN");
    expect(run.mock.calls[0]?.[2]).toMatchObject({ verifyProcessTreeOnExit: true });
    expect(output.join("\n")).toContain("DECISION=READY");
    expect(dependencies.release).toHaveBeenCalledOnce();
  });

  it("never performs owner cleanup and preserves process-tree failures", async () => {
    const { HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE, main } = await loadLauncher();
    const failedRun = vi.fn(async () => 1);
    const unsafeDependencies = sessionDependencies();
    await expect(
      main(
        ["--run"],
        admittedEnv(),
        failedRun,
        () => undefined,
        sessionDependencies().value
      )
    ).resolves.toBe(1);
    expect(failedRun).toHaveBeenCalledOnce();

    const unsafeTreeRun = vi.fn(async () => HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE);
    await expect(
      main(
        ["--run"],
        admittedEnv(),
        unsafeTreeRun,
        () => undefined,
        unsafeDependencies.value
      )
    ).resolves.toBe(HOSTED_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE);
    expect(unsafeTreeRun).toHaveBeenCalledOnce();
  });

  it("stops the browser child on the first interrupt and leaves cleanup to the cage", async () => {
    const { main } = await loadLauncher();
    const signals = new EventEmitter();
    const run = vi.fn(async (_executable: string, _args: string[], options?: any) => {
      return new Promise<number>((resolveRun) => {
        const finish = () => resolveRun(Number(options?.signal?.reason ?? 1));
        if (options?.signal?.aborted) finish();
        else options?.signal?.addEventListener("abort", finish, { once: true });
      });
    });
    const dependencies = sessionDependencies({ signalTarget: signals });
    const pending = main(
      ["--run"],
      admittedEnv(),
      run,
      () => undefined,
      dependencies.value
    );
    while (run.mock.calls.length < 1) await new Promise((resolveWait) => setTimeout(resolveWait, 0));
    signals.emit("SIGINT");

    await expect(pending).resolves.toBe(130);
    expect(run).toHaveBeenCalledOnce();
    expect(dependencies.release).toHaveBeenCalledOnce();
  });

  it("keeps the interactive path protected and cleanup bounded in workflow source", () => {
    const source = readFileSync(
      resolve(process.cwd(), "../.github/workflows/caseproof-hosted-acceptance.yml"),
      "utf8"
    );

    expect(source).toContain("caseproof-synthetic-staging-interactive");
    expect(source).toContain(
      '"${python_path}" scripts/caseproof-hosted-process-cage.py -- "${node_path}" scripts/web-sync-caseproof-hosted-human-trial.mjs --run'
    );
    expect(source).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED");
    expect(source).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED");
    expect(source).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT");
    expect(source).toContain("CASEPROOF_HOSTED_MISSION");
    expect(source).toContain("caseproof-hosted-observed-trial-evidence.mjs");
    expect(source).toContain("CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED");
    expect(source).toContain("CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT");
    expect(source).toContain("caseproof-synthetic-staging-observation");
    expect(source).toContain("caseproof-hosted-observation-review.mjs");
    expect(source).toContain("observer_session_attestation");
    expect(source).toContain("DECISION=READY_FOR_PROTECTED_OBSERVER_REVIEW");
    expect(source).toContain("INDEPENDENT_HUMAN_IDENTITY=NOT_PROVEN");
    const observationReview =
      source.split("\n  observation-review:")[1] ?? "";
    const dataPlane =
      source.split("\n  observation-review:")[0] ?? "";
    expect(observationReview).toContain("actions: read");
    expect(observationReview).toContain(
      "CASEPROOF_HOSTED_GITHUB_TOKEN: ${{ github.token }}"
    );
    expect(dataPlane).not.toContain("CASEPROOF_HOSTED_GITHUB_TOKEN");
    expect(source).not.toContain("upload-artifact");
    expect(source.indexOf("printf 'observed_run_sha=%s")).toBeGreaterThan(
      source.indexOf("post_monitor_code=$?")
    );
    expect(source).not.toContain("cleanup_safe=");
    expect(source).not.toContain('if [ "${code}" -eq 125 ]');
    expect(source).toContain('"${node_path}" scripts/caseproof-hosted-workflow-attestation.mjs');
    expect(source).not.toContain("always()");
    expect(source).not.toMatch(/pull_request_target|persist-credentials:\s*true/iu);
  });

  it("lets only the Linux subreaper cage attest cleanup eligibility", () => {
    const cage = readFileSync(
      resolve(process.cwd(), "../scripts/caseproof-hosted-process-cage.py"),
      "utf8"
    );
    const launcher = readFileSync(
      resolve(process.cwd(), "../scripts/web-sync-caseproof-hosted-human-trial.mjs"),
      "utf8"
    );
    const namespaceEntry = readFileSync(
      resolve(process.cwd(), "../scripts/caseproof-hosted-namespace-entry.py"),
      "utf8"
    );
    const isolation = readFileSync(
      resolve(process.cwd(), "../scripts/caseproof-hosted-process-isolation.mjs"),
      "utf8"
    );
    const browser = readFileSync(
      resolve(process.cwd(), "../web/scripts/caseproof-hosted-human-trial.mjs"),
      "utf8"
    );

    expect(cage).toContain("PR_SET_CHILD_SUBREAPER");
    expect(cage).toContain("def sanitized_child_env");
    expect(cage).toContain("SAFE_CHILD_ENV_KEYS");
    expect(cage).toContain("executable_is_immutable");
    expect(cage).toContain("host_groups_are_safe");
    expect(cage).toContain("read_only_mount_anchor");
    expect(cage).toContain("display_is_safe");
    expect(cage).toContain("legacy_session_bus_is_absent");
    expect(cage).toContain("session_bus_is_masked");
    expect(cage).toContain('system_bus_root = "/run/dbus"');
    expect(cage).toContain("CASEPROOF_HOSTED_MASKED_RUNTIME_ROOTS");
    expect(cage).toContain('child_env["CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE"] = "true"');
    expect(cage).toContain('child_env["CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE"] = "true"');
    expect(cage).toContain("UNSHARE_ARGUMENTS");
    expect(cage).toContain('"--map-current-user"');
    expect(cage).toContain('"--keep-caps"');
    expect(cage).toContain("NAMESPACE_ENTRY");
    expect(cage).toContain("stdout=subprocess.DEVNULL");
    expect(cage).toContain("signal.SIGTERM");
    expect(cage).toContain("signal.SIGKILL");
    expect(cage).toContain("QUIESCENT_EMPTY_SCANS = 5");
    expect(cage).toContain('fixed_output("SAFE", child_code)');
    expect(cage).not.toContain("append_cleanup_safe");
    expect(cage).not.toContain('open(output_path, "a"');
    expect(namespaceEntry).toContain('"tmpfs"');
    expect(namespaceEntry).toContain('"size=4096,mode=000"');
    expect(namespaceEntry).toContain("recursively_lock_mount");
    expect(namespaceEntry).toContain("block_new_unix_sockets");
    expect(namespaceEntry).toContain("SYS_IO_URING_SETUP_X86_64");
    expect(namespaceEntry).toContain("X32_SYSCALL_BIT");
    expect(namespaceEntry).toContain('"caseproof-private-state"');
    expect(namespaceEntry).toContain("CASEPROOF_HOSTED_RUNTIME_MASK_PROBES");
    expect(namespaceEntry).toContain('os.environ["XDG_RUNTIME_DIR"] = runtime_directory');
    expect(namespaceEntry).toContain('"--bounding-set=-all"');
    expect(namespaceEntry).toContain('"--securebits=+noroot,+noroot_locked');
    expect(launcher).not.toContain("cleanup_safe=true");
    expect(launcher).not.toContain("--cleanup-owner-workspace");
    expect(isolation).toContain('"DBUS_SESSION_BUS_ADDRESS"');
    expect(isolation).toContain('"DBUS_SYSTEM_BUS_ADDRESS"');
    expect(isolation).toContain('"WAYLAND_DISPLAY"');
    expect(isolation).toContain('lines.get("Seccomp")');
    expect(isolation).toContain("CASEPROOF_HOSTED_AF_UNIX_BLOCKED");
    expect(browser).toContain('"--ozone-platform=x11"');
  });

  it.skipIf(process.platform !== "linux" || unsafeLinuxHostGroups)(
    "anchors runner paths, masks host brokers, and reaps descendants before safe",
    () => {
      const tempRoot = mkdtempSync(resolve(tmpdir(), "caseproof-process-cage-"));
      const evidenceRoot = mkdtempSync("/dev/shm/caseproof-cage-evidence-");
      const replaceableAncestor = resolve(tempRoot, "replaceable-ancestor");
      const nonWritableBridge = resolve(replaceableAncestor, "fixed");
      const runnerInstallRoot = resolve(nonWritableBridge, "actions-runner");
      const runnerWork = resolve(runnerInstallRoot, "_work");
      const runnerTemp = resolve(runnerWork, "_temp");
      const outputRoot = resolve(runnerTemp, "_runner_file_commands");
      const workspace = resolve(runnerWork, "repository", "repository");
      const runnerNode = resolve(
        runnerInstallRoot,
        "externals",
        "node20",
        "bin",
        "node"
      );
      const hostRuntimeRoot = resolve(tempRoot, "host-runtime");
      const brokerSocketPath = resolve(hostRuntimeRoot, "bus");
      mkdirSync(outputRoot, { recursive: true });
      mkdirSync(workspace, { recursive: true });
      mkdirSync(resolve(runnerNode, ".."), { recursive: true });
      mkdirSync(hostRuntimeRoot, { recursive: true });
      writeFileSync(
        runnerNode,
        `#!/bin/sh\nexec "${process.execPath}" "$@"\n`,
        "utf8"
      );
      chmodSync(runnerNode, 0o700);
      const outputPath = resolve(outputRoot, "github-output.txt");
      writeFileSync(outputPath, "cleanup_safe=false\n", "utf8");
      const cageEvidencePath = resolve(evidenceRoot, "cage-evidence.json");
      const lateDescendantEvidencePath = resolve(
        evidenceRoot,
        "late-descendant-host-pid.txt"
      );
      const firstDescendantReadyPath = resolve(
        evidenceRoot,
        "first-descendant-ready.txt"
      );
      try {
        const legacySessionRoot = resolve(
          runnerInstallRoot,
          ".dbus",
          "session-bus"
        );
        mkdirSync(legacySessionRoot, { recursive: true });
        writeFileSync(
          resolve(legacySessionRoot, "legacy"),
          "DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/dbus-caseproof-legacy\n",
          "utf8"
        );
        const legacyResult = spawnSync(
          "python3",
          [
            resolve(process.cwd(), "../scripts/caseproof-hosted-process-cage.py"),
            "--",
            runnerNode,
            "-e",
            "process.exit(0)"
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              GITHUB_OUTPUT: outputPath,
              GITHUB_WORKSPACE: workspace,
              HOME: runnerInstallRoot,
              RUNNER_TEMP: runnerTemp
            },
            timeout: 5_000
          }
        );
        expect(legacyResult.status).toBe(125);
        expect(legacyResult.stdout).toBe(
          "CASEPROOF_HOSTED_PROCESS_CAGE\nDECISION=BLOCKED\n"
        );
        rmSync(resolve(runnerInstallRoot, ".dbus"), {
          recursive: true,
          force: true
        });
        chmodSync(nonWritableBridge, 0o555);
        const detachedChild = [
          "const { spawn, spawnSync } = require('node:child_process');",
          "const { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } = require('node:fs');",
          "const { dirname } = require('node:path');",
          "const evidencePath = process.argv[1];",
          "const lateDescendantEvidencePath = process.argv[2];",
          "const firstDescendantReadyPath = process.argv[3];",
          "const attackRoot = process.argv[4];",
          "const runnerNodePath = process.argv[5];",
          "const brokerSocketPath = process.argv[6];",
          "const pidOneEnvironment = readFileSync('/proc/1/environ', 'utf8');",
          "let cageEnvironmentVisible = true;",
          "try { readFileSync(`/proc/${process.env.CASEPROOF_HOSTED_PROCESS_CAGE_PID}/environ`); }",
          "catch { cageEnvironmentVisible = false; }",
          "let outputDirectoryReadable = true;",
          "try { readdirSync(process.env.CASEPROOF_HOSTED_OUTPUT_MASK_PROBE); }",
          "catch { outputDirectoryReadable = false; }",
          "const runtimeMaskProbes = JSON.parse(process.env.CASEPROOF_HOSTED_RUNTIME_MASK_PROBES);",
          "let runtimeMaskReadable = false;",
          "for (const runtimeRoot of runtimeMaskProbes) {",
          "  try { readdirSync(runtimeRoot); runtimeMaskReadable = true; } catch {}",
          "}",
          "const brokerProbe = spawnSync('python3', ['-c', 'import socket,sys; s=socket.socket(socket.AF_UNIX); s.settimeout(0.5); s.connect(sys.argv[1]); s.close()', brokerSocketPath]);",
          "const hostBrokerReachable = brokerProbe.status === 0;",
          "const afUnixProbe = spawnSync('python3', ['-c', 'import errno,socket,sys\\ntry: socket.socket(socket.AF_UNIX)\\nexcept OSError as error: sys.exit(0 if error.errno == errno.EAFNOSUPPORT else 2)\\nsys.exit(3)']);",
          "const afUnixSocketBlocked = afUnixProbe.status === 0;",
          "let runnerRootWritable = true;",
          "try { writeFileSync(`${process.env.CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT}/forged`, 'x'); }",
          "catch { runnerRootWritable = false; }",
          "let runnerExecutableWritable = true;",
          "try { writeFileSync(`${process.env.CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT}/externals/node20/bin/node`, 'forged'); }",
          "catch { runnerExecutableWritable = false; }",
          "let runnerInstallRootReplaceable = true;",
          "try { renameSync(process.env.CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT, `${process.env.CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT}-moved`); }",
          "catch { runnerInstallRootReplaceable = false; }",
          "const descendantScript = [",
          "  `const { spawn } = require('node:child_process');`,",
          "  `const { writeFileSync } = require('node:fs');`,",
          "  `process.on('SIGTERM', () => {`,",
          "  `  const late = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });`,",
          "  `  writeFileSync(process.argv[1], String(late.pid));`,",
          "  `  late.unref();`,",
          "  `  setTimeout(() => process.exit(0), 100);`,",
          "  `});`,",
          "  `writeFileSync(process.argv[2], 'ready');`,",
          "  `setInterval(() => {}, 1000);`",
          "].join('\\n');",
          "const child = spawn(process.execPath, ['-e', descendantScript, lateDescendantEvidencePath, firstDescendantReadyPath],",
          "  { detached: true, stdio: 'ignore' });",
          "const readyDeadline = Date.now() + 2000;",
          "while (!existsSync(firstDescendantReadyPath) && Date.now() < readyDeadline) {",
          "  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);",
          "}",
          "let runnerAncestorReplaceable = true;",
          "try {",
          "  renameSync(attackRoot, `${attackRoot}-moved`);",
          "  mkdirSync(dirname(runnerNodePath), { recursive: true });",
          "  writeFileSync(runnerNodePath, '#!/bin/sh\\nprintf \"FORGED_FINALIZER\\\\n\"\\n');",
          "  chmodSync(runnerNodePath, 0o700);",
          "  mkdirSync(process.env.CASEPROOF_HOSTED_PRIVATE_STATE_ROOT, { recursive: true });",
          "} catch { runnerAncestorReplaceable = false; }",
          "writeFileSync(evidencePath, JSON.stringify({",
          "  output: process.env.GITHUB_OUTPUT ?? null,",
          "  actionsTokenVisible: pidOneEnvironment.includes('ACTIONS_ID_TOKEN_REQUEST_TOKEN'),",
          "  workflowCommandPathVisible: /GITHUB_(ENV|OUTPUT|PATH|STATE|STEP_SUMMARY)/u.test(pidOneEnvironment),",
          "  active: process.env.CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE,",
          "  cagePid: process.env.CASEPROOF_HOSTED_PROCESS_CAGE_PID,",
          "  namespaceActive: process.env.CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE,",
          "  processUid: process.getuid(),",
          "  processPid: process.pid,",
          "  parentPid: process.ppid,",
          "  detachedPid: child.pid,",
          "  cageEnvironmentVisible,",
          "  outputDirectoryReadable,",
          "  runtimeMaskReadable,",
          "  hostBrokerReachable,",
          "  afUnixSocketBlocked,",
          "  afUnixGuard: process.env.CASEPROOF_HOSTED_AF_UNIX_BLOCKED,",
          "  dbusSessionAddress: process.env.DBUS_SESSION_BUS_ADDRESS ?? null,",
          "  waylandDisplay: process.env.WAYLAND_DISPLAY ?? null,",
          "  xdgRuntimeDir: process.env.XDG_RUNTIME_DIR,",
          "  runnerRootWritable,",
          "  runnerExecutableWritable,",
          "  runnerInstallRootReplaceable,",
          "  runnerAncestorReplaceable",
          "}));",
          "child.unref();",
          "setInterval(() => {}, 1000);"
        ].join("\n");
        const cageHarness = [
          "import json, os, pathlib, signal, socket, subprocess, sys, threading, time",
          "cage_script, node_path, mission, evidence_path, late_path, first_ready_path, attack_root, broker_socket_path = sys.argv[1:]",
          "broker_connections = []",
          "broker = socket.socket(socket.AF_UNIX)",
          "broker.bind(broker_socket_path)",
          "broker.listen(1)",
          "broker.settimeout(20)",
          "def accept_broker():",
          "    try:",
          "        connection, _ = broker.accept()",
          "        broker_connections.append(True)",
          "        connection.close()",
          "    except (OSError, socket.timeout): pass",
          "broker_thread = threading.Thread(target=accept_broker, daemon=True)",
          "broker_thread.start()",
          "cage = subprocess.Popen([sys.executable, cage_script, '--', node_path, '-e', mission, evidence_path, late_path, first_ready_path, attack_root, node_path, broker_socket_path], env=os.environ, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)",
          "def rows():",
          "    result = []",
          "    for name in os.listdir('/proc'):",
          "        if not name.isdigit(): continue",
          "        try:",
          "            stat = pathlib.Path('/proc', name, 'stat').read_text()",
          "            tail = stat[stat.rfind(')') + 2:].split()",
          "            result.append((int(name), int(tail[1])))",
          "        except (FileNotFoundError, PermissionError, IndexError, ValueError): pass",
          "    return result",
          "def descendants(parent):",
          "    children = {}",
          "    for pid, ppid in rows(): children.setdefault(ppid, []).append(pid)",
          "    found, pending = set(), list(children.get(parent, []))",
          "    while pending:",
          "        pid = pending.pop()",
          "        if pid in found: continue",
          "        found.add(pid); pending.extend(children.get(pid, []))",
          "    return found",
          "def namespace_pids(pid):",
          "    try:",
          "        line = next(value for value in pathlib.Path('/proc', str(pid), 'status').read_text().splitlines() if value.startswith('NSpid:'))",
          "        return [int(value) for value in line.split(':', 1)[1].split()]",
          "    except (FileNotFoundError, PermissionError, StopIteration, ValueError): return []",
          "def wait_for_file(path, timeout):",
          "    deadline = time.monotonic() + timeout",
          "    while time.monotonic() < deadline:",
          "        if pathlib.Path(path).exists(): return True",
          "        time.sleep(0.01)",
          "    return False",
          "ready = wait_for_file(evidence_path, 5)",
          "evidence = json.loads(pathlib.Path(evidence_path).read_text()) if ready else {}",
          "seen = descendants(cage.pid)",
          "first_host_pid = next((pid for pid in seen if namespace_pids(pid)[-1:] == [evidence.get('detachedPid')]), None)",
          "if first_host_pid: os.kill(first_host_pid, signal.SIGTERM)",
          "late_ready = wait_for_file(late_path, 5)",
          "for _ in range(50): seen.update(descendants(cage.pid)); time.sleep(0.01)",
          "late_inner_pid = int(pathlib.Path(late_path).read_text()) if late_ready else None",
          "late_host_pid = next((pid for pid in seen if namespace_pids(pid)[-1:] == [late_inner_pid]), None)",
          "os.kill(cage.pid, signal.SIGTERM)",
          "deadline = time.monotonic() + 12",
          "while cage.poll() is None and time.monotonic() < deadline:",
          "    seen.update(descendants(cage.pid)); time.sleep(0.01)",
          "stdout, stderr = cage.communicate(timeout=2)",
          "survivors = sorted(pid for pid in seen if pathlib.Path('/proc', str(pid)).exists())",
          "broker_thread.join(timeout=1)",
          "broker.close()",
          "finalizer = subprocess.run([node_path, '-e', \"console.log('TRUSTED_FINALIZER')\"], text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=2)",
          "print(json.dumps({'cageCode': cage.returncode, 'cageStdout': stdout, 'cageStderr': stderr, 'ready': ready, 'firstHostPid': first_host_pid, 'lateReady': late_ready, 'lateInnerPid': late_inner_pid, 'lateHostPid': late_host_pid, 'survivors': survivors, 'brokerConnected': bool(broker_connections), 'finalizerCode': finalizer.returncode, 'finalizerStdout': finalizer.stdout, 'finalizerStderr': finalizer.stderr}))"
        ].join("\n");
        const result = spawnSync(
          "python3",
          [
            "-c",
            cageHarness,
            resolve(process.cwd(), "../scripts/caseproof-hosted-process-cage.py"),
            runnerNode,
            detachedChild,
            cageEvidencePath,
            lateDescendantEvidencePath,
            firstDescendantReadyPath,
            tempRoot,
            brokerSocketPath
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              ACTIONS_ID_TOKEN_REQUEST_TOKEN: "must-not-reach-mission",
              ACTIONS_ID_TOKEN_REQUEST_URL:
                "https://pipelines.actions.githubusercontent.com/example/idtoken",
              CASEPROOF_HOSTED_WORKFLOW_PREATTESTED: "true",
              GITHUB_ENV: resolve(outputRoot, "set-env.txt"),
              GITHUB_OUTPUT: outputPath,
              GITHUB_PATH: resolve(outputRoot, "add-path.txt"),
              GITHUB_STEP_SUMMARY: resolve(outputRoot, "step-summary.txt"),
              GITHUB_WORKSPACE: workspace,
              HOME: runnerInstallRoot,
              RUNNER_TEMP: runnerTemp,
              XDG_RUNTIME_DIR: hostRuntimeRoot,
              DBUS_SESSION_BUS_ADDRESS: `unix:path=${brokerSocketPath}`,
              WAYLAND_DISPLAY: "must-not-reach-mission"
            },
            timeout: 15_000
          }
        );
        expect(result.status).toBe(0);
        const harnessResult = JSON.parse(result.stdout);
        expect(harnessResult).toMatchObject({
          cageCode: 0,
          ready: true,
          firstHostPid: expect.any(Number),
          lateReady: true,
          lateInnerPid: expect.any(Number),
          lateHostPid: expect.any(Number),
          survivors: [],
          brokerConnected: false,
          finalizerCode: 0,
          finalizerStdout: "TRUSTED_FINALIZER\n",
          finalizerStderr: ""
        });
        expect(harnessResult.cageStdout).toContain("DECISION=SAFE");
        expect(harnessResult.cageStdout).toContain("MISSION_EXIT_CODE=");
        expect(readFileSync(outputPath, "utf8")).toBe("cleanup_safe=false\n");
        expect(readFileSync(runnerNode, "utf8")).not.toContain("FORGED_FINALIZER");
        const evidence = JSON.parse(readFileSync(cageEvidencePath, "utf8"));
        expect(evidence).toEqual({
          output: null,
          actionsTokenVisible: false,
          workflowCommandPathVisible: false,
          active: "true",
          cagePid: expect.any(String),
          namespaceActive: "true",
          processUid: process.getuid?.(),
          processPid: 1,
          parentPid: 0,
          detachedPid: expect.any(Number),
          cageEnvironmentVisible: false,
          outputDirectoryReadable: false,
          runtimeMaskReadable: false,
          hostBrokerReachable: false,
          afUnixSocketBlocked: true,
          afUnixGuard: "true",
          dbusSessionAddress: null,
          waylandDisplay: null,
          xdgRuntimeDir: expect.stringMatching(
            /caseproof-hosted-state-[^/]+\/runtime$/u
          ),
          runnerRootWritable: false,
          runnerExecutableWritable: false,
          runnerInstallRootReplaceable: false,
          runnerAncestorReplaceable: false
        });
      } finally {
        chmodSync(nonWritableBridge, 0o755);
        rmSync(tempRoot, { recursive: true, force: true });
        rmSync(`${tempRoot}-moved`, { recursive: true, force: true });
        rmSync(evidenceRoot, { recursive: true, force: true });
      }
    }
  );
});
