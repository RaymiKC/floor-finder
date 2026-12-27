# Review artifacts (L4 context)

Independent review records for this phase.

## Files

- [production-readiness-review.md](production-readiness-review.md): Overseer review that drives the production-ready phase (P-01 to P-12).
- [ux-mobile-review.md](ux-mobile-review.md): UI/UX designer review of mobile, accessibility, and new page guidance (W-01).
- [security-review-v2.md](security-review-v2.md): production security review, verdict PASS WITH MUST-FIX ITEMS (W-06).
- [code-review-v2.md](code-review-v2.md): production code review, verdict revise with 2 blockers and 12 should-fix (W-07).
- [security-review.md](security-review.md): security specialist findings, remediation, verified controls, accepted risks (prior phase).
- [code-review.md](code-review.md): reviewer findings and resolutions (prior phase).
- [overseer-evaluation.md](overseer-evaluation.md): per-task verdicts, gate results, and next actions (prior phase; records the prior 64/64 Playwright run).

## Load when

- Checking whether a phase item passed its review gate.
- Planning production follow-ups or tracing an accepted risk.

## Rules

- Reports record evidence and outcomes, not secrets.
- New reviews get dated sections or new files; do not rewrite accepted findings.

## Links

- Quality gates: [quality-gates.md](../../01-orchestration/quality-gates.md).
- Known issues: [known-issues.md](../../07-memory/known-issues.md).
