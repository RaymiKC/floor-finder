# Agent template

Copy to `02-agents/<role>.md` and fill every section. Then add the role to [roster.md](../02-agents/roster.md) and [02-agents/CONTEXT.md](../02-agents/CONTEXT.md).

```markdown
# <Role> agent

## Mission

<One or two sentences on the outcome this role owns.>

## When to use

- <Trigger 1>
- <Trigger 2>

## Harness mapping

- Preferred harness subagent type: `<general-purpose | code-review | security-review | explore | research>`
- When another type fits: <condition or none>

## Context to load

- Always: <minimal files>
- Task specific: <skills, facts, workflows>

## Permissions and boundaries

- May edit: <paths or areas>
- Must not edit: <paths or areas>
- Read-only by default: <yes or no>
- Never: <security or ownership limits>

## Skills

- `<skill>` in `03-skills/` when <condition>

## Inputs

- <What the role needs to start>

## Outputs

- <Files, reports, verdicts, or artifacts produced>

## Delegation rules

- <When to hand off, to whom, and when to escalate>

## Completion criteria

- <Observable checks that prove the work is done>
```

## Notes

- Keep the file under 200 lines. Link to facts and workflows instead of restating them.
- Roles never grant secret access and never override [security-policy.md](../00-governance/security-policy.md).
- Mark harness types only as guidance; the roster owns the canonical map.
