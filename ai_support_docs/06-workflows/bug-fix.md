# Workflow: bug fix

Use for defects in existing behavior. Security bugs route through [security-review.md](security-review.md) as well.

## Inputs

- Bug report or failing check with steps to reproduce, expected, and actual.
- Environment details by name only, never credentials.
- Relevant rules in [business-rules.md](../04-project-context/business-rules.md) and contract in [api-contract.md](../05-architecture/api-contract.md).

## Steps

### 1. Reproduce

- [ ] Follow the steps on the current tree. Record exact inputs and observed output.
- [ ] Check [known-issues.md](../07-memory/known-issues.md) for an existing entry.
- [ ] Classify: functional defect, rule mismatch, security defect, flaky test, environment issue, or documentation error.
- [ ] If not reproducible, record the evidence gap and ask for missing details.

### 2. Isolate

- [ ] Find the smallest failing test or command. Prefer an existing test file related to the area.
- [ ] Identify the owning layer: frontend UI, API contract, service rule, data model, seed, or environment.
- [ ] Confirm whether the bug is introduced by a recent change or pre-existing. Do not fix unrelated issues here.

### 3. Write the failing check

- [ ] Add or adjust a focused test that fails for the reported cause.
- [ ] Run it and capture the failure output.
- [ ] If a test is not feasible, record the step-by-step manual reproduction with evidence.

### 4. Fix

- [ ] Change the smallest code path that corrects the cause. Stay inside write scope.
- [ ] Preserve existing behavior and contracts unless the bug is a contract violation.
- [ ] Do not weaken validation, authorization, or stock protection to make the test pass.

### 5. Verify

- [ ] Run the focused test, then the full check for the area.
- [ ] Backend: `pytest -q` in `backend/` with `TEST_DATABASE_URL` set.
- [ ] Frontend: `npm run build` in `frontend/`; walkthrough if UI behavior changed.
- [ ] For sensitive areas, complete [security-review.md](security-review.md).

### 6. Record and update ICM (Definition of Done)

- [ ] Remove or update the matching entry in [known-issues.md](../07-memory/known-issues.md).
- [ ] Update [current-state.md](../07-memory/current-state.md) and the task board.
- [ ] Update owning docs if the bug was a doc or rule mismatch.
- [ ] Add a lesson to [lessons-learned.md](../07-memory/lessons-learned.md) if the cause pattern will recur.
- [ ] Run [icm-maintenance.md](icm-maintenance.md) checks when docs changed.

### 7. Handoff

- [ ] Report root cause, fix, test evidence, and regression risk.

## Outputs

- Reproduction evidence, fix, and regression test.
- Updated state and known issues.
- Handoff with verification output.

## Done when

- The failing check passes and the full area check passes.
- Regression test would fail without the fix.
- No unrelated changes; docs and state updated.

## Links

- Gates: [quality-gates.md](../01-orchestration/quality-gates.md).
- Tester role: [tester.md](../02-agents/tester.md). Builder role: [builder.md](../02-agents/builder.md).
