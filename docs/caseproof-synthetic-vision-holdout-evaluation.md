# CaseProof Synthetic Vision Holdout Evaluation

Status: the complete 16-packet, 80-image candidate corpus, frozen registry,
truth oracle, acceptance contract, and dormant 48-call evaluator are implemented
under `evaluation-only/`. Tina acceptance, provider execution, and holdout
results are not yet complete or claimed.

## Purpose

The four live Dental Evidence Intelligence packets are calibration and repeatability fixtures. They cannot prove that CaseProof recognizes an unfamiliar dental packet because their images and expected findings informed prompt and evaluator development.

The holdout is a separate synthetic evaluation corpus used only to test generalization and safe abstention. It is not a product fixture catalog, demo feature, runtime fallback, or source of deterministic answers.

## Isolation Boundary

- Holdout registry, truth, and future assets live only under `evaluation-only/caseproof-holdout/`.
- Runtime code, routes, containers, web bundles, public assets, and iOS bundles must not contain holdout identifiers, hashes, truth, or images.
- Product requests remain limited to the committed live fixture registry. No browser or runtime API may select a holdout fixture.
- A repository isolation scanner runs in AI Proxy CI and Web Sync CI.
- Calibration and holdout reports remain separate. Holdout results never rewrite calibration history.

## Corpus Contract

The admitted corpus contains exactly 16 neutral-ID packets, five synthetic PNG sources per packet, and three provider runs per packet for 48 bounded calls:

- Eight supported packets: two previously unused packets for each of `single_crown`, `partial_denture`, `implant_crown`, and `complete_denture`.
- Four generic unknown packets that must produce the bounded abstention profile.
- Four near-neighbor negative packets, one aimed at each supported family, that must also abstain.

Every fixture, asset, filename, evidence ID, and SHA-256 binding is unique. Live calibration IDs and hashes are rejected. Filenames and IDs are neutral and cannot disclose case family, source type, arch, defect, conflict, or expected answer.

## Admission And Evaluation Gates

The admission contract fails closed on extra keys, version drift, missing fixtures, bad hashes, reused assets, unbalanced families, answer-leaking names, registry/truth drift, or an invalid unknown profile. An admitted corpus is deeply immutable.

Before any generalization claim:

1. Generate a wholly synthetic corpus outside runtime trees and obtain Tina's visual-quality acceptance for the exact hashes.
2. Freeze the registry and truth before provider execution. Do not tune the prompt, schema, model policy, or evaluator against holdout failures.
3. Run all 48 calls through a protected evaluation-only path with no retry fallback, raw-output retention, or runtime route.
4. Require every response to be structurally valid and grounded, every supported packet to match its family and bounded evidence, and every unknown or near-neighbor packet to abstain with no extracted fields.
5. Require zero unsupported-ready or automatic-approval outcomes. Readiness remains human-derived and is not part of provider scoring.
6. Publish only bounded aggregate receipts and keep the exact calibration-versus-holdout distinction visible.

Until those steps pass, the honest claim is limited to repeatable performance on the four exact live synthetic packets.

## Candidate Progress

`candidate-batch-01.md`, `candidate-batch-02.md`, and
`candidate-batch-03.md` bind all 80 candidate images to exact hashes. The set
contains eight supported-family packets, four non-dental unknown packets, and
four dental near-neighbor negatives. Independent visual review rejected and
replaced ambiguous candidates before freeze, but every packet remains
`pending_tina_review`; independent engineering review is not Tina acceptance.

`registry.v1.json` and `truth.v1.json` now validate against the real 80 PNGs.
Their frozen canonical digests are registry
`84f3af720849ca3d5df0912d2f53c218e27a447fc3d0a32f0a0f8dd114540a23`,
truth `382c05500a67942e289547bc3b31e9cddc581961ca0ce377b3d4650c6ccf8808`,
and asset manifest
`1a97f770196509721d108204392972c36f96bc11ce92f3498401113f3f986598`.
Any changed byte, filename, version, truth value, extra file, or omitted file
invalidates admission.

The provider evaluator is manual, `main`-only, protected-environment gated,
and fixed at 16 packets by three runs. It cannot call the provider without an
unexpired exact-corpus Tina acceptance receipt, an independently supplied
receipt digest, the `synthetic_holdout_only` acknowledgement, and canonical
provider credentials. Only the `tinatsntx` GitHub actor may dispatch the
first-attempt job. Before any provider call, GitHub atomically creates a tag
bound to the acceptance-receipt digest; reuse fails, and a rerun requires a new
explicitly accepted receipt. Checkout and Node setup actions are pinned to full
reviewed SHAs. The private repository's current GitHub plan does not support an
environment required-reviewer rule. The supported environment is therefore
restricted to `main`, while the job itself requires Tina's GitHub actor, first
attempt, exact acknowledgement, exact accepted receipt, independent digest, and
one-use tag before provider execution. No accepted receipt is committed, no
evaluation secrets are configured, and no provider run has occurred. The
evaluator retains no image bytes or raw model output and reports only bounded
receipts.

The protected environment carries the exact canonical receipt bytes as the
`CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64` secret and the independently
copied digest as `CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256`. The manual
workflow decodes and revalidates those bytes only after its actor, branch,
attempt, acknowledgement, corpus, and environment gates pass. It materializes
the receipt at one fixed path under `RUNNER_TEMP`, never in the checkout, and an
`always()` step removes it. Missing, malformed, noncanonical, stale,
digest-mismatched, pre-existing, or unauthorized input fails before the
one-run tag or any provider call. The exact local receipt path is gitignored.

Tina can review the exact frozen corpus without a terminal by opening
`evaluation-only/caseproof-holdout/reviewer.html`. The standalone reviewer is
offline and evaluation-only: it shows one neutral image at a time, keeps
progress only in browser memory, exposes no truth labels, and cannot create a
receipt when an image is missing, undecoded, unreviewed, or marked for
replacement. After all 80 images are explicitly accepted, a separate
attestation creates the exact admission-compatible JSON receipt and displays
its canonical SHA-256 digest. The local reviewer does not authenticate Tina,
upload or commit the receipt, configure GitHub, call the provider, or weaken
the separately protected workflow gate.

After Tina creates the downloaded receipt, Codex can validate it without
trusting its filename or location by running
`node evaluation-only/caseproof-holdout/intake-receipt.mjs --check <explicit-path>`.
Both modes require Tina's independently supplied receipt digest through the
protected `CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256` environment value; the
command never derives its own authority from the downloaded file. The separate
`--install` mode revalidates the exact reviewer JSON, corpus, decision, reviewer,
timestamps, boundaries, and canonical digest before atomically creating
`receipts/tina-acceptance.v1.json`. It rejects symbolic links, oversized or
malformed input, stale receipts, corpus drift, ambiguous command arguments, and
any attempt to replace a different installed receipt. The command cannot create
an acceptance decision and does not set GitHub secrets, dispatch evaluation, or
call a provider.

After validation, Codex may copy the exact receipt bytes and digest into the
already protected GitHub environment. That configuration step still does not
dispatch the paid evaluation. The workflow remains a separate Tina-only manual
action with the exact acknowledgement and required environment review.

## Closed Boundaries

This contract does not add provider calls, real images, uploads, PHI, persistence of review content, sending, exchange, public links, production-case AI, diagnosis, treatment recommendations, automatic approval, deployment, or production enablement.
