# Account Isolation And Lab Routing Contract

Generated: 2026-06-18
Status: contract-first proposal. No runtime behavior implied until implemented behind flags.

## Purpose

This contract defines how Clinic Case Manager can support Tina's VA account separately from other doctor-office accounts, and how any doctor-office account can send cases to any lab.

## Non-negotiable rule

Every user action and data query must be scoped to exactly one active organization/account.

No organization scope means no access.

## Organization types

```ts
type OrganizationType =
  | "va_clinic"
  | "doctor_office"
  | "dental_lab"
  | "platform_admin"
  | "demo";
```

### `va_clinic`

Tina's VA/clinic workflow.

Rules:

- isolated from all other accounts;
- no external lab sharing unless explicitly approved;
- no commercial/demo data mixing;
- stricter production gate language;
- owner/legal/compliance gate required before any new external routing behavior.

### `doctor_office`

A private office, group practice, or clinic using CCM.

Rules:

- can create lab cases;
- can send to unmanaged labs;
- can connect to CaseProof labs after approval;
- can maintain its own users, doctors, patients/tasks where enabled.

### `dental_lab`

A lab using CaseProof Dental.

Rules:

- can receive structured cases from connected doctor offices;
- can accept/hold/request info/status cases;
- can produce scorecards for connected clients;
- cannot see clinic data outside explicitly shared case packets.

### `demo`

Synthetic testing/demo account only.

Rules:

- no real PHI;
- can exercise flows safely;
- must be visually labeled as demo/synthetic.

## Core records

### Organization

```ts
interface OrganizationRecord {
  id: string;
  type: OrganizationType;
  displayName: string;
  status: "active" | "disabled" | "archived";
  timezone: string;
  createdAt: string;
  updatedAt: string;
}
```

### User membership

```ts
type OrganizationRole = "viewer" | "operator" | "admin" | "owner";

interface OrganizationMembershipRecord {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  status: "active" | "invited" | "disabled";
  createdAt: string;
  updatedAt: string;
}
```

Rules:

- Existing backend roles may remain, but organization role must be considered for multi-account routes.
- A user may have multiple memberships.
- A request must identify the active organization.
- Switching organization context must clear local route-sensitive state.

## Lab routing records

### Lab profile

A lab profile can exist before the lab uses CaseProof.

```ts
type LabProfileKind = "unmanaged" | "caseproof" | "in_house";

interface LabProfileRecord {
  id: string;
  owningOrganizationId: string | null;
  displayName: string;
  kind: LabProfileKind;
  phone: string | null;
  email: string | null;
  physicalAddress: string | null;
  caseproofOrganizationId: string | null;
  createdAt: string;
  updatedAt: string;
}
```

Rules:

- For unmanaged labs, `caseproofOrganizationId` is null.
- For CaseProof labs, `caseproofOrganizationId` references the lab organization after an approved connection.
- For in-house lab, the lab profile belongs to the same doctor-office organization.

### Clinic-lab connection

```ts
type ClinicLabConnectionStatus =
  | "unmanaged"
  | "invited"
  | "pending_approval"
  | "caseproof_active"
  | "disabled";

interface ClinicLabConnectionRecord {
  id: string;
  clinicOrganizationId: string;
  labProfileId: string;
  labOrganizationId: string | null;
  status: ClinicLabConnectionStatus;
  defaultRouteKind: "unmanaged_packet" | "caseproof_exchange" | "in_house";
  createdAt: string;
  updatedAt: string;
}
```

Rules:

- A clinic can create an unmanaged lab connection without the lab joining CaseProof.
- A CaseProof exchange requires both clinic and lab approval.
- The VA account must default to no external CaseProof exchange unless owner/legal gate approves.

## Case packet records

### Case packet

```ts
type CasePacketStatus =
  | "draft"
  | "ready_to_send"
  | "sent_unmanaged"
  | "submitted_to_caseproof_lab"
  | "lab_hold_missing_info"
  | "accepted_by_lab"
  | "in_production"
  | "returned"
  | "rework"
  | "remake"
  | "cancelled";

interface CasePacketRecord {
  id: string;
  clinicOrganizationId: string;
  labProfileId: string;
  labOrganizationId: string | null;
  sourceCaseId: string | null;
  patientDisplayKey: string;
  doctorDisplayName: string;
  caseType: string;
  product: string | null;
  tooth: string | null;
  shade: string | null;
  requestedReturnDate: string | null;
  status: CasePacketStatus;
  createdAt: string;
  updatedAt: string;
}
```

Rules:

- `sourceCaseId` can map to current `CDLCaseLog.id` or future neutral `LabCase.id`.
- Patient identifiers are PHI/PII; tests and docs must use synthetic display keys.
- Status changes must be auditable.

### Case packet delivery

```ts
interface CasePacketDeliveryRecord {
  id: string;
  casePacketId: string;
  routeKind: "manual_print" | "manual_email" | "manual_copy" | "caseproof_exchange";
  status: "draft" | "prepared" | "sent" | "failed" | "cancelled";
  preparedAt: string | null;
  sentAt: string | null;
  sentByUserId: string | null;
  safeSummary: string;
}
```

Rules:

- No automatic email in initial implementation.
- Manual copy/download/print can be built before email automation.
- Delivery records store safe summaries only.

## Missing-info request records

```ts
type MissingInfoStatus = "open" | "answered" | "waived" | "cancelled";

interface MissingInfoRequestRecord {
  id: string;
  casePacketId: string;
  requestedByOrganizationId: string;
  requestedFromOrganizationId: string;
  status: MissingInfoStatus;
  requirementKeys: string[];
  safeMessage: string;
  requestedAt: string;
  answeredAt: string | null;
}
```

Rules:

- CaseProof lab can create this for connected clinic.
- Unmanaged lab response links are owner-gated and disabled until explicitly approved.
- Free text must be treated as PHI-risk.

## Access rules

A user may access a case packet if:

- they are an active member of the clinic organization that owns it; or
- they are an active member of the CaseProof lab organization connected to it; or
- they hold a valid, scoped, unexpired, no-login token for a specific limited action after owner approval.

## Feature flags

Recommended future default-false flags. These are proposed runtime gates only; no CaseProof runtime flags or routes are implemented by the pure contract ladder.

```text
CASEPROOF_PLATFORM_ENABLED=false
ACCOUNT_ISOLATION_ENABLED=false
LAB_ROUTING_ENABLED=false
CASE_PACKETS_ENABLED=false
CASEPROOF_LAB_EXCHANGE_ENABLED=false
UNMANAGED_LAB_RESPONSE_LINKS_ENABLED=false
AI_CASE_PACKET_REVIEW_ENABLED=false
CASE_PACKET_ATTACHMENTS_ENABLED=false
```

Risky routes should return 404 when disabled.

## Tests required before runtime

- user in org A cannot read org B case packet;
- user with two memberships only sees active org data;
- VA account cannot route externally by default;
- unmanaged lab packet can be created without lab account;
- CaseProof exchange requires active clinic-lab connection;
- missing-info request cannot be created by unconnected lab;
- audit event contains organization IDs and safe labels only;
- disabled flags return 404.

## Initial implementation advice

Do not refactor all `CDLCaseLog` code first. Add adapter/projection code:

```text
CDLCaseLog / CDLCaseRecord -> CasePacketRecord draft projection
```

That keeps existing iOS/web workflows stable while new platform contracts are introduced.
