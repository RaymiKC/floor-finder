# 01 Orchestration (L2 context)

How the overseer turns a request into delegated work, reviews it, and integrates it.

## Files

- [overseer-playbook.md](overseer-playbook.md): the operating loop decompose -> assign -> delegate -> review -> evaluate -> integrate.
- [handoff-protocol.md](handoff-protocol.md): required fields and rules for passing work between agents.
- [quality-gates.md](quality-gates.md): exit criteria at each stage and the evidence each gate needs.

## Load when

- Planning or splitting any multi-step task.
- Delegating to subagents or receiving delegated work.
- Accepting, rejecting, or integrating a result.
- Writing an evaluation record for an agent.

## Ownership

| Topic | Owner file |
| --- | --- |
| Orchestration loop and rubrics | `overseer-playbook.md` |
| Handoff contract | `handoff-protocol.md` |
| Gate criteria and evidence | `quality-gates.md` |

## Roles and task state

- Overseer role definition: [02-agents/overseer.md](../02-agents/overseer.md).
- Active board and review log: [08-tasks/CONTEXT.md](../08-tasks/CONTEXT.md).
- Handoff template: [10-templates/handoff-template.md](../10-templates/handoff-template.md).
- Evaluation template: [10-templates/review-template.md](../10-templates/review-template.md).
- Harness agent mapping: [02-agents/roster.md](../02-agents/roster.md).

## Boundaries

- This folder defines process only. Business facts live in `04-project-context`, contracts in `05-architecture`, step-by-step procedures in `06-workflows`.
- Delegation never relaxes [00-governance/security-policy.md](../00-governance/security-policy.md).
