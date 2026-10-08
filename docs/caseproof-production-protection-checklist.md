# CaseProof Production Protection Checklist

Generated: 2026-10-08
Status: owner checklist. Every step here is performed by Tina in the hosting dashboard. No tool or assistant performs any of it. This document changes nothing by itself.

Purpose: turn the CaseProof AI demo off on the live Clinic Case Manager (CCM) backend so that CaseProof AI runs only in the local bench, and record the live settings that the repository cannot show.

## What is already known

Read on 2026-10-08 from the public, unauthenticated status addresses of the live services. Nothing was signed in to and nothing was changed.

| Service | Fact | How it was read |
|---|---|---|
| Backend `clinic-case-manager-sync-backend-phi-production` | Running commit `bd83734a` (2026-08-23). | `/health` |
| Backend | CaseProof vision demo flag is **on**. | The vision readiness address answers "sign-in required" instead of "not found". |
| Web `clinic-case-manager-web-phi-production` | Running commit `63862417` (2026-08-24), built with the vision demo switch on. | `/version.json` |
| AI proxy `clinic-case-manager-ai-proxy` | CaseProof vision is **off**. Provider evaluation is **off**. | Both addresses answer "not found". |

What this means today: a live admin who opens CaseProof, Trial sees "Vision runtime unavailable", because the backend asks the proxy and the proxy refuses. The iPhone import proxy is not serving CaseProof. The remaining exposure is on the backend: with its flag on, admin-only CaseProof routes are reachable, and some of them write rows to CaseProof-only tables.

## Part A: look and write down (no changes)

Open the hosting dashboard and fill in the right-hand column. Change nothing in this part.

| # | Where | What to look at | What you saw |
|---|---|---|---|
| A1 | Backend service, Environment | Value of `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED` | |
| A2 | Backend service, Events or Deploys | Commit of the current live deploy (expect `bd83734`) | |
| A3 | Backend service, Settings | Auto-Deploy setting (expect off) | |
| A4 | AI proxy service, Environment | Values of `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED` and `CASEPROOF_PROVIDER_EVALUATION_ENABLED` (expect false or absent) | |
| A5 | AI proxy service, Settings | Auto-Deploy setting (the repository file says on) | |
| A6 | AI proxy service, Events or Deploys | Date and commit of the most recent deploy. Is there a deploy for `ec169af` (2026-10-06) or `5e41ce0` (2026-10-08)? Those commits did not touch the proxy folder, so there should not be. | |
| A7 | Blueprints page | Is a Blueprint connected to this repository with automatic sync? Which file does it use? | |
| A8 | Environment save dialog (do not save yet) | When you edit a value, what save choices are offered? Write the exact wording of each. | |

If A6 shows a proxy deploy for either of those commits, stop and report it. It would mean the proxy redeploys on every push to `main`, not only on proxy changes.

If A7 shows a Blueprint with automatic sync that uses `deploy/render/web-sync-phi-production.yaml`, stop before Part B and report it. That file still says `true` for the vision flag, so a sync could put the value back after you change it. The file and the dashboard then have to be changed in a planned order.

## Part B: the change

Do this only after Part A is filled in. Pick a quiet time; the backend restarts and is briefly unavailable to the web app. The iPhone app keeps working on its own data.

1. Backend service, Environment: set `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED` to `false`.
2. Save using the choice that restarts the service on its **current** build. Do not choose anything that rebuilds or deploys the latest commit. The live backend is 56 commits behind `main`, and this change must not pull those in. If no choice clearly keeps the current build, do not save; report the wording from A8 instead.
3. Wait for the service to show as live again.
4. Confirm the live commit is unchanged from A2.

Leave these alone: every other backend value, the web service, the database, the AI proxy flags if A4 already shows false or absent.

Recommended, separate decision: turn Auto-Deploy off on the AI proxy service (A5). Proxy releases then become deliberate, like the backend and web. Nothing breaks if you leave it on; the forward plan does not change any proxy file.

## Part C: confirm

Tell the assistant "Part B is done". It will read the same public status addresses again. Expected:

| Check | Expected after the change |
|---|---|
| Backend `/health` | Same commit as A2 |
| Backend vision readiness address | "not found" instead of "sign-in required" |
| AI proxy vision address | Still "not found" |
| Live site, signed in as admin, CaseProof tab | The tab may still appear and show "Vision runtime unavailable" until the next planned web release. Nothing else changes. |

Also confirm by eye: sign in to the live site as usual, open the Dashboard and one CDL case. Both should look exactly as before.

## Part D: optional, read-only

Which database migrations has production applied? This matters later, not now. Skip it unless you are comfortable with a command line. In the backend service Shell tab, this prints the highest applied migration number and how many are applied, and reads nothing else:

```text
node -e "const {Client}=require('pg');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();const r=await c.query('select max(version) as highest, count(*) as applied from public.ccm_schema_migrations');console.log(r.rows[0]);await c.end()})().catch(e=>console.log('could not read:',e.message))"
```

If it prints "could not read" and mentions that the table does not exist, write that down; it is a useful answer.

## If something looks wrong

Set the value back to what A1 recorded and save the same way. That is the full rollback. Then report what you saw.

## After you confirm

The assistant updates the repository to match what is live: the vision values in `deploy/render/web-sync-phi-production.yaml`, the tests that pin them, and the inventory document. Those are file changes only and deploy nothing.
