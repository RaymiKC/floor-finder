# Walkthrough artifacts (L4 context)

Browser walkthrough guide, Playwright evidence, and live MCP integration evidence.

## Files

- [walkthrough-guide.md](walkthrough-guide.md): setup, public pages, auth, account, reservation (production flows).
- [walkthrough-guide-admin-and-api.md](walkthrough-guide-admin-and-api.md): retailer, admin, platform settings, guards, API checklist, mobile behavior.
- [e2e-report.md](e2e-report.md) and `e2e-report.json`: Playwright 290/290 checks on production flows including platform settings (0 unexpected console errors, 45 screenshots, 390 and 360 mobile).
- [mcp-integration-report.md](mcp-integration-report.md) and `mcp-integration-report.json`: production-flow MCP live smoke evidence (PASSED 19/19, refreshed 2026-12-27T01:33:55Z).
- `screenshots/`: 45 PNG files (`desktop-*`, `desktop-demo-*`, `mobile-390-*`, `mobile-360-*`, including `desktop-27-platform-settings.png` and `mobile-390-12-platform-settings.png`); refreshed at the start of each walkthrough run.

## Load when

- Presenting or repeating the page-by-page walkthrough against the production app.
- Checking what was verified in the browser or through MCP.
- Updating Tester evidence for W-05 or later production work.

## Rules

- Never screenshot Swagger Curl blocks with live bearer tokens.
- Reports contain URLs, outcomes and counts only, never passwords, tokens, cookies or connection strings.
- The walkthrough starts fresh API and Vite servers and stops every process it spawns, including on failure.

## Links

- Script and instructions: `e2e/walkthrough.mjs`, `e2e/README.md`.
- Skill: [playwright-walkthrough.md](../../03-skills/playwright-walkthrough.md).
- Workflow: [walkthrough-validation.md](../../06-workflows/walkthrough-validation.md).
