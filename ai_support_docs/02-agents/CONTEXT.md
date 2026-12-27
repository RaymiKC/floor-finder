# 02 Agents (L2 context)

Role definitions for FloorFinder agents. A role describes what an agent is for, what it may touch, and when its work is done. Process lives in `01-orchestration`; procedures live in `06-workflows`.

## Files

- [roster.md](roster.md): roles, harness subagent mapping, and selection guide.
- [overseer.md](overseer.md): decomposition, delegation, review, evaluation, integration.
- [architect.md](architect.md): system design, contracts, data model, ADRs.
- [builder.md](builder.md): backend, frontend, and database implementation.
- [reviewer.md](reviewer.md): independent code review and verdict.
- [tester.md](tester.md): automated tests, Playwright walkthroughs, evidence.
- [security-specialist.md](security-specialist.md): auth, RBAC, secrets, threat review.
- [ui-ux-designer.md](ui-ux-designer.md): flows, screens, design system, accessibility.
- [documentation-specialist.md](documentation-specialist.md): ICM tree, docs, link and standards checks.

## Load order

1. This router and [roster.md](roster.md).
2. The one role file for the task.
3. The skills listed in that role file under `03-skills/`.
4. The workflow under `06-workflows/`.

## Boundaries

- Role files grant no secret access and cannot override [00-governance/security-policy.md](../00-governance/security-policy.md).
- Harness subagent types (`general-purpose`, `code-review`, `security-review`, `explore`, `research`) are tools, not roles. The roster maps them.
- New roles use [10-templates/agent-template.md](../10-templates/agent-template.md) and must be registered in `roster.md`.
