# Workflow: ICM maintenance

Run this workflow before finishing any task that changes behavior, architecture, state, process, or this tree. Skill detail: [icm-maintenance.md](../03-skills/icm-maintenance.md).

## Inputs

- Change summary and evidence: commands, test output, review verdict, artifact paths.
- Affected owners: fact files, task board, memory, ADRs, skills.
- Write scope for docs. Documentation specialist owns edits outside task state.

## Steps

### 1. Route the update

- [ ] List each changed fact and its owning file using [INDEX.md](../INDEX.md) and `migration-map.md`.
- [ ] Confirm the fact is edited once in the owner and linked elsewhere.
- [ ] Check whether a decision needs a new ADR or a status change on an existing one.
- [ ] Check whether an agent, skill, or workflow needs a new file or registration.

### 2. Update content

- [ ] Update the owning fact file with verified detail and labels: `verified`, `in progress`, `planned`, `proposed`.
- [ ] Update [current-state.md](../07-memory/current-state.md) with what changed and evidence.
- [ ] Update the active task board: status, dependencies, review log.
- [ ] Update [known-issues.md](../07-memory/known-issues.md) for new, fixed, or accepted limitations.
- [ ] Add a reusable lesson to [lessons-learned.md](../07-memory/lessons-learned.md) when relevant.
- [ ] Write a session handoff when work continues past the session.
- [ ] Archive superseded baseline or structure notes under `11-archive/` instead of deleting history.

### 3. Validate structure and links

- [ ] Every folder with content has a `CONTEXT.md` router.
- [ ] `CONTEXT.md` files are under 80 lines. Reference files are under 200 lines.
- [ ] All relative Markdown links resolve to existing files and anchors. No links to missing artifacts presented as real.
- [ ] Filenames are lowercase-hyphen. No em dashes.
- [ ] References flow one way. No duplicated canonical fact.
- [ ] No empty files or placeholder-only files.

Useful PowerShell checks from the `ai_support_docs` folder:

```powershell
# Files over the line limits
Get-ChildItem -Recurse -Filter *.md | ForEach-Object {
  $lines = (Get-Content $_.FullName).Count
  if (($_.Name -eq 'CONTEXT.md' -and $lines -ge 80) -or ($_.Name -ne 'CONTEXT.md' -and $lines -ge 200)) {
    "$($_.FullName): $lines"
  }
}

# Em dashes and Unicode dash check
Get-ChildItem -Recurse -Filter *.md | Select-String -Pattern ([char]0x2014)

# Secret pattern spot check (review any match, never paste values into docs)
Get-ChildItem -Recurse -Filter *.md | Select-String -Pattern 'postgresql\+psycopg://[^ ]+:[^ ]+@|Bearer [A-Za-z0-9._-]{20,}|password\s*[:=]'
```

If the last check matches a real credential or token, stop, redact it, rotate it, and report per [security-policy.md](../00-governance/security-policy.md).

### 4. Confirm Definition of Done

- [ ] Update the task board status and evidence links.
- [ ] Confirm the change obeys [documentation-standards.md](../00-governance/documentation-standards.md).
- [ ] Return a handoff listing changed files and validation output.

## Outputs

- Updated, consistent ICM files.
- Validation results.
- Task board and handoff updates.

## Done when

- Every changed fact is updated in its owner exactly once.
- Structural, link, size, naming, and secret checks pass.
- State, task board, known issues, and decisions match the evidence.

## Links

- Standards: [documentation-standards.md](../00-governance/documentation-standards.md).
- Skill: [icm-maintenance.md](../03-skills/icm-maintenance.md).
- Gate: G6 in [quality-gates.md](../01-orchestration/quality-gates.md).
