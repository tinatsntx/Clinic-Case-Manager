# CaseProof Synthetic Vision Demo

Status: active M1 product contract. This capability is not complete until it passes live usability review.

## Product Outcome

The CaseProof Trial must demonstrate one causal workflow:

`synthetic source images -> real vision analysis -> human check -> packet status -> readout`

The primary Trial action is **Start synthetic packet review**. The old unavailable-workspace message and unfinished module catalogue do not count as a trial.

The five visible stages are:

1. Capture
2. AI Review
3. Human Check
4. Packet Status
5. Readout

## Versioned Fixture

The first fixture is a synthetic single-crown packet for tooth 30. It contains:

- a synthetic laboratory Rx;
- a lower preparation impression;
- an upper opposing impression; and
- a bite registration.

The requested return date is deliberately not provided. That required gap keeps the human-reviewed packet blocked unless the reviewer determines that evidence is actually present.

Impression color has no workflow meaning. Source images and proxy-facing evidence IDs are neutral. The model must distinguish arches and evidence types from visible anatomy and document content, never from color, filename, browser label, manifest category, or predetermined fixture answer.

Models or casts with pencil design markings belong to a future partial-denture fixture and must not be blended into this crown fixture.

## Runtime Contract

`CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED` is admin-only and false by default. Enabling it requires a configured authenticated AI proxy.

The backend exposes only:

- `GET /v1/internal/caseproof/synthetic-vision/fixtures` for allowlisted neutral fixture metadata;
- authenticated GETs for the committed fixture images; and
- `POST /v1/internal/caseproof/synthetic-vision/reviews` with exactly `{schemaVersion, fixtureId}`.

The browser cannot provide an image, URL, OCR text, prompt, packet ID, account ID, or arbitrary text. The backend loads the committed assets and sends neutral evidence IDs plus image bytes to the dedicated authenticated proxy route.

The proxy performs a real OpenAI vision request with `store:false` and strict structured output. A successful result contains only allowlisted field suggestions, requirement observations, neutral evidence IDs, presence, confidence, and reason codes. No deterministic fixture-answer fallback is allowed.

The backend validates provenance, re-evaluates observations through the existing CaseProof completeness evaluator, and normalizes low-confidence present claims to unclear. Unknown, malformed, contradictory, ungrounded, timed-out, rate-limited, or unauthenticated work fails closed.

## Human Authority

AI output is a draft. A person chooses only `confirm`, `missing`, `unclear`, or `not applicable` for each observation. Required evidence marked missing, unclear, or not applicable keeps readiness blocked. Packet readiness is derived only from those human decisions, never directly from the model.

AI output, human decisions, and authenticated fixture URLs remain browser-session-only. Refresh or reset starts a clean review. No output is persisted as a case record.

## Boundaries

This slice permits no camera or file input, upload, storage expansion, real photo, PHI, real patient or case identifier, OCR persistence, raw model output, sending, exchange, public link, automatic approval, clinical decision, production case, VA/external sharing, or vendor action.

Only safe operational metadata may be logged: status, duration, byte count, and an allowlisted model label. Image bytes, model output, prompts, evidence content, actor identity, and human decisions must not be logged.

## Graduation

M1 remains open until Tina and an unfamiliar tester can use the live Trial without narration and can answer all of these questions from the screen:

- What images were reviewed?
- Which source supports each AI suggestion?
- Did the model distinguish the lower preparation impression, upper opposing impression, bite registration, and Rx from image content?
- What did the human confirm or reject?
- Why is the packet ready or blocked?
- What does reset remove?

Hosted synthetic admission resumes only after this workflow passes that live usability review.

## Future Domain Adaptation

A general vision model is the starting point, not proof of dental-lab competence. Future specialization must be driven by technician-labeled, synthetic or properly governed evaluation sets across distinct case types. Use measured error analysis to decide whether prompt and taxonomy refinement, retrieval, targeted fine-tuning, or a specialized model is warranted. Any future system remains a non-diagnostic packet-review assistant under human authority.
