# Approved audit remediation plan

Fresh search on2026-10-26 found no dependency PR newer than152;146 remains ff196bfa and151 d4cef8cd. Main e250a12f. No Claude plan was required to proceed after Tina approval.

1. Reuse146 web package and lock byte-for-byte: Vite^8.1.6 and Vitest^4.1.12. 2. Zod4.6.6 is the advisory minimum; no patched3.x is listed. Use4.6.6 with only required source compatibility changes, preserving error/API contracts and tests. Patch backend test-tool vulnerability without unrelated package upgrades. 3. Run audits, full backend/docs/web tests and builds; unchanged Windows baseline failures remain failures and Linux CI must establish them. No gates disabled.

Ordering: dependency-only PR should merge before146 once formal reviews/current-head checks allow.146's web files are identical and should produce no conflicting web upgrade; preserve all146 security source changes. Then update/retest146 and149/150/151 against main. No merge is automatic and149 visibility remains blocked. This PR does not include clinical/security behavior, model settings, production permissions or paid calls.

Official evidence: https://github.com/advisories/GHSA-mrhx-c7xc-m3w5 (Zod4.6.6), https://github.com/advisories/GHSA-9jrq-w75r-8gcw (Vite8.1.6), https://github.com/advisories/GHSA-qxg6-89mg-rqv8 (Vitest/mocker4.1.12). npm registry version metadata also checked. Unrelated Fastify/fast-uri advisories are not folded in.

Zod4 compatibility: the one-argument record now declares a string key schema. UUID format calls use guid(), preserving Zod3 8-4-4-4-12 semantics rather than tightening variant bits and rejecting existing synthetic/legacy IDs. Official migration evidence: https://zod.dev/v4/changelog#stricter-uuid . This is a compatibility adaptation, not a test waiver or migration to the legacy vulnerable parser.
