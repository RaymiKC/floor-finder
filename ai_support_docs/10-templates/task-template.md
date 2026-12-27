# Task template

Use for a detailed brief under `08-tasks/active/` or as the body of an Overseer delegation. For a small task, a board row is enough.

```markdown
# Task <id>: <short title>

- Owner role: <role>
- Harness agent type: <general-purpose | code-review | security-review | explore | research>
- Status: <pending | in progress | ready for review | blocked | done>
- Gate level: <Light | Standard | Sensitive>
- Depends on: <task ids or none>
- Created: <YYYY-MM-DD>

## Goal

<One or two sentences describing the observable outcome.>

## Context to load

- <Minimal files from INDEX.md, one-way references>

## Inputs

- <Current state, contract, data, repro steps, or artifacts>

## Write scope

- Allowed: <exact paths or areas>
- Forbidden: <paths or areas>

## Constraints

- Security: <rules that apply>
- Preserve: <existing behavior>
- Do not: <out-of-scope changes>

## Acceptance check

- <Command, test, review, or artifact that proves completion>
- <Expected result>

## Evidence to return

- <Changed paths, command output, test names, artifact links>

## Handoff

- Report to: <role>
- Next step on completion: <review, test, integrate>
- Stop condition: <when done or blocked, return evidence>
```

## Rules

- One owner, one reviewable output, one primary area per task.
- Two parallel tasks must not share a writable file.
- Security-sensitive scope sets gate level `Sensitive`.
- Mark assumptions instead of guessing silently.
