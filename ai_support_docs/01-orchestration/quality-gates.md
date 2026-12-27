# Quality gates

Exit criteria for each stage. A gate passes only with evidence recorded in the task board or an artifact under `09-artifacts/`. Gate levels are assigned by the Overseer during decomposition.

## Gate levels

| Level | Use for | Required gates |
| --- | --- | --- |
| Light | Docs, templates, small config text | G1, G4, G6 |
| Standard | Normal feature, bug fix, UI change | G1, G2, G3, G4, G5, G6 |
| Sensitive | Auth, RBAC, secrets, database env, MCP auth, data deletion | All gates plus G7 |

## G1 Scope gate

- Task has a written goal, inputs, outputs, write scope, and acceptance check.
- Dependencies are satisfied or explicitly waived.
- Security policy read when the task touches auth, data, or secrets.

Evidence: task board entry with owner and scope.

## G2 Implementation gate

- Change matches the brief and existing conventions.
- No unrelated edits, no empty placeholders, no commented-out code.
- Inputs validated, errors safe, existing behavior preserved.
- Code compiles or type-checks.

Evidence: diff summary and build or type-check output.

## G3 Test gate

- New or fixed behavior has focused tests that would fail without the change.
- Existing tests still pass, or failures are explained and unrelated.
- Edge cases for the change are covered.

Evidence: command and result. Known checks: backend `pytest -q` against the test database; frontend `npm run build` (type-check plus Vite build); Playwright walkthrough when UI flows change.

## G4 Security gate

- No secrets, credentials, tokens, or passwords in any file, test, log, or artifact.
- Server-side authorization and ownership checks present for protected operations.
- Inputs validated, errors do not leak internals, no new unsafe defaults.
- Environment variables named only.

Evidence: secrets scan result and reviewer sign-off. Sensitive tasks require G7.

## G5 Review gate

- Independent review completed by Reviewer or `code-review`.
- Findings are classified: blocker, should-fix, note.
- No open blockers. Should-fix items either fixed or tracked with owners.

Evidence: review record with verdict.

## G6 Documentation and ICM gate

- [07-memory/current-state.md](../07-memory/current-state.md) reflects verified state.
- Task board status and review log updated.
- Affected architecture, contract, skills, or business rules updated in the owning file.
- New decisions recorded as an ADR.
- Link and line-count check from [06-workflows/icm-maintenance.md](../06-workflows/icm-maintenance.md) passes.

Evidence: list of updated paths.

## G7 Security review gate

Required for `Sensitive` tasks: authentication, authorization, session and token handling, rate limiting, security headers, database credentials, MCP bearer auth, admin-only actions, and destructive operations.

- Review run under [06-workflows/security-review.md](../06-workflows/security-review.md).
- Report stored in `09-artifacts/` with risk ratings and no secret values.
- Blockers fixed and rechecked by the security specialist.

Evidence: security report link and recheck note.

## Gate failure handling

- A failed gate returns the task to the owner with specific findings, not a general rejection.
- Blockers must be fixed before integration. Follow-ups need an owner and a backlog or task entry.
- Two failed rounds on the same gate escalate per [overseer-playbook.md](overseer-playbook.md).
