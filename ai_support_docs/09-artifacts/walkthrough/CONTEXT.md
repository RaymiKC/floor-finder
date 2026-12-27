# Walkthrough artifacts (L4 context)

Browser walkthrough guide, Playwright evidence, and live MCP integration evidence.

## Files

- [walkthrough-guide.md](walkthrough-guide.md): Pages 1 to 6, setup, and evidence overview.
- [walkthrough-guide-admin-and-api.md](walkthrough-guide-admin-and-api.md): Pages 7 to 9, API function checklist, MCP checklist, mobile behavior.
- [e2e-report.md](e2e-report.md) and `e2e-report.json`: Playwright 64/64 checks.
- [mcp-integration-report.md](mcp-integration-report.md) and `mcp-integration-report.json`: MCP live 19/19 checks.
- `screenshots/`: 26 captured PNG files; no tokens exposed.

## Load when

- Presenting or repeating the page-by-page walkthrough.
- Checking what was verified in the browser or through MCP.

## Rules

- Never screenshot Swagger Curl blocks with live bearer tokens.
- Reports contain URLs and counts only, never credentials or tokens.

## Links

- Skill: [playwright-walkthrough.md](../../03-skills/playwright-walkthrough.md).
- Workflow: [walkthrough-validation.md](../../06-workflows/walkthrough-validation.md).
