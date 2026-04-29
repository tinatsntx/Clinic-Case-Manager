# AI Proxy Contract for CDL Import

This app expects a backend proxy endpoint for AI fallback extraction during `Import Paperwork`.
Reference implementation in this repo: `ai-proxy/`.

## Endpoint

- Method: `POST`
- Path: `/v1/cdl/extract-fields`
- Content-Type: `application/json`
- Header when configured: `Authorization: Bearer <token>`

## Request JSON

```json
{
  "ocr_text": "full OCR text from image",
  "image_base64": "base64 JPEG image data",
  "draft_fields": {
    "patient_id": "DOE, J1234",
    "doctor": "Dr Smith",
    "product": "Crown",
    "case_type": "Crown",
    "tooth": "13",
    "shade": "A2"
  },
  "required_fields": ["patient_id", "doctor", "product", "shade"],
  "redaction_mode": "minimize",
  "retention": "none",
  "response_format": "strict_json"
}
```

## Response JSON

```json
{
  "patient_id": "DOE, J1234",
  "patient_name": "DOE, JOHN",
  "patient_last4": "1234",
  "doctor": "Dr Smith",
  "product": "Crown",
  "case_type": "Crown",
  "tooth": "13",
  "shade": "A2",
  "confidence_by_field": {
    "patient_id": 0.94,
    "patient_name": 0.94,
    "doctor": 0.88,
    "shade": 0.81
  },
  "source_by_field": {
    "patient_id": "ai",
    "patient_name": "ai",
    "doctor": "ai",
    "shade": "ai"
  }
}
```

Notes:
- Return only fields you can infer with confidence.
- Leave unknown fields empty or omit them.
- Use `source_by_field` values `ai` or `parser`.
- `patient_name` is a partial patient identity hint for visible names in `LAST, FIRST` format. It lets the app show the name without inventing missing ID digits.
- `patient_last4` must only be returned when four patient identifier digits are directly visible.

## Privacy/Security Requirements

- Do not persist raw image payloads.
- Do not persist OCR text payloads.
- Redact logs; never log PHI-bearing request bodies.
- Keep AI provider API keys server-side only.
- Require a bearer token or equivalent auth boundary for internet-exposed deployments.
- Use TLS (`https`) in production.
- Configure provider retention/training off when available.

## Minimal Serverless Flow (reference)

1. Validate request JSON and required keys.
2. Build strict extraction prompt with the OCR text + image.
3. Call AI model with structured JSON output constraints.
4. Validate model response schema.
5. Return normalized JSON in the format above.

## Suggested Validation Rules

- `patient_id` should match `LAST, I####` when possible.
- If a patient name is visible but the last four are missing, return `patient_name` and leave `patient_id` empty.
- `shade` should normalize common values like `A1`, `A2`, `A3.5`, `B1`, `C2`, `D2`.
- `doctor` should be name-like and not contain section headers.
- `product` and `case_type` should avoid placeholders like `Case`.
