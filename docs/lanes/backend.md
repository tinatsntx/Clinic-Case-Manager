# Backend lane claim

Ownership: see "Parallel lanes" in `AGENTS.md`. One writer at a time. Replace the line below when you claim or release; keep history in git.

Writer: Claude Code T3 conductor (claude-opus-5-5), assigned by Tina; runs at most one delegated writer in this lane at a time and records it here | model: delegated writer claude-opus-5-5 (workflow: implement, three read-only reviewers, fix), then gpt-6.2-astra review | task: Stage 1 backend: case archive permissions and audit (atomic audit on archive, admin-only unarchive, generic writes cannot archive, migration 043 for the new audit action, contract doc first) | UTC: 2026-11-26T16:38:58Z | state: claimed; folder ccm-lanes/backend
