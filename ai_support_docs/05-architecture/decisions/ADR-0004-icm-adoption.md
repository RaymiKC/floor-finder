# ADR-0004: Adopt ICM folder and progressive context architecture

- Status: accepted
- Date: 2026-12-26
- Owners: Documentation specialist, Overseer
- Related: [AGENTS.md](../../AGENTS.md), [INDEX.md](../../INDEX.md), [documentation-standards.md](../../00-governance/documentation-standards.md), [icm-maintenance.md](../../03-skills/icm-maintenance.md)

## Context

FloorFinder work is shifting from one prototype build to parallel agents: auth, dummy database, MCP, Playwright walkthrough, and an Overseer that delegates and reviews. Without a shared context structure, agents reload too much material, duplicate rules, diverge on facts, and lose state between sessions.

The ICM reference model uses folder structure as agent architecture, progressive context loading, short routing files, one-way references, single sources of truth, plain-text artifacts, `CONTEXT.md` routers under 80 lines, reference files under 200 lines, lowercase-hyphen names, and no em dashes. The project directive defines L0 through L5 loading layers.

## Decision

Adopt an `ai_support_docs/` tree as the ICM layer:

- `AGENTS.md` is the L0 entry with mandatory rules, protocol, security non-negotiables, definition of done, and maintenance requirement.
- `INDEX.md` is the L1 routing table mapping task types to minimal files, agent, and expected output, plus the L0 to L5 map.
- Numbered folders `00-governance` through `11-archive` each own one concern and carry a `CONTEXT.md` router.
- Canonical facts have single owning files: business rules, security policy, API contract, current state, active tasks. Other files link instead of copying.
- References flow one way, broad to specific. State, decisions, and artifacts are separated into memory, tasks, ADRs, and artifacts.
- Keep plain-text Markdown with stable relative paths. Keep routers under 80 lines and reference files under 200 lines. No em dashes, lowercase-hyphen filenames.
- Use evidence labels: verified, in progress, planned, proposed.

## Consequences

- Positive: agents load less, decisions and state are traceable, parallel work has clear ownership and handoff formats, and new sessions can resume from `current-state.md` and the task board.
- Tradeoffs: maintaining docs is part of every change. Duplicate facts must be removed, not tolerated. The tree adds files that need link and size checks.
- Guardrails: the maintenance workflow and skill run before a task is done. Missing artifacts are routed as planned, never faked. The archive records the greenfield baseline.
- Follow-ups: keep the tree current as auth, MCP, and walkthrough land. Archive superseded structure rather than deleting history.

## Alternatives considered

- Single large context file: grows past usable size and causes conflicting facts.
- No agent docs, rely on code and chat history: loses decisions, ownership, and state across sessions and agents.
- Free-form docs folder without routing: agents cannot tell what to load and duplication returns.

## Links

- Standards: [documentation-standards.md](../../00-governance/documentation-standards.md).
- Baseline record: [2026-12-26-icm-adoption-baseline.md](../../11-archive/2026-12-26-icm-adoption-baseline.md).
