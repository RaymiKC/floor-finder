# Documentation standards

How to write and organize files in `ai_support_docs/`.

## File and folder rules

- Use lowercase-hyphen filenames, for example `feature-delivery.md` or `ADR-0002-jwt-rbac-security.md`.
- Every numbered folder contains a `CONTEXT.md` router. Subfolders with their own files also carry a `CONTEXT.md`.
- `CONTEXT.md` files stay under 80 lines. Reference files stay under 200 lines. Split or link out when longer.
- No empty files and no placeholder-only files. A routing entry may point to a file that a future task will create, but mark it `planned` and do not create an empty stub.
- Write plain ASCII where practical. Do not use em dashes. Use hyphens, commas, or short clauses.
- One sentence per idea. Short paragraphs. Tables for routes, status, and comparisons.

## One source of truth

- Every fact has one owning file. Other files link to it.
- Canonical owners: security rules `00-governance/security-policy.md`; business math `04-project-context/business-rules.md`; endpoints `05-architecture/api-contract.md`; current state `07-memory/current-state.md`; active work `08-tasks/active/`; templates `10-templates/`.
- Do not duplicate a table or rule in two files. If a summary is needed, summarize in one line and link.
- One-way references: parent routers point to children; reference files point deeper or sideways to facts. Children do not point back into router tables.
- Use relative Markdown links so files work in any editor and offline.

## Evidence and status

- Mark each factual statement or section as `verified`, `in progress`, `planned`, or `proposed` when the distinction matters.
- Cite the evidence source: test name, file path, command, or artifact path.
- Never fabricate test output, screenshots, reviews, or dates. If work has not happened, say so.
- Dates use ISO format `YYYY-MM-DD`. Times use UTC when relevant.

## Writing style

- Use active voice and present tense: "The API returns...", "The retailer confirms...".
- Prefer concrete nouns and numbers over adjectives.
- Define project terms in [04-project-context/glossary.md](../04-project-context/glossary.md) and use them consistently.
- Avoid marketing language in technical docs. Business-facing summaries may stay brief and factual.
- Keep `AGENTS.md` short; it is the L0 entry, not a manual.

## Required shapes

- Agent files follow [10-templates/agent-template.md](../10-templates/agent-template.md).
- ADRs follow [10-templates/adr-template.md](../10-templates/adr-template.md).
- Tasks follow [10-templates/task-template.md](../10-templates/task-template.md).
- Handoffs follow [10-templates/handoff-template.md](../10-templates/handoff-template.md).
- Reviews follow [10-templates/review-template.md](../10-templates/review-template.md).

## Linking and maintenance

- Before finishing, run the link and line-count check in [06-workflows/icm-maintenance.md](../06-workflows/icm-maintenance.md).
- Update [07-memory/current-state.md](../07-memory/current-state.md) when verified state changes.
- Add lessons that would change future behavior to [07-memory/lessons-learned.md](../07-memory/lessons-learned.md).
- The initial adoption record is [11-archive/2026-12-26-icm-adoption-baseline.md](../11-archive/2026-12-26-icm-adoption-baseline.md).
