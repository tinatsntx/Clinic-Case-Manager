# AI Proxy Service

This service implements the backend endpoint used by the iOS app's AI fallback import flow.

## Endpoint

- `POST /v1/cdl/extract-fields`
- `GET /health`

## Local Run (Node 20+)

1. Copy env template:
   - `cp .env.example .env`
2. Set `OPENAI_API_KEY` in `.env`.
   - Set `AI_PROXY_BEARER_TOKEN` in `.env` for any non-local or shared deployment.
   - Optional: set `OPENAI_MODEL` (default is `gpt-5.6-sol`).
   - Optional: set `OPENAI_MODEL_FALLBACKS` as a comma-separated fallback list (default is `gpt-5.6-terra,gpt-5.5`).
   - Optional: set `OPENAI_REASONING_EFFORT` to `minimal`, `low`, `medium`, or `high` (default is `low`). Card extraction is transcription rather than deliberation, so low effort returns sooner; any other value leaves the parameter off and uses the model's own default. If the provider rejects the parameter the request is retried without it.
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
- When `AI_PROXY_BEARER_TOKEN` is configured, callers must send `Authorization: Bearer <token>`.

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
