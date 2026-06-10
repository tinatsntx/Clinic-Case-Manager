# Case Attachment Sync Contract

Generated: 2026-06-10

This contract defines the opt-in, gated mechanism for the iPhone to upload case slip photos (clinic photos from `CDLCaseLog` attachments) to the backend so the web fallback view can display them alongside case metadata. It is documentation only: it does not add backend routes, tables, iPhone sync behavior, or production gates until subsequent slices explicitly enable them.

Case photos are PHI. This is the most sensitive contract yet in the sync envelope family, so the posture is maximal: content-addressed storage, per-attachment case linkage by `stableId` only, EXIF stripping client-side before any upload, size and format caps, and zero transcription or derivative processing.

## Problem Statement

Case photos live only on the iPhone today. The web fallback case view can show case metadata (dates, status, provider names, etc.) but has no access to the photos that clinicians captured and tagged in the iPhone app. A web operator reviewing a case has no context from the photographs.

The backend today has no attachment routes, no image storage, no PHI-adjacent attachment metadata, and no audit trail for photo handling. The sync push endpoint rejects `attachments` payloads by design (see `docs/web-sync/data-contract-v1.md` attachment exclusion rationale).

This contract closes that gap with maximal data minimization, content addressing, and retention controls. It requires owner/business approval of PHI handling before any production gate can be opened.

## Related Contracts And References

- `docs/web-sync/data-contract-v1.md`: existing CDL sync envelope and attachment exclusion rationale
- `docs/web-sync/pending-review-sync-contract.md`: pattern for disabled-by-default transport with explicit preflight/PHI-gate requirements
- `Sources/Services/ImageStorageService.swift`: iPhone photo storage locations (Documents, Caches, external folder via Files) and JPEG preparation
- `Sources/Services/AppBackupService.swift`: photo management in backup/restore; photos are stored by relative filename in `CDLCaseLog.attachments` array
- `sync-backend/src/types.ts`: audit action enum for new `iphone_attachment_upload` action
- PWA cache boundary: downloaded photos must never be cached via Service Worker to prevent offline access to PHI-adjacent content

## Goals

- Allow clinicians to upload case photos from the iPhone to the backend via an opt-in, gated endpoint.
- Keep the iPhone authoritative: photos are not deleted from the device by upload; server storage is a fallback copy only.
- Use content addressing (SHA256) as the primary photo identity so deduplication is automatic and uploads are idempotent.
- Bind photos to cases by `stableId` only (never patient identifier, case key, or display label).
- Strip EXIF and other metadata client-side before transmission; server never receives location, capture device, or privacy-adjacent metadata.
- Store image bytes in Postgres bytea for slice 1, eliminating new BAA surface for external object stores.
- Enforce size and format caps to prevent abuse and ensure browser-safe rendering.
- Audit uploads and serve downloads only to authenticated actors with case access, never via public URLs or service-worker caching.
- Keep the contract disabled by default and require production preflight/PHI-gate sign-off before opening any gate.

## Current Boundary

The iPhone app stores case photos locally:

- CDL case attachments are filenames stored in `CDLCaseLog.attachments` array, managed by `ImageStorageService`.
- Photos are stored in three possible locations: on-device Documents, on-device Caches, or a managed external folder (Files/iCloud Drive/cloud provider).
- Photos are encoded as JPEG at 0.68 compression quality, with max saved dimension of 2200 px (see `ImageStorageService.maxSavedImageDimension`).
- Photo filenames follow the pattern `<caseId.uuidString>_<uniqueId.uuidString>.jpg`.
- Backup/restore includes photos: `AppBackupService` exports and restores image files in an `images/` subdirectory within the backup package.
- No sync path exists today to push photos to the backend. The web app has no photo download route, no photo storage, and no audit trail.

The backend has:

- No image storage.
- No attachment routes or API.
- No PHI-adjacent metadata tables.
- Existing CDL case sync push endpoint rejects any payload containing `attachments` field.

The web app has:

- No photo display capability.
- No download or cache management for PHI.

## Projection Fields And Transport

### Upload Request Shape

The iPhone sends a multipart form POST request with a single photograph and metadata:

```
POST /v1/sync/case-attachments/upload
Content-Type: multipart/form-data

Form fields:
  contractVersion (text): "1"
  recordType (text): "caseAttachmentUpload"
  caseStableId (text): UUID string of the CDL case
  attachmentSha256 (text): hex-encoded SHA256 of the JPEG bytes (content address)
  attachmentFilename (text): original managed filename from ImageStorageService
  uploadedAt (text): ISO 8601 timestamp
  sourceDeviceId (text): pseudonymous device/client ID

Form file:
  attachment (binary): JPEG image bytes, EXIF-stripped, <= 2 MB
```

Sample metadata (values synthetic only):

```json
{
  "contractVersion": 1,
  "recordType": "caseAttachmentUpload",
  "caseStableId": "00000000-0000-0000-0000-000000000000",
  "attachmentSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "attachmentFilename": "00000000-0000-0000-0000-000000000000_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg",
  "uploadedAt": "2026-06-10T13:00:00.000Z",
  "sourceDeviceId": "synthetic-device-id"
}
```

The attachment file must be a valid JPEG with the mime type `image/jpeg`. The file size must not exceed 2 MB. The `attachmentSha256` is the hex-encoded SHA256 digest of the raw JPEG bytes being uploaded (before any server transformation).

### Download Response Shape

The backend returns a download via an authenticated HTTP GET request. No public URLs are issued. Downloads are never cached by the Service Worker:

```
GET /v1/sync/case-attachments/<caseStableId>/<attachmentSha256>
Authorization: Bearer <token>
Cache-Control: no-store, no-cache, must-revalidate, private

Response:
  Content-Type: image/jpeg
  Content-Disposition: attachment; filename="<caseStableId>_<attachmentSha256>.jpg"
  X-Content-SHA256: <attachmentSha256> (validation hint)
  
  [JPEG bytes]
```

The web app must pass `Cache-Control: no-store` and `Pragma: no-cache` in the request and inspect the response header to confirm it includes `no-store`. The app must not allow the browser's automatic cache to store the image, and the Service Worker (if present) must have a rule that explicitly rejects any request matching `/v1/sync/case-attachments/` patterns.

### Explicitly Excluded Fields And Behaviors

| Field or behavior | Reason |
|---|---|
| EXIF metadata (location, camera model, timestamp, etc.) | Privacy risk. Stripped client-side before upload. Server never receives. |
| IPTC, XMP, Adobe metadata | Stripped client-side before upload. |
| Thumbnail images | v1 stores only original JPEG. Server does not generate previews or thumbnails in this slice. |
| OCR text or image-to-text transcription | No scanning or AI processing. Photos are stored as-is only. |
| Attachment display name or free-text description | Not included. Photos are identified by SHA256 and case UUID only. |
| Duplicate upload merging by filename | Not included. If the same case and SHA256 already exist, the upload is idempotent; the server recognizes it is a repeat and acknowledges without storing duplicate bytes. |
| Attachment deletion from iPhone via sync signal | Not included. Web cannot send a delete command to remove photos from the device. iPhone is authoritative. Deletion of photos from the iPhone is device-only. |
| Batch uploads | Not included. Slice 1 accepts single-attachment multipart uploads only. Batching is a future slice. |
| Progress tracking or resumable uploads | Not included. Uploads are all-or-nothing; large photos may time out and require client retry. |

## Storage Schema (Schema-Only, Slice 1)

No routes are enabled in this slice. The schema is proposed for later migration approval.

### Table: `case_attachments`

```sql
CREATE TABLE case_attachments (
  id BIGSERIAL PRIMARY KEY,
  
  -- Case identity (content linkage only, never patient identifier)
  case_stable_id UUID NOT NULL,
  
  -- Content addressing (primary dedup key)
  attachment_sha256 CHAR(64) NOT NULL,  -- hex-encoded SHA256
  
  -- Attachment bytes (PHI-classified storage)
  attachment_bytes BYTEA NOT NULL,  -- JPEG image data, <= 2 MB
  
  -- Original metadata
  attachment_filename VARCHAR(512) NOT NULL,  -- from iOS ImageStorageService
  attachment_size_bytes INT NOT NULL,  -- exact byte count of attachment_bytes
  
  -- Audit trail
  uploaded_at TIMESTAMP NOT NULL,
  uploaded_by_user_id VARCHAR(512),  -- from auth context, nullable for device-only auth
  source_device_id VARCHAR(512),  -- pseudonymous device ID
  actor_role VARCHAR(64),  -- viewer, operator, admin from auth
  
  -- Lifecycle
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  tombstoned_at TIMESTAMP NULL,  -- soft-delete marker (see Deletion Semantics below)
  
  -- Constraints and indexes
  CONSTRAINT uk_case_attachment UNIQUE (case_stable_id, attachment_sha256),
  CONSTRAINT fk_case_stable_id FOREIGN KEY (case_stable_id) 
    REFERENCES cdl_cases(stable_id) ON DELETE RESTRICT,
  CONSTRAINT ck_size_limit CHECK (attachment_size_bytes <= 2097152),
  CONSTRAINT ck_filename_not_empty CHECK (TRIM(attachment_filename) != ''),
  CONSTRAINT ck_sha256_format CHECK (attachment_sha256 ~ '^[a-f0-9]{64}$'),
  
  INDEX idx_case_attachments_case_id (case_stable_id),
  INDEX idx_case_attachments_sha256 (attachment_sha256),
  INDEX idx_case_attachments_created (created_at DESC),
  INDEX idx_case_attachments_tombstoned (tombstoned_at)
);
```

### Rationale For Bytea Storage (Slice 1)

Storing image bytes directly in Postgres using `BYTEA`:

**Pros:**
- No external BAA surface or new vendor relationship required.
- Single transaction consistency: attachment metadata, bytes, and case linkage are atomic.
- Simpler backup/restore and disaster recovery (single database dump includes all PHI).
- No configuration burden for S3 buckets, lifecycle policies, or cross-region replication.
- Authentication and row-level access control align with existing case access rules.

**Cons:**
- Database growth: typical case photos (2–10 MB per case after compression) will increase postgres storage IO.
- Backup size: backup/export tools will include all photo bytes inline.
- Query/streaming latency for large photos on slower connections.
- No built-in CDN or geographic distribution.

**Owner Decision Required:** This is documented as `slice 1` (v1 proof). A future owner window can approve migration to S3-compatible external object storage if:
- Photo volume justifies the operational overhead.
- Vendor BAA, retention policy, and encryption standards are met.
- Attachment metadata (case link, sha256, audit) remains in Postgres for access control and querying.

## Transport Mechanism

### Upload Endpoint (Gated, Preflight Required)

```
POST /v1/sync/case-attachments/upload
Content-Type: multipart/form-data
Authorization: Bearer <token> | X-Device-Token: <token>
```

**Auth:**
- Requires viewer role or above (same posture as case read endpoints).
- Microsoft Entra OIDC or approved device token.
- Must have read access to the case specified by `caseStableId`.

**Gate:**
- `CASE_ATTACHMENT_SYNC_ENABLED=false` (default, disabled).
- If false, endpoint returns `404 not_found`.

**Preflight:**
- Before `CASE_ATTACHMENT_SYNC_ENABLED=true` can be set in any production environment, `web-sync-production-preflight.mjs` and `web-sync-phi-production-gate.mjs` must be updated to fail unless `CASE_ATTACHMENT_SYNC_ENABLED` is explicitly false, following the same pattern as `PENDING_REVIEW_SYNC_ENABLED` and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED`.
- Owner/business GO is required for the PHI-gate confirmation window.

**Multipart Validation:**
- `contractVersion` must be `"1"`.
- `recordType` must be `"caseAttachmentUpload"`.
- `caseStableId` must be a valid UUID string.
- `caseStableId` must correspond to an existing CDL case record accessible by the authenticated actor.
- `attachmentSha256` must be a 64-character hex string.
- `attachmentFilename` must be a non-empty, sanitized relative filename (no path separators, safe character set).
- Attached file must have `Content-Type: image/jpeg` and valid JPEG magic bytes.
- Attached file size must not exceed 2 MB.
- `uploadedAt` must be an ISO 8601 timestamp.
- `sourceDeviceId` must be a non-empty string (< 512 chars), alphanumeric or hyphens only.

### Upload Response

**Success (200 OK):**
```json
{
  "attachmentSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "caseStableId": "00000000-0000-0000-0000-000000000000",
  "status": "accepted",
  "message": "Attachment stored"
}
```

**Idempotent (201 Created or 200 OK):**
If the same `caseStableId` + `attachmentSha256` pair already exists and the request is bit-for-bit identical, the server acknowledges it without error:

```json
{
  "attachmentSha256": "...",
  "caseStableId": "...",
  "status": "already_stored",
  "message": "Attachment with this content already exists for this case"
}
```

**Validation Errors (400 Bad Request):**
```json
{
  "error": "validation_error",
  "field": "attachmentSha256 | caseStableId | attachmentFilename | ...",
  "message": "..."
}
```

**Access Denied (403 Forbidden):**
```json
{
  "error": "access_denied",
  "message": "You do not have access to this case"
}
```

**File Too Large (413 Payload Too Large):**
```json
{
  "error": "file_too_large",
  "message": "Attachment exceeds 2 MB limit"
}
```

**Invalid JPEG (422 Unprocessable Entity):**
```json
{
  "error": "invalid_jpeg",
  "message": "Attachment is not a valid JPEG image"
}
```

### Download Endpoint (Authenticated Only, Never Public)

```
GET /v1/sync/case-attachments/<caseStableId>/<attachmentSha256>
Authorization: Bearer <token>
```

**Auth:**
- Requires viewer role or above.
- Must have read access to the case specified by `caseStableId`.
- No public URL generation. All downloads are short-lived, authenticated, and audited.

**Cache Control:**
- Response headers must include `Cache-Control: no-store, no-cache, must-revalidate, private`.
- Response headers must include `Pragma: no-cache`.
- The web app must never allow the browser default cache to store these responses.
- The Service Worker (if present) must have an explicit rule rejecting any request for `/v1/sync/case-attachments/` patterns.

**Response (200 OK):**
```
Content-Type: image/jpeg
Content-Disposition: attachment; filename="<caseStableId>_<attachmentSha256>.jpg"
Cache-Control: no-store, no-cache, must-revalidate, private
Pragma: no-cache
X-Content-SHA256: <attachmentSha256>
Content-Length: <size-in-bytes>

[JPEG bytes]
```

**Validation Errors (400):**
```json
{
  "error": "invalid_sha256",
  "message": "Attachment SHA256 format invalid"
}
```

**Not Found (404):**
```json
{
  "error": "not_found",
  "message": "Attachment not found or has been deleted"
}
```

**Access Denied (403):**
```json
{
  "error": "access_denied",
  "message": "You do not have access to this case"
}
```

## Idempotency And Deduplication

### Upload Idempotency

Two uploads of the same photo to the same case are idempotent:

1. Client A uploads photo P1 to case C1 with SHA256 `S1` at time T1. Server stores it and records an audit event.
2. Client A (or Client B) uploads the same photo P1 (identical bytes) to case C1 at time T2. Server compares SHA256 = `S1` and recognizes it is a duplicate.
3. Server responds with `200 OK` or `201 Created` (status code varies by implementation, but message is clear: `already_stored`). No second copy of bytes is written. The audit event reflects the idempotent upload (count-only; see Audit Actions below).

### Cross-Case Deduplication

If the same photo is uploaded to two different cases:

1. Client uploads photo P1 to case C1 with SHA256 `S1`. Server stores `(C1, S1) -> bytes`.
2. Client uploads photo P1 to case C2 with SHA256 `S1`. Server recognizes the SHA256 already exists in the content store.
3. Server adds a new row `(C2, S1) -> same bytes` with a reference or shared storage pattern. The unique constraint is `(case_stable_id, attachment_sha256)`, so the same photo can be linked to multiple cases with storage deduplication.

This is not required for slice 1 but is noted as an optimization opportunity in future scaling.

### SHA256 Validation (Client-Side)

The iPhone computes SHA256(JPEG bytes) client-side before upload and includes it in the multipart metadata. The server:

1. Receives the file bytes in the multipart request.
2. Computes SHA256(received bytes).
3. Compares the computed hash to the submitted `attachmentSha256`.
4. Rejects if they do not match: `error: "sha256_mismatch"`.

This prevents transmission errors and ensures content-addressed storage is robust.

## Audit Actions

One new audit action is proposed for `sync-backend/src/types.ts`:

| Action | When recorded | Payload |
|---|---|---|
| `iphone_attachment_upload` | When the iPhone uploads a case attachment via the multipart endpoint | `caseStableId`, `attachmentSha256`, `attachmentSizeBytes` (integer, exact byte count), actor role, actor user ID (nullable), source device ID, timestamp, and `status` (one of `accepted`, `already_stored`, `rejected_duplicate`). No attachment bytes, no base64, no EXIF data, no image preview. |

The audit log must never include:
- The raw bytes or hex dump of the JPEG.
- Base64-encoded image data.
- Any embedded EXIF metadata or leaked location/device information.
- Patient identifier or case display label (only `stableId` is recorded).

For uploads that fail validation, only record:
- `caseStableId`, actor role, actor user ID, timestamp, and the validation error code (e.g., `invalid_jpeg`, `file_too_large`, `access_denied`).

Dry-run or preview summaries (if provided) must be count-only: accepted attachment count, rejected attachment count, and rejection reason codes only. They must not echo raw metadata, filenames, or attachment details.

## Deletion Semantics

### From The Web

The web has no delete endpoint for case attachments in this slice. This is documented as a future consideration.

### From The iPhone

The iPhone continues to manage photos locally through `ImageStorageService.delete()`. Deleting a photo from the iPhone does not automatically signal the server to delete it. The photo remains on the backend as a fallback copy.

### Soft Delete On The Backend

If a future owner decision removes a photo from the backend, the table uses soft delete (see `tombstoned_at` column):

1. A delete request (future endpoint) sets `tombstoned_at = CURRENT_TIMESTAMP`.
2. Audit event records `iphone_attachment_delete` action with `caseStableId`, `attachmentSha256`, and user context.
3. The download endpoint checks `WHERE tombstoned_at IS NULL` and returns `404` for tombstoned rows.
4. Bytes are purged from the database in a separate batch operation after a retention window (e.g., 90 days), separate from the audit trail.

This allows recovery windows and audit compliance.

## Explicitly Excluded Capabilities (Slice 1)

These features are NOT included in this contract and are candidates for future slices:

| Feature | Why excluded | Owner decision needed? |
|---|---|---|
| Attachment metadata (caption, description, tags) | Free-text fields are PHI risk. Requires separate PHI approval and redaction review. | Yes |
| Batch uploads (multiple photos per request) | Simplifies slice 1 validation and storage. Batching is a post-MVP optimization. | No; can add in future slice |
| Resumable/chunked uploads | Adds complexity for large files. v1 is single-part; retry is client's responsibility. | No |
| Thumbnail generation (server-side) | Requires image processing, storage, and new BAA review. v1 serves originals only. | Yes |
| OCR or image-to-text extraction | Transcription adds computational cost and new BAA surface for AI vendors. Excluded explicitly. | Yes |
| Attachment deletion from the web | Reverse-sync (server-to-iPhone delete) is out of scope. iPhone is authoritative. | No; can add in future |
| Bulk export or archive download | Not in scope for fallback view. Requires separate data export contract. | No |
| Mobile-optimized preview formats | Derivative image formats require encoding logic and storage. Slice 1 serves original JPEG only. | No |

## Sequencing Plan

The implementation follows a strictly staged ladder so each step is independently reviewable and deployable:

| Step | Scope | Depends on | Gate |
|---|---|---|---|
| 1 | This contract document | Nothing | None — documentation only |
| 2 | Backend validation + types slice | Step 1 | `CASE_ATTACHMENT_SYNC_ENABLED=false` default; new `iphone_attachment_upload` audit action type; shared TypeScript multipart form validation for contract version, record type, UUID formats, SHA256 format, filename sanitization, and file size caps; no routes or tables yet |
| 3 | Schema-only migration | Step 2 | `case_attachments` table (schema above); production preflight/PHI-gate updated to require the flag false; no routes enabled |
| 4 | iPhone EXIF strip + upload | Steps 2–3 | iPhone client encodes case photos to JPEG (via `ImageStorageService.managedJPEGData`), computes SHA256, strips EXIF/metadata client-side, and pushes multipart POST to `/v1/sync/case-attachments/upload` behind `CASE_ATTACHMENT_SYNC_ENABLED` check; disabled by default; physical-device synthetic proof before any pilot |
| 5 | Gated download route | Steps 3–4 | `GET /v1/sync/case-attachments/<caseStableId>/<attachmentSha256>` returns JPEG bytes with cache-control headers; web case detail upgrades to show downloaded photos; authenticated, viewer-gated; Service Worker rules prevent offline caching |
| 6 | Gated upload route | Steps 4–5 | `POST /v1/sync/case-attachments/upload` enabled behind gate; audit events recorded; owner/business GO required before enabling in production |

Steps 2 through 6 each require a reviewed and separately-approved slice. No single commit may enable routes and storage together.

## Validation Rules

When the upload endpoint is enabled, the backend must:

- Reject any upload where `contractVersion` is not `"1"`.
- Reject any upload where `recordType` is not `"caseAttachmentUpload"`.
- Reject any upload where `caseStableId` is not a valid UUID string.
- Reject any upload where `caseStableId` does not correspond to an existing CDL case record owned by the authenticated actor's account scope. (The backend must not store phantom attachments for unrecognized cases.)
- Reject any upload where `attachmentSha256` is not a 64-character hex string.
- Reject any upload where the attached file is not a valid JPEG (check magic bytes and JPEG markers).
- Reject any upload where the attached file size exceeds 2 MB.
- Reject any upload where `attachmentFilename` contains path separators, control characters, or other unsafe characters. Allowed characters: alphanumerics, hyphens, underscores, and dots only.
- Reject any upload where the submitted `attachmentSha256` does not match `SHA256(raw bytes received)`.
- Reject any upload with no EXIF data where the file itself appears to contain EXIF markers or IPTC/XMP data. (Reject uploads that claim to be EXIF-stripped but contain metadata.) This is a heuristic check; false positives are acceptable (e.g., reject all suspect files).
- Accept idempotent uploads where `(caseStableId, attachmentSha256)` already exist and the submitted file is byte-for-bit identical to the stored version. Do not error; return `already_stored` status.

When the download endpoint is enabled, the backend must:

- Reject any download request for a tombstoned attachment (`tombstoned_at IS NOT NULL`).
- Reject any download request where the authenticated actor does not have read access to the specified case.
- Include `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` in all download responses.
- Include `X-Content-SHA256: <attachmentSha256>` as a validation hint.

Dry-run summaries (if provided) must be count-only: accepted attachment count, rejected count (with rejection reason codes, not details), and total bytes. They must not echo raw metadata, filenames, or attachment payloads.

## Acceptance Tests For The Next Slice (Step 2)

The step 2 backend validation and types slice should add shared types and validation without enabling routes or storage. Tests should prove:

- `recordType: "caseAttachmentUpload"` and `contractVersion: 1` are accepted for a synthetic multipart request.
- A multipart with a valid UUID `caseStableId` validates; non-UUID values are rejected.
- A 64-character hex `attachmentSha256` validates; shorter, longer, or non-hex values are rejected.
- A filename with path separators (e.g., `../../../etc/passwd` or `foo/bar.jpg`) is rejected.
- A filename with control characters is rejected.
- A filename that is empty or only whitespace is rejected.
- A 2 MB attachment validates; a 2.1 MB attachment is rejected.
- Invalid JPEG magic bytes are rejected or flagged for later validation.
- Both new audit action types (`iphone_attachment_upload` for accepted uploads) are accepted by the existing `auditActions` validator.
- Case-attachment upload routes return `404 not_found` while `CASE_ATTACHMENT_SYNC_ENABLED=false` (the default).
- No audit event for an attachment upload contains the raw image bytes, base64 data, patient identifier, or case display label.

## Safety Summary

| Risk | Mitigation |
|---|---|
| Patient identifiers leaking into the backend photo table | Photos are bound to cases by `stableId` only. The audit event records `stableId`, not patient identifier or case display label. The schema has no column for patient or case metadata beyond `case_stable_id`. |
| EXIF location data entering the backend | EXIF stripping is enforced client-side before upload. Server validates and rejects uploads containing EXIF markers. |
| Photo bytes ending up in audit logs or support tickets | Audit events record SHA256 and size only, never raw bytes or base64. |
| Unauthed access to photos | Download endpoint requires viewer-or-above auth and case access check. Signed URLs or public URLs are never generated. |
| Photos being cached offline by Service Worker | Response headers include `no-store` and web client must have explicit Service Worker rule blocking `/v1/sync/case-attachments/` patterns. |
| Duplicate photos consuming unbounded storage | Content addressing (SHA256) with unique constraint `(case_stable_id, attachment_sha256)` ensures byte-level deduplication. |
| Phantom attachments for non-existent cases | Backend rejects uploads where `caseStableId` does not correspond to an existing case owned by the authenticated actor. |
| Large uploads consuming server resources or timing out | 2 MB size cap limits blast radius. Uploads are all-or-nothing (no resumable chunks in v1); clients must retry. |
| Photos remaining on the backend after deletion from the iPhone | Soft delete semantics keep the fallback copy but allow owner-approved purge windows. iPhone is authoritative; no reverse-sync delete signal exists. |
| New BAA surface via external object store | Bytea storage in Postgres eliminates external vendor. Owner can approve S3 later after separate BAA/vendor review. |
| Enabling routes in production without owner approval | `CASE_ATTACHMENT_SYNC_ENABLED=false` is the default; production preflight and PHI-gate scripts must fail unless the flag is explicitly false, following the `PENDING_REVIEW_SYNC_ENABLED` and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` patterns. |

## Owner Confirmation Needed

- Should case photos sync at all in the web fallback, or remain device-only pending full two-way sync infrastructure?
- If syncing, is maximal data minimization (stableId-only, no metadata, EXIF stripped) acceptable, or should attachment captions/descriptions be included (requires separate PHI approval)?
- Is storing image bytes in Postgres bytea acceptable for v1, or does the Vendor BAA need external S3-compatible storage from day one?
- What is the acceptable photo retention window on the backend (until deletion)?
- Should the web have a delete endpoint to remove photos, or remain read-only in v1?
- Is server-side thumbnail generation acceptable in a future slice, or should thumbnails be pre-generated on the iPhone and uploaded separately?
