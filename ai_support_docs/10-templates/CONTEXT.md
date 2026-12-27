# 10 Templates (L5 context)

Copy-ready shapes for new agent files, tasks, ADRs, handoffs, and reviews. Keep filled files short, plain English, and free of secrets.

## Files

- [agent-template.md](agent-template.md): define a new agent role. Register it in [roster.md](../02-agents/roster.md).
- [task-template.md](task-template.md): detailed task brief for the Overseer or a board row that needs more context.
- [adr-template.md](adr-template.md): architecture decision record for `05-architecture/decisions/`.
- [handoff-template.md](handoff-template.md): transfer work between agents or sessions.
- [review-template.md](review-template.md): review and evaluation record with rubric and gates.

## Rules

- Copy into the target folder and fill every section. Remove instruction text that does not apply.
- Never leave placeholder-only sections. Write "none" or "not applicable" when a section is empty.
- Keep the template structure so other agents can find fields reliably.
- Do not put secrets, tokens, credentials, or connection strings in any filled template.
- When a template changes shape, update the files that reference it if fields changed.
