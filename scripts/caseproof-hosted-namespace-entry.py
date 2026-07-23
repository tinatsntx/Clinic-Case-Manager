import ctypes
import errno
import json
import os
import shutil
import sys


TREE_UNVERIFIED_EXIT_CODE = 125
AT_FDCWD = -100
AT_RECURSIVE = 0x8000
MOUNT_ATTR_RDONLY = 0x00000001
MOUNT_ATTR_NOSUID = 0x00000002
MOUNT_ATTR_NODEV = 0x00000004
MOUNT_SETATTR_SYSCALL_X86_64 = 442
MS_BIND = 4096
MS_REC = 16384
MS_PRIVATE = 1 << 18
MS_NOSUID = 2
MS_NODEV = 4
MS_NOEXEC = 8
PR_SET_NO_NEW_PRIVS = 38
PR_SET_SECCOMP = 22
SECCOMP_MODE_FILTER = 2
SECCOMP_RET_KILL_PROCESS = 0x80000000
SECCOMP_RET_ERRNO = 0x00050000
SECCOMP_RET_ALLOW = 0x7FFF0000
BPF_LD_W_ABS = 0x20
BPF_JMP_JEQ_K = 0x15
BPF_RET_K = 0x06
AUDIT_ARCH_X86_64 = 0xC000003E
SYS_SOCKET_X86_64 = 41
SYS_IO_URING_SETUP_X86_64 = 425
X32_SYSCALL_BIT = 0x40000000
AF_UNIX = 1


class MountAttr(ctypes.Structure):
    _fields_ = [
        ("attr_set", ctypes.c_uint64),
        ("attr_clr", ctypes.c_uint64),
        ("propagation", ctypes.c_uint64),
        ("userns_fd", ctypes.c_uint64),
    ]


class SockFilter(ctypes.Structure):
    _fields_ = [
        ("code", ctypes.c_ushort),
        ("jt", ctypes.c_ubyte),
        ("jf", ctypes.c_ubyte),
        ("k", ctypes.c_uint),
    ]


class SockFprog(ctypes.Structure):
    _fields_ = [
        ("length", ctypes.c_ushort),
        ("filters", ctypes.POINTER(SockFilter)),
    ]


def mount(libc, source, target, filesystem, flags, data):
    return libc.mount(
        os.fsencode(source) if source is not None else None,
        os.fsencode(target),
        os.fsencode(filesystem) if filesystem is not None else None,
        flags,
        os.fsencode(data) if data is not None else None,
    ) == 0


def recursively_lock_mount(libc, target):
    attributes = MountAttr(
        MOUNT_ATTR_RDONLY | MOUNT_ATTR_NOSUID | MOUNT_ATTR_NODEV,
        0,
        0,
        0,
    )
    return libc.syscall(
        MOUNT_SETATTR_SYSCALL_X86_64,
        AT_FDCWD,
        os.fsencode(target),
        AT_RECURSIVE,
        ctypes.byref(attributes),
        ctypes.sizeof(attributes),
    ) == 0


def block_new_unix_sockets(libc):
    filters = (SockFilter * 13)(
        SockFilter(BPF_LD_W_ABS, 0, 0, 4),
        SockFilter(BPF_JMP_JEQ_K, 1, 0, AUDIT_ARCH_X86_64),
        SockFilter(BPF_RET_K, 0, 0, SECCOMP_RET_KILL_PROCESS),
        SockFilter(BPF_LD_W_ABS, 0, 0, 0),
        SockFilter(BPF_JMP_JEQ_K, 7, 0, SYS_IO_URING_SETUP_X86_64),
        SockFilter(
            BPF_JMP_JEQ_K,
            6,
            0,
            X32_SYSCALL_BIT | SYS_IO_URING_SETUP_X86_64,
        ),
        SockFilter(BPF_JMP_JEQ_K, 2, 0, SYS_SOCKET_X86_64),
        SockFilter(BPF_JMP_JEQ_K, 1, 0, X32_SYSCALL_BIT | SYS_SOCKET_X86_64),
        SockFilter(BPF_RET_K, 0, 0, SECCOMP_RET_ALLOW),
        SockFilter(BPF_LD_W_ABS, 0, 0, 16),
        SockFilter(BPF_JMP_JEQ_K, 1, 0, AF_UNIX),
        SockFilter(BPF_RET_K, 0, 0, SECCOMP_RET_ALLOW),
        SockFilter(BPF_RET_K, 0, 0, SECCOMP_RET_ERRNO | errno.EAFNOSUPPORT),
    )
    program = SockFprog(len(filters), filters)
    return (
        libc.prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) == 0
        and libc.prctl(
            PR_SET_SECCOMP,
            SECCOMP_MODE_FILTER,
            ctypes.byref(program),
        )
        == 0
    )


def parse_path_list(value):
    try:
        paths = json.loads(value)
    except (TypeError, ValueError):
        return None
    if (
        not isinstance(paths, list)
        or any(not isinstance(path, str) or not os.path.isabs(path) for path in paths)
    ):
        return None
    return paths


def contained_path(parent, child):
    try:
        return os.path.commonpath((parent, child)) == parent
    except ValueError:
        return False


def main(argv):
    if sys.platform != "linux" or len(argv) < 3 or argv[1] != "--":
        return TREE_UNVERIFIED_EXIT_CODE
    output_directory = os.environ.pop(
        "CASEPROOF_HOSTED_MASKED_OUTPUT_DIRECTORY", ""
    ).strip()
    runner_root = os.environ.pop(
        "CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT", ""
    ).strip()
    runner_install_root = os.environ.pop(
        "CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT", ""
    ).strip()
    home_root = os.environ.pop("CASEPROOF_HOSTED_READ_ONLY_HOME_ROOT", "").strip()
    workspace = os.environ.pop("CASEPROOF_HOSTED_WORKSPACE", "").strip()
    private_state_root = os.environ.get(
        "CASEPROOF_HOSTED_PRIVATE_STATE_ROOT", ""
    ).strip()
    setpriv_path = os.environ.pop("CASEPROOF_HOSTED_SETPRIV_PATH", "").strip()
    mount_anchors = parse_path_list(
        os.environ.pop("CASEPROOF_HOSTED_READ_ONLY_MOUNT_ANCHORS", "")
    )
    runtime_roots = parse_path_list(
        os.environ.pop("CASEPROOF_HOSTED_MASKED_RUNTIME_ROOTS", "")
    )
    xauthority_path = os.environ.pop("XAUTHORITY", "").strip()
    if (
        not output_directory
        or not runner_root
        or not runner_install_root
        or not home_root
        or not workspace
        or not private_state_root
        or not setpriv_path
        or not mount_anchors
        or runtime_roots is None
        or not all(os.path.isabs(path) for path in (
            output_directory,
            runner_root,
            runner_install_root,
            home_root,
            workspace,
            private_state_root,
            setpriv_path,
        ))
        or not os.path.isdir(output_directory)
        or not os.path.isdir(runner_root)
        or not os.path.isdir(runner_install_root)
        or not os.path.isdir(home_root)
        or not os.path.isdir(workspace)
        or not os.path.isdir(private_state_root)
        or not os.path.isfile(setpriv_path)
        or any(not os.path.isdir(path) or path == os.path.sep for path in mount_anchors)
        or any(not os.path.isdir(path) or path == os.path.sep for path in runtime_roots)
        or not all(
            any(contained_path(anchor, trusted_path) for anchor in mount_anchors)
            for trusted_path in (runner_install_root, home_root)
        )
        or any(
            contained_path(runtime_root, trusted_path)
            for runtime_root in runtime_roots
            for trusted_path in (
                output_directory,
                runner_root,
                runner_install_root,
                home_root,
                workspace,
                private_state_root,
            )
        )
    ):
        return TREE_UNVERIFIED_EXIT_CODE

    libc = ctypes.CDLL(None, use_errno=True)
    if not mount(libc, None, "/", None, MS_REC | MS_PRIVATE, None):
        return TREE_UNVERIFIED_EXIT_CODE
    for anchor in mount_anchors:
        if not mount(libc, anchor, anchor, None, MS_BIND | MS_REC, None):
            return TREE_UNVERIFIED_EXIT_CODE
        if not recursively_lock_mount(libc, anchor):
            return TREE_UNVERIFIED_EXIT_CODE
    if not mount(
        libc,
        "caseproof-private-state",
        private_state_root,
        "tmpfs",
        MS_NOSUID | MS_NODEV | MS_NOEXEC,
        "size=64m,mode=700",
    ):
        return TREE_UNVERIFIED_EXIT_CODE
    home_directory = os.path.join(private_state_root, "home")
    temp_directory = os.path.join(private_state_root, "tmp")
    cache_directory = os.path.join(private_state_root, "cache")
    runtime_directory = os.path.join(private_state_root, "runtime")
    try:
        for directory in (
            home_directory,
            temp_directory,
            cache_directory,
            runtime_directory,
        ):
            os.mkdir(directory, 0o700)
    except OSError:
        return TREE_UNVERIFIED_EXIT_CODE
    if xauthority_path:
        xauthority_path = os.path.realpath(xauthority_path)
        private_xauthority = os.path.join(private_state_root, "xauthority")
        if not os.path.isabs(xauthority_path) or not os.path.isfile(xauthority_path):
            return TREE_UNVERIFIED_EXIT_CODE
        try:
            shutil.copyfile(xauthority_path, private_xauthority)
            os.chmod(private_xauthority, 0o600)
        except OSError:
            return TREE_UNVERIFIED_EXIT_CODE
        os.environ["XAUTHORITY"] = private_xauthority
    for index, runtime_root in enumerate(runtime_roots):
        if not mount(
            libc,
            f"caseproof-runtime-mask-{index}",
            runtime_root,
            "tmpfs",
            MS_NOSUID | MS_NODEV | MS_NOEXEC,
            "size=4096,mode=000",
        ):
            return TREE_UNVERIFIED_EXIT_CODE
    if not mount(
        libc,
        "caseproof-output-mask",
        output_directory,
        "tmpfs",
        MS_NOSUID | MS_NODEV | MS_NOEXEC,
        "size=4096,mode=000",
    ):
        return TREE_UNVERIFIED_EXIT_CODE
    os.environ["CASEPROOF_HOSTED_OUTPUT_MASK_PROBE"] = output_directory
    os.environ["CASEPROOF_HOSTED_RUNTIME_MASK_PROBES"] = json.dumps(
        runtime_roots, separators=(",", ":")
    )
    os.environ["CASEPROOF_HOSTED_READ_ONLY_RUNNER_ROOT"] = runner_root
    os.environ["CASEPROOF_HOSTED_READ_ONLY_RUNNER_INSTALL_ROOT"] = (
        runner_install_root
    )
    os.environ["CASEPROOF_HOSTED_READ_ONLY_HOME_ROOT"] = home_root
    os.environ["HOME"] = home_directory
    os.environ["TEMP"] = temp_directory
    os.environ["TMP"] = temp_directory
    os.environ["TMPDIR"] = temp_directory
    os.environ["XDG_CACHE_HOME"] = cache_directory
    os.environ["XDG_RUNTIME_DIR"] = runtime_directory
    for key in (
        "DBUS_SESSION_BUS_ADDRESS",
        "DBUS_SYSTEM_BUS_ADDRESS",
        "DBUS_STARTER_ADDRESS",
        "DBUS_STARTER_BUS_TYPE",
        "WAYLAND_DISPLAY",
    ):
        os.environ.pop(key, None)
    if not block_new_unix_sockets(libc):
        return TREE_UNVERIFIED_EXIT_CODE
    os.environ["CASEPROOF_HOSTED_AF_UNIX_BLOCKED"] = "true"
    try:
        os.chdir(workspace)
    except OSError:
        return TREE_UNVERIFIED_EXIT_CODE
    os.execvpe(
        setpriv_path,
        [
            setpriv_path,
            "--nnp",
            "--bounding-set=-all",
            "--inh-caps=-all",
            "--ambient-caps=-all",
            "--securebits=+noroot,+noroot_locked,+no_setuid_fixup,+no_setuid_fixup_locked",
            "--",
            *argv[2:],
        ],
        os.environ,
    )
    return TREE_UNVERIFIED_EXIT_CODE


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
