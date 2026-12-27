# 07 Memory (L4 context)

Working state that changes over time: where the project stands, known issues, lessons, and session handoffs. Facts about rules and architecture stay in their own folders; this folder records current reality and evidence.

## Files

- [current-state.md](current-state.md): verified state, in-progress work, environment snapshot, limitations.
- [known-issues.md](known-issues.md): open defects, stale areas, accepted risks, with status.
- [lessons-learned.md](lessons-learned.md): reusable guidance from completed work.
- [session-handoffs/CONTEXT.md](session-handoffs/CONTEXT.md): per-session handoff records.

## Load when

- Starting any session or task: read `current-state.md`.
- Picking up a fix or checking open gaps: read `known-issues.md`.
- Repeating a pattern that previously went wrong: read `lessons-learned.md`.
- Resuming work after a context break: read the latest file in `session-handoffs/`.

## Update rules

- Update `current-state.md` only with evidence. Keep `verified`, `in progress`, and `planned` separate.
- Add issues with id, severity, status, evidence, and owner. Remove or mark fixed only with evidence.
- Add a lesson only when it changes future behavior. One or two sentences plus the trigger.
- Write a session handoff at the end of any session that leaves work open. Use [handoff-template.md](../10-templates/handoff-template.md).
- Historical snapshots belong in [11-archive](../11-archive/CONTEXT.md).

## Ownership

- Documentation specialist keeps this folder readable and linked.
- Overseer confirms task and state changes.
- Any agent may propose an issue or lesson through a handoff; the owner records it.
