import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

type LauncherModule = {
  LOCAL_HUMAN_TRIAL_BROWSER_RUNNER: string;
  LOCAL_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE: string;
  LOCAL_HUMAN_TRIAL_TIMEOUT_MS: number;
  LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE: number;
  acquireLocalHumanTrialLock: (
    path?: string,
    dependencies?: {
      lockPort?: number;
      createNonce?: () => string;
    }
  ) => Promise<{ ok: boolean; nonce: string; release(): void | Promise<void> }>;
  buildLocalHumanTrialChildEnv: (
    env: Record<string, string | undefined>,
    dockerEndpoint: string,
    sessionNonce: string
  ) => Record<string, string>;
  buildLocalHumanTrialLauncherPlan: (
    argv?: string[],
    env?: Record<string, string | undefined>,
    pathExists?: (path: string) => boolean,
    nodeVersion?: string
  ) => any;
  formatLocalHumanTrialLauncherPlan: (plan: any, stackWasHealthy: boolean) => string;
  inspectLocalDockerEndpoint: (
    env?: Record<string, string | undefined>,
    loadEndpoint?: (contextName?: string, env?: Record<string, string | undefined>) => Promise<string>
  ) => Promise<{ ok: boolean; endpoint: string }>;
  isLocalDockerEndpoint: (value: string) => boolean;
  main: (
    argv?: string[],
    env?: Record<string, string | undefined>,
    run?: (executable: string, args: string[], options?: any) => Promise<number>,
    fetchImpl?: typeof fetch,
    writeOutput?: (value: string) => void,
    dependencies?: {
      acquireLock?: () => { ok: boolean; nonce: string; release(): void };
      inspectDocker?: (
        env: Record<string, string | undefined>
      ) => Promise<{ ok: boolean; endpoint: string }>;
      pathExists?: (path: string) => boolean;
      signalTarget?: EventEmitter;
    }
  ) => Promise<number>;
};

type LifecycleModule = {
  terminateProcessTree: (
    child: { pid: number; kill?: (...args: any[]) => boolean },
    options?: Record<string, unknown>
  ) => Promise<boolean>;
  runProcess: (
    executable: string,
    args: string[],
    options?: Record<string, unknown>
  ) => Promise<number>;
};

async function loadLauncher(): Promise<LauncherModule> {
  // The launcher is plain Node ESM and intentionally has no backend bundle types.
  // @ts-expect-error importing the Node-only local trial launcher for contract tests
  return import("../../scripts/web-sync-caseproof-local-human-trial.mjs") as Promise<LauncherModule>;
}

async function loadLifecycle(): Promise<LifecycleModule> {
  // @ts-expect-error importing the Node-only synthetic lifecycle runner for contract tests
  return import("../../scripts/web-sync-caseproof-synthetic-staging.mjs") as Promise<LifecycleModule>;
}

async function availableLoopbackPort() {
  const server = createServer();
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen({ host: "127.0.0.1", port: 0, exclusive: true }, resolveListen);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  if (!Number.isInteger(port) || port <= 0) throw new Error("loopback_test_port_unavailable");
  return port;
}

function safeEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging",
    SMOKE_WEB_URL: "http://localhost:5174",
    SMOKE_BACKEND_URL: "http://localhost:8789",
    SMOKE_OIDC_ISSUER: "http://localhost:8789/synthetic-oidc",
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    ...overrides
  };
}

function health(ok: boolean, status = ok ? 200 : 503) {
  return new Response(JSON.stringify({ ok }), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function web(ok: boolean) {
  return new Response(ok ? '<!doctype html><div id="root"></div>' : "starting", {
    status: ok ? 200 : 503,
    headers: { "content-type": "text/html" }
  });
}

function readyFetch() {
  return vi.fn(async (input: RequestInfo | URL) =>
    String(input).endsWith("/health") ? health(true) : web(true)
  );
}

function safeDependencies() {
  const release = vi.fn();
  const nonce = "a".repeat(64);
  return {
    release,
    value: {
      acquireLock: () => ({ ok: true, nonce, release }),
      pathExists: () => true,
      inspectDocker: async () => ({
        ok: true,
        endpoint: "npipe:////./pipe/dockerDesktopLinuxEngine"
      })
    }
  };
}

describe("CaseProof local human-trial launcher", () => {
  it("builds only the exact loopback synthetic launcher plan", async () => {
    const {
      LOCAL_HUMAN_TRIAL_BROWSER_RUNNER,
      LOCAL_HUMAN_TRIAL_TIMEOUT_MS,
      buildLocalHumanTrialLauncherPlan
    } = await loadLauncher();
    const plan = buildLocalHumanTrialLauncherPlan([], safeEnv(), () => true);

    expect(plan.ok).toBe(true);
    expect(plan.mode).toBe("--run");
    expect(plan.browserCommand).toEqual({
      executable: process.execPath,
      args: [LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, "--run"]
    });
    expect(LOCAL_HUMAN_TRIAL_TIMEOUT_MS).toBe(75 * 60 * 1000);
    expect(plan.checks).toContain("exclusive local evaluator session");
    expect(plan.checks).toContain("local Docker endpoint attestation");
    expect(plan.checks).toContain("no external delivery or independent-human completion claim");
    expect(
      buildLocalHumanTrialLauncherPlan(["--verify-abort-cleanup"], safeEnv(), () => true)
    ).toMatchObject({ ok: true, mode: "--verify-abort-cleanup" });
  });

  it("fails closed for unsafe identity, profile, mode, runtime, or missing prerequisites", async () => {
    const {
      LOCAL_HUMAN_TRIAL_BROWSER_RUNNER,
      LOCAL_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE,
      buildLocalHumanTrialLauncherPlan
    } = await loadLauncher();

    expect(
      buildLocalHumanTrialLauncherPlan([], safeEnv({ CASEPROOF_SYNTHETIC_STAGING_LABEL: "production" }), () => true)
        .ok
    ).toBe(false);
    expect(
      buildLocalHumanTrialLauncherPlan(
        [],
        safeEnv({ CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic" }),
        () => true
      ).failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_LOOPBACK_ONLY" });
    expect(buildLocalHumanTrialLauncherPlan(["--publish"], safeEnv(), () => true).failures).toContainEqual({
      name: "LOCAL_HUMAN_TRIAL_MODE"
    });
    expect(
      buildLocalHumanTrialLauncherPlan([], safeEnv(), (path) => path !== LOCAL_HUMAN_TRIAL_BROWSER_RUNNER).failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_BROWSER_RUNNER" });
    expect(
      buildLocalHumanTrialLauncherPlan([], safeEnv(), (path) => path !== LOCAL_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE).failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_PLAYWRIGHT_DEPENDENCY" });
    expect(buildLocalHumanTrialLauncherPlan([], safeEnv(), () => true, "18.20.0").failures).toContainEqual({
      name: "LOCAL_HUMAN_TRIAL_NODE_RUNTIME"
    });
    expect(
      buildLocalHumanTrialLauncherPlan([], safeEnv({ DOCKER_HOST: "tcp://remote.example:2376" }), () => true)
        .failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_LOCAL_DOCKER" });
  });

  it("accepts only local Docker named-pipe or Unix-socket endpoints", async () => {
    const { inspectLocalDockerEndpoint, isLocalDockerEndpoint } = await loadLauncher();

    expect(isLocalDockerEndpoint("npipe:////./pipe/dockerDesktopLinuxEngine")).toBe(true);
    expect(isLocalDockerEndpoint("unix:///var/run/docker.sock")).toBe(true);
    expect(isLocalDockerEndpoint("npipe:////./pipe/unreviewed-engine")).toBe(false);
    expect(isLocalDockerEndpoint("unix:///tmp/unreviewed-docker.sock")).toBe(false);
    expect(isLocalDockerEndpoint("tcp://127.0.0.1:2375")).toBe(false);
    expect(isLocalDockerEndpoint("ssh://builder.example")).toBe(false);
    expect(await inspectLocalDockerEndpoint(safeEnv(), async () => "unix:///var/run/docker.sock")).toEqual({
      ok: true,
      endpoint: "unix:///var/run/docker.sock"
    });
    expect(await inspectLocalDockerEndpoint(safeEnv(), async () => "ssh://builder.example")).toEqual({
      ok: false,
      endpoint: "ssh://builder.example"
    });
    expect(
      await inspectLocalDockerEndpoint(safeEnv({ DOCKER_HOST: "tcp://remote.example:2376" }), async () => {
        throw new Error("must not inspect a context when DOCKER_HOST is explicit");
      })
    ).toEqual({ ok: false, endpoint: "tcp://remote.example:2376" });
  });

  it("holds an exclusive process lock until the evaluator session releases it", async () => {
    const { acquireLocalHumanTrialLock } = await loadLauncher();
    const directory = mkdtempSync(join(tmpdir(), "caseproof-local-trial-lock-"));
    const lockPath = join(directory, "session.lock");
    const lockPort = await availableLoopbackPort();
    try {
      const first = await acquireLocalHumanTrialLock(lockPath, { lockPort });
      const second = await acquireLocalHumanTrialLock(lockPath, { lockPort });
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(false);
      await first.release();
      const third = await acquireLocalHumanTrialLock(lockPath, { lockPort });
      expect(third.ok).toBe(true);
      await third.release();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("does not let a former owner remove a replaced session lock", async () => {
    const { acquireLocalHumanTrialLock } = await loadLauncher();
    const directory = mkdtempSync(join(tmpdir(), "caseproof-local-trial-lock-owner-"));
    const lockPath = join(directory, "session.lock");
    const lockPort = await availableLoopbackPort();
    try {
      const first = await acquireLocalHumanTrialLock(lockPath, { lockPort });
      expect(first.ok).toBe(true);
      expect(first.nonce).toMatch(/^[a-f0-9]{64}$/u);
      const original = JSON.parse(readFileSync(lockPath, "utf8"));
      expect(original).toMatchObject({ version: 1, pid: process.pid, nonce: first.nonce });

      writeFileSync(lockPath, JSON.stringify({ version: 1, pid: 999999, nonce: "b".repeat(64) }));
      await first.release();
      expect(existsSync(lockPath)).toBe(true);
      expect(readFileSync(lockPath, "utf8")).toContain("999999");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("replaces an orphaned attestation only after acquiring the OS-released loopback mutex", async () => {
    const { acquireLocalHumanTrialLock } = await loadLauncher();
    const directory = mkdtempSync(join(tmpdir(), "caseproof-local-trial-lock-recovery-"));
    const lockPath = join(directory, "session.lock");
    const lockPort = await availableLoopbackPort();
    try {
      writeFileSync(
        lockPath,
        JSON.stringify({ version: 1, pid: 999_999, nonce: "b".repeat(64) })
      );
      const recovered = await acquireLocalHumanTrialLock(lockPath, {
        lockPort,
        createNonce: () => "c".repeat(64)
      });
      expect(recovered.ok).toBe(true);
      expect(recovered.nonce).toBe("c".repeat(64));
      expect(JSON.parse(readFileSync(lockPath, "utf8"))).toMatchObject({
        version: 1,
        pid: process.pid,
        nonce: "c".repeat(64)
      });
      await recovered.release();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("allows exactly one concurrent orphan-recovery contender to own the attestation", async () => {
    const { acquireLocalHumanTrialLock } = await loadLauncher();
    const directory = mkdtempSync(join(tmpdir(), "caseproof-local-trial-lock-race-"));
    const lockPath = join(directory, "session.lock");
    const lockPort = await availableLoopbackPort();
    try {
      writeFileSync(
        lockPath,
        JSON.stringify({ version: 1, pid: 999_999, nonce: "b".repeat(64) })
      );
      const contenders = await Promise.all([
        acquireLocalHumanTrialLock(lockPath, {
          lockPort,
          createNonce: () => "c".repeat(64)
        }),
        acquireLocalHumanTrialLock(lockPath, {
          lockPort,
          createNonce: () => "d".repeat(64)
        })
      ]);
      const winners = contenders.filter((contender) => contender.ok);
      expect(winners).toHaveLength(1);
      expect(JSON.parse(readFileSync(lockPath, "utf8")).nonce).toBe(winners[0]?.nonce);
      await Promise.all(contenders.map((contender) => contender.release()));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("terminates and verifies the complete Windows process tree before returning", async () => {
    const { terminateProcessTree } = await loadLifecycle();
    const taskkill = new EventEmitter();
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => taskkill.emit("exit", 0));
      return taskkill;
    });
    const readWindowsProcessTable = vi
      .fn()
      .mockResolvedValueOnce([
        { pid: 4242, parentPid: 1, created: "root-created" },
        { pid: 4243, parentPid: 4242, created: "child-created" }
      ])
      .mockResolvedValueOnce([]);

    await expect(
      terminateProcessTree(
        { pid: 4242 },
        { platform: "win32", spawnImpl, readWindowsProcessTable }
      )
    ).resolves.toBe(true);
    expect(spawnImpl).toHaveBeenCalledWith(
      "taskkill",
      ["/PID", "4242", "/T", "/F"],
      expect.objectContaining({ stdio: "ignore", windowsHide: true })
    );
    expect(readWindowsProcessTable).toHaveBeenCalledTimes(2);
  });

  it("fails closed when a Windows descendant remains after taskkill succeeds", async () => {
    const { terminateProcessTree } = await loadLifecycle();
    const taskkill = new EventEmitter();
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => taskkill.emit("exit", 0));
      return taskkill;
    });
    const survivingTable = [
      { pid: 4242, parentPid: 1, created: "root-created" },
      { pid: 4243, parentPid: 4242, created: "child-created" }
    ];
    const readWindowsProcessTable = vi.fn(async () => survivingTable);

    await expect(
      terminateProcessTree(
        { pid: 4242 },
        {
          platform: "win32",
          spawnImpl,
          readWindowsProcessTable,
          waitImpl: async () => undefined,
          reapTimeoutMs: 1,
          reapPollMs: 1
        }
      )
    ).resolves.toBe(false);
  });

  it("reaps orphaned Windows descendants after the root has already exited", async () => {
    const { terminateProcessTree } = await loadLifecycle();
    const taskkill = new EventEmitter();
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => taskkill.emit("exit", 0));
      return taskkill;
    });
    const readWindowsProcessTable = vi
      .fn()
      .mockResolvedValueOnce([
        { pid: 4243, parentPid: 4242, created: "child-created" }
      ])
      .mockResolvedValueOnce([]);

    await expect(
      terminateProcessTree(
        { pid: 4242 },
        { platform: "win32", spawnImpl, readWindowsProcessTable }
      )
    ).resolves.toBe(true);
    expect(spawnImpl).toHaveBeenCalledWith(
      "taskkill",
      ["/PID", "4243", "/T", "/F"],
      expect.objectContaining({ stdio: "ignore", windowsHide: true })
    );
  });

  it("escalates and reaps a surviving POSIX process group", async () => {
    const { terminateProcessTree } = await loadLifecycle();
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

    await expect(
      terminateProcessTree(
        { pid: 4343 },
        {
          platform: "linux",
          killProcess,
          waitImpl: async () => undefined,
          forceKillDelayMs: 1,
          reapTimeoutMs: 1,
          reapPollMs: 1
        }
      )
    ).resolves.toBe(true);
    expect(killProcess).toHaveBeenCalledWith(-4343, "SIGTERM");
    expect(killProcess).toHaveBeenCalledWith(-4343, "SIGKILL");
  });

  it("verifies and reaps the process group after a guarded child exits", async () => {
    const { runProcess } = await loadLifecycle();
    const child = Object.assign(new EventEmitter(), {
      pid: 4344,
      stdout: new EventEmitter(),
      stderr: new EventEmitter()
    });
    let groupAlive = true;
    const killProcess = vi.fn((pid: number, signal?: string | number) => {
      expect(pid).toBe(-4344);
      if (signal === 0) {
        if (groupAlive) return true;
        throw Object.assign(new Error("gone"), { code: "ESRCH" });
      }
      if (signal === "SIGTERM") groupAlive = false;
      return true;
    });
    const pending = runProcess("node", ["browser-runner"], {
      platform: "linux",
      spawnImpl: () => child,
      killProcess,
      waitImpl: async () => undefined,
      verifyProcessTreeOnExit: true,
      timeoutMs: 1_000
    });
    child.emit("exit", 0);

    await expect(pending).resolves.toBe(0);
    expect(killProcess).toHaveBeenCalledWith(-4344, "SIGTERM");
  });

  it("returns the hard-stop code when post-exit process-tree reaping is unverified", async () => {
    const { runProcess } = await loadLifecycle();
    const child = Object.assign(new EventEmitter(), {
      pid: 4345,
      stdout: new EventEmitter(),
      stderr: new EventEmitter()
    });
    const killProcess = vi.fn((_pid: number, signal?: string | number) => {
      if (signal === 0) return true;
      return true;
    });
    const pending = runProcess("node", ["browser-runner"], {
      platform: "linux",
      spawnImpl: () => child,
      killProcess,
      waitImpl: async () => undefined,
      forceKillDelayMs: 1,
      reapTimeoutMs: 1,
      reapPollMs: 1,
      verifyProcessTreeOnExit: true,
      timeoutMs: 1_000
    });
    child.emit("exit", 1);

    await expect(pending).resolves.toBe(125);
  });

  it("reconciles the exact compose stack with an attested allowlisted child environment", async () => {
    const { LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, main } = await loadLauncher();
    const run = vi.fn(async () => 0);
    const fetchImpl = readyFetch();
    const output: string[] = [];
    const dependencies = safeDependencies();

    expect(
      await main(
        ["--verify-preparation"],
        safeEnv({
          DEBUG: "pw:api",
          NODE_DEBUG: "http",
          NODE_OPTIONS: "--inspect",
          PWDEBUG: "1",
          OPENAI_API_KEY: "must-not-reach-child",
          DATABASE_URL: "must-not-reach-child",
          SMOKE_API_TOKEN: "must-not-reach-child"
        }),
        run,
        fetchImpl as typeof fetch,
        (value) => output.push(value),
        dependencies.value
      )
    ).toBe(0);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[0]?.[0]).toBe("docker");
    expect(run.mock.calls[0]?.[1]).toEqual(expect.arrayContaining(["compose", "up", "--wait"]));
    expect(run.mock.calls[0]?.[2]).toMatchObject({ suppressStdout: true, suppressStderr: true });
    expect(run.mock.calls[1]?.[0]).toBe(process.execPath);
    expect(run.mock.calls[1]?.[1]).toEqual([LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, "--verify-preparation"]);
    expect(run.mock.calls[1]?.[2]).toMatchObject({
      suppressStderr: true,
      verifyProcessTreeOnExit: true
    });
    expect(run.mock.calls[1]?.[2]?.env).toMatchObject({
      CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging",
      CASEPROOF_SYNTHETIC_STAGING_PROFILE: "exact_local",
      DOCKER_HOST: "npipe:////./pipe/dockerDesktopLinuxEngine",
      CASEPROOF_LOCAL_TRIAL_SESSION_NONCE: "a".repeat(64),
      CASEPROOF_LOCAL_TRIAL_PARENT_PID: String(process.pid)
    });
    expect(run.mock.calls[1]?.[2]?.env).not.toHaveProperty("DEBUG");
    expect(run.mock.calls[1]?.[2]?.env).not.toHaveProperty("NODE_OPTIONS");
    expect(run.mock.calls[1]?.[2]?.env).not.toHaveProperty("OPENAI_API_KEY");
    expect(run.mock.calls[1]?.[2]?.env).not.toHaveProperty("DATABASE_URL");
    expect(run.mock.calls[1]?.[2]?.env).not.toHaveProperty("SMOKE_API_TOKEN");
    expect(output.join("\n")).toContain("healthy preflight; reconciling exact isolated stack");
    expect(dependencies.release).toHaveBeenCalledOnce();
  });

  it("waits for both backend and web readiness after starting an absent stack", async () => {
    const { main } = await loadLauncher();
    const run = vi.fn(async () => 0);
    let healthChecks = 0;
    let webChecks = 0;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/health")) {
        healthChecks += 1;
        return health(healthChecks > 1);
      }
      webChecks += 1;
      return web(webChecks > 1);
    });

    expect(
      await main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        fetchImpl as typeof fetch,
        () => undefined,
        safeDependencies().value
      )
    ).toBe(0);
    expect(run.mock.calls.map(([executable]) => executable)).toEqual(["docker", process.execPath]);
    expect(healthChecks).toBe(2);
    expect(webChecks).toBe(2);
  });

  it("blocks lock contention or a nonlocal active Docker context before Compose", async () => {
    const { main } = await loadLauncher();
    const run = vi.fn(async () => 0);
    const fetchImpl = readyFetch();

    expect(
      await main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        fetchImpl as typeof fetch,
        () => undefined,
        {
          acquireLock: () => ({ ok: false, nonce: "", release() {} }),
          pathExists: () => true,
          inspectDocker: async () => ({
            ok: true,
            endpoint: "npipe:////./pipe/dockerDesktopLinuxEngine"
          })
        }
      )
    ).toBe(3);
    expect(run).not.toHaveBeenCalled();

    const release = vi.fn();
    expect(
      await main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        fetchImpl as typeof fetch,
        () => undefined,
        {
          acquireLock: () => ({ ok: true, nonce: "a".repeat(64), release }),
          pathExists: () => true,
          inspectDocker: async () => ({ ok: false, endpoint: "" })
        }
      )
    ).toBe(2);
    expect(run).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
  });

  it("contains process-launch failures behind fixed output", async () => {
    const { main } = await loadLauncher();
    const run = vi.fn(async () => {
      throw new Error("sensitive-looking-process-error");
    });
    const output: string[] = [];

    expect(
      await main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        readyFetch() as typeof fetch,
        (value) => output.push(value),
        safeDependencies().value
      )
    ).toBe(1);
    expect(output.join("\n")).toContain("launcher process did not complete");
    expect(output.join("\n")).not.toMatch(/sensitive-looking|Bearer|https?:\/\//iu);
  });

  it("runs a separately attested owner cleanup after a browser timeout", async () => {
    const { LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, main } = await loadLauncher();
    const run = vi.fn(async (executable: string, args: string[]) => {
      if (executable === "docker") return 0;
      return args.at(-1) === "--cleanup-owner-workspace" ? 0 : 124;
    });
    const output: string[] = [];
    const dependencies = safeDependencies();

    expect(
      await main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        readyFetch() as typeof fetch,
        (value) => output.push(value),
        dependencies.value
      )
    ).toBe(124);
    expect(run).toHaveBeenCalledTimes(3);
    expect(run.mock.calls[2]?.[0]).toBe(process.execPath);
    expect(run.mock.calls[2]?.[1]).toEqual([
      LOCAL_HUMAN_TRIAL_BROWSER_RUNNER,
      "--cleanup-owner-workspace"
    ]);
    expect(run.mock.calls[2]?.[2]).toMatchObject({
      suppressStdout: true,
      suppressStderr: true
    });
    expect(output.join("\n")).toContain("launcher process did not complete");
    expect(dependencies.release).toHaveBeenCalledOnce();
  });

  it("stops the scoped stack and skips browser cleanup when tree shutdown is unverified", async () => {
    const { LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE, main } =
      await loadLauncher();
    const run = vi.fn(async (executable: string, args: string[]) => {
      if (executable === "docker") return 0;
      return LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE;
    });
    const output: string[] = [];

    await expect(
      main(
        ["--verify-preparation"],
        safeEnv(),
        run,
        readyFetch() as typeof fetch,
        (value) => output.push(value),
        safeDependencies().value
      )
    ).resolves.toBe(LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE);
    expect(run.mock.calls).toHaveLength(3);
    expect(run.mock.calls[2]?.[0]).toBe("docker");
    expect(run.mock.calls[2]?.[1]).toEqual(expect.arrayContaining(["compose", "down"]));
    expect(run.mock.calls.some(([, args]) => args.at(-1) === "--cleanup-owner-workspace")).toBe(false);
    expect(output.join("\n")).toContain("process-tree shutdown could not be verified");
  });

  it("reaps the primary browser and verifies owner cleanup on the first interrupt", async () => {
    const { LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, main } = await loadLauncher();
    const signals = new EventEmitter();
    const run = vi.fn(async (executable: string, args: string[], options?: any) => {
      if (executable === "docker") return 0;
      if (args.at(-1) === "--cleanup-owner-workspace") return 0;
      return new Promise<number>((resolveRun) => {
        const finish = () => resolveRun(Number(options?.signal?.reason ?? 1));
        if (options?.signal?.aborted) finish();
        else options?.signal?.addEventListener("abort", finish, { once: true });
      });
    });
    const dependencies = safeDependencies();

    const pending = main(
      ["--run"],
      safeEnv(),
      run,
      readyFetch() as typeof fetch,
      () => undefined,
      { ...dependencies.value, signalTarget: signals }
    );
    while (run.mock.calls.length < 2) await new Promise((resolveWait) => setTimeout(resolveWait, 0));
    signals.emit("SIGINT");

    await expect(pending).resolves.toBe(130);
    expect(run.mock.calls.at(-1)?.[1]).toEqual([
      LOCAL_HUMAN_TRIAL_BROWSER_RUNNER,
      "--cleanup-owner-workspace"
    ]);
    expect(dependencies.release).toHaveBeenCalledOnce();
    expect(signals.listenerCount("SIGINT")).toBe(0);
    expect(signals.listenerCount("SIGTERM")).toBe(0);
  });

  it("does not run Docker, inspect Docker, or acquire a lock for an unsafe request", async () => {
    const { main } = await loadLauncher();
    const run = vi.fn(async () => 0);
    const fetchImpl = readyFetch();
    const acquireLock = vi.fn(() => ({ ok: true, nonce: "a".repeat(64), release() {} }));
    const inspectDocker = vi.fn(async () => ({
      ok: true,
      endpoint: "npipe:////./pipe/dockerDesktopLinuxEngine"
    }));

    expect(
      await main(
        ["--publish"],
        safeEnv(),
        run,
        fetchImpl as typeof fetch,
        () => undefined,
        { acquireLock, inspectDocker }
      )
    ).toBe(2);
    expect(run).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(acquireLock).not.toHaveBeenCalled();
    expect(inspectDocker).not.toHaveBeenCalled();
  });

  it("formats only fixed, minimized launcher output", async () => {
    const { buildLocalHumanTrialLauncherPlan, formatLocalHumanTrialLauncherPlan } = await loadLauncher();
    const output = formatLocalHumanTrialLauncherPlan(
      buildLocalHumanTrialLauncherPlan([], safeEnv(), () => true),
      true
    );

    expect(output).toContain("independent human completion: not inferred");
    expect(output).not.toMatch(/https?:\/\/|CPTRIAL-|access[_ -]?token|identity[_ -]?token/iu);
  });
});
