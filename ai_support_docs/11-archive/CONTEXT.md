# 11 Archive (L5 context)

Superseded plans, baseline records, and closed boards kept for history. Archive files are read-only context; link to them, do not edit them to reflect new state.

## Files

- [2026-12-26-icm-adoption-baseline.md](2026-12-26-icm-adoption-baseline.md): greenfield adoption record. No legacy `ai_support_docs` existed; summarizes preserved source documents and baseline project state.
- [2026-12-26-auth-mcp-icm-walkthrough.md](2026-12-26-auth-mcp-icm-walkthrough.md): closed phase board for auth and RBAC, dummy PostgreSQL on 5434, MCP server, Playwright walkthrough, Overseer process, and ICM adoption. All tasks accepted on 2026-12-26.

## Load when

- Tracing where knowledge came from before the ICM tree existed.
- Checking the pre-auth baseline that the auth phase started from.
- Reviewing a closed task board or superseded plan.

## Rules

- Move closed phase boards and retired structure here with a date-prefixed lowercase-hyphen name.
- Do not rewrite archived facts. Add a new dated record if context changes.
- Leave a pointer from [current-state.md](../07-memory/current-state.md) or the task board when an item moves here.
- Never store secrets, credentials, or token values in archived files.
- Common archive names: `YYYY-MM-DD-topic.md` for records, `YYYY-MM-DD-board-name.md` for closed boards.
