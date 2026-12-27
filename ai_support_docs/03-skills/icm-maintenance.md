# Skill: ICM maintenance

## When to load

- Any change to `ai_support_docs/`: new files, moved content, updated state, or new decisions.
- Before finishing a task, to verify the ICM layer is consistent.
- Auditing structure, links, size limits, or stale routes.

## Rules

- Folder architecture: numbered folders each own one concern, with a `CONTEXT.md` router in every folder that has content.
- `CONTEXT.md` under 80 lines. Reference files under 200 lines. Split or link when longer.
- Lowercase-hyphen filenames. Plain English. No em dashes.
- One-way references: routers point down to files; references point to deeper or sideways facts. No child points back into a parent routing table.
- One source of truth: a fact lives in one owning file. Other files link to it. When you find a copy, keep the better one and replace the other with a link.
- Label state as `verified`, `in progress`, `planned`, or `proposed` where it matters. Never present planned work as done.
- No secrets, passwords, tokens, credential values, or environment dumps. Variable names only.
- No empty files or placeholder-only files. Future artifacts are routed as `planned` in `09-artifacts/README.md` until produced.
- Task state lives in `08-tasks/`. Session memory lives in `07-memory/`. Decisions live in `05-architecture/decisions/`. Results live in `09-artifacts/`.
- Archive superseded structure or baseline notes under `11-archive/` instead of deleting history.
- Every change that alters behavior, architecture, state, or process updates the owning file in the same change.

## Checklist

- [ ] Read [AGENTS.md](../AGENTS.md), [INDEX.md](../INDEX.md), and the folder `CONTEXT.md` you are editing.
- [ ] Confirm the fact owner file; update it once, link elsewhere.
- [ ] Check `CONTEXT.md` line counts are under 80 and reference files under 200.
- [ ] Check all relative links resolve to existing files and headings.
- [ ] Check filenames are lowercase-hyphen.
- [ ] Check no em dashes and no secret values or credential patterns.
- [ ] Check state labels match evidence. Update [current-state.md](../07-memory/current-state.md) and the task board.
- [ ] Add a lesson to [lessons-learned.md](../07-memory/lessons-learned.md) if the change reveals reusable guidance.
- [ ] Add or update an ADR for a durable decision. Use [adr-template.md](../10-templates/adr-template.md).
- [ ] Add a session handoff when work continues beyond the session. Use [handoff-template.md](../10-templates/handoff-template.md).

## Key files

- Standards: [00-governance/documentation-standards.md](../00-governance/documentation-standards.md).
- Procedure: [06-workflows/icm-maintenance.md](../06-workflows/icm-maintenance.md).
- Structure map: [INDEX.md](../INDEX.md), [migration-map.md](../00-governance/migration-map.md).
- State and history: [current-state.md](../07-memory/current-state.md), [11-archive/2026-12-26-icm-adoption-baseline.md](../11-archive/2026-12-26-icm-adoption-baseline.md).
