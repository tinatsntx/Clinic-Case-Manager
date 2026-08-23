# CaseProof Synthetic Asset Acceptance

This is an owner-only gate for the fixed four-packet, 20-image synthetic fixture set. It is separate from the facilitated tester observation and from unfamiliar-user validation.

## Visible Workflow

From the CaseProof Trial, an authenticated admin opens the primary **Run facilitated tester session** action. Before any unfamiliar-user session can start, Tina reviews each authenticated synthetic image and selects exactly one fixed choice: `acceptable`, `needs_revision`, or `not_assessed`. Acceptable and Needs revision are unavailable until the image decodes successfully. A later decode failure clears a favorable choice instead of retaining stale acceptance. Thumbnail selection does not count as packet evidence inspection; the large selected image must decode. Retrying failed packet sources clears affected inspection and fixed-decision state and returns the packet to classification. The secondary **Explore one packet** action creates no facilitated-session record and must be reset before a tester session.

After all 20 choices, Tina explicitly attests that the fixed choices describe her review. The app records one immutable account-scoped receipt for the current fixture-set version. A receipt outcome is:

- `accepted` only when all 20 images are acceptable;
- `needs_revision` when every image was assessed and one or more need revision; or
- `incomplete` when one or more images were not assessed.

Only `accepted` permits the owner-facilitated unfamiliar-user session to start.

## Stored Contract

The backend derives the exact synthetic demo account from verified authentication and requires exactly one active owner/admin membership. It derives a SHA-256 manifest from the committed fixture registry; the browser cannot submit a manifest, account, actor, asset identifier, URL, image, or arbitrary text.

The receipt stores only the fixture-set version, server-derived manifest digest, aggregate counts, derived outcome, owner attestation, timestamp, and explicit `synthetic_assets_only`, `owner_attested_aggregate_manifest_bound`, `unfamiliar_user_validation=not_claimed`, `outside_lab_validation=not_claimed`, `production=closed`, and `phi=excluded` boundaries. Exact replay is idempotent. Conflicting replay, duplicate scope, ambiguous membership, malformed counts, and cross-account access fail closed.

## Boundaries

This receipt records Tina's synthetic visual assessment only. It does not prove tester identity, tester comprehension, workflow completion, outside-lab validation, production readiness, clinical use, or M1 graduation. No PHI, real photos, uploads, notes, free text, AI output, packet decisions, sending, exchange, public links, or automatic approval are added.
