# Agent roster

Single source of truth for roles and how they map to harness subagent types.

## Role summary

| Role | Purpose | Primary output | Default write scope |
| --- | --- | --- | --- |
| [Overseer](overseer.md) | Plan, split, delegate, review, evaluate, integrate | Task board, assignments, review log, evaluation | `ai_support_docs/08-tasks/`, `09-artifacts/` |
| [Architect](architect.md) | Shape system, contracts, decisions | ADRs, contract and model updates | `05-architecture/`, ADR files |
| [Builder](builder.md) | Implement features and fixes | Working code and tests | `backend/`, `frontend/`, related code tests |
| [Reviewer](reviewer.md) | Independent defect and risk review | Review report with verdict | None (read-only); report under `09-artifacts/` if asked |
| [Tester](tester.md) | Verify behavior and produce evidence | Test results, Playwright artifacts | Test files, `09-artifacts/` |
| [Security specialist](security-specialist.md) | Protect secrets, auth, and access control | Security review report | `00-governance/security-policy.md` by agreement, `09-artifacts/` |
| [UI/UX designer](ui-ux-designer.md) | Keep flows usable, accessible, consistent | Screen specs, UI refinements | `frontend/src/` UI files by task scope |
| [Documentation specialist](documentation-specialist.md) | Keep ICM accurate and maintainable | Updated docs and link checks | `ai_support_docs/` |

## Harness subagent mapping

| Role | Preferred harness type | When another type fits |
| --- | --- | --- |
| Overseer | `general-purpose` when acting as coordinator subagent | Main agent session for top-level oversight |
| Architect | `general-purpose` for writing ADRs, `explore` for code discovery, `research` for external references | Read-only `general-purpose` when no edits are needed |
| Builder | `general-purpose` | `explore` only for read-only reconnaissance before building |
| Reviewer | `code-review` | `general-purpose` with review template for doc-only reviews |
| Tester | `general-purpose` | `explore` for reading test landscape only |
| Security specialist | `security-review` first for any security review request | `general-purpose` for recheck or report writing after review |
| UI/UX designer | `general-purpose` | `explore` for reading existing styles and components |
| Documentation specialist | `general-purpose` | `explore` for read-only documentation audits |

Rules for mapping:

- Explicit security review requests always start with the `security-review` subagent type, regardless of diff size.
- Use `explore` or `research` only for bounded read-only questions and reports.
- Do not nest agents unless the parent explicitly requests it. A subagent completes its own assigned work.

## Selection guide

| If you need to... | Use |
| --- | --- |
| Break down a large request and track it | Overseer |
| Decide an interface, schema, or approach | Architect |
| Write or change code | Builder |
| Check code quality or regressions | Reviewer |
| Prove a flow works end to end | Tester |
| Check auth, roles, secrets, attack surface | Security specialist |
| Improve a flow, screen, or design system | UI/UX designer |
| Update ICM docs, links, and status | Documentation specialist |

## Working agreements

- Load the role file and its listed skills before acting.
- Stay inside the assigned write scope. Propose out-of-scope edits through a handoff.
- Attach evidence for every status change.
- Report blockers with options and a recommendation.
- Follow [01-orchestration/handoff-protocol.md](../01-orchestration/handoff-protocol.md) for all transitions.
- Add a new role by copying [10-templates/agent-template.md](../10-templates/agent-template.md), filling every section, and adding a row here and in `CONTEXT.md`.
