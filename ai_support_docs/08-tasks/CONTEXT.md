# 08 Tasks (L4 context)

Live work state for the Overseer and agents. This folder tracks what is assigned, what is blocked, and what has been accepted. Facts and rules live elsewhere; link to them.

## Files

- [active/CONTEXT.md](active/CONTEXT.md): currently active task boards.
- [active/2026-12-26-production-ready.md](active/2026-12-26-production-ready.md): active production-ready phase board.
- [backlog/CONTEXT.md](backlog/CONTEXT.md): deferred work not yet scheduled.
- [backlog/post-prototype-production.md](backlog/post-prototype-production.md): production and scale items beyond the prototype phase.
- Closed phase board: [11-archive/2026-12-26-auth-mcp-icm-walkthrough.md](../11-archive/2026-12-26-auth-mcp-icm-walkthrough.md).

## Load when

- Planning, delegating, or reviewing any phase work: read the active board.
- Starting a task: find your task id, owner, write scope, dependencies, and acceptance check.
- Finishing a task: update status and attach evidence. The Overseer moves accepted tasks to completed.

## Board rules

- One row per task with id, title, owner role, status, dependencies, write scope, and evidence.
- Status values: `pending`, `in progress`, `ready for review`, `blocked`, `done`.
- A task moves to `done` only after accepted review evidence, never on the owner's assertion alone.
- Use [task-template.md](../10-templates/task-template.md) for detailed task briefs when a row is not enough.
- Keep review notes in the board review log, with date, reviewer, verdict, and evidence link.
- When a phase closes, move its board to `11-archive/` and leave a pointer in `07-memory/current-state.md`.
