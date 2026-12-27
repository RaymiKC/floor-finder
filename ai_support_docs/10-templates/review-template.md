# Review and evaluation template

Use for code reviews, security reviews, walkthrough reports, and Overseer evaluations. Store produced reports under `09-artifacts/` with lowercase-hyphen names.

```markdown
# <Review or evaluation type>: <subject>

- Date: <YYYY-MM-DD>
- Reviewer role: <Reviewer | Security specialist | Tester | Overseer>
- Task id: <id>
- Scope: <tasks, diff, endpoints, or files reviewed>
- Verdict: <accept | accept with follow-ups | revise | reject>

## Summary

<Two to four sentences on what was checked and the outcome.>

## Evidence reviewed

- <Diff, files, commands, artifacts, task brief>

## Findings

| Severity | Location | Problem | Impact | Suggested fix | Status |
| --- | --- | --- | --- | --- | --- |
| <blocker | should-fix | note | critical | high | medium | low | info> | <path:line or area> | <issue> | <effect> | <fix> | <open or fixed> |

## Rubric (Overseer evaluations)

| Criterion | Weight | Score | Notes |
| --- | --- | --- | --- |
| Correctness | High | <pass or fail> | |
| Scope discipline | High | <pass or fail> | |
| Security and privacy | High | <pass or fail> | |
| Evidence quality | Medium | <pass or fail> | |
| Test coverage | Medium | <pass or fail> | |
| Maintainability | Medium | <pass or fail> | |
| Documentation and ICM | Medium | <pass or fail> | |
| Communication | Low | <pass or fail> | |

## Gate results

- G1 Scope: <pass, fail, or not applicable> - <evidence>
- G2 Implementation: <...>
- G3 Tests: <...>
- G4 Security: <...>
- G5 Review: <...>
- G6 Docs and ICM: <...>
- G7 Security review: <... or not applicable>

## Follow-ups

- <Item, owner, target>

## Redaction check

- No passwords, tokens, credentials, authorization headers, or connection strings included.
```

## Rules

- A `blocker` always means `revise` or `reject`, never `accept`.
- Every finding needs a concrete location and impact. Prefer file paths and line numbers.
- State evidence gaps explicitly. Do not assume a check ran.
- Security reports use severity `critical`, `high`, `medium`, `low`, `info`; code reviews use `blocker`, `should-fix`, `note`.
