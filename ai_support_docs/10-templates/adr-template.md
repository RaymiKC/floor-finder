# ADR template

Copy to `05-architecture/decisions/ADR-000X-lowercase-hyphen-title.md` and fill every section. Register it in [decisions/CONTEXT.md](../05-architecture/decisions/CONTEXT.md).

```markdown
# ADR-000X: <Decision title>

- Status: <proposed | accepted | in progress | superseded by ADR-XXXX | rejected>
- Date: <YYYY-MM-DD>
- Owners: <roles>
- Related: <contract or architecture files>

## Context

<The problem, constraints, and forces that require a decision. Include facts with labels.>

## Decision

<The choice made, stated as specific rules or components.>

## Consequences

- Positive: <benefits>
- Tradeoffs: <costs and limits>
- Security or privacy impact: <or none>
- Follow-ups: <tasks or backlog items>

## Alternatives considered

- <Option>: <why not chosen>

## Status notes

<What is implemented, verified, or still pending. Update as evidence arrives.>

## Links

- <Canonical fact files, skills, workflows>
```

## Rules

- One decision per ADR. Do not rewrite history; supersede with a new ADR and update the old status.
- Record why, not only what. Current implementation facts stay in `05-architecture/`.
- Status is `accepted` or `in progress` only when the owning role or Overseer confirms.
- No secrets, credentials, or token values.
