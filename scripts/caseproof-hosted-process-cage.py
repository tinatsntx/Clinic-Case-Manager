import ctypes
import json
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time


PR_SET_CHILD_SUBREAPER = 36
TREE_UNVERIFIED_EXIT_CODE = 125
TERM_GRACE_SECONDS = 5.0
KILL_GRACE_SECONDS = 10.0
POLL_SECONDS = 0.05
QUIESCENT_EMPTY_SCANS = 5
UNSHARE_ARGUMENTS = (
    "--user",
    "--map-current-user",
    "--keep-caps",
    "--mount",
    "--pid",
    "--fork",
    "--mount-proc",
    "--kill-child=SIGKILL",
    "--",
)
SAFE_CHILD_ENV_KEYS = frozenset(
    {
        "CI",
        "DISPLAY",
        "LANG",
        "LC_ALL",
        "NODE_ENV",
        "PLAYWRIGHT_BROWSERS_PATH",
        "TZ",
        "XAUTHORITY",
        "GITHUB_ACTIONS",
        "GITHUB_EVENT_NAME",
        "GITHUB_JOB",
        "GITHUB_REF",
        "GITHUB_REPOSITORY",
        "GITHUB_RUN_ATTEMPT",
        "GITHUB_RUN_ID",
        "GITHUB_SHA",
        "CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA",
        "CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED",
        "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED",
        "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
        "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED",
        "CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED",
        "CASEPROOF_HOSTED_WORKFLOW_PREATTESTED",
        "CASEPROOF_MONITOR_BACKEND_URL",
        "CASEPROOF_MONITOR_ENVIRONMENT_LABEL",
        "CASEPROOF_MONITOR_HOSTED_APPROVED",
        "CASEPROOF_MONITOR_MODE",
        "CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP",
        "CASEPROOF_MONITOR_WEB_URL",
        "CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN",
        "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED",
        "CASEPROOF_SYNTHETIC_STAGING_LABEL",
        "CASEPROOF_SYNTHETIC_STAGING_PROFILE",
        "CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN",
        "SMOKE_BACKEND_URL",
        "SMOKE_OIDC_AUDIENCE",
        "SMOKE_OIDC_CLIENT_ID",
        "SMOKE_OIDC_ISSUER",
        "SMOKE_WEB_URL",
    }
)
SYSTEM_PATH_DIRECTORIES = (
    "/usr/local/sbin",
    "/usr/local/bin",
    "/usr/sbin",
    "/usr/bin",
    "/sbin",
    "/bin",
)
NAMESPACE_ENTRY = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "caseproof-hosted-namespace-entry.py",
)
TCP_X11_DISPLAY = re.compile(r"127\.0\.0\.1:[0-9]{1,5}(?:\.[0-9]+)?")


def fixed_output(decision, mission_exit_code=None):
    print("CASEPROOF_HOSTED_PROCESS_CAGE")
    print(f"DECISION={decision}")
    if mission_exit_code is not None:
        print(f"MISSION_EXIT_CODE={mission_exit_code}")


def enable_subreaper():
    libc = ctypes.CDLL(None, use_errno=True)
    return libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) == 0


def process_rows():
    rows = []
    try:
        names = os.listdir("/proc")
    except OSError as error:
        raise RuntimeError("Process inventory is unavailable.") from error
    for name in names:
        if not name.isdigit():
            continue
        try:
            with open(f"/proc/{name}/stat", encoding="utf-8") as process_stat:
                stat = process_stat.read()
            tail = stat[stat.rfind(")") + 2 :].split()
            rows.append((int(name), int(tail[1]), tail[0]))
        except FileNotFoundError:
            continue
        except (PermissionError, IndexError, OSError, ValueError) as error:
            raise RuntimeError("Process inventory is incomplete.") from error
    return rows


def descendants(parent_pid):
    children = {}
    states = {}
    for pid, ppid, state in process_rows():
        children.setdefault(ppid, []).append(pid)
        states[pid] = state
    if parent_pid not in states:
        raise RuntimeError("Process-cage identity is unverifiable.")
    found = set()
    pending = list(children.get(parent_pid, []))
    while pending:
        pid = pending.pop()
        if pid in found:
            continue
        found.add(pid)
        pending.extend(children.get(pid, []))
    return {pid for pid in found if states.get(pid) != "Z"}


def reap_children():
    while True:
        try:
            pid, _status = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return
        if pid == 0:
            return


def signal_processes(pids, signum):
    for pid in sorted(pids, reverse=True):
        try:
            os.kill(pid, signum)
        except ProcessLookupError:
            continue
        except OSError:
            return False
    return True


def wait_for_empty(parent_pid, timeout_seconds):
    deadline = time.monotonic() + timeout_seconds
    empty_scans = 0
    try:
        while time.monotonic() < deadline:
            reap_children()
            if descendants(parent_pid):
                empty_scans = 0
            else:
                empty_scans += 1
                if empty_scans >= QUIESCENT_EMPTY_SCANS:
                    return True
            time.sleep(POLL_SECONDS)
        return False
    except RuntimeError:
        return False


def reap_process_cage(parent_pid):
    try:
        survivors = descendants(parent_pid)
        if not survivors:
            return wait_for_empty(parent_pid, TERM_GRACE_SECONDS)
        if not signal_processes(survivors, signal.SIGTERM):
            return False
        if wait_for_empty(parent_pid, TERM_GRACE_SECONDS):
            return True
        survivors = descendants(parent_pid)
        if not signal_processes(survivors, signal.SIGKILL):
            return False
    except RuntimeError:
        return False
    return wait_for_empty(parent_pid, KILL_GRACE_SECONDS)


def normalized_exit_code(return_code):
    if return_code is None:
        return 1
    if return_code < 0:
        return 128 + abs(return_code)
    return return_code


def contained_path(parent, child):
    try:
        return os.path.commonpath((parent, child)) == parent
    except ValueError:
        return False


def read_only_mount_anchor(path):
    current = os.path.realpath(path)
    if not os.path.isabs(current) or current == os.path.sep:
        raise ValueError("Trusted path has no safe mount anchor.")
    anchor = current
    candidate = current
    while candidate != os.path.sep:
        if os.access(candidate, os.W_OK):
            anchor = candidate
        candidate = os.path.dirname(candidate)
    if os.access(os.path.sep, os.W_OK):
        raise ValueError("Trusted path has a writable filesystem root.")
    return anchor


def legacy_session_bus_is_absent(home_root):
    if os.path.lexists(os.path.join(home_root, ".dbus", "session-bus")):
        return False
    temp_roots = {"/tmp"}
    for key in ("TMPDIR", "TMP", "TEMP"):
        candidate = os.environ.get(key, "").strip()
        if candidate and os.path.isabs(candidate) and os.path.isdir(candidate):
            temp_roots.add(os.path.realpath(candidate))
    for temp_root in temp_roots:
        try:
            entries = os.scandir(temp_root)
        except OSError:
            return False
        with entries:
            for entry in entries:
                if not entry.name.startswith("dbus-"):
                    continue
                try:
                    metadata = entry.stat(follow_symlinks=True)
                except OSError:
                    return False
                if metadata.st_uid == os.getuid() and stat.S_ISSOCK(metadata.st_mode):
                    return False
    return True


def deduplicated_mount_anchors(paths):
    anchors = []
    for candidate in sorted(
        {read_only_mount_anchor(path) for path in paths},
        key=lambda value: (value.count(os.path.sep), value),
    ):
        if any(contained_path(anchor, candidate) for anchor in anchors):
            continue
        anchors = [
            anchor for anchor in anchors if not contained_path(candidate, anchor)
        ]
        anchors.append(candidate)
    if not anchors or any(anchor == os.path.sep for anchor in anchors):
        raise ValueError("Trusted mount anchors are not safely bounded.")
    return anchors


def host_runtime_roots(critical_paths):
    candidates = []
    configured = os.environ.get("XDG_RUNTIME_DIR", "").strip()
    if configured:
        if not os.path.isabs(configured) or not os.path.isdir(configured):
            raise ValueError("Host runtime directory is invalid.")
        candidates.append(os.path.realpath(configured))
    canonical = f"/run/user/{os.getuid()}"
    if os.path.isdir(canonical):
        candidates.append(os.path.realpath(canonical))
    system_bus_root = "/run/dbus"
    if os.path.isdir(system_bus_root):
        candidates.append(os.path.realpath(system_bus_root))
    roots = sorted(set(candidates))
    for root in roots:
        if (
            root == os.path.sep
            or any(contained_path(root, critical) for critical in critical_paths)
        ):
            raise ValueError("Host runtime directory overlaps trusted runner state.")
    return roots


def session_bus_is_masked(runtime_roots):
    address = os.environ.get("DBUS_SESSION_BUS_ADDRESS", "").strip()
    if not address:
        return True
    for entry in address.split(";"):
        fields = entry.split(",")
        if not fields or not fields[0].startswith("unix:path="):
            return False
        socket_path = fields[0][len("unix:path=") :]
        if (
            not socket_path
            or "%" in socket_path
            or not os.path.isabs(socket_path)
            or not any(
                contained_path(root, os.path.realpath(socket_path))
                for root in runtime_roots
            )
        ):
            return False
    return True


def runner_paths(output_path):
    workspace = os.path.realpath(os.environ.get("GITHUB_WORKSPACE", "").strip())
    runner_temp = os.path.realpath(os.environ.get("RUNNER_TEMP", "").strip())
    home_root = os.path.realpath(os.environ.get("HOME", "").strip())
    output_directory = os.path.dirname(os.path.realpath(output_path))
    runner_root = os.path.dirname(runner_temp)
    runner_install_root = os.path.dirname(runner_root)
    valid = (
        workspace
        and runner_temp
        and home_root
        and output_directory
        and runner_root not in ("", os.path.sep)
        and runner_install_root not in ("", os.path.sep)
        and os.path.isdir(workspace)
        and os.path.isdir(runner_temp)
        and os.path.isdir(home_root)
        and os.path.isdir(output_directory)
        and contained_path(runner_root, workspace)
        and contained_path(runner_install_root, runner_root)
        and contained_path(runner_temp, output_directory)
    )
    if not valid:
        raise ValueError("Runner paths are not safely bounded.")
    if not legacy_session_bus_is_absent(home_root):
        raise ValueError("Legacy host session bus discovery is active.")
    mount_anchors = deduplicated_mount_anchors((runner_install_root, home_root))
    runtime_roots = host_runtime_roots(
        (workspace, runner_temp, runner_root, runner_install_root, home_root)
    )
    if not session_bus_is_masked(runtime_roots):
        raise ValueError("Host session bus cannot be safely masked.")
    return (
        workspace,
        runner_temp,
        runner_root,
        runner_install_root,
        home_root,
        output_directory,
        mount_anchors,
        runtime_roots,
    )


def sanitized_child_env(mission_executable, runner_install_root, home_root):
    child_env = {
        key: value
        for key, value in os.environ.items()
        if key in SAFE_CHILD_ENV_KEYS and value
    }
    path_directories = [os.path.dirname(os.path.realpath(mission_executable))]
    path_directories.extend(
        directory
        for directory in SYSTEM_PATH_DIRECTORIES
        if os.path.isdir(directory)
        and (
            contained_path(runner_install_root, directory)
            or contained_path(home_root, directory)
            or not os.access(directory, os.W_OK)
        )
    )
    child_env["PATH"] = os.pathsep.join(dict.fromkeys(path_directories))
    return child_env


def executable_is_immutable(executable, runner_install_root):
    executable = os.path.realpath(executable)
    if contained_path(runner_install_root, executable):
        return True
    current = os.path.dirname(executable)
    while current and current != os.path.sep:
        if os.access(current, os.W_OK):
            return False
        current = os.path.dirname(current)
    return not os.access(executable, os.W_OK)


def host_groups_are_safe():
    primary_group = os.getgid()
    return all(group == primary_group for group in os.getgroups())


def display_is_safe():
    display = os.environ.get("DISPLAY", "").strip()
    return not display or TCP_X11_DISPLAY.fullmatch(display) is not None


def main(argv):
    if sys.platform != "linux" or len(argv) < 3 or argv[1] != "--":
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    if not enable_subreaper():
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    if not host_groups_are_safe():
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    if not display_is_safe():
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE

    output_path = os.environ.get("GITHUB_OUTPUT", "").strip()
    unshare_path = shutil.which("unshare")
    setpriv_path = shutil.which("setpriv")
    mission_executable = shutil.which(argv[2]) if not os.path.isabs(argv[2]) else argv[2]
    try:
        (
            workspace,
            runner_temp,
            runner_root,
            runner_install_root,
            home_root,
            output_directory,
            mount_anchors,
            runtime_roots,
        ) = runner_paths(output_path)
    except ValueError:
        (
            workspace,
            runner_temp,
            runner_root,
            runner_install_root,
            home_root,
            output_directory,
            mount_anchors,
            runtime_roots,
        ) = (
            "",
            "",
            "",
            "",
            "",
            "",
            [],
            [],
        )
    if (
        not unshare_path
        or not setpriv_path
        or not mission_executable
        or not os.path.isfile(mission_executable)
        or not output_path
        or not os.path.isfile(output_path)
        or not workspace
        or not runner_temp
        or not runner_root
        or not runner_install_root
        or not home_root
        or not output_directory
        or not mount_anchors
        or not os.path.isfile(NAMESPACE_ENTRY)
    ):
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    if any(
        not executable_is_immutable(executable, runner_install_root)
        for executable in (unshare_path, setpriv_path, mission_executable)
    ):
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    os.environ.pop("GITHUB_OUTPUT", None)
    try:
        descendants(os.getpid())
    except RuntimeError:
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE

    try:
        private_state_root = tempfile.mkdtemp(
            prefix="caseproof-hosted-state-", dir=runner_temp
        )
    except OSError:
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE
    child_env = sanitized_child_env(
        mission_executable, runner_install_root, home_root
    )
    child_env["CASEPROOF_HOSTED_PROCESS_CAGE_ACTIVE"] = "true"
    child_env["CASEPROOF_HOSTED_PROCESS_CAGE_PID"] = str(os.getpid())
    child_env["CASEPROOF_HOSTED_PROCESS_NAMESPACE_ACTIVE"] = "true"
    child_env["CASEPROOF_HOSTED_MASKED_OUTPUT_DIRECTORY"] = output_directory
    child_env["CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT"] = runner_root
    child_env["CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT"] = runner_install_root
    child_env["CASEPROOF_HOSTED_READ_ONLY_HOME_ROOT"] = home_root
    child_env["CASEPROOF_HOSTED_PRIMARY_GID"] = str(os.getgid())
    child_env["CASEPROOF_HOSTED_WORKSPACE"] = workspace
    child_env["CASEPROOF_HOSTED_PRIVATE_STATE_ROOT"] = private_state_root
    child_env["CASEPROOF_HOSTED_SETPRIV_PATH"] = os.path.realpath(setpriv_path)
    child_env["CASEPROOF_HOSTED_READ_ONLY_MOUNT_ANCHORS"] = json.dumps(
        mount_anchors, separators=(",", ":")
    )
    child_env["CASEPROOF_HOSTED_MASKED_RUNTIME_ROOTS"] = json.dumps(
        runtime_roots, separators=(",", ":")
    )
    child = None
    requested_signal = None
    signal_deadline = None

    def handle_signal(signum, _frame):
        nonlocal requested_signal, signal_deadline
        if requested_signal is None:
            requested_signal = signum
            signal_deadline = time.monotonic() + TERM_GRACE_SECONDS
        if child is not None and child.poll() is None:
            try:
                child.send_signal(signum)
            except ProcessLookupError:
                pass

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    try:
        child = subprocess.Popen(
            [
                unshare_path,
                *UNSHARE_ARGUMENTS,
                sys.executable,
                NAMESPACE_ENTRY,
                "--",
                os.path.realpath(mission_executable),
                *argv[3:],
            ],
            env=child_env,
            close_fds=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        while child.poll() is None:
            if signal_deadline is not None and time.monotonic() >= signal_deadline:
                child.kill()
                signal_deadline = None
            time.sleep(POLL_SECONDS)
        child_code = normalized_exit_code(child.returncode)
    except (OSError, ValueError):
        child_code = 1

    tree_safe = reap_process_cage(os.getpid())
    try:
        os.rmdir(private_state_root)
    except OSError:
        tree_safe = False
    if not tree_safe:
        fixed_output("BLOCKED")
        return TREE_UNVERIFIED_EXIT_CODE

    if requested_signal is not None and child_code == 0:
        child_code = 128 + requested_signal
    fixed_output("SAFE", child_code)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
