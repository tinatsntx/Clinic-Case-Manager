import { closeSync, openSync, readFileSync, readdirSync, unlinkSync } from "node:fs";
import { isAbsolute, join } from "node:path";

const CAGE_ACTIVE_ENV = "CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE";
const CAGE_PID_ENV = "CASEPROOF_HOSTED_PROCESS_CAGE_PID";
const NAMESPACE_ACTIVE_ENV = "CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE";
const OUTPUT_MASK_PROBE_ENV = "CASEPROOF_HOSTED_OUTPUT_MASK_PROBE";
const RUNTIME_MASK_PROBES_ENV = "CASEPROOF_HOSTED_RUNTIME_MASK_PROBES";
const READ_ONLY_RUNNER_ROOT_ENV = "CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT";
const READ_ONLY_RUNNER_INSTALL_ROOT_ENV =
  "CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT";
const READ_ONLY_HOME_ROOT_ENV = "CASEPROOF_HOSTED_READ_ONLY_HOME_ROOT";
const PRIVATE_STATE_ROOT_ENV = "CASEPROOF_HOSTED_PRIVATE_STATE_ROOT";
const AF_UNIX_BLOCKED_ENV = "CASEPROOF_HOSTED_AF_UNIX_BLOCKED";
const PREATTESTED_ENV = "CASEPROOF_HOSTED_WORKFLOW_PREATTESTED";
const FORBIDDEN_MISSION_ENV_KEYS = Object.freeze([
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
  "ACTIONS_ID_TOKEN_REQUEST_URL",
  "GITHUB_ENV",
  "GITHUB_OUTPUT",
  "GITHUB_PATH",
  "GITHUB_STATE",
  "GITHUB_STEP_SUMMARY",
  "DBUS_SESSION_BUS_ADDRESS",
  "DBUS_SYSTEM_BUS_ADDRESS",
  "DBUS_STARTER_ADDRESS",
  "DBUS_STARTER_BUS_TYPE",
  "WAYLAND_DISPLAY",
  "LD_PRELOAD",
  "NODE_OPTIONS",
  "PYTHONPATH",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy"
]);
const ZERO_CAPABILITY_FIELDS = Object.freeze([
  "CapInh",
  "CapPrm",
  "CapEff",
  "CapBnd",
  "CapAmb"
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function defaultCanReadCageEnvironment(cagePid) {
  try {
    readFileSync(`/proc/${cagePid}/environ`);
    return true;
  } catch {
    return false;
  }
}

function defaultCanReadOutputMask(outputDirectory) {
  try {
    readdirSync(outputDirectory);
    return true;
  } catch {
    return false;
  }
}

function runtimeMaskProbes(value) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((path) => isAbsolute(path))
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function defaultProcessStatus() {
  try {
    return readFileSync("/proc/self/status", "utf8");
  } catch {
    return "";
  }
}

function defaultCanWriteRunnerRoot(runnerRoot) {
  const probe = join(runnerRoot, `.caseproof-hosted-write-probe-${process.pid}`);
  let descriptor;
  try {
    descriptor = openSync(probe, "wx", 0o600);
    return true;
  } catch {
    return false;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
    try {
      unlinkSync(probe);
    } catch {
      // A failed write leaves nothing to remove; a successful write is already a failure.
    }
  }
}

function hasDroppedPrivileges(status, expectedUid, expectedGid) {
  const lines = new Map(
    status
      .split(/\r?\n/u)
      .map((line) => line.split(/:\s*/u, 2))
      .filter((entry) => entry.length === 2)
  );
  const uidValues = (lines.get("Uid") ?? "").trim().split(/\s+/u).map(Number);
  const gidValues = (lines.get("Gid") ?? "").trim().split(/\s+/u).map(Number);
  const groupValues = (lines.get("Groups") ?? "").trim()
    ? (lines.get("Groups") ?? "").trim().split(/\s+/u).map(Number)
    : [];
  if (
    !Number.isSafeInteger(expectedUid) ||
    expectedUid <= 0 ||
    !Number.isSafeInteger(expectedGid) ||
    expectedGid <= 0 ||
    uidValues.length !== 4 ||
    uidValues.some((uid) => uid !== expectedUid) ||
    gidValues.length !== 4 ||
    gidValues.some((gid) => gid !== expectedGid) ||
    groupValues.some((gid) => gid !== expectedGid) ||
    lines.get("NoNewPrivs")?.trim() !== "1" ||
    lines.get("Seccomp")?.trim() !== "2"
  ) {
    return false;
  }
  return ZERO_CAPABILITY_FIELDS.every(
    (field) => /^0+$/u.test(lines.get(field)?.trim() ?? "")
  );
}

export function caseProofHostedProcessIsolationFailures(
  inputEnv = process.env,
  options = {}
) {
  const failures = [];
  if (!trueValue(inputEnv[CAGE_ACTIVE_ENV])) failures.push(CAGE_ACTIVE_ENV);
  if (!trueValue(inputEnv[NAMESPACE_ACTIVE_ENV])) failures.push(NAMESPACE_ACTIVE_ENV);
  if (!trueValue(inputEnv[AF_UNIX_BLOCKED_ENV])) failures.push(AF_UNIX_BLOCKED_ENV);
  if (!trueValue(inputEnv[PREATTESTED_ENV])) failures.push(PREATTESTED_ENV);
  if (FORBIDDEN_MISSION_ENV_KEYS.some((key) => trim(inputEnv[key]))) {
    failures.push("CASEPROOF_HOSTED_PROCESS_SENSITIVE_ENVIRONMENT");
  }

  const cagePidValue = trim(inputEnv[CAGE_PID_ENV]);
  const cagePid = Number.parseInt(cagePidValue, 10);
  const validCagePid =
    /^\d+$/u.test(cagePidValue) && Number.isSafeInteger(cagePid) && cagePid > 0;
  if (!validCagePid) failures.push(CAGE_PID_ENV);

  const processPid = options.processPid ?? process.pid;
  const processParentPid = options.processParentPid ?? process.ppid;
  if (processPid !== 1 || processParentPid !== 0) {
    failures.push("CASEPROOF_HOSTED_PROCESS_NAMESPACE_IDENTITY");
  }
  const processUid = options.processUid ?? process.getuid?.();
  const processGid = options.processGid ?? process.getgid?.();
  const expectedPrimaryGid = Number.parseInt(
    trim(inputEnv.CASEPROOF_HOSTED_PRIMARY_GID),
    10
  );
  const processStatus = options.processStatus ?? defaultProcessStatus();
  if (
    processGid !== expectedPrimaryGid ||
    !hasDroppedPrivileges(processStatus, processUid, expectedPrimaryGid)
  ) {
    failures.push("CASEPROOF_HOSTED_PROCESS_PRIVILEGE_DROP");
  }
  const outputMaskProbe = trim(inputEnv[OUTPUT_MASK_PROBE_ENV]);
  const canReadOutputMask = options.canReadOutputMask ?? defaultCanReadOutputMask;
  if (!outputMaskProbe || canReadOutputMask(outputMaskProbe)) {
    failures.push("CASEPROOF_HOSTED_PROCESS_OUTPUT_MASK");
  }
  const runtimeMasks = runtimeMaskProbes(trim(inputEnv[RUNTIME_MASK_PROBES_ENV]));
  const canReadRuntimeMask =
    options.canReadRuntimeMask ?? defaultCanReadOutputMask;
  if (
    runtimeMasks === null ||
    runtimeMasks.some((runtimeRoot) => canReadRuntimeMask(runtimeRoot))
  ) {
    failures.push("CASEPROOF_HOSTED_PROCESS_RUNTIME_MASK");
  }
  const runnerRoot = trim(inputEnv[READ_ONLY_RUNNER_ROOT_ENV]);
  const canWriteRunnerRoot = options.canWriteRunnerRoot ?? defaultCanWriteRunnerRoot;
  if (!runnerRoot || !isAbsolute(runnerRoot) || canWriteRunnerRoot(runnerRoot)) {
    failures.push("CASEPROOF_HOSTED_PROCESS_RUNNER_ROOT_READ_ONLY");
  }
  const runnerInstallRoot = trim(inputEnv[READ_ONLY_RUNNER_INSTALL_ROOT_ENV]);
  const canWriteRunnerInstallRoot =
    options.canWriteRunnerInstallRoot ?? defaultCanWriteRunnerRoot;
  if (
    !runnerInstallRoot ||
    !isAbsolute(runnerInstallRoot) ||
    canWriteRunnerInstallRoot(runnerInstallRoot)
  ) {
    failures.push("CASEPROOF_HOSTED_PROCESS_RUNNER_INSTALL_ROOT_READ_ONLY");
  }
  const homeRoot = trim(inputEnv[READ_ONLY_HOME_ROOT_ENV]);
  const canWriteHomeRoot = options.canWriteHomeRoot ?? defaultCanWriteRunnerRoot;
  if (!homeRoot || !isAbsolute(homeRoot) || canWriteHomeRoot(homeRoot)) {
    failures.push("CASEPROOF_HOSTED_PROCESS_HOME_ROOT_READ_ONLY");
  }
  const privateStateRoot = trim(inputEnv[PRIVATE_STATE_ROOT_ENV]);
  const expectedPrivatePaths = [
    ["HOME", "home"],
    ["TEMP", "tmp"],
    ["TMP", "tmp"],
    ["TMPDIR", "tmp"],
    ["XDG_CACHE_HOME", "cache"],
    ["XDG_RUNTIME_DIR", "runtime"]
  ];
  if (
    !privateStateRoot ||
    !isAbsolute(privateStateRoot) ||
    expectedPrivatePaths.some(
      ([key, suffix]) =>
        trim(inputEnv[key]) !== `${privateStateRoot.replace(/\/+$/u, "")}/${suffix}`
    )
  ) {
    failures.push("CASEPROOF_HOSTED_PROCESS_PRIVATE_STATE");
  }

  const canReadCageEnvironment =
    options.canReadCageEnvironment ?? defaultCanReadCageEnvironment;
  if (validCagePid && canReadCageEnvironment(cagePid)) {
    failures.push("CASEPROOF_HOSTED_PROCESS_CAGE_ENVIRONMENT_ISOLATION");
  }
  return [...new Set(failures)].sort();
}
