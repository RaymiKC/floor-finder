# FloorFinder AI Support Docs (L0)

This directory is the ICM (Interpretable Context Methodology) layer for FloorFinder. Agents load the smallest set of files needed for a task, follow one-way references, and use one source of truth per topic.

## Mandatory rules

1. Start here, then open [INDEX.md](INDEX.md) and choose the minimal route for the task.
2. Load context in order L0 -> L5. Stop loading when the task is covered.
3. Respect ownership. This directory governs agent documentation and coordination. Change application code, `README.md`, `docs/`, and `.github/` only through the workflows in `06-workflows`.
4. Label facts. Use `verified`, `in progress`, `planned`, or `proposed`. Do not present planned work as finished.
5. Never store passwords, database credentials, tokens, API keys, or real secrets. Document environment variable names only.
6. One source of truth. Link to the owning file instead of copying rules or values.
7. Write plain English. Use lowercase-hyphen filenames. Do not use em dashes.
8. Keep `CONTEXT.md` files under 80 lines and reference files under 200 lines.
9. A task is done only when the Definition of Done below is satisfied.
10. Maintain the docs in the same change that alters behavior or state.

## ICM protocol

- Folder structure is agent architecture: each numbered folder has one concern and one `CONTEXT.md` router.
- `CONTEXT.md` files are short maps. They list what lives there and which file to open next.
- References flow one way: broad to specific. A file points down or sideways to facts, never back up into routers.
- Canonical facts live in one file. Examples: business math in `04-project-context/business-rules.md`, endpoint contracts in `05-architecture/api-contract.md`, security rules in `00-governance/security-policy.md`.
- Working state lives in `07-memory` and `08-tasks`. Decisions live in `05-architecture/decisions`. Results live in `09-artifacts`.
- Agents write plain-text Markdown with stable paths so other agents can cite them.

## Where to start

| Need | Start at |
| --- | --- |
| Task routing | [INDEX.md](INDEX.md) |
| Rules and security | [00-governance/CONTEXT.md](00-governance/CONTEXT.md) |
| Current project state | [07-memory/current-state.md](07-memory/current-state.md) |
| Active work and ownership | [08-tasks/CONTEXT.md](08-tasks/CONTEXT.md) |
| Agent roles | [02-agents/CONTEXT.md](02-agents/CONTEXT.md) |
| Reusable procedures | [06-workflows/CONTEXT.md](06-workflows/CONTEXT.md) |

## Secrets and security non-negotiables

- No plaintext secrets in any file, test, screenshot, log, or commit. Use environment variable names only.
- Authentication uses Argon2 password hashes and short-lived JWT bearer tokens. Never log or store raw tokens or passwords.
- Enforce role checks and store scoping on the server. Hiding UI controls is not authorization.
- Demo reset is admin-only. Rate limits and security headers apply to the authenticated API.
- Report suspected secret exposure to the security policy owner and rotate the value before continuing.
- Full rules: [00-governance/security-policy.md](00-governance/security-policy.md).

## Definition of Done

A task is complete when all applicable checks pass:

- The requested behavior works and was verified with the smallest sufficient check.
- Security rules and ownership boundaries were respected.
- Docs affected by the change were updated: `current-state.md`, task board, ADRs, skills, or workflows as needed.
- New decisions use `10-templates/adr-template.md`; handoffs use `10-templates/handoff-template.md`.
- Known limitations and follow-up work are recorded in `07-memory/known-issues.md` or the task backlog.
- No secrets, placeholder files, or unverified claims were added.

## Maintenance requirement

Every change that alters behavior, architecture, state, or process must update the matching ICM file or create an ADR. Run the checklist in [06-workflows/icm-maintenance.md](06-workflows/icm-maintenance.md) before finishing. The archive baseline is in [11-archive/2026-12-26-icm-adoption-baseline.md](11-archive/2026-12-26-icm-adoption-baseline.md).
