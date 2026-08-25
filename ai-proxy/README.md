# AI Proxy Service

This service implements the backend endpoint used by the iOS app's AI fallback import flow.

## Endpoint

- `POST /v1/cdl/extract-fields`
- `POST /v1/caseproof/synthetic-vision-review` (disabled by default; allowlisted synthetic fixtures only)
- `GET /health`

## Local Run (Node 20+)

1. Copy env template:
   - `cp .env.example .env`
2. Set `OPENAI_API_KEY` in `.env`.
   - Set `AI_PROXY_BEARER_TOKEN` in `.env`; extraction fails closed when it is absent.
   - Optional: set `OPENAI_MODEL` (operational extraction default is `gpt-5.6-luna`).
   - Optional: set `OPENAI_MODEL_FALLBACKS` as a comma-separated fallback list (default is `gpt-5.6-terra`).
   - Optional: set `OPENAI_REASONING_EFFORT` to `none`, `minimal`, `low`, `medium`, or `high` (default is `none`). Card extraction is transcription rather than deliberation, so reasoning is disabled for the fastest normal path. If the provider rejects the parameter the request is retried once without that parameter, within the same request path.
   - Extraction defaults to a 15-second provider deadline and zero transport retries; the iPhone has a 20-second absolute ceiling.
   - Optional limits: `MAX_IMAGE_BYTES` (default 8388608) and `MAX_BODY_BYTES` (default 16777216).
3. Start:
   - `npm start`

Service default port is `8787` and should be configured in app settings as:
- `http://<host>:8787/v1/cdl/extract-fields`

## Privacy Controls

- Request payloads are not persisted.
- Logs only include operational metadata (counts, durations, status codes).
- Raw OCR text and image bytes are never logged.
- OpenAI calls set `store: false`.
- Images use `detail: auto`; GPT-5.6 treats this as original-resolution analysis to preserve small handwriting.
- Callers must send `Authorization: Bearer <token>` matching `AI_PROXY_BEARER_TOKEN`; the extraction endpoint rejects every request when the token is absent.

## CaseProof synthetic dental-evidence review

The CaseProof endpoint is a separate, fail-closed demo surface. It requires all
of the following:

- `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED=true`
- `CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN` set to a dedicated token
- `OPENAI_API_KEY` configured

The proxy accepts only the versioned opaque fixture IDs and exact PNG byte
hashes compiled into the service. A valid bearer token cannot submit a new
image, change an asset, or move an asset between fixture packets. Requests are
limited to one global in-flight review and a strict deadline controlled by
`CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS` (default 90000). The model is
not told the expected case family and no deterministic answer is returned when
the provider fails.

## Contract

See root-level contract details in:
- `../AI_PROXY_CONTRACT.md`

## Deploy on Render

This repo includes a Render Blueprint file at:
- `../render.yaml`

Deploy flow:
1. Push this repository to GitHub.
2. In Render: New -> Blueprint -> select this repo.
3. Set `OPENAI_API_KEY` in the created service environment variables.
4. Set `AI_PROXY_BEARER_TOKEN` in the created service environment variables.
5. Deploy.
6. Copy service URL and append `/v1/cdl/extract-fields`.
7. Paste that URL in app `Settings` -> `AI Import Fallback`, then enter the same bearer token in the app settings.
