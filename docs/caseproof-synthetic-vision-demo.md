# CaseProof Dental Evidence Intelligence Trial

Status: the corrected 20-image fixture set is published and deployed at exact SHA `c55a6b4325db5af359a8c9b9ea8269ecf7acc105`. Partial and implant packets now use visually distinct interocclusal bite registrations instead of single-arch-impression-like evidence. Owner-approved provider evaluation `32621980537` passed all 12 prompt-v7 calls across the four fixtures with complete requirement coverage, valid grounding, 100% source/arch and exact bounded-field accuracy, and zero unsupported-ready violations. The responsive real-contract browser proof completes all four packets and 20 images, explains bounded reason codes, and returns final follow-up actions to cited evidence. The temporary provider route is disabled and hidden again. M1 is not graduated: Tina must re-review the exact revised manifest, and narration-free completion with an unfamiliar dental tester remains open.

The local runtime brings that fixture-only workflow into the one-command demo with an authenticated internal proxy, migration `038`, the admin vision UI, and all 20 committed images. A real `OPENAI_API_KEY` is required for human review; CI never substitutes fixture answers. The dormant hosted tester Blueprint now has a separate private fixture-vision proxy with extraction and activation off; it remains deny-all and undeployed.

## Product Outcome

The Trial must show a causal dental-lab intake workflow:

`synthetic images -> inferred case/source/arch -> quality and consistency review -> fixed human decisions -> packet status and action plan`

For an authenticated admin, the primary action is **Run facilitated tester session**; **Explore one packet** is explicitly secondary and creates no facilitated-session record. The isolated tester surface keeps one ordered packet action. The six stages are Capture, Classify, Inspect, Cross-check, Human Review, and Packet Status. After packet entry, a persistent stage-aware task guide tells both facilitated and tester-controlled users what to do now, what completes the stage, the packet/remaining-work context, and that Confirm requires visible cited-source support rather than trust in the AI label.

For human evaluation, Tina may start an **owner-facilitated four-packet test**. Tina retains control of the admin browser while the unfamiliar tester directs the workflow. The owner preflight immediately exposes a sequential reviewer that keeps each authenticated synthetic image visible beside its fixed `acceptable`, `needs_revision`, or `not_assessed` choice. The session cannot start until all 20 images are accepted through the separate exact-manifest receipt, the owner session attestation is checked, exact synthetic account scope is ready, and no open observation receipt exists. The accepted asset result remains fixed during the later readout, which separately collects six fixed comprehension checks (`demonstrated`, `needs_review`, or `not_assessed`). In both owner-facilitated and tester-controlled packet review, Packet Status stays locked until every large source view and every cited blocker has been opened. These checks do not alter evidence, human packet decisions, readiness, or actions. No identity, notes, free text, per-item checklist answers, or detailed usability evidence is persisted; only aggregate assessment counts and fixed safety boundaries may be recorded. Completion is not a pass, outside-lab validation, or M1 graduation.

Before that facilitated session, Tina's visual gate is recorded separately through the contract in `docs/caseproof-synthetic-asset-acceptance.md`. The server binds aggregate choices to the exact committed fixture manifest, and only 20 acceptable images yield `accepted`. `needs_revision` or `incomplete` keeps the tester start closed. This asset-only receipt is not tester evidence; the later facilitated observation remains not asset acceptance.

A separate tester-controlled mode is implemented on the immutable `CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED` topology. The host is health-only while the tester and vision activation flags are false. After separately reviewed activation, its verified `caseproof_tester` role is below `viewer`, mounts a restricted application instead of CCM, and can reach only `/v1/me` and the allowlisted fixture, asset, and review endpoints. Activation requires the exact current asset-manifest SHA-256 plus the fingerprint of Tina's manifest-bound accepted receipt; missing or stale evidence keeps vision routes hidden. The tester gets a first-viewport task briefing, one ordered packet action, persistent packet/stage/remaining-work status, and the complete final action/evidence readout. The tester sees no CCM navigation, account readiness, patient, case, doctor, lab, report, sync, or improvement surface. Provider-managed OIDC assignment and restricted ingress are still required before giving an unfamiliar tester control; the synthetic role-selector IdP cannot issue this role.

## Blinded Fixture Set

The versioned queue contains four opaque packets:

1. A single crown with Rx, preparation impression, opposing impression, bite registration, one visible impression-quality concern, and no requested return date.
2. A removable partial with Rx, upper and lower models, visible pencil design, bite registration, and a deliberate Rx/model arch conflict.
3. An implant crown with Rx, working impression, opposing evidence, bite registration, component evidence, and a missing or unclear platform requirement.
4. Complete upper and lower dentures with Rx, maxillary and mandibular impressions and models, and deliberately missing jaw-relation evidence.

Each packet contains five images so image count cannot identify the case family. Before every model call, the backend cryptographically randomizes asset order and assigns request-local neutral source and evidence IDs. The model receives no expected case type, source type, arch, defect, blocker, or truth label. Synthetic Rx images contain realistic bounded prescription fields but do not print a `CASE TYPE` row or any canonical case-family answer. Fixture IDs, filenames, registry order, prompts, and material colors are not answer hints. Color is never a classifier. A non-unknown case-family inference must cite at least one non-Rx source.

Complete dentures are part of this four-case milestone and must satisfy the same blinded classification, evidence-grounding, evaluator, and human-review gates.

## AI Contract

One strict schema covers all cases. It permits only:

- case family: `single_crown | partial_denture | implant_crown | complete_denture | unknown`;
- source type, arch, and role classifications;
- bounded Rx field suggestions;
- requirement presence states and reason codes;
- visible quality findings;
- cross-source consistency findings;
- confidence bands; and
- neutral evidence IDs with integer normalized regions from 0 through 1000.

The model does not determine severity, readiness, approval, or free-text actions. The backend validates evidence isolation and regions, normalizes low-confidence present claims to unclear, and reuses the authoritative CaseProof evaluator. Deterministic action codes derive from reviewed gaps, including corrected Rx, new impression, opposing evidence, bite, design clarification, component verification, and technician review.

## Human Authority

A person uses only `confirm`, `missing`, `unclear`, or `not_applicable`. Human confirmation of the inferred case family selects the requirement template, including `partial_denture` and `complete_denture`. Wrong, unknown, or unclear classification stays blocked. Readiness and the final action plan derive only from human-reviewed evidence. AI never approves a packet.

Review state is browser-session-only. Refresh, reset, actor change, fixture change, or a superseded request clears the applicable state.

## Runtime Contract

`CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED` is false by default in the backend and proxy. Admins may use the owner workflow. A tester host additionally requires `CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=true`, no database, exact provider OIDC claim bindings, and both default-off tester/vision activation flags to remain false or become true together. While inactive, only health exists and the web offers no sign-in. While active, the exact `caseproof_tester` role can use identity and vision routes only. The browser may send only `{schemaVersion, fixtureId}`. The backend and proxy independently allowlist exact committed PNG bytes and fixture/version binding. Missing authentication, wrong hash/signature, unknown fixture, malformed output, invalid region, duplicate/cross-fixture evidence, timeout, concurrency, rate limit, or provider failure fails closed with no deterministic fallback.

Production backend admission additionally requires OIDC with development authentication disabled. The proxy's generic extraction route rejects every request when its dedicated bearer is absent. The review limiter prunes expired actor/fixture keys; the current hosted deployment is single-instance, and a shared limiter is required before proxy or backend scale-out.

An accepted owner asset receipt exposes one read-only copy action for minimized tester-admission evidence. The server, not the browser, selects the canonical receipt subset and computes its SHA-256. Isolated tester activation requires that bounded evidence JSON to parse as the current 20-of-20 accepted manifest, recompute to the same receipt hash, and match both configured fingerprints. The JSON contains no actor, tester, patient, case, note, image, OCR, prompt, or model content. Copying it does not enable the tester host; provider and ingress review remain separate.

OpenAI calls use `store:false`. One review may run at a time. Logs contain only safe operational metadata such as status, duration bucket, byte count, and allowlisted model label.

## Evidence Board

The web Trial shows a neutral case queue, a large contain-fit source viewer, grounded region overlays, source classifications, bounded fields, quality observations, conflicts, confidence, fixed human controls, reviewed action plan, and evidence chain. It must work without overlap or cropped evidence at 1440px, 390px, and 320px.

Human Review shows exact completed and remaining decision counts. Every source classification, extracted field, requirement, quality finding, and cross-check provides a direct action to inspect its cited source and the exact normalized region bound to that finding; selecting a source directly returns to its broader classification region. The browser rejects missing, unknown, duplicate, invalid, or citation-mismatched region bindings. User-facing review labels do not require interpreting raw evidence IDs. The confirmed case type, confidence, and cited sources remain visible through Inspect, Cross-check, Human Review, and Packet Status.

One browser session tracks all four packet reviews without writing them to storage. The neutral queue marks only completed packets, reveals their case labels only after model classification and human review, and retains normalized results in memory so a tester can reopen them. After all four packets, a cross-case readout shows each inferred case family, human-derived status, every distinct follow-up action, the blocking reviewed findings behind each action, and the cited source images. Refresh or explicit trial reset removes the complete run.

## Evaluation Gates

Each fixture runs three times against the operator-side versioned truth manifest through `docs/caseproof-provider-evaluation.md`. Truth is omitted from model and browser inputs, although the tracked manifest remains inspectable to repository readers. The manual paid workflow disables retries and fallback attempts so the gate is bounded to twelve provider requests. Release requires:

- 100% valid structured responses and evidence references;
- every deliberate critical blocker detected in at least two of three runs;
- no unsupported ready result or automatic approval;
- at least 90% source and arch classification accuracy; and
- at least 85% exact bounded-field accuracy;
- exact complete per-family requirement coverage in every structured run; and
- the canonical OpenAI provider origin plus one stable observed model that exactly matches the requested model across all twelve calls.

M1 closes only after Tina and an unfamiliar dental tester complete all four live cases without narration and can explain the AI evidence, conflicts, human overrides, packet status, and next actions. Generated synthetic assets also require Tina's visual-quality acceptance.

## Boundaries

No real photos, camera/file input, uploads, PHI, patient identifiers, diagnosis, treatment recommendations, storage, OCR persistence, raw model output persistence, sending, exchange, public links, automatic approval, production-case AI, model fine-tuning, VA/external sharing, or unrelated production enablement.

Provider configuration, restricted synthetic ingress, the unfamiliar-user session, and the bounded improvement runtime remain deferred until their gates pass. The tester admission flag must remain off on shared clinical infrastructure.
