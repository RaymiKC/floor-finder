# Workflow: security review

Use for explicit security reviews and for any `Sensitive` gate task: auth, RBAC, tokens, passwords, secrets, database credentials, rate limits, security headers, admin-only actions, MCP bearer auth, or destructive operations.

## Inputs

- Scope: changed files, diff, endpoints, or system description.
- Environment variable inventory by name only. Never request real secret values.
- Canonical rules: [security-policy.md](../00-governance/security-policy.md), [authentication-authorization.md](../05-architecture/authentication-authorization.md), [api-contract.md](../05-architecture/api-contract.md).

## Steps

### 1. Start the right reviewer

- [ ] For any security review or vulnerability request, invoke the `security-review` subagent or the Security specialist role first, regardless of diff size.
- [ ] Provide scope, relevant paths, and the rule files. Do not provide secrets.
- [ ] Confirm the reviewer will run under [security-specialist.md](../02-agents/security-specialist.md) and produce [review-template.md](../10-templates/review-template.md) output.

### 2. Check the review coverage

The reviewer covers each applicable area:

- [ ] Secrets: no passwords, DB credentials, JWT keys, or tokens in code, tests, fixtures, logs, docs, screenshots, or config examples. Env names only.
- [ ] Authentication: Argon2 hashes, OAuth2 password flow, token signature and claims validation, expiry, issuer, generic login errors, inactive users blocked, timing equalization on missing accounts.
- [ ] Registration: input validation, password policy, duplicate email handling, default role customer, rate limit.
- [ ] Authorization: server-side role checks on every protected route; deny by default; admin-only overview and demo reset.
- [ ] Ownership: customers read and cancel only their own reservations; hidden references return 404.
- [ ] Store scoping: retailer location comes from identity; cross-store inventory, stock edits, sold-out, and confirmation are rejected.
- [ ] Rate limiting: login per IP and account, register per IP, 429 with Retry-After, documented limits.
- [ ] Headers and CORS: security headers present, HSTS on HTTPS only, explicit origin list, restricted methods and headers.
- [ ] Error handling: no stack traces, database errors, or existence leaks.
- [ ] OpenAPI: auth scheme and roles accurate; Swagger usable with token.
- [ ] MCP (when in scope): bearer token only, no DB bypass, no token logging, privileged tools restricted.
- [ ] Dependencies: new packages are justified and current.

### 3. Rate findings

- [ ] Use severity: critical, high, medium, low, info.
- [ ] Each finding has location, impact, evidence, and remediation.
- [ ] List verified controls separately from findings.
- [ ] Never include secret values in the report.

### 4. Remediate and recheck

- [ ] Critical or high findings block integration and escalation. Stop affected work.
- [ ] Hand remediation to Builder with exact acceptance criteria.
- [ ] Reviewer rechecks each fixed finding and records what was retested.
- [ ] Add regression coverage for each fixed access-control gap.

### 5. File and update ICM (Definition of Done)

- [ ] Store the report at `09-artifacts/` using a lowercase-hyphen name, for example `security-review.md`, unless a specific task path is given.
- [ ] Link the report from the task board review log and [09-artifacts/README.md](../09-artifacts/README.md).
- [ ] Update [known-issues.md](../07-memory/known-issues.md) for accepted residual risks.
- [ ] Update [security-policy.md](../00-governance/security-policy.md) or auth architecture if a rule changed, through the owning role.
- [ ] Run [icm-maintenance.md](icm-maintenance.md) if docs changed.

## Outputs

- Security report with scope, method, verified controls, findings, ratings, and recheck.
- Remediation tasks and regression tests.
- Updated risk and state records.

## Done when

- All in-scope surfaces were reviewed.
- No open critical or high findings.
- Fixes rechecked; residual risks tracked with owners.
- Report contains no secret values and is linked in the task board.

## Links

- Security role: [security-specialist.md](../02-agents/security-specialist.md).
- Skill: [auth-and-security.md](../03-skills/auth-and-security.md).
- Gates: [quality-gates.md](../01-orchestration/quality-gates.md) G4 and G7.
