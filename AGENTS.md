# FloorFinder agent entry point

This repository uses the **Interpretable Context Methodology (ICM)**.

**Authoritative entry point:** [`ai_support_docs/AGENTS.md`](ai_support_docs/AGENTS.md)

Start every session by reading:

1. [`ai_support_docs/AGENTS.md`](ai_support_docs/AGENTS.md) (L0 rules and protocol)
2. [`ai_support_docs/INDEX.md`](ai_support_docs/INDEX.md) (L1 task routing)
3. [`ai_support_docs/07-memory/current-state.md`](ai_support_docs/07-memory/current-state.md) (current verified state)
4. The minimal agent, workflow, and task files routed from `INDEX.md`

Do not duplicate rules here. `ai_support_docs/` is the single source of truth for agent instructions, security policy, workflows, decisions, memory, and tasks.

Non-negotiables:

- Never store passwords, database credentials, API tokens, or other secrets in files, docs, memory, tests, logs, or screenshots.
- Enforce authorization on the server; UI hiding is not security.
- Update affected ICM docs, memory, and task status as part of the Definition of Done.
- Use [`ai_support_docs/01-orchestration/overseer-playbook.md`](ai_support_docs/01-orchestration/overseer-playbook.md) for multi-step work and subagent delegation.

Harness-specific custom agents live in `.github/agents/` and point back to this methodology.
