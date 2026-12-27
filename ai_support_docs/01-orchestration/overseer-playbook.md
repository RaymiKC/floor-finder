# Overseer playbook

Operating loop for the Overseer role: decompose -> assign -> delegate -> review -> evaluate -> integrate. Role definition and permissions are in [02-agents/overseer.md](../02-agents/overseer.md). Gate criteria are in [quality-gates.md](quality-gates.md).

## 0. Frame the goal

Before splitting work, write one paragraph that states:

- Outcome: what a user or reviewer can observe when the task is done.
- Scope in and scope out, with the owning paths.
- Constraints: security rules, ownership boundaries, existing behavior to preserve.
- Verification: the exact command, test, or artifact that proves completion.
- Deadline or order constraints, if any.

If the outcome is unclear, state the assumption you will proceed on and log it in the task board.

## 1. Decompose into small tasks

Split until each task is independently completable, reviewable, and testable in one focused pass.

Good split criteria:

- One owner role and one primary area of the repository or docs.
- One verifiable output: a file, endpoint, component, test, report, or decision record.
- Readable inputs and outputs that can be named as paths.
- No two tasks write the same file at the same time.
- Dependencies are explicit and acyclic. Shared foundations come first.

Typical split order for a feature:

1. Contract and decision: update API contract, data model, or ADR (Architect).
2. Backend slice: models, service rules, router, tests (Builder).
3. Frontend slice: types, API client, page or component (Builder).
4. Security check: auth, role checks, scoping, secrets scan (Security specialist).
5. End-to-end check: Playwright walkthrough or targeted e2e (Tester).
6. Documentation sync: state, task board, docs (Documentation specialist).
7. Review and integration (Reviewer, then Overseer).

Do not create a task smaller than a reviewable unit. Do not create a task that mixes unrelated concerns such as UI styling and database provisioning.

## 2. Assign ownership

For each task, record in the task board:

- Task id, title, owner role, and harness agent type.
- Inputs: files to read, starting state.
- Outputs: exact files or artifacts to produce.
- Write scope: directories and files the agent may change.
- Dependencies and status.
- Acceptance check and gate level.

Rules:

- One owner per file per task. Shared files need a single writer or sequential tasks.
- The owner proposes changes outside its write scope as a handoff, never edits directly.
- Prefer the narrowest harness agent for the job: `explore` and `research` for read-only discovery, `code-review` for code review, `security-review` for security review, `general-purpose` for implementation and testing.
- If a task is too broad for one subagent, split again before delegating.

## 3. Delegate with a complete brief

Every delegation follows [handoff-protocol.md](handoff-protocol.md). The brief must include:

- Goal, context, and route to minimal files (do not paste whole docs).
- Write scope and forbidden paths.
- Constraints and security rules that apply.
- Output format and completion check.
- Stop condition: return with evidence when done or blocked.

Launch independent tasks in parallel only when their write scopes do not overlap. Run dependent tasks in order.

## 4. Review returned work

Do not accept a result because the agent says it is done. Check evidence against the brief:

- Read the changed files or the diff summary and compare to the write scope.
- Confirm the acceptance check ran and inspect the output. Re-run cheap checks directly when in doubt.
- Check [quality-gates.md](quality-gates.md) for the task gate level.
- Run independent review where the gate requires it: `code-review` for code changes, `security-review` for auth, secrets, or access control.
- Look for scope creep, unfixed regressions, fabricated evidence, secret exposure, and stale docs.

If the work fails review, return it with specific findings and severity. Limit rework loops to two rounds before escalating.

## 5. Evaluate against the rubric

Score each accepted or rejected result with this rubric. Record scores and notes in the task board or `09-artifacts/` using [10-templates/review-template.md](../10-templates/review-template.md).

| Criterion | Weight | What good looks like |
| --- | --- | --- |
| Correctness | High | Meets the brief, acceptance check passes, edge cases handled |
| Scope discipline | High | Changes stay inside write scope, no drive-by edits |
| Security and privacy | High | No secrets, server-side authz respected, safe errors |
| Evidence quality | Medium | Commands, paths, and outputs are real and reproducible |
| Test coverage | Medium | Focused tests for new or fixed behavior, existing tests pass |
| Maintainability | Medium | Clear code, matches conventions, no duplicate logic |
| Documentation and ICM | Medium | State, task board, ADRs, and skills updated as needed |
| Communication | Low | Concise report with gaps and next steps stated |

Verdicts: `accept`, `accept with follow-ups`, `revise`, or `reject`. High-weight failures cannot be waived by the owner. Record follow-ups as backlog or task items with owners.

## 6. Integrate

- Combine accepted slices in dependency order.
- After each merge or sequential edit, re-run the smallest check that covers the interaction, then the gate-level check.
- Reconcile shared files so one canonical rule remains. Remove duplicate facts.
- Update [07-memory/current-state.md](../07-memory/current-state.md), the task board, and [07-memory/known-issues.md](../07-memory/known-issues.md).
- Move completed tasks to the completed section or archive, with evidence links.
- Announce the integrated result: what changed, what was verified, what remains open.

## Escalation

Escalate to the human owner or parent agent when:

- Requirements conflict or a decision changes product behavior or cost.
- A task needs a file outside its write scope and no owner agrees.
- Security policy conflicts with a request. Security wins until the human decides.
- Two review rounds fail for the same reason.
- A secret appears in output or a file. Stop, redact, rotate, then report.
- A dependency blocks critical-path work and no alternative exists.

An escalation includes: blocker, impact, options with tradeoffs, recommendation, and what work can continue meanwhile.

## Integration checklist

- [ ] Every task has an owner, status, and acceptance evidence.
- [ ] Required gates passed and recorded.
- [ ] No overlapping or orphaned edits.
- [ ] Full check for the change passes on the integrated tree.
- [ ] State, task board, known issues, and affected docs are current.
- [ ] Remaining risks and follow-ups have owners.
