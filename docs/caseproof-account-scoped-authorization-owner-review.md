# CaseProof Account-Scoped Authorization Owner Review

Generated: 2026-06-19

Status: design safety record only. No owner approval is recorded here for auth integration changes, account-scoped authorization runtime code, account-scoped case filtering, backend account-scoped requests, routes, UI, account switching, persistence, config changes, feature flags, writes, migrations, production flag enablement, platform-admin surfaces, public links, lab exchange, attachments, AI/model calls, or PHI behavior.

## Design Scope

Slice 33 documents the future CaseProof account-scoped authorization boundary. It adds docs and static guards only.

The current approved runtime behavior remains limited to:

- disabled-by-default read-only `GET /v1/caseproof/account-scopes`;
- existing authenticated actor lookup through `requireRole(config, "viewer")`;
- active membership discovery for the authenticated actor;
- minimized response fields: `accountId`, `accountKind`, `userId`, and `membershipRole`;
- Settings-only read-only display and non-authorizing preview/helper behavior.

## Safety Position

Future account-scoped authorization is security-sensitive because it will eventually decide case visibility, write scope, lab exchange scope, platform-admin scope, and possibly PHI exposure.

It must not be implemented from this design slice.

Any future implementation must prove:

- backend-verified actor identity;
- no spoofed user/account headers;
- active membership for the requested account;
- active parent account;
- account-kind and synthetic/demo matching;
- duplicate/ambiguous membership fail-closed behavior;
- display name is never identity or permission input;
- frontend active-account state is advisory only;
- platform-admin is not a blanket bypass;
- VA account isolation remains the top invariant;
- no PHI/log/payload leakage.

## Owner Checklist For Future Runtime Gate

- [ ] Approve implementing CaseProof account-scoped authorization runtime enforcement only for the exact routes, resources, roles, disabled flags, schema prerequisites, and PHI posture documented in the implementation plan?
- [ ] Confirm exact routes/resources covered by the implementation?
- [ ] Confirm the implementation stays disabled by default until a separate production window?
- [ ] Confirm actor identity must come only from backend-verified auth?
- [ ] Confirm no spoofed `x-user-id`, `x-account-id`, or similar headers are authorization proof?
- [ ] Confirm client-supplied active-account state is advisory only?
- [ ] Confirm account membership must be active, non-deleted, account-kind matched, and synthetic/demo matched?
- [ ] Confirm duplicate or ambiguous memberships fail closed?
- [ ] Confirm Tina's VA account remains `va_clinic` and isolated?
- [ ] Confirm platform-admin is not a blanket bypass?
- [ ] Confirm no UI, writes, routes, schema, production flags, or PHI behavior beyond the explicitly approved implementation?

## Required Future Approval Phrase

```text
Approved: implement CaseProof account-scoped authorization runtime enforcement for the exact routes, resources, roles, disabled flags, schema prerequisites, and PHI posture documented in the implementation plan.
```

This owner-review record does not approve implementation. It is a guardrail for a later owner-approved runtime authorization slice.
