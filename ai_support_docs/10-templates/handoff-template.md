# Handoff template

Use for work transfer between agents and for session handoffs under `07-memory/session-handoffs/`. Protocol: [handoff-protocol.md](../01-orchestration/handoff-protocol.md).

```markdown
# Handoff: <short title>

- Date: <YYYY-MM-DD>
- From: <role or agent>
- To: <role or agent>
- Status: <pending | in progress | blocked | ready for review | done>
- Task id: <id or none>

## Goal

<One or two sentences on the outcome the receiver should achieve.>

## Context loaded

- <Links to minimal files read. Do not paste their content.>

## Work done

- <Changed paths, one line each>
- <Decisions or assumptions made>

## Evidence

- <Commands run and results, tests passed or failed, artifacts, review links>
- <Write "none yet" when no evidence exists>

## Open questions and risks

- <Question or risk, with your recommendation>

## Next action

- <The single next step for the receiver>

## Boundaries

- <Paths or areas the receiver must not touch>
- <Security reminders: no secrets, server-side authz, evidence labels>
```

## Rules

- State verified facts and assumptions separately.
- Link, do not paste. Never include secrets, tokens, passwords, or connection strings.
- A blocked handoff names the blocker, impact, options, and recommendation.
- Update or replace stale handoffs rather than creating contradictory duplicates.
