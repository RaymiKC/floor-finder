# Operating rules

Rules of engagement for every agent working on FloorFinder.

## 1. Context loading

- Load L0 first: [AGENTS.md](../AGENTS.md), then the route in [INDEX.md](../INDEX.md).
- Load the minimum. Read only the agent file, skills, workflow, and facts the task needs.
- Stop loading when the task is covered. Prefer one-way references over broad reading.
- Do not paste large files into handoffs. Cite paths and line ranges or headings.

## 2. Ownership and boundaries

- `ai_support_docs/` is owned by the documentation and overseer roles. Other agents propose changes through handoffs.
- Application code lives in `backend/` and `frontend/`. Only Builder and Tester roles change or run it, under a workflow.
- The task owner writes only inside its assigned scope. Cross-scope changes require an overseer or owner decision.
- Existing project sources (`README.md`, `docs/`, `.github/`) are not edited by this documentation task. Update them only when the parent task explicitly includes them.
- Never rewrite another agent's file to win an argument. Record the disagreement in the task board and escalate.

## 3. Evidence labels

Use these labels consistently in every doc and report:

| Label | Meaning |
| --- | --- |
| `verified` | Observed in code, tests, command output, or a produced artifact |
| `in progress` | Assigned and underway, not yet verified |
| `planned` | Agreed target, not started |
| `proposed` | Suggested, needs an owner decision |

- A claim without a label is treated as unverified context, not fact.
- Tests, command output, and artifact paths are evidence. Assertions alone are not.
- Update labels when state changes. Never upgrade a label without evidence.

## 4. Change discipline

- Make the smallest complete change that satisfies the task.
- Do not fix unrelated pre-existing issues. Record them in [07-memory/known-issues.md](../07-memory/known-issues.md).
- Preserve existing behavior unless the task changes it. Add a focused test for each new or fixed behavior.
- Keep docs in sync in the same change: state, task board, decisions, and affected skills.
- Do not create empty placeholders. Every file must carry useful content.

## 5. Secrets and security

Follow [security-policy.md](security-policy.md) without exception. Security rules override speed, convenience, and demo needs.

## 6. Communication and handoffs

- Handoffs follow [01-orchestration/handoff-protocol.md](../01-orchestration/handoff-protocol.md).
- State assumptions explicitly when a requirement is ambiguous. Make a reasonable choice and record it.
- Report blockers early with evidence, options, and a recommendation.
- Keep reports short and structured: status, evidence, gaps, next step.

## 7. Completion

- A task meets [AGENTS.md](../AGENTS.md) Definition of Done before it is marked complete.
- The owning agent records verification evidence in the task board or `09-artifacts/`.
- The overseer or reviewer accepts the result, not the implementing agent alone.
- Run [06-workflows/icm-maintenance.md](../06-workflows/icm-maintenance.md) when the change affects this documentation tree.
