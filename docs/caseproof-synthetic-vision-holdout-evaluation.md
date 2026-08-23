# CaseProof Synthetic Vision Holdout Evaluation

Status: admission contract implemented and the first ten candidate images are generated under `evaluation-only/`; Tina acceptance, the remaining 70 images, frozen registry/truth, provider execution, and results are not yet complete or claimed.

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

`candidate-batch-01.md` binds two five-source single-crown packet candidates to
exact hashes and records an independent visual-coherence pass. Both packets remain
`pending_tina_review`; they are not admitted fixtures and have never been used for
provider scoring. The generated material colors are incidental. Future candidates
must vary palettes across families and blocker types so color cannot function as a
source, arch, family, or expected-finding label.

## Closed Boundaries

This contract does not add provider calls, real images, uploads, PHI, persistence of review content, sending, exchange, public links, production-case AI, diagnosis, treatment recommendations, automatic approval, deployment, or production enablement.
