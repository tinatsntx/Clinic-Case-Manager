# CaseProof Provider Evaluation

This is the executable release gate for the four-case Dental Evidence Intelligence Trial. It makes exactly three sequential OpenAI vision calls for each of the four committed synthetic fixtures and emits aggregate receipts for 12 runs.

## Run Contract

From `ai-proxy/`, set `OPENAI_API_KEY` in the process environment and run:

```powershell
$env:CASEPROOF_PROVIDER_EVALUATION_ACK = "synthetic_fixture_only"
npm run evaluate:caseproof-provider
```

The acknowledgement and one provider path are required. Local execution uses `OPENAI_API_KEY`. Both execution paths require the canonical `https://api.openai.com/v1` provider base URL; custom, local, credential-bearing, path-drifted, or query-bearing endpoints fail before images are sent. The main-only manual GitHub workflow instead uses a short-lived GitHub OIDC token to call the default-off, aggregate-only evaluation route on the live AI proxy, where the provider key remains protected. The proxy validates the exact immutable repository and owner IDs, workflow, main ref, deployed commit SHA, audience, issuer signature, run attempt, and token lifetime before one request executes the fixed four-fixture, twelve-call plan. The same run attempt cannot be replayed while the process remains live, and the flag is enabled only for the approved evaluation window. No OpenAI key, long-lived evaluation secret, image, prompt, or per-call model result crosses into GitHub. The command exits nonzero unless every fixture passes all release gates. Report v5 requires every run to return the exact allowlisted requirement-key set for the fixture's inferred case family; an omitted or extra requirement fails structure and release. A passing report also requires one observed model label across all twelve calls and an exact match to the requested model. The aggregate receipt exposes only bounded requirement coverage and safe model labels, never provider requirement text. It is never triggered automatically. Both paths disable request retries, model fallbacks, and reasoning-effort fallback, so one complete run is bounded to twelve provider attempts and shares the one-request concurrency lock.

## Privacy And Evidence

Each run reloads the allowlisted PNG bytes, verifies their SHA-256 bindings, randomizes image order, assigns request-local neutral evidence IDs, and uses the production `store:false` provider client and strict response validator. The report retains only fixture IDs, version labels, duration buckets, aggregate scores, and pass/fail outcomes. It does not retain image bytes, raw model output, prompts, provider error bodies, patient data, or PHI.

The truth manifest is opaque to the model request and browser runtime, but it is tracked source code and is not secret from a repository reader. It is a reproducible contract evaluation, not a cryptographically hidden benchmark.

## Graduation Boundary

A passing provider report establishes repeatable synthetic model behavior only. It does not establish generated-asset acceptance, narration-free usability, outside-lab validation, production-case safety, diagnosis, or clinical correctness. M1 remains open until Tina and an unfamiliar dental tester complete and explain all four live cases without narration.

No real photos, uploads, PHI, persistence, sending, exchange, public links, automatic approval, production-case AI, deployment mutation, or other CaseProof production capability is part of this run.

## Evidence History

- Run `32564942416`: initial aggregate evaluation exposed broad classification and accuracy failures; only the complete-denture fixture passed.
- Run `32566032217`: 11/12 calls completed, aggregate source accuracy was 81.67% and field accuracy was 71.93%; one implant call timed out and the crown classification remained unreliable.
- Run `32566797170`: prompt v4 corrected crown/partial/complete-denture case-family classification, but the aggregate gate still failed. The result isolated bite-arch normalization and an implant Rx/truth mismatch as concrete defects.
- Run `32568013625` on exact SHA `aa2168084f6c2c6403a857fd48e747d6086db77f`: PASS under report v4. All 12 calls completed; all four fixtures passed; aggregate source/arch accuracy was 100%; exact bounded-field accuracy was 100%; grounding was valid; unsupported-ready violations were zero. The provider-evaluation flag was returned to disabled and its deadline restored immediately after the run. Report v4 did not separately prove the exact complete requirement-key set.
- Run `32593170972` on exact SHA `15da246337b1f22204e2c8d5dcc337f967978a12`: PASS under report v5 after the dedicated CaseProof deadline was aligned to its bounded 90-second contract. All 12 calls completed; all four fixtures passed; requirement coverage, source/arch accuracy, and exact bounded-field accuracy were 100%; grounding was valid in all runs; unsupported-ready violations were zero. The provider-evaluation flag was returned to disabled and the endpoint was verified hidden by repeated `404` responses.
- Run `32611281835` on exact deployed SHA `846bfaef904e8fcd24e0c4701ba6b302071227a3`: PASS under report v5 and prompt v7. All 12 calls completed on `gpt-5.6-sol`; all four fixtures passed all three blinded orders; requirement coverage, source/arch accuracy, and exact bounded-field accuracy were 100%; grounding was valid; unsupported-ready violations were zero. AI Proxy CI `32610901093` and Web Sync CI `32610901108` also passed. The temporary provider-evaluation flag was returned to disabled and the endpoint was verified hidden by three `404` responses.
- Run `32621980537` on exact deployed asset SHA `c55a6b4325db5af359a8c9b9ea8269ecf7acc105`: PASS under report v5 and prompt v7 after replacing the partial and implant bite-registration evidence with visually distinct interocclusal records. All 12 calls completed on `gpt-5.6-sol`; all four fixtures passed all three blinded orders; requirement coverage, source/arch accuracy, and exact bounded-field accuracy were 100%; grounding was valid; unsupported-ready violations were zero. The temporary provider-evaluation flag was returned to disabled and the endpoint was verified hidden by three `404` responses.

The report v5 evaluator closes the v4 gap by requiring exact per-family requirement coverage in every run. Run `32621980537` is the current passing fixed-synthetic provider result for prompt v7 and fixture manifest `6eb767851c2ece52206d7cac28acc12c0af2b27fd109e3730058b8a5ed55cdd1`.

Prompt v7 requires a removable-partial or complete-denture `arch_match` to cite the Rx plus physical arch evidence; complete dentures must cite both upper and lower physical arches. Proxy validation, backend validation, hidden scoring, and this provider evaluator all fail closed when that causal chain is absent.

This passing result establishes repeatable behavior only for the fixed synthetic fixtures and bounded schema. Tina's asset acceptance and narration-free completion by Tina plus an unfamiliar dental tester remain required before M1 can graduate.
