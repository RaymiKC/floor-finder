# 03 Skills (L2 context)

Reusable how-to checklists. Load a skill when a task touches its domain. Skills summarize rules and point to canonical fact files; they do not own business rules or contracts.

## Files

- [auth-and-security.md](auth-and-security.md): JWT auth, Argon2, RBAC, store scoping, ownership, rate limits, headers, OpenAPI.
- [frontend-design.md](frontend-design.md): design system, pages, states, responsive and accessibility checks.
- [database-and-dummy-data.md](database-and-dummy-data.md): PostgreSQL, SQLAlchemy, seed, dummy database on port 5434, env handling.
- [mcp-integration.md](mcp-integration.md): MCP server over the authenticated REST API with bearer tokens.
- [playwright-walkthrough.md](playwright-walkthrough.md): page-by-page and function-by-function walkthrough standard.
- [icm-maintenance.md](icm-maintenance.md): structure, links, line limits, and state sync checks.

## Selection guide

| Task touches | Load |
| --- | --- |
| Login, roles, tokens, ownership, secrets, headers | `auth-and-security.md` |
| React pages, components, styles, responsive, copy | `frontend-design.md` |
| Schema, seed, SQLAlchemy, dummy DB, pytest DB | `database-and-dummy-data.md` |
| MCP tools, bearer token, REST proxy | `mcp-integration.md` |
| Browser verification, screenshots, e2e runs | `playwright-walkthrough.md` |
| ICM structure, links, status, archives | `icm-maintenance.md` |

## Rules

- Load at most two skills per task unless the task genuinely spans domains.
- Each skill lists key files. Read only the files relevant to the change.
- If a skill conflicts with `00-governance/security-policy.md`, security wins. Report the conflict.
- Skills are maintained by the owning role with Documentation specialist review. Add a new skill using the same three-part shape: when to load, rules and checklist, key files.
