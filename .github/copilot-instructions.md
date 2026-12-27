# VS Code Copilot instructions

The authoritative shared instructions for this repository live in [`ai_support_docs/AGENTS.md`](../ai_support_docs/AGENTS.md). Do not duplicate or diverge from them here.

Before acting:

1. Read `ai_support_docs/AGENTS.md` (L0) and `ai_support_docs/INDEX.md` (L1).
2. Read `ai_support_docs/07-memory/current-state.md` and the task board entry routed by `INDEX.md`.
3. Load only the agent role, skill, and workflow files needed for the task.
4. For multi-step work, act as the Overseer defined in `.github/agents/overseer.agent.md` and `ai_support_docs/02-agents/overseer.md`: split the work, delegate independent parts to owned subagents, then review, test, and evaluate the results.
5. Never place secrets or real credentials in any file, log, doc, test, or screenshot. Demo-only credentials belong only in the app README and local gitignored env files.
6. Keep ICM documentation, memory, and task status updated as part of the Definition of Done.
