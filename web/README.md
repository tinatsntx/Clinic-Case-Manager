# Clinic Case Manager Web

Chrome-friendly React/Vite app for CDL case visibility and controlled web edits against the sync backend.

## Local Commands

```powershell
npm install
npm test
npm run build
npm run dev
```

Default local URL: `http://localhost:5173`

Set `VITE_API_BASE_URL=http://localhost:8788` to point at the local backend.

## Auth Modes

- `VITE_AUTH_MODE=token` preserves local/synthetic staging token access.
- `VITE_AUTH_MODE=oidc` enables OIDC redirect login and callback handling. After sign-in, the web app calls backend `GET /v1/me` and uses the backend-confirmed role for create/edit/archive controls.

Production OIDC tokens are stored in browser session storage. Do not use token mode for routine staff PHI access.

## Current Scope

- Dashboard metrics and backend freshness.
- CDL case list with search, filters, status/provider filters, and sorting.
- CDL case detail with audit summary.
- Operator/admin create and edit using `baseSyncVersion`.
- Admin soft-delete/archive action.
- Conflict display when the backend rejects a stale update.
- Backend-unavailable state.

The app does not include raw OCR, notes, attachments, or case photos in the default v1 view.
