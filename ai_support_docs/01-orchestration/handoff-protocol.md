# Handoff protocol

Rules for passing work from one agent to another. Use [10-templates/handoff-template.md](../10-templates/handoff-template.md) for the written record. Task board entries live under [08-tasks/CONTEXT.md](../08-tasks/CONTEXT.md).

## When to hand off

- The task moves to a different owner or role.
- Work is blocked and needs a decision or an unblock.
- A result is ready for review, evaluation, or integration.
- A session ends with unfinished work.

## Required fields

Every handoff states:

1. Task id and title.
2. From role and to role, with harness agent type if known.
3. Status: `pending`, `in progress`, `blocked`, `ready for review`, or `done`.
4. Goal: one or two sentences on the outcome.
5. Context loaded: links to the minimal files read, not their content.
6. Changes made: paths, with a one-line summary each. Include diffs or commits if present.
7. Evidence: commands run and results, tests, artifacts, or "none yet".
8. Open questions and assumptions.
9. Next step: the single action the receiver should take.
10. Boundaries: what the receiver must not touch.

## Rules

- Link to files and line ranges instead of pasting long content.
- Never include secrets, tokens, passwords, or credential values. Cite variable names only.
- State verified facts and assumptions separately. Do not present a plan as a result.
- Keep the receiver's context minimal: only files needed for the next step.
- A handoff is not complete until the receiver can act without asking what was meant. If a round trip is needed, update the handoff rather than starting a parallel thread.
- Record the handoff in the task board so state is recoverable across sessions.

## Status meanings

| Status | Meaning | Who acts next |
| --- | --- | --- |
| `pending` | Defined, not started | Assignee |
| `in progress` | Being worked | Assignee |
| `blocked` | Cannot proceed | Overseer or dependency owner |
| `ready for review` | Work done, evidence attached | Reviewer or Overseer |
| `done` | Accepted and integrated | None |

## Response to a handoff

- Accept: confirm scope and start. Note the task id.
- Question: return one consolidated question list with your best assumption.
- Reject or block: state why with evidence and propose the smallest unblock.
- Complete: return a new handoff with changes, evidence, and any follow-ups.

## Session termination

At the end of a session, write a handoff under [07-memory/session-handoffs/](../07-memory/session-handoffs/CONTEXT.md) that covers: state summary, files changed, verification run, open items, and the next action. Update [07-memory/current-state.md](../07-memory/current-state.md) if the verified state changed.
