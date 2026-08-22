# CaseProof Provider Evaluation

This is the executable release gate for the four-case Dental Evidence Intelligence Trial. It makes exactly three sequential OpenAI vision calls for each of the four committed synthetic fixtures and emits aggregate receipts for 12 runs.

## Run Contract

From `ai-proxy/`, set `OPENAI_API_KEY` in the process environment and run:

```powershell
$env:CASEPROOF_PROVIDER_EVALUATION_ACK = "synthetic_fixture_only"
npm run evaluate:caseproof-provider
```

The acknowledgement and one provider path are required. Local execution uses `OPENAI_API_KEY`. The main-only manual GitHub workflow instead uses a short-lived GitHub OIDC token to call the default-off, aggregate-only evaluation route on the live AI proxy, where the provider key remains protected. The proxy validates the exact immutable repository and owner IDs, workflow, main ref, deployed commit SHA, audience, issuer signature, run attempt, and token lifetime before one request executes the fixed four-fixture, twelve-call plan. The same run attempt cannot be replayed while the process remains live, and the flag is enabled only for the approved evaluation window. No OpenAI key, long-lived evaluation secret, image, prompt, or per-call model result crosses into GitHub. The command exits nonzero unless every fixture passes all release gates. It is never triggered automatically. Both paths disable request retries, model fallbacks, and reasoning-effort fallback, so one complete run is bounded to twelve provider attempts and shares the one-request concurrency lock.

## Privacy And Evidence

Each run reloads the allowlisted PNG bytes, verifies their SHA-256 bindings, randomizes image order, assigns request-local neutral evidence IDs, and uses the production `store:false` provider client and strict response validator. The report retains only fixture IDs, version labels, duration buckets, aggregate scores, and pass/fail outcomes. It does not retain image bytes, raw model output, prompts, provider error bodies, patient data, or PHI.

The truth manifest is opaque to the model request and browser runtime, but it is tracked source code and is not secret from a repository reader. It is a reproducible contract evaluation, not a cryptographically hidden benchmark.

## Graduation Boundary

A passing provider report establishes repeatable synthetic model behavior only. It does not establish generated-asset acceptance, narration-free usability, outside-lab validation, production-case safety, diagnosis, or clinical correctness. M1 remains open until Tina and an unfamiliar dental tester complete and explain all four live cases without narration.

No real photos, uploads, PHI, persistence, sending, exchange, public links, automatic approval, production-case AI, deployment mutation, or other CaseProof production capability is part of this run.
