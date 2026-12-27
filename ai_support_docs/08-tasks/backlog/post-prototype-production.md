# Backlog: post-prototype production

Items beyond the current local demo phase, derived from `docs/PROPOSAL.md` and the engineering limits recorded in [known-issues.md](../../07-memory/known-issues.md). Commercial estimates, timelines, and pricing stay in the proposal; do not copy them into task briefs unless a statement of work is approved.

## Pilot MVP candidates (Phase 1 direction)

| Item | Why it matters | Done looks like | Notes |
| --- | --- | --- | --- |
| Real payments with Stripe Connect | Online 5 percent deposit and in-store balance are simulated | Deposit captured online, commission ledger reconciles, payout flow defined | Requires payment, refund, and webhook security review |
| Real QR pickup validation | Current scan is simulated and QR encodes a URL | Unique single-use codes, phone scan and redeem, replay rejected | Ties to reservation state machine |
| Retailer inventory management | Retailers need to add and edit lots, not only stock counts | Create and edit lot, CSV import, hold protection, sold-out, lookup | Keep server-side stock rules |
| Notifications | Customers and stores need confirmations and reminders | Email confirmation, reminder, cancellation notice | Consent and unsubscribe handling |
| Store and lot public pages with basic SEO | Shoppers need landing pages for launch cities | Indexable store and lot pages for Mississauga and Brampton | Content and photo licensing first |
| Privacy policy and terms support | Pilot stores and shoppers need terms | Published policies linked from app | Legal review |
| Cloud deployment, backups, monitoring | Local Compose is not production hosting | Hosted environments, backups, error tracking, health alerts | Includes secret management and HTTPS |
| Beta test with 2 to 5 stores | Validate holds and pickup with real stores | Feedback log and prioritized fixes | One city, one or two categories |

## Scale candidates (Phase 2 direction)

| Item | Why it matters | Done looks like |
| --- | --- | --- |
| POS or ERP inventory integrations | Manual stock updates do not scale | Scheduled feed sync or connector for at least one system |
| Self-serve store onboarding | Manual onboarding limits store count | Store signup, verification, inventory setup |
| Automated payouts and reconciliation | Manual payout export is operationally heavy | Scheduled payouts with reconciliation reports |
| SMS and push notifications, saved searches | Engagement and repeat use | Opt-in notifications and saved search alerts |
| Analytics and store performance reports | Stores need proof of value | Conversion and referral reporting |
| Bilingual English and French, accessibility review | Market and compliance needs | EN and FR copy, WCAG 2.1 AA audit and fixes |
| PWA or mobile polish | Mobile store staff and shoppers | Installable web app with offline-safe pickup view |
| Audit logging and stronger admin controls | Accountability and support | Admin action audit trail and role review |

## Engineering hardening (cross-cutting)

| Item | Why it matters | Done looks like |
| --- | --- | --- |
| Database migrations | Prototype creates schema on startup | Versioned migrations with upgrade and rollback path |
| Persistent rate limiting | In-memory limiter resets per process | Shared limiter store, limits covered by tests |
| Refresh tokens, password reset, lockout | Current tokens are short-lived and recovery is absent | Secure refresh, reset flow, lockout policy |
| Secret management | JWT secret is required with no default; local `.env` is still file-based | Secrets from managed store, rotation policy, no secrets in files for shared deployments |
| Non-enumerating registration | `409` currently confirms an existing email | Generic response with email verification flow |
| Token storage and revocation | JWT in `sessionStorage`; stateless tokens cannot be revoked | httpOnly cookie with CSRF protection or memory token with refresh rotation and revocation |
| CI pipeline | Checks run manually now | Automated pytest, frontend build, Playwright on each change |
| Observability and audit logs | No production monitoring | Structured logs without secrets, metrics, alerts, audit trail |
| Dependency and vulnerability scanning | Third-party risk grows over time | Scheduled scans and remediation policy |
| Performance and load checks | Unknown capacity under concurrent holds | Concurrency tests on reservation and stock paths |

## Scheduling rules

- Schedule by risk and pilot value: payments, security, and migrations before scale features.
- Each scheduled item gets an owner, write scope, acceptance check, and gate level on an active board.
- Auth and payment items are `Sensitive` and require the security review gate.
- Use the task template: [task-template.md](../../10-templates/task-template.md).
