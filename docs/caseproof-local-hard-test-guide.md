# CaseProof Local Hard-Test Guide

Generated: 2026-10-06
Status: runbook for an isolated local test bench. Synthetic data only. This guide changes nothing in production and describes no production action.

Use this to hard-test CaseProof next to a private copy of Clinic Case Manager (CCM) on this computer. The bench is a separate set of Docker containers with its own empty database. It cannot reach the live web app, the live database, or the iPhone app.

## What the bench is

| Piece | Local address | Notes |
|---|---|---|
| Web app (CCM plus CaseProof) | `http://localhost:5174` | Production build of the web app, pointed only at the local backend |
| Backend | `http://127.0.0.1:8789` | `NODE_ENV=staging`, synthetic sign-in, all sync, import, export, and exchange flags off |
| Database | inside Docker only | `caseproof_synthetic_staging`, seeded with 3 synthetic cases, deleted on stop |
| AI proxy | inside Docker only | Fixture-only; clinical extraction is off |

Everything is defined in `docker-compose.web-sync.synthetic-staging.yml` under the compose project `ccm-caseproof-synthetic-staging`.

## Rules for the bench

- Synthetic data only. Never type a real patient name, identifier, case number, provider, or anything from VA records. Never attach a real photo or paperwork.
- Use made-up values in the existing style, such as `SYNTHETIC, S0900`, `Synthetic Provider Delta`, `SYN-CASE-900`.
- Do not copy the bench settings to any hosted service.
- When finished, stop the bench. Stopping deletes its database.

## Start

1. Open Docker Desktop and wait until it says it is running.
2. Open PowerShell in the repository folder.
3. Optional, only for the AI evidence review: set your own provider key for this window. It is used for paid image-review calls and is never written to a file.

```powershell
$env:OPENAI_API_KEY = "<your key>"
```

4. Start the bench.

```powershell
cd sync-backend
npm run caseproof:demo
```

Without a key, start it this way instead. Everything except the AI evidence review works.

```powershell
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
node scripts/web-sync-caseproof-synthetic-staging.mjs up
```

Run that second form from the repository root. The first start builds three images and takes a few minutes.

5. Open `http://localhost:5174`, choose **Sign in**, then pick a role. There is no password; the three buttons are synthetic test users.

| Role | Use it for |
|---|---|
| admin | The four-case AI evidence review |
| operator | CCM cases, the readiness checklist, the Trial, the Internal Synthetic Test |
| viewer | Checking that read-only users cannot change anything |

## Check isolation before testing

```powershell
docker ps --format "{{.Names}}  {{.Ports}}"
```

Only four containers whose names start with `ccm-caseproof-synthetic-staging` should be listed for this bench, and the two published ports should begin with `127.0.0.1`. On 2026-10-06 this check passed, no container setting named a production host, and the repo smoke script passed all 34 checks:

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

## Session A: AI evidence review (admin, needs a key)

1. Sign in as admin and open **CaseProof**, then **Trial**.
2. Start with **Explore one packet**. Work through Capture, Classify, Inspect, Cross-check, Human Review, Packet Status.
3. For each of the four packets, judge the AI the way a lab technician would:
   - Did it name the right case type?
   - Did it label each image and arch correctly?
   - Did it find what is really missing or conflicting?
   - Did it invent a problem that is not there?
   - Is every finding pointing at the right place in the image?
4. Write down every place where you disagreed or had to stop and think.

Each packet review is one paid provider call. Only one review runs at a time.

## Session B: CCM cases through the readiness checklist (operator, no key needed)

This is the one place CaseProof reads a CCM case today.

1. Sign in as operator and open **CDL Cases**.
2. Open a seeded case and find **Packet Readiness**.
3. Choose **Create case** and enter synthetic cases the way the lab really writes them. Leave things out on purpose. Good first set:

| Case type text | Product text | Leave blank | What to look for |
|---|---|---|---|
| Crown | Synthetic Zirconia Crown | tooth, shade, requested return | Should say 3 required items missing |
| Bridge | Synthetic PFM Bridge | shade | Bridge checklist, shade missing |
| Implant crown | Synthetic Implant Crown | requested return | Implant checklist |
| Partial | Synthetic Cast Partial | requested return | Partial denture checklist |
| Full denture | Synthetic Complete Denture | nothing | Complete denture checklist |
| RPD | (blank) | nothing | iPhone label; partial denture checklist |
| Denture | (blank) | nothing | iPhone label; complete denture checklist |
| Implant | (blank) | nothing | iPhone label; implant checklist |
| Denture | Reline | nothing | Expect "Unsupported case type" |
| Night Guard | Synthetic Night Guard | nothing | Expect "Unsupported case type" |
| the exact words your lab uses | the exact product names your lab uses | vary | Does it pick the right checklist? |

4. Record every case type that lands on the wrong checklist or on "Unsupported case type". Those become the matching fixes.
5. Note that scan, impression, bite, opposing model, and photos show "Not tracked". The checklist cannot see them yet.

## Session C: two-person test (operator plus a second person)

Have someone who has not seen CaseProof play the receiving lab.

- From the app: sign in as operator, open **CaseProof**, **Internal Synthetic Test**, choose **Prepare test**, and follow the single next action each time. Give the one-time code to the tester, who joins from a separate browser profile signed in as a different synthetic user.
- Or use the launcher, which prepares the owner side and opens a second browser with the code filled in:

```powershell
cd sync-backend
npm run caseproof:local-trial
```

Say as little as possible while they work. Write down where they hesitate, ask a question, or click the wrong thing. Operator and admin can both open this test. For an admin, **Trial** opens the AI evidence review and **Run Internal Synthetic Test** on the CaseProof home opens this test.

## Findings log

Keep findings in a private note, not in the repository, and keep them synthetic. One line each:

```text
date | session A/B/C | what I did | what I expected | what happened | how bad (blocks / annoying / cosmetic)
```

## Stop

```powershell
cd sync-backend
npm run caseproof:demo:stop
```

This removes the four containers and deletes the bench database. `npm run caseproof:demo:reset` rebuilds a clean bench in one step. To change or add the provider key, stop, set the key, and start again.

## If something goes wrong

| Symptom | Likely cause | What to do |
|---|---|---|
| Start says a provider key is required | `npm run caseproof:demo` insists on a key | Set the key, or use the no-key start |
| "Vision runtime unavailable" | No real provider key in the bench | Stop, set the key, start again |
| Docker errors about the engine or pipe | Docker Desktop is not running | Start Docker Desktop and retry |
| Port 5174 or 8789 already in use | Another program holds the port | Close it, then start again |
| Page will not sign in after a restart | Old browser session | Sign out, or use a private window |

## What this bench does not prove

It does not prove behavior with real cases, real photos, or real users of a hosted site. It is not outside-lab validation. Findings here are internal synthetic usability evidence only.
