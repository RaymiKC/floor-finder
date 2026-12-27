# Workflow: feature delivery

Use for new behavior or enhancements, including auth slices, MCP tools, UI screens, and data changes.

## Inputs

- Task brief from the Overseer: goal, write scope, acceptance check, gate level.
- Relevant facts from `04-project-context`, `05-architecture`, and the role's skills.
- Current state: [current-state.md](../07-memory/current-state.md) and the active board.

## Steps

### 1. Load minimal context

- [ ] Read [AGENTS.md](../AGENTS.md), [INDEX.md](../INDEX.md), and the assigned task entry.
- [ ] Open the role file and the skills the task touches.
- [ ] Read only the owning fact files: business rules, API contract, data model, design skill, security policy as relevant.
- [ ] Record assumptions for any ambiguity in the task entry.

### 2. Agree the contract

- [ ] If the task changes an endpoint, table, or business rule, confirm the contract is documented or create an Architect task for an ADR or contract update.
- [ ] Identify the exact tests or commands that will prove completion.
- [ ] Confirm no two active tasks write the same files.

### 3. Implement

- [ ] Make the smallest complete change inside the write scope.
- [ ] Backend: keep routers thin, put rules in `services.py`, validate with Pydantic schemas, preserve row locks and error codes.
- [ ] Frontend: keep API calls in `lib/api.ts`, reuse components and tokens, cover loading, empty, error, unauthorized, and success states.
- [ ] Auth-sensitive: follow [auth-and-security.md](../03-skills/auth-and-security.md). Enforce roles, store scope, and ownership on the server.
- [ ] Write focused tests that fail without the change.

### 4. Verify

- [ ] Run the smallest covering check, then the gate-level check.
- [ ] Backend tests: `pytest -q` in `backend/` with `TEST_DATABASE_URL` set. Do not print credentials.
- [ ] Frontend: `npm run build` in `frontend/`.
- [ ] UI flows: run or schedule the walkthrough under [walkthrough-validation.md](walkthrough-validation.md).
- [ ] Record commands and actual output in the handoff.

### 5. Review

- [ ] Request review from Reviewer or `code-review` when the gate requires it.
- [ ] Fix blockers, rerun the check, and attach the new output.
- [ ] Security-sensitive changes: complete [security-review.md](security-review.md) with the security specialist.

### 6. Update ICM (Definition of Done)

- [ ] Update the owning fact file if behavior, contract, data, or rules changed.
- [ ] Update [current-state.md](../07-memory/current-state.md), the task board status, and [known-issues.md](../07-memory/known-issues.md) if new limits appear.
- [ ] Add an ADR for a durable decision; add a lesson if future work should change.
- [ ] Run the checklist in [icm-maintenance.md](icm-maintenance.md).

### 7. Hand off or integrate

- [ ] Return a handoff with changes, evidence, gaps, and next step.
- [ ] Overseer reviews against the rubric and accepts or returns the task.

## Outputs

- Code and tests inside write scope.
- Verification evidence.
- Updated owner docs and task board.
- Handoff record.

## Done when

- Acceptance check passes with recorded output.
- Required gates pass: G1 scope, G2 implementation, G3 tests, G4 security, G5 review, G6 docs, plus G7 when sensitive.
- No unrelated edits, no secrets, no unlabeled claims.
- Task is marked ready for review or done by the Overseer.

## Links

- Agent role: [builder.md](../02-agents/builder.md), [reviewer.md](../02-agents/reviewer.md).
- Gates: [quality-gates.md](../01-orchestration/quality-gates.md).
- Handoff: [handoff-protocol.md](../01-orchestration/handoff-protocol.md).
