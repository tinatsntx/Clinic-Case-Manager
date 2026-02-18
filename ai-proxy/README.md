# AI Proxy Service

This service implements the backend endpoint used by the iOS app's AI fallback import flow.

## Endpoint

- `POST /v1/cdl/extract-fields`
- `GET /health`

## Local Run (Node 20+)

1. Copy env template:
   - `cp .env.example .env`
2. Set `OPENAI_API_KEY` in `.env`.
   - Optional: set `OPENAI_MODEL` (default is `gpt-5.2`).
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
4. Deploy.
5. Copy service URL and append `/v1/cdl/extract-fields`.
6. Paste that URL in app `Settings` -> `AI Import Fallback`.
