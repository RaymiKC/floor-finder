# 06 Workflows (L3 context)

Executable checklists for common work. Each workflow lists inputs, steps, outputs, and completion criteria. ICM maintenance is part of the Definition of Done in every workflow.

## Files

- [feature-delivery.md](feature-delivery.md): take a feature from brief to integrated, documented change.
- [bug-fix.md](bug-fix.md): reproduce, fix, and cover a defect.
- [security-review.md](security-review.md): review auth, access control, secrets, and API hardening.
- [walkthrough-validation.md](walkthrough-validation.md): run the Playwright page and function walkthrough and file evidence.
- [icm-maintenance.md](icm-maintenance.md): keep the ICM tree consistent, linked, and within size limits.
- [documentation-update.md](documentation-update.md): update docs with evidence and correct ownership.

## Choosing a workflow

| Situation | Workflow |
| --- | --- |
| New behavior or enhancement | `feature-delivery.md` |
| Something is broken | `bug-fix.md` |
| Auth, roles, tokens, secrets, headers, MCP auth | `security-review.md` |
| Browser verification or walkthrough artifact | `walkthrough-validation.md` |
| Tree, links, routes, state sync | `icm-maintenance.md` |
| Docs-only correction | `documentation-update.md` |

## Rules

- Run one primary workflow per task. Add `security-review.md` for sensitive changes and `icm-maintenance.md` before completion.
- A workflow step is checked only with evidence: command output, file path, or review record.
- Gates referenced here are defined in [quality-gates.md](../01-orchestration/quality-gates.md).
- Handoffs between steps follow [handoff-protocol.md](../01-orchestration/handoff-protocol.md).

## Workflow shape

Every workflow has: Inputs, Steps as checkboxes, Outputs, Done when, and Links. New workflows follow the same shape and are registered here and in [INDEX.md](../INDEX.md).
