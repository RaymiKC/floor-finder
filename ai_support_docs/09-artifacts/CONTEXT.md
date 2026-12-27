# 09 Artifacts (L4 context)

Evidence produced by agent work: walkthrough reports, e2e results, dummy database reports, security reviews, code reviews, and overseer evaluations.

## Files

- [README.md](README.md): artifact routing table, produced paths, planned items, required content, and redaction rules.
- [walkthrough/](walkthrough/): walkthrough guide (two parts, updated for platform settings), final production-flow E2E report (PASSED 290/290 checks, 45 screenshots), refreshed MCP live report (PASSED 19/19), production screenshots.
- [database/](database/): final dummy database verification report (migration `0002_platform_settings`, clean reset).
- [reviews/](reviews/): production readiness review, UX/mobile review, platform settings security/code review v3 and remediation record, security and code review v2, prior security/code reviews, Overseer evaluation.

## Load when

- Filing a review, test report, walkthrough, or evaluation.
- Checking whether evidence exists for a task.
- Linking evidence in the task board, current state, or handoffs.

## Rules

- No fabricated results. If an artifact has not been produced, it is `planned` in `README.md`; do not create an empty file or a stub report.
- Every produced artifact has a real link, a date, an author role, and the task id it supports.
- Artifacts never contain passwords, tokens, cookies, authorization headers, database URLs, connection strings, or other secrets. Redact before saving screenshots, traces, logs, and HTML dumps.
- Large binary evidence goes in a lowercase-hyphen subfolder next to its report, for example `09-artifacts/walkthrough/screenshots/`. Only create folders that hold real files.
- Reports follow [review-template.md](../10-templates/review-template.md) or the workflow shape that produced them.
