# CaseProof Synthetic Staging Runbook

Updated: 2026-08-22

Status: repeatable local and GitHub Actions staging for synthetic data only. This is not hosted staging, PHI readiness, production approval, or real lab exchange.

## Current Mission Evidence

The durable synthetic evaluation receipt is published at `446888eb6103db845d169552eba182ba53ec04a0`; exact-SHA Web Sync CI run `29395580619` passed all six jobs. The CURRENT locally verified candidate completes the privacy-minimized observed hosted-trial evidence chain: separate fixed-choice observer confirmation, fresh-run-only execution, exact receipt/operations/run binding, trusted cleanup and post-monitor, and a distinct protected GitHub review with one exact approval from a user ID different from the dispatch actor. Full local verification passes: `239` backend files / `2,159` tests plus one Windows-skipped Linux integration, `46` web files / `686` tests, both builds, both Compose configs, zero-vulnerability audits after the transitive `find-my-way` 9.7.0 patch, dormant hosted admission, workflow lint, and two independent clean reviews. Exact-SHA CI remains the publication gate. This does not prove real-world identity, admit a hosted target, or change production, PHI, send, upload, public-link, real-exchange, or AI posture.

The current hosted observer-assisted trial candidate adds a separate protected workflow mission for a disposable fixed-egress interactive staging workstation. The code is locally testable but remains dormant: the approved-target registry is empty, ingress is deny-all, provider and operator facts are unverified, and `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED` is committed false. No hosted run or provider action has occurred.

The current local-runtime candidate makes the active Dental Evidence Intelligence workflow part of this one-command stack. It adds an internal-only authenticated AI proxy, applies migration `038`, exposes the exact four allowlisted packets and 20 committed PNG sources to an authenticated admin, and enables the fixture-only vision UI. It does not enable any production or real-case capability.

## What This Runs

`docker-compose.web-sync.synthetic-staging.yml` starts one isolated stack named `ccm-caseproof-synthetic-staging`:

- Postgres with the exact `caseproof_synthetic_staging` service/user/database identity and a dedicated synthetic-only volume;
- the compiled sync backend on loopback-only `http://localhost:8789`;
- the production web build on loopback-only `http://localhost:5174`;
- an internal-only authenticated AI proxy with no published host port;
- the built-in synthetic OIDC provider with PKCE and exact `amr=mfa` enforcement;
- CaseProof accounts, the synthetic trial-workspace runtime, one actor-scoped synthetic manual-review lab entry per workspace, the three-packet manual-handoff rehearsal, and the admin-only four-case Dental Evidence Intelligence workflow;
- migrations and synthetic seed data.

The backend refuses the master flag if its database, OIDC, audience, client, redirect, JWKS, or web origin differs from this exact local stack identity. The stack explicitly disables iPhone imports/sync, lab work-log imports/sync, synced patient/task/asset surfaces, backend export, external CaseProof exchange, generic AI extraction, and production behavior. The proxy receives the OpenAI credential only through a Docker runtime secret; Compose configuration must not print it.

Lifecycle subprocesses are bounded to ten minutes, their combined forwarded output is capped at 512 KiB, and each post-start health request plus body read is bounded to five seconds. A failed or unhealthy `up`/`reset` attempts the exact scoped `down --volumes --remove-orphans` cleanup before returning, and CI still retains its always-on teardown.

## Prerequisites

- Node.js 20 or newer and npm.
- Docker Desktop or another Docker engine with Compose v2.
- A local Docker named-pipe or Unix-socket context. The local-trial launcher rejects TCP, SSH, and other remote daemon endpoints before Compose can transmit a build context.
- Ports `5174` and `8789` available.
- A real `OPENAI_API_KEY` in the launcher environment. The human launcher fails closed when it is absent; there is no deterministic fixture-answer fallback. CI may use the deliberately unusable `synthetic-provider-disabled` placeholder only for startup, authentication, registry, and image-delivery proof and must not submit a provider review.
- Locked web dependencies and the managed Playwright Chromium binary installed once:

```powershell
cd web
npm ci
npx playwright install chromium
cd ..
```

- No real patient, clinic, doctor, lab, image, attachment, OCR, token, or credential data.

## Hosted Admission Preflight

The committed hosted Blueprint, admission evidence, and approved-target registry are intentionally dormant. CI proves that posture with a side-effect-free command:

```powershell
node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant
```

The command reads local files only and emits fixed `MODE`, `DECISION`, and failure-name metadata. It makes no DNS, HTTP, browser, Render, deployment, write, send, upload, exchange, or AI call.

Before any separately protected hosted-synthetic action, follow `docs/web-sync/caseproof-hosted-admission-contract.md`. Update and review the committed evidence, Blueprint, and exactly one target entry as one change. Keep raw provider and resource IDs only in a protected environment, then require admitted posture:

```powershell
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "caseproof-synthetic-staging"
$env:CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN = "https://<reviewed-synthetic-staging-web-host>"
$env:CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN = "https://<reviewed-synthetic-staging-backend-host>"
$env:CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED = "true"
$env:CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID = "<owner-held-provider-workspace-id>"
$env:CASEPROOF_HOSTED_PROVIDER_PROJECT_ID = "<owner-held-provider-project-id>"
$env:CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID = "<owner-held-provider-environment-id>"
$env:CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID = "<owner-held-database-resource-id>"
$env:CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID = "<owner-held-backend-resource-id>"
$env:CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID = "<owner-held-web-resource-id>"
$env:CASEPROOF_HOSTED_BLUEPRINT_SHA256 = "<reviewed-normalized-blueprint-sha256>"
$env:CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256 = "<owner-held-configuration-evidence-sha256>"
$env:CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL = "<owner-held-evidence-label>"
$env:CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256 = "<owner-held-support-evidence-sha256>"
node scripts/caseproof-hosted-admission-preflight.mjs --require-admitted
```

Admitted posture always reads the committed Blueprint and evidence contract. It requires a matching complete-Blueprint fingerprint, a supported workspace tier, a real current review date, protected owner-held evidence agreement, hashed provider/resource identity agreement, exact database binding, exact origin agreement across target/CORS/OIDC/web/CSP, the same restricted CIDRs on database/backend/web, complete safe runtime flags, fixed operations-role labels, and disabled auto-deploy. Empty, wildcard, private, documentation-only, overly broad, non-canonical, IPv6, duplicate, unsorted, impossible-date, or fingerprint-mismatched evidence fails closed. A preflight pass is only repository and protected-input agreement; it does not inspect a provider, create a resource, validate DNS, authorize public access, or replace hosted browser/monitor proof.

## Protected Hosted Acceptance

After admitted posture is proven, `.github/workflows/caseproof-hosted-acceptance.yml` is the manual data-plane acceptance entrypoint. It runs only from `main` and uses the separately protected `caseproof-synthetic-staging-acceptance` environment. A fresh GitHub-hosted admission job checks out the dispatch SHA without persisted credentials, receives the raw owner-held admission evidence only for the preflight step, and emits only the admitted commit SHA. GitHub's `needs: admission` dependency is the admission boundary. The dependent data-plane job requires a short-lived GitHub Actions OIDC token whose verified signature and claims bind the exact repository, workflow file, main ref, workflow SHA, dispatch run, protected environment, and self-hosted runner; the emitted SHA remains an additional same-revision consistency check. The data-plane job never receives the raw provider or evidence secrets. It requires a disposable self-hosted Linux x64 runner with `caseproof-synthetic-staging-operator`, `caseproof-synthetic-staging-ephemeral`, and `caseproof-synthetic-staging-interactive` labels. Register it for one job with the runner's ephemeral mode and destroy the VM after the job. The labels are scheduling selectors, not attestation; preserve owner-held registration and teardown evidence before dispatch. Its fixed public egress must be one of the exact reviewed restricted operator CIDRs, and its immutable base image must already contain the Linux libraries Playwright Chromium needs. The workflow pins the checkout and Node setup actions to reviewed commit SHAs, installs only lockfile-pinned npm packages with lifecycle scripts disabled, and installs the Chromium browser binary without a privileged OS-package installer. Do not reuse the runner, move the data-plane job to a generic hosted runner, or broaden ingress for a dynamic runner address.

The protected environment must repeat the admitted repository/target bindings and raw owner-held identity evidence for the GitHub-hosted admission job, set `CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED=true`, and provide the exact short-lived external-OIDC JWT bundle described in `caseproof-hosted-external-oidc-handoff.md`. Before the cage starts, the workflow validates each JWT's real expiry and writes the raw bundle once to a randomized `0700` runner-job temp directory with a `0600` file; only that path enters the mission environment. GitHub's short-lived OIDC request capability remains restricted to trusted attestation setup and does not enter monitor, API, or browser descendants. Each protected child relies on the already verified signed repository/workflow/ref/SHA/run/environment/self-hosted binding before authentication or mutation. Hosted monitor/API/browser paths present the external tokens only to the backend and never call the built-in synthetic issuer. The raw bundle and tokens never appear in arguments, output, logs, artifacts, URLs, or later workflow outputs; an unconditional finalizer removes the directory, and the disposable host must be destroyed after the job.

The workflow invokes one command:

```powershell
node scripts/web-sync-caseproof-hosted-acceptance.mjs --run
```

Its fixed order is:

1. admitted repository/protected-input preflight in the fresh GitHub-hosted job and exact-SHA receipt validation in the dependent data-plane job;
2. fresh-token read-only runtime monitor;
3. full approved-target API smoke;
4. full approved-target production-browser smoke;
5. bounded cleanup of the fixed operator/admin writer workspaces and any exact synthetic smoke-case marker; and
6. a second fresh-token read-only runtime monitor.

Live workflow attestation and the first runtime monitor run in the trusted host shell before the cage. Admission or pre-monitor failure stops the journey before mutation. Once API smoke starts, the first failed journey stops later in-cage work. The Node orchestrator contains no cleanup or post-monitor stage. The Linux cage owns the entire automated mission until its private PID namespace and repeated host-side descendant inventories are empty; only fixed cage output reaches the trusted shell. After cage `SAFE`, that same shell runs separate API cleanup with fresh staging authentication, then runs the second monitor and restores the original mission result. Cleanup may only read and delete the exact fixed synthetic operator and admin writer workspaces after validating each response-derived UUID. Any workspace-scope failure stops later cleanup mutations. It removes at most five cases matching all four smoke-only markers (`SYNTHETIC, S9000`, `Synthetic Smoke Provider`, `Smoke Test`, and `synthetic-smoke-runner`) through response-derived UUIDs, then proves no matching workspace or smoke case remains. Cage failure, missing fixed output, or hard workflow cancellation runs neither cleanup nor token-bootstrapped post-monitor; the disposable runner must be destroyed. Recovery requires the separate acceptance approval and exact-SHA receipt. Child output is suppressed; only fixed metadata is emitted.

The workflow contains no Render, deployment, DNS-change, ingress-change, migration, flag-change, production, PHI, sending, upload, public-link, real-exchange, or AI command. A `PASS` is automated hosted-synthetic data-plane evidence only. It is not independent human completion, hosted backup/restore proof, recurring monitoring, named support ownership, production approval, or PHI approval. The committed target registry is still empty and ingress remains deny-all, so this command currently fails closed before network access and has not been run against a hosted target.

## Protected Hosted Human Trial

The same manual workflow has a required `mission` choice. `automated_acceptance` runs the existing headless acceptance sequence. `observer_assisted_human_trial` uses the same trusted pre-attestation and pre-monitor shell, then `python3 scripts/caseproof-hosted-process-cage.py -- node scripts/web-sync-caseproof-hosted-human-trial.mjs --run`, followed in that shell only after cage `SAFE` by bounded API cleanup and a second monitor. The human-trial mission additionally requires protected values `CASEPROOF_HOSTED_SYNTHETIC_HUMAN_TRIAL_APPROVED=true`, `CASEPROOF_HOSTED_HUMAN_TRIAL_DISPLAY_APPROVED=true`, `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=true`, and an exact UTC `CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT` between 15 minutes and two hours in the future. These approvals do not change a provider or server; the separately reviewed hosted staging runtime must already expose the same non-production gate and expiry, and the browser proves the resulting login has the complete evaluator window before handoff.

### Observed Trial Procedure

Configure this procedure before dispatch. It is intentionally first-attempt-only: do not rerun a failed workflow attempt. Correct the cause and start a fresh `workflow_dispatch` so the review history and trial have a new run ID.

1. Configure `caseproof-synthetic-staging-acceptance` with the admitted target and existing protected values. Set `CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT` to the exact same canonical UTC value as `CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT`.
2. Configure a separate `caseproof-synthetic-staging-observation` GitHub environment with a required designated observer and prevent self-review enabled. The observer's GitHub account must differ from the account that initially dispatched the workflow. This environment needs no provider identifiers, application token, database value, or admission secret.
3. From `main`, manually dispatch `CaseProof Hosted Synthetic Acceptance` with mission `observer_assisted_human_trial`. Confirm the disposable fixed-egress runner and the authenticated TCP-loopback X11 display are ready before dispatch.
4. Hand control of the headed participant browser to the unfamiliar trial participant. The participant must select `Join workspace` and use only visible CaseProof guidance through `Evaluation recorded`. Do not enter PHI, real identifiers, uploads, free text, or real-case information.
5. After the durable evaluation receipt exists, a separate network-blocked observer window opens. The designated observer, not the participant, confirms all four fixed conditions: the participant is external/unfamiliar, controlled the visible browser, used visible in-app guidance only, and used synthetic data with no PHI. There is no free-text field.
6. After the cage reports `SAFE`, trusted cleanup and the post-monitor must both pass. `DECISION=READY_FOR_PROTECTED_OBSERVER_REVIEW` means only that the minimized run, receipt, and operations digests are ready for a separate review; it is not a trial pass.
7. The protected `observation-review` job then waits on `caseproof-synthetic-staging-observation`. The designated observer must approve that environment with this exact fixed comment:

```text
CASEPROOF OBSERVER V1: external-unfamiliar; participant-controlled; visible-guidance-only; synthetic-no-phi
```

8. The review job uses read-only GitHub Actions permission to retrieve the current run's approval history. It requires exactly one approval for the observation environment, the exact fixed comment, a human-user account ID different from the initial dispatch actor, first run attempt, signed observation-environment OIDC claims, and a run digest recomputed from the current commit/run plus the receipt and operations hashes. Missing, rejected, duplicate, ambiguous, self-approved, replayed, expanded, malformed, or mismatched evidence blocks.
9. Final `DECISION=PASS` proves the fixed synthetic observation attestation and minimized evidence chain for that exact run after cleanup and monitoring. It does not prove a real-world identity, clinical validity, production readiness, PHI approval, or independent facts beyond the designated observer's protected attestation.

The interactive runner must have a dedicated user-visible X11 server listening only through an authenticated TCP loopback `DISPLAY` such as `127.0.0.1:99`; local Unix-socket displays and Wayland are unsupported and rejected. The trusted host shell first verifies GitHub OIDC/main/workflow/SHA/environment attestation. Before either hosted mission starts, `unshare` creates private user/PID/mount/proc namespaces. A PID-1 entry helper recursively locks read-only anchors above the highest writable directory found across each complete runner/home ancestor chain, provides a private tmpfs home/cache/runtime, copies X11 authority into that private state, masks the original host user-runtime directory, `/run/dbus`, and the exact GitHub workflow-command directory, then installs an inherited seccomp filter that rejects new `AF_UNIX` sockets and `io_uring` socket creation. `setpriv` then empties effective/permitted/inheritable/ambient/bounding capability sets, locks out root privilege semantics, and execs Node through an immutable path. Host D-Bus/session-broker variables and `WAYLAND_DISPLAY` are removed. The cage also fails closed before namespace entry when legacy `$HOME/.dbus/session-bus` discovery or a same-UID `dbus-*` socket in a host temporary root exists. The cage builds an explicit non-secret environment allowlist and system-only path; GitHub identity request capability, every workflow-command path, proxy variables, provider evidence, database values, API keys, and unrelated credentials are excluded. The mission cannot create a socket that reaches filesystem or abstract host D-Bus, see host ancestors, use the host user/system bus, replace an ancestor of the runner tree, mutate the checkout or later finalizer code, plant an executable for the trusted shell, read or unmount a masked directory, or escape to the parent PID namespace. The human launcher then acquires an exclusive OS-released mutex and writes a nonce/PID child attestation. It passes only the private TCP X11 display state, system path, smoke target, and non-secret issuance-expiry variables to the browser child. Both browser contexts force X11, disable proxy resolution, pin the exact approved hostnames to freshly resolved public IPv4 addresses, and allow traffic only to the reviewed web/backend origins. The hidden owner browser completes the review gate and creates the once-visible code; the owner refresh finishes before the headed participant browser is exposed. During preparation the guard permits only stale-workspace reset plus fixed journey mutations; at handoff it removes reset and keeps only journey mutations. The browser fills the code and stops before `Join workspace`. No code, token, identity, target URL, payload, screenshot, trace, video, or raw response is emitted.

The cage scans each entire trusted path to the filesystem root, chooses the highest writable directory as its anchor, deduplicates overlapping anchors, and recursively locks every anchor. This protects the runner installation, `externals`, actions, tool cache, post-job executables, original home, non-writable intermediate names beneath writable parents, and their pathnames from same-UID replacement. Before creating a namespace it rejects any host supplementary group other than the primary group, a writable filesystem root, a non-TCP-loopback display, legacy session-bus discovery, same-UID temporary D-Bus sockets, and unmaskable or abstract host session-bus addresses. The mission then verifies its UID/GID, empty-or-primary-only `Groups`, no-new-privileges, active seccomp-filter mode, zero capability sets, private runtime path, and unreadable host-runtime/system-bus masks. Use a dedicated runner account with no host user-session broker and destroy the disposable runner after every mission.

Ordinary hosted synthetic sessions remain 15 minutes. The one-hour login is available only when the backend is non-production `hosted_synthetic`, `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=true`, and the strict issuance-window expiry has not passed. Backend startup rejects a future window beyond two hours; after the timestamp passes, token issuance automatically returns to 15 minutes without a provider mutation. Every long hosted token carries that backend expiry as a signed claim, and the browser requires exact equality with the protected workflow expiry before handoff. Production config, production preflight, and the PHI gate reject the flag and require the timestamp unset. The browser then enforces the same 45-minute evaluator window plus buffer as the local handoff. The participant controls the visible journey, and automation may observe only the fixed durable readout. The distinct protected GitHub review records a designated observer's fixed attestation; neither mechanism proves the participant's or observer's real-world identity.

Neither hosted Node launcher performs workspace cleanup or controls workflow outputs. The host `PR_SET_CHILD_SUBREAPER` cage suppresses mission stdout/stderr, waits for the namespaced mission, sends bounded `SIGTERM` then `SIGKILL` when required, reaps adopted children, and requires five consecutive readable `/proc` inventories with no descendant. It then emits exactly the fixed cage header, `DECISION=SAFE`, and one canonical `MISSION_EXIT_CODE`; it never opens or writes a workflow command file. After the browser namespace is gone, the same trusted workflow shell parses those three lines with shell built-ins only, then runs separate API cleanup and post-monitor with fresh ordinary staging authentication. Only after both finalizers pass may the trusted shell write the three privacy-minimized evidence digests to GitHub's job-output channel; the caged mission cannot read that channel. The dependent protected review recomputes the run digest from the current workflow context and component hashes before issuing a final result. Expiration of the long browser-session window therefore does not block cleanup. Cage/namespace/read-only-anchor/runtime-mask/capability failure, cage death, hard timeout, unverifiable inventory, or malformed fixed result prevents both finalizers so no token bootstrap or cleanup can race an unverified child; the disposable runner must be destroyed. This workflow remains blocked until hosted admission and operations facts are committed and approved. Even after it runs, the final result is protected observer-attested synthetic evidence and explicitly does not prove real-world identity.

## Start

From the repository root in PowerShell:

```powershell
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
node scripts/web-sync-caseproof-synthetic-staging.mjs config
node scripts/web-sync-caseproof-synthetic-staging.mjs up
```

Open `http://localhost:5174`. The sign-in flow must show the synthetic OIDC role chooser. Use only the synthetic viewer, operator, or admin choices.

Inside CaseProof or Settings, the runtime posture must report:

- `Synthetic staging`;
- `Synthetic-only`;
- `OIDC/MFA verified`;
- trial workspace reset available;
- sending, uploads, AI, and production closed.

## Local Human Trial Handoff

For a Tina-operated local synthetic trial, run one command from `sync-backend`:

```powershell
cd sync-backend
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
npm run caseproof:local-trial
```

The launcher acquires one OS-released exclusive loopback mutex, then writes a separate nonce/PID-bound child-attestation file. Process exit releases the mutex, so one replacement launcher can safely replace an orphaned attestation without PID-reuse or concurrent-recovery ambiguity. It accepts only recognized canonical local Docker named-pipe or Unix-socket endpoints, pins every Compose child to the exact inspected endpoint, and starts or reconciles only the exact loopback Compose stack. The browser child must prove that the live attestation belongs to its actual parent process; direct child invocation fails before browser launch. Through the production-built visible UI, the automated owner session opens Reference, verifies the exact synthetic-only OIDC/MFA runtime posture, returns to Trial, resets any owned synthetic workspace, creates a fresh owner workspace, completes the fixed owner review gate, and creates a one-time manual code. This proves the UI gate, not a human owner's review. A distinct headed synthetic participant browser then selects `Join with code` and fills the code. It deliberately leaves `Join workspace` unsubmitted so the evaluator controls the real in-app journey from that point. A second launcher cannot invalidate an active handoff, and a former owner cannot remove a replacement attestation.

The participant browser allows requests only to the exact local web and backend origins. Backend reads use an explicit fixed route list for health, OIDC, the synthetic app shell, and the CaseProof workspace journey; new or unrelated read routes fail closed. Before handoff, the write policy permits only synthetic authentication and owned-workspace reset. At handoff it removes both permissions and allows only invitation acceptance, fixed onboarding, packet review, manual-handoff rehearsal, Report-Back, and durable synthetic evaluation-receipt writes. No send, upload, public-link, external exchange, AI, production, or PHI route is allowed. Docker and browser children receive an explicit system-path/runtime allowlist rather than the caller's shell environment; API keys, bearer tokens, database URLs, debug settings, and unrelated credentials are not inherited. Docker child output and browser stderr are suppressed, while browser stdout is fixed. The command emits no code, token, identity, URL, request body, response body, screenshot, trace, or video.

The exact-local synthetic-staging profile receives the one-hour OIDC login, and the launcher verifies at handoff that at least the full 45-minute evaluator window plus a five-minute buffer remains. Hosted synthetic sessions remain 15 minutes unless the separate non-production hosted human-trial gate and its bounded issuance expiry are active through the admitted workflow described above; production config rejects the synthetic IdP and hosted human-trial posture. Immediately before the participant browser is exposed, the owner signs out and back in through the visible UI so the cleanup session has a fresh window. The participant journey mutation policy is armed before its enabled Join control becomes visible, preventing an early evaluator click from being blocked by the preparation guard. The participant browser loses workspace reset and deletion permission before handoff; the separate hidden owner context retains only its scoped cleanup ability. The launcher waits for the durable `Evaluation recorded` readout, but automation cannot prove who used the browser, whether the evaluator was unfamiliar, or whether Tina coached them. Record those observations separately using synthetic-only participant labels. Until a completed receipt is observed, the hidden owner session stays open so a participant close, blocked request, or browser failure can reset the workspace and invalidate the pending code. A timeout or first `Ctrl+C`/termination signal stops and reaps the primary browser process tree before separately attested, bounded, headless owner cleanup begins. Windows verification snapshots the root and descendants before `taskkill`, then confirms those exact process identities are absent; query failure or any survivor fails closed. If process-tree shutdown cannot be verified, the launcher skips browser cleanup and stops the exact scoped stack instead. Host loss or a second forced termination cannot promise workspace cleanup, but the OS releases the loopback mutex; rerun the launcher to replace the orphaned attestation and reset through the owner UI, or use the scoped `down` command before another trial. Failure to verify cleanup remains a hard failure. A completed workspace remains available for inspection until that scoped teardown.

To verify preparation and cleanup without handing the browser to a person, run:

```powershell
npm run caseproof:local-trial -- --verify-preparation
```

That mode uses the same visible owner and participant preparation path headlessly, proves the unsubmitted handoff boundary, requires verified owner cleanup, removes the temporary workspace and pending code, and exits. It is preparation evidence only, not a human trial.

To exercise the participant-close failure path and prove the still-open owner session invalidates the pending code, run:

```powershell
npm run caseproof:local-trial -- --verify-abort-cleanup
```

That mode closes the prepared participant page before Join, then passes only when owner cleanup is verified. It records no human-trial evidence.

## Runtime Monitor

Before any mutating synthetic smoke, run the metadata-only monitor:

```powershell
node scripts/web-sync-caseproof-runtime-monitor.mjs --exact-local
```

The monitor obtains a synthetic viewer OIDC token, makes GET-only application checks, and requires exact synthetic-only runtime posture. `CONTINUE` means the five monitor checks passed for this isolated run. `KILL` means stop new trial activity and follow the support/rollback boundary in `docs/web-sync/caseproof-runtime-monitoring-and-kill-criteria.md`; the monitor itself does not change flags, stop services, reset data, roll back, alert, notify, or approve resume.

## Controlled-Pilot Rehearsal

With the exact stack running, execute the synthetic controlled-pilot gate:

```powershell
node scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs
```

The runner first verifies the exact running service set, Compose-resolved container, labels, named volume, pinned Postgres image digest, database, and user. It then creates only the fixed `caseproof_synthetic_upgrade_rehearsal` database inside that isolated container. It:

- applies migrations 001-017 and proves no CaseProof tables exist in that baseline;
- applies the current CaseProof-era migrations and verifies the exact empty CaseProof tables plus fixed catalog fingerprints for column types/nullability/defaults, constraint definitions, index definitions, the migration-021 altered column, and table ownership;
- replays every migration to prove the upgrade remains idempotent;
- injects a failed migration transaction, requires the exact deliberate PostgreSQL error marker, and proves neither its marker table nor schema damage survives;
- removes the temporary database in its finalizer;
- injects deterministic in-process backend-health, viewer-auth, and runtime-posture responses and requires their exact fixed `KILL` reasons;
- runs the healthy exact-local monitor last and requires `CONTINUE`.

The real migration runner executes every ordered SQL file in its own transaction and issues `ROLLBACK` before stopping on failure. The rehearsal uses the same per-file transaction boundary. Five checks use the live isolated database, three checks inject bounded monitor responses without mutating the stack, and the final monitor uses the live web/backend/OIDC path.

The result remains `BLOCKED` after all ten checks pass because hosted synthetic staging, named support ownership, and production/PHI owner approval are external gates. The command never targets another Compose project, service, volume, user, or database; emits no URL, token, identity, row, payload, or raw log; and does not deploy, enable production, enter PHI, send, upload, exchange, or call AI.

## Smoke

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

The smoke runner produces minimized pass/fail labels only. It does not print access tokens, URLs, actor/workspace/case identifiers, patient identifiers, or raw payloads. It proves:

- backend health and production web load;
- OIDC authorization-code PKCE for viewer, operator, and admin;
- exact MFA enforcement reflected by the authenticated runtime posture;
- seeded records are synthetic-only;
- viewer case/workspace write denial;
- operator create/update, stale-write conflict, and no archive permission;
- metadata-only audit output;
- admin archive cleanup;
- actor-isolated trial workspace creation;
- exactly one minimized `Synthetic Review Lab` entry per active workspace, manual packet preview allowed and seamless exchange unavailable;
- owner/participant shared-workspace reads, independent-admin lab isolation, detail parity, and client account-query spoof resistance;
- private/no-store cache isolation and live POST/PUT/PATCH/DELETE 404s for both lab-directory paths, followed by an unchanged GET;
- persisted four-step onboarding;
- GET-only closed invite preview;
- packet-review completion as a prerequisite for each packet's handoff rehearsal;
- exact monotonic `not_started` to `rehearsal_prepared` to `rehearsal_recorded` transitions for all three packets, bound to the same actor, workspace, packet, and synthetic lab route;
- stale, skipped, repeated, cross-actor, and viewer-write transition denial while same-actor viewers retain read-only visibility;
- Report-Back remaining closed until all three rehearsals are recorded, with exactly 12 metadata-only transition events across the operator and participant API journeys alone;
- cross-actor workspace read and reset isolation;
- actor-scoped workspace reset, fail-closed lab-directory and rehearsal reads after reset, current rehearsal-state deletion, and retained immutable transition events.

## Browser Rehearsal

With the exact stack still running, install the locked web dependencies and managed Chromium, then exercise the real production-built UI:

```powershell
cd web
npm ci
npx playwright install chromium
npm run smoke:caseproof-synthetic-staging
cd ..
```

The standalone direct Playwright runner reuses the exact staging identity validation and allows browser requests only to `http://localhost:5174` and `http://localhost:8789`. It uses real synthetic OIDC/MFA and proves:

- a 1440px operator journey where the always-visible first CaseProof action creates the actor-scoped workspace, Settings shows exactly one `Synthetic Review Lab` with manual-only/no-seamless posture and no action controls, and the first action then remains the single continuation across onboarding, packet review, all three two-step manual-handoff rehearsals, Report-Back, saved follow-up, the session-only evaluation, and completed Trial Readout, plus persisted reload, Staging And Pilot Review, Gates/Setup, Next Safe Action, owner-reviewed internal claim-code creation, reload privacy, revoke-before-create hidden-code replacement, same-workspace participant acceptance, accepted-code privacy, and reset;
- a 320px operator journey through the actor-scoped workbench, locked review and handoff prerequisites, a distinct six-transition participant rehearsal, persisted reload, fail-closed malformed-summary handling, and no horizontal overflow;
- a 320px same-actor viewer journey through the same all-clear first-visible continuation with workspace writes absent, recorded handoff state and follow-up markers read-only, report-back read-only, onboarding controls disabled, the legacy local demo absent from the primary action, and no horizontal overflow;
- unchanged URL, history, local storage, and session storage plus zero non-read requests for every navigation-only runtime continuation;
- no unexpected app console error, page error, HTTP 5xx response, or request outside the isolated loopback stack.

Chromium's own fixed resource-console line for expected local 4xx capability probes is ignored; relevant API behavior remains covered by the journey assertions and API smoke. The runner is headless, has no retry, emits fixed sanitized PASS/FAIL labels, and creates no screenshots, traces, videos, reports, or token-bearing artifacts. The production build deliberately keeps guided-demo progress session-only; only the separately gated canonical onboarding progress is expected to survive reload.

## Backup And Rollback

Run both the API smoke and browser rehearsal first so the isolated database contains the exact synthetic CaseProof account, membership, onboarding, case, manual-handoff, and metadata-only audit ledger. The API and browser journeys each add 12 handoff transition events, for an exact retained total of 24 before rollback. Then execute the destructive rollback drill and smoke the restored runtime:

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
Push-Location web
npm run smoke:caseproof-synthetic-staging
Pop-Location
node scripts/web-sync-caseproof-synthetic-staging.mjs rollback
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

The rollback runner refuses any stack whose Compose project, service labels, Postgres volume, database, user, URLs, or environment label differs from the exact isolated contract. It then:

- quiesces the web and backend writers;
- captures counts plus one-way schema/account/membership/lab-directory/onboarding/handoff-state/handoff-event/audit fingerprints;
- requires zero active synthetic lab and handoff-state rows after rehearsal reset, at least two retired exact lab fixtures, exact total-to-retired equality, one distinct workspace per retired lab fixture, and exactly 24 retained metadata-only handoff transition events;
- creates a custom-format candidate dump inside the synthetic Postgres container;
- verifies every current CaseProof table plus both handoff guard functions and all three handoff triggers are present, then promotes the validated candidate over any older retained recovery dump;
- drops and recreates only `caseproof_synthetic_staging`;
- restores the dump, compares the minimized snapshot, verifies the restored trigger/function/index/actor-packet-revision uniqueness bindings, and actively proves missing-state inserts, duplicate transitions, updates, deletes, and truncation remain blocked before restarting runtime services;
- attempts a second restore and repeats both the metadata comparison and live handoff-guard probes if the first restore or comparison fails;
- restarts web/backend in every handled path and waits for backend health plus web readiness;
- removes the temporary in-container dump only after restored metadata and runtime recovery are both verified;
- preserves the dump inside the isolated Postgres container when restore equality or runtime recovery cannot be verified.

The runner never copies or uploads the dump, prints database URLs, identifiers, fingerprints, or raw rows, or touches another Compose project or volume. A full OIDC smoke after rollback proves the restored runtime is usable.

If the runner reports `rollback backup preserved for recovery`, do not run `rollback`, `reset`, or `down`; those commands can replace or remove the retained archive. A handled failure already attempts to restart the runtime. If the process was forcibly terminated before its finalizer ran, keep the exact isolated stack and use only the following recovery sequence:

```powershell
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml stop caseproof-synthetic-staging-web caseproof-synthetic-staging-backend
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres pg_restore --list /tmp/ccm-caseproof-synthetic-staging-rollback.dump
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'caseproof_synthetic_staging' AND pid <> pg_backend_pid();"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS caseproof_synthetic_staging;"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE caseproof_synthetic_staging OWNER caseproof_synthetic_staging;"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres pg_restore -U caseproof_synthetic_staging -d caseproof_synthetic_staging --no-owner --no-privileges --exit-on-error /tmp/ccm-caseproof-synthetic-staging-rollback.dump
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml up --detach --no-build --wait caseproof-synthetic-staging-backend caseproof-synthetic-staging-web
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

Stop immediately if the archive listing fails. Because this stack is synthetic-only, the safe fallback is the scoped `reset` command after accepting loss of the retained synthetic state. Never adapt these recovery commands to another project, volume, database, user, or environment.

The retained-archive recovery sequence is for a local operator run only. GitHub Actions uses an ephemeral runner and always executes scoped teardown with volume removal, even after failure; CI intentionally destroys the in-container dump and never uploads it as an artifact. Diagnose CI from the sanitized rollback result and required nonempty log scans, then rerun the isolated job from a fresh stack.

## Reset

Reset destroys and recreates only the named synthetic staging project and its isolated volume:

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs reset
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

Do not rename the Compose project or point the runners at another URL. The lifecycle and smoke validators reject mismatched labels, production-looking targets, and `NODE_ENV=production`.

## Stop

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs down
Remove-Item Env:CASEPROOF_SYNTHETIC_STAGING_LABEL
```

`down` removes only the exact synthetic staging project, its orphaned containers, and its volume.

## CI Evidence

The `synthetic-staging` job in `.github/workflows/web-sync-ci.yml` runs config, start, startup log capture, the controlled-pilot migration and monitor-fault rehearsal, API smoke, the direct browser rehearsal, destructive backup/rollback, restored-runtime smoke, exercised pre-reset log capture, reset, reset smoke, fail-closed privacy-safe review of startup/activity/final logs, and always-on scoped teardown. Reset remains conditional after an earlier failure so a handled rollback failure can preserve its recovery archive long enough for diagnosis; scoped teardown still runs unconditionally. Its evidence is ephemeral GitHub Actions staging, not a durable hosted environment or recoverable backup store.

Published monitor proof: commit `1ed34820d6903e93bde220e6f2bf9e36b92e4d25`, exact-SHA Web Sync CI run `29211782666`. All six jobs passed, including monitor `CONTINUE`, browser rehearsal, destructive rollback, restored/reset smoke, privacy-safe log review, security scan, and teardown.

Published rollback proof: feature commit `aaaa621ac72b4c914319bca159299068eeba20a8`, exact-SHA Web Sync CI run `29208999361`. All six jobs passed, but this run predates the runtime-monitor step and does not prove it.

Published browser proof: feature commit `91a1126f5519ee9198e2c8c13a7e4fa19564b625`, exact-SHA Web Sync CI run `29210436553`. All six jobs passed, including browser rehearsal, destructive rollback, restored-runtime smoke, reset smoke, privacy-safe log review, and teardown. This run also predates the runtime-monitor step.

## Still Open For M3

- a separately authorized hosted synthetic staging deployment and an actual successful run of the protected hosted acceptance workflow (the dormant runner and local/ephemeral rehearsal do not replace it);
- authorized execution and recurring scheduling of the read-only monitor against that hosted environment;
- approved alert/log routing and named support/on-call, rollback, communications, evidence, and resume ownership;

Production and PHI flags remain off. A green local or CI smoke does not authorize production deployment, PHI entry, external sending, uploads, public links, real exchange, or real-case AI.
