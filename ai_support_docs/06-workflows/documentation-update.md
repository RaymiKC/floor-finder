# Workflow: documentation update

Use for docs-only corrections, status updates backed by evidence, and filing reports. For structural or multi-file ICM changes, also run [icm-maintenance.md](icm-maintenance.md).

## Inputs

- Change or report to document, with evidence: code paths, test output, artifact, accepted review.
- Owning file determined through [INDEX.md](../INDEX.md).
- Confirmed write scope. Documentation specialist or the owning role edits; others hand off.

## Steps

### 1. Locate the owner

- [ ] Identify the one canonical file that owns the fact. Common owners: business rules, API contract, data model, security policy, current state, task board, ADR.
- [ ] Check whether the fact already exists elsewhere. If yes, edit the owner and replace copies with links.
- [ ] Check dates and status labels. Planned work must not be written as done.

### 2. Update

- [ ] Edit the owner with plain English, present tense, and ASCII punctuation. No em dashes.
- [ ] Add or update evidence labels. Cite the command, test, path, or artifact.
- [ ] Update cross-links that point to moved content or renamed headings.
- [ ] Keep `CONTEXT.md` under 80 lines and references under 200 lines. Split detail into a linked file when growing.
- [ ] Never add passwords, tokens, connection strings, or credential values. Name environment variables only.
- [ ] Do not create empty files for future artifacts. Route the planned artifact in [09-artifacts/README.md](../09-artifacts/README.md).

### 3. Sync state

- [ ] Update [current-state.md](../07-memory/current-state.md) if verified state changed.
- [ ] Update the task board or review log if a task status changed.
- [ ] Add an ADR for a new durable decision. Update ADR status when one is superseded.
- [ ] Record new limitations in [known-issues.md](../07-memory/known-issues.md).

### 4. Validate

- [ ] Run the link, line count, em dash, and secret checks from [icm-maintenance.md](icm-maintenance.md).
- [ ] Confirm no file outside the write scope changed.
- [ ] Return a handoff listing changed files, why each owner changed, and validation output.

## Outputs

- Updated docs with owner accuracy.
- Validation output.
- Handoff record.

## Done when

- The fact is correct, labeled, and lives once in its owner.
- Links resolve and size limits hold.
- No secrets or fabricated results were introduced.
- State and task board match the evidence.

## Links

- Standards: [documentation-standards.md](../00-governance/documentation-standards.md).
- Role: [documentation-specialist.md](../02-agents/documentation-specialist.md).
- Template for reports: [review-template.md](../10-templates/review-template.md).
