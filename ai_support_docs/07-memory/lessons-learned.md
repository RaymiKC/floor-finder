# Lessons learned

Reusable guidance that changes how future work is done. Add a lesson when a mistake or insight would otherwise repeat. Keep entries short and tied to the situation that triggered them.

## Format

`Lesson` - one or two sentences. `Trigger` - the task or event that revealed it. `Apply when` - where it should be loaded.

## Entries

1. Verify the live tree before documenting status. Other agents may land code while docs are being written. `Trigger`: auth backend modules appeared during the 2026-12-26 docs task. `Apply when`: updating current state, ADR status, or handoffs.
2. Never copy internal config defaults, env values, or credentials into docs or memory even when a file shows a development fallback. The one intentional exception is the public demo-only seed password in `README.md`, which must be labeled demo-only and overridable with `DEMO_USER_PASSWORD`. Record variable names and risks elsewhere. `Trigger`: `config.py` development fallbacks for JWT secret and demo password. `Apply when`: writing auth or environment docs and reviews.
3. Label planned and in-progress work explicitly. The phase brief described target behavior, while only parts existed in code. `Trigger`: auth, MCP, dummy DB, and walkthrough were mid-flight. `Apply when`: any status report, task board, or overview.
4. The demo role switcher was never authorization. Protected behavior must be enforced on the server and retested with real roles and tokens. `Trigger`: pre-auth baseline had all endpoints public. `Apply when`: auth, UI, and security review tasks.
5. Mark sold out sets on-hand stock to the held quantity, not to zero. Held boxes stay protected and available becomes zero. `Trigger`: baseline services behavior and tests. `Apply when`: writing stock tests, UI copy, or rules.
6. Route expected artifacts without creating empty files. A report that has not run must stay `planned` in the artifacts index; change it to `produced` only with a real file. `Trigger`: phase reports were initially routed before verification ran. `Apply when`: filing artifacts and updating indexes.
7. Keep one source of truth for numbers. Business math lives in `business-rules.md`, endpoint shapes in `api-contract.md`, security rules in `security-policy.md`. Copying them drifts. `Trigger`: creating the ICM tree and mapping README content. `Apply when`: editing any doc or reviewing a change.
8. When auth lands, test fixtures that call demo reset need an admin identity. The pre-auth conftest resets without a token. `Trigger`: snapshot showed open reset call in conftest while reset became admin-only. `Apply when`: updating pytest fixtures and auth tests.
9. Run structure, link, and secret checks before calling docs done. Small mechanical checks caught better than review reading. `Trigger`: ICM maintenance workflow. `Apply when`: end of any docs task.
10. An auth dependency can start the SQLAlchemy request transaction before service writes; services must not call `with db.begin()` again. Use the shared `_write_transaction(db)` commit/rollback helper. `Trigger`: auth dependencies made every protected write fail with "a transaction is already begun". `Apply when`: service writes, fixtures, and transaction changes.
11. Test fixtures that reset demo state do not remove self-registered users. Delete non-demo users before and after each test so registration tests are re-runnable against a persistent test database. `Trigger`: second pytest run failed with 409 duplicate email on the dummy test DB. `Apply when`: auth or persistence tests with fixed emails.
12. Rate limits behind a reverse proxy need explicit trusted-proxy handling. Trust `X-Forwarded-For` only from configured proxy IPs, walk it right-to-left, and have Nginx overwrite it with `$remote_addr`; reserve limiter attempts atomically before verification. `Trigger`: review found collapsed IP buckets, spoofable append mode, and concurrent burst gaps. `Apply when`: auth rate limiting, proxy config, or deployment topology changes.
13. Never screenshot a Swagger execution block that displays the Curl Authorization header; it exposes the live bearer token. Capture the authorized state at the top of the page instead. `Trigger`: initial walkthrough screenshot showed the token. `Apply when`: taking Swagger or authenticated UI screenshots.
14. Make insecure defaults fail closed. Require JWT secrets in every environment with a length check, allowlist `ENVIRONMENT`, and reject demo seeding in production and staging. `Trigger`: security review found a public fallback JWT key and unconditional demo admin seeding. `Apply when`: adding security config or deployment files.
