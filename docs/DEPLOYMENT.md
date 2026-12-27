# FloorFinder deployment runbook

Practical runbook for running FloorFinder in production on a single Linux host with Docker Compose.

- Topology files: `docker-compose.prod.yml`, `.env.production.example`, `.github/workflows/ci.yml`
- Last syntax verification: 2026-12-26 with placeholder values from `.env.production.example` (`docker compose config --quiet`)
- Never commit `.env.production`, real credentials, Stripe keys, SMTP passwords, or admin passwords.
- Production startup fails closed on placeholder secrets, missing Stripe keys, an HTTPS `FRONTEND_URL`, explicit CORS origins, demo seeding, or SMTP without STARTTLS. See [Environment setup](#environment-setup).

## Topology

- `db`: PostgreSQL 17 on the `floorfinder_prod_pgdata` volume, no host port, healthchecked with `pg_isready`.
- `api`: FastAPI on the internal Compose network only (`expose: 8000`), starts after `db` is healthy, runs `alembic upgrade head` before uvicorn, and is healthchecked on `/api/ready`.
- `web`: Nginx frontend and `/api/` reverse proxy; publishes `127.0.0.1:${WEB_PORT:-8080}:80` on loopback only.
- TLS: terminate HTTPS at a reverse proxy on the same host (Caddy, Nginx, or a cloud load balancer) and forward to `127.0.0.1:${WEB_PORT:-8080}`. Only ports 80 and 443 are public.
- Client IP chain: the TLS proxy sets or forwards `X-Forwarded-For`; the web Nginx container appends the peer address with `$proxy_add_x_forwarded_for` (it does not overwrite the header); the API trusts forwarded addresses only from `TRUSTED_PROXY_IPS` and walks the header right-to-left to the first untrusted address. Keep the TLS proxy on the same host so the Docker bridge/gateway address stays inside the trusted range.

For every command below, define:

```bash
export COMPOSE="docker compose --env-file .env.production -f docker-compose.prod.yml"
```

## Prerequisites

- Linux host with Docker Engine 27+ and the Compose plugin, 2 GB RAM, and disk for data and backups.
- DNS `A` and `AAAA` records for the public hostname pointing at the server.
- TLS certificate or ACME reverse proxy (Caddy, or Certbot plus Nginx).
- Outbound HTTPS to `api.stripe.com` and your SMTP provider.
- Only ports 80 and 443 public. Never expose 5432 or 8000 publicly. Port 8080 is bound to `127.0.0.1` by Compose and should not be exposed by the firewall.

## DNS and TLS reverse proxy

1. Point DNS at the server and confirm resolution before issuing a certificate.
2. Run the reverse proxy on the host and forward HTTPS to `127.0.0.1:${WEB_PORT:-8080}`.
3. Restrict the loopback web port at the firewall or cloud security group as defense in depth.
4. Set `FRONTEND_URL` and `CORS_ORIGINS` to the HTTPS origin, no trailing slash, no wildcard.
5. Set HSTS at the TLS proxy. The web container serves plain HTTP and forwards `X-Forwarded-Proto: $scheme` (`http`), so the API's HSTS header does not fire behind the proxy. Add HSTS at the edge and forward the original client protocol if you also want API-side HSTS.
6. Keep TLS proxy access logs query-free, or do not log query strings for `/reset-password`. The web Nginx config already uses a query-free log format because the reset page carries a one-time token in the query string.

Caddy example (`/etc/caddy/Caddyfile`):

```caddy
floorfinder.example.com {
    header Strict-Transport-Security "max-age=31536000; includeSubDomains"
    reverse_proxy 127.0.0.1:8080
}
```

Nginx example for the TLS proxy:

```nginx
server {
    listen 443 ssl http2;
    server_name floorfinder.example.com;
    # ssl_certificate, ssl_certificate_key, and modern TLS settings here

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

If the TLS proxy logs requests, use a log format that omits the query string (for example `$request_method $uri $server_protocol`) or disable access logging for `/reset-password`, so a password reset token is not persisted in proxy logs. The web container's own access log is already query-free.

## Secrets handling

```bash
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 32   # generate random secrets locally, never in chat or tickets
```

- Replace every `CHANGE_ME` value. Required secrets: `POSTGRES_PASSWORD` (and matching `DATABASE_URL`), `JWT_SECRET_KEY` (at least 32 characters), `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET`.
- Startup rejects JWT placeholder values and Stripe keys or webhook secrets containing placeholder markers such as `CHANGE_ME`, `change-me`, `replace_me`, `replace-me`, `placeholder`, or `your_`. Copying example values into production fails closed.
- `JWT_SECRET_KEY` must be at least 32 characters and must not be the example value.
- Rotate any secret that may have been exposed and restart affected services immediately.
- `.env.production` is gitignored. Never commit it or keep it in tickets, logs, screenshots, or container images.
- Prefer a secret manager or host-level encrypted secret injection where available; the file approach is the minimum for a single-host Compose deployment.

## Environment setup

Edit `.env.production` before starting:

- `ENVIRONMENT=production`, `SEED_DEMO_DATA=false`, `PAYMENTS_PROVIDER=stripe`.
- `FRONTEND_URL` and `CORS_ORIGINS`: HTTPS origin only, restricted to your domain, no wildcard.
- `DATABASE_URL`: host `db`, port `5432`; user, password, and database must match `POSTGRES_*`. Percent-encode reserved URL characters in the password inside `DATABASE_URL`.
- `WEB_PORT`: host loopback port for the web container, default `8080`. Compose publishes it as `127.0.0.1:${WEB_PORT}:80`.
- `COOKIE_SECURE=true`, `ACCESS_TOKEN_EXPIRE_MINUTES=15`, `REFRESH_TOKEN_EXPIRE_DAYS=14`, `PASSWORD_RESET_EXPIRE_MINUTES=60`.
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`: real values from Stripe, never from docs or chat. Placeholder values are rejected at startup.
- `RESERVATION_HOLD_MINUTES`: unpaid hold lifetime, default `30`, clamped to at least 30. Checkout expiry adds a 60-second buffer so Stripe's 30-minute minimum is met even with clock or request latency.
- SMTP is optional. With `SMTP_HOST` empty, notifications are logged without secrets. If `SMTP_HOST` is set in production or staging, `SMTP_STARTTLS` must be `true` or startup fails. STARTTLS uses the system CA store to verify the relay certificate, and SMTP login is refused when STARTTLS is disabled.
- `TRUSTED_PROXY_IPS`: default trusts loopback and the Docker bridge range (`172.16.0.0/12`). Narrow it if your Docker network differs or other containers share the host.
- Rate limits: `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS`, `LOGIN_WINDOW_SECONDS`, `REGISTER_MAX_ATTEMPTS`, `REGISTER_WINDOW_SECONDS`, `PASSWORD_RESET_MAX_ATTEMPTS` (default 10), and `PASSWORD_RESET_WINDOW_SECONDS` (default 900). Forgot-password is limited per IP and per hashed email; reset-password is limited per IP. Counters are in memory and reset on restart.
- `LOG_LEVEL`: `INFO` or higher in production. API logs are JSON with request id, method, path, status, and duration.
- `BOOTSTRAP_ADMIN_*`: one-time values for the bootstrap command. Prefer passing them inline and do not leave `BOOTSTRAP_ADMIN_PASSWORD` in the file.

## Build and start

```bash
$COMPOSE config --quiet   # interpolates required variables; does not replace placeholder secrets
$COMPOSE build
$COMPOSE up -d
$COMPOSE ps
$COMPOSE exec api alembic current   # confirm the schema revision
$COMPOSE logs --tail=100 api
```

`config --quiet` only checks Compose interpolation. The API container then validates settings at startup and exits if a placeholder secret, missing Stripe key, non-HTTPS `FRONTEND_URL`, wildcard CORS origin, demo seeding, or SMTP without STARTTLS is detected.

The production backend image entrypoint applies `alembic upgrade head` before uvicorn starts. If migrations did not run on start, run `$COMPOSE run --rm api alembic upgrade head` once before serving traffic. The backend container runs as the non-root `floorfinder` user.

## Bootstrap admin

Run once after the stack is healthy. The script reads `BOOTSTRAP_ADMIN_*` and is idempotent. Demo accounts do not exist in production; create stores and retailer accounts via the admin screens.

```bash
read -rsp "Bootstrap admin password: " BOOTSTRAP_ADMIN_PASSWORD; echo
$COMPOSE run --rm --no-deps \
  -e BOOTSTRAP_ADMIN_EMAIL="admin@floorfinder.example.com" \
  -e BOOTSTRAP_ADMIN_PASSWORD="$BOOTSTRAP_ADMIN_PASSWORD" \
  -e BOOTSTRAP_ADMIN_NAME="FloorFinder Admin" \
  api python -m scripts.bootstrap_admin
unset BOOTSTRAP_ADMIN_PASSWORD
```

Remove any `BOOTSTRAP_ADMIN_PASSWORD` from `.env.production` afterward.

## Stripe webhook setup

1. In the Stripe Dashboard open Developers, Webhooks, Add endpoint.
2. Endpoint URL: `https://<your-domain>/api/payments/stripe/webhook`.
3. Subscribe to `checkout.session.completed` and `checkout.session.expired`.
4. Copy the signing secret into `STRIPE_WEBHOOK_SECRET` in `.env.production` and run `$COMPOSE up -d api`.

Webhook behavior:

- Signature verification runs on the raw request body with HMAC-SHA256 and a 300-second timestamp tolerance. Missing or invalid signatures return `400`; unknown event types return `200`.
- `checkout.session.completed` is applied only when `payment_status` is `paid`, `amount_total` equals the reservation deposit in cents, and `currency` is `cad`.
- A completed payment for a still-pending reservation moves it to `reserved` / `paid`. A completed payment for an expired hold is rechecked against available stock: it returns to `reserved` / `paid` when stock is available, otherwise the reservation stays `expired` with `payment_status=paid` so the deposit stays visible and refundable.
- A completed payment for a reservation that was cancelled while Stripe Checkout was still open is recorded as `paid` on the cancelled reservation. No boxes are held; the customer can refund from the reservation view or an admin can refund it from the ledger.
- `checkout.session.expired` applies only when the event session id matches the reservation's current `payment_reference`. A superseded Checkout Session (after a payment retry) is expired by the API and its late expiry event is ignored.
- Cancelling a `pending_payment` reservation marks it cancelled without calling Stripe to expire the Checkout Session upstream. A later payment is recorded and remains refundable as above; operators should also review Stripe for orphan payments during the transition.
- A retried payment (`POST /api/reservations/{reference}/pay`) expires the previous Checkout Session and creates a new one.

Check Stripe webhook delivery logs and `$COMPOSE logs api` after a test reservation. Holds expire after `RESERVATION_HOLD_MINUTES` plus the 60-second Checkout buffer and are swept lazily on reservation, store, inventory, and admin request paths.

## Email and SMTP

- Leave `SMTP_HOST` empty to log notifications as structured JSON with event, masked recipient, subject, and sensitive flag. Message bodies, pickup codes, reset links, tokens, and passwords are not logged.
- To send email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, optional `SMTP_USERNAME` and `SMTP_PASSWORD`, and keep `SMTP_STARTTLS=true`. Production and staging reject `SMTP_STARTTLS=false` when `SMTP_HOST` is set.
- STARTTLS uses `ssl.create_default_context()`, validating the relay certificate against the container's CA trust store. Use a relay with a publicly trusted certificate or install your CA bundle in the backend image.
- Delivery is synchronous in the request path with a 10-second timeout; a slow or unreachable relay can delay responses and webhook replies. Keep the relay close, monitor `email_delivery_failed` logs, and plan a background queue as a follow-up.

## Health and readiness checks

```bash
curl -fsS https://floorfinder.example.com/api/health   # liveness: {"status": "ok"}
curl -fsS https://floorfinder.example.com/api/ready    # database connectivity and status
$COMPOSE ps
```

In production and staging, `/api/ready` returns only `{"status": "ok"}`, or `503 {"status": "unavailable"}` when the database is unreachable; version, environment, and payments provider are omitted. Development and test responses include those fields for diagnostics. `/docs`, `/redoc`, and `/openapi.json` are disabled when `ENVIRONMENT` is production or staging. The web container has no Compose healthcheck; monitor the public site URL at the proxy.

## Backup and restore (PostgreSQL)

Schedule `pg_dump` with cron or a systemd timer, store backups encrypted off the host, and test a restore regularly:

```bash
$COMPOSE exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner' \
  > "floorfinder-$(date +%F-%H%M).dump"
```

Restore into a running database (overwrites matching objects; keep the dump safe):

```bash
$COMPOSE stop web api && $COMPOSE up -d db
$COMPOSE exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < backup.dump
$COMPOSE up -d
```

For full disaster recovery, stop services, remove only the project volume after confirming the backup, recreate `db`, restore, then start API and web. Find the volume with `docker volume ls | grep floorfinder`. Never run `docker compose down -v` on production. After a restore, confirm `$COMPOSE exec api alembic current` matches the release and run the health checks.

## Logs and monitoring

Use `$COMPOSE logs -f api web db` and `$COMPOSE logs --tail=200 api`.

- API logs are structured JSON with request id, method, path, status, and duration; `LOG_LEVEL` sets verbosity.
- Web Nginx uses a query-free access log format (`$request_method $uri $server_protocol`) so query strings such as password-reset tokens are not logged.
- Compose rotates JSON logs at 10 MB per file, 5 files per service. Ship logs off-host for longer retention and configure the edge proxy logs to be query-free.
- Monitor `/api/health`, `/api/ready`, container restarts, Postgres disk usage, backup success, API 5xx rate, Stripe webhook failures, and `email_delivery_failed` events.
- Never log tokens, passwords, Stripe keys, webhook secrets, pickup codes, or reset links.

## Updating and rollback

1. Take a database backup first, then check out the release tag and run `$COMPOSE build` and `$COMPOSE up -d`.
2. Migrations run at API start. Verify with `$COMPOSE exec api alembic current` and the health checks.
3. Rollback: check out the previous release, rebuild, and `$COMPOSE up -d`. Alembic migrations are forward-only in this release. If a schema change is incompatible with the previous code, restore the matching database backup instead of downgrading in place.

## Local vs production differences

| Item | Local `docker-compose.yml` | Production `docker-compose.prod.yml` |
| --- | --- | --- |
| Env source | shell variables and defaults | `--env-file .env.production` |
| Ports | db, api, web bound to `127.0.0.1` | web `127.0.0.1:${WEB_PORT:-8080}:80`; db and api internal only |
| Mode | `ENVIRONMENT=development`, demo seed on | `ENVIRONMENT=production`, demo seed off |
| Payments | `PAYMENTS_PROVIDER=manual` | `PAYMENTS_PROVIDER=stripe` required |
| CORS | localhost origins | HTTPS `FRONTEND_URL` only |
| TLS | HTTP on localhost | HTTPS reverse proxy required; HSTS at the proxy |
| Admin | seeded demo accounts | one-time bootstrap admin script |
| API docs | enabled | disabled |
| Email | logged fallback | SMTP with verified STARTTLS or logged fallback |
| Frontend build | `VITE_DEMO_MODE=true` demo UI | `VITE_DEMO_MODE=false` production UI |

## Known limitations and operating caveats

- **Stripe calls inside database transactions:** Checkout and refund HTTP calls (10-second timeout) run inside row-locked transactions. A slow Stripe response can hold locks on the reservation, lot, or sequence rows longer than usual. Keep API concurrency conservative on a single host and plan to move provider calls outside locks.
- **Synchronous SMTP:** Email delivery runs in the request or webhook handler with a 10-second timeout. A slow relay delays responses; keep SMTP optional or close to the API and plan a queue.
- **In-memory rate limits:** Login, registration, forgot-password, and reset-password use an in-memory limiter per API process. Restarts reset counters and multiple API instances would not share limits. Run one API instance or move to Redis. Refresh and pickup-confirm endpoints are not separately rate limited; pickup codes are store-scoped and require a retailer token.
- **Access token lifetime:** Logout, password reset, and account changes revoke refresh sessions, but an already-issued access token remains valid until its short expiry (15 minutes by default). Protected requests re-read the user row, so deactivation and role changes take effect immediately.
- **Registration enumeration:** Registration returns `409` for an existing email.
- **Image URLs and CSP:** Store and lot images are external or site-relative URLs; there is no object-storage upload. The web CSP allows `img-src 'self' data: https:`. Upload support and image hosting are follow-ups.
- **Query-free access logs:** The web container log format omits query strings. If the edge proxy or an upstream load balancer logs query strings, a password-reset token can appear in those logs; configure query-free logging there too.
- **Container and proxy hardening:** The web Nginx image runs with the default root master process and has no Compose healthcheck. HSTS is expected at the TLS edge. `TRUSTED_PROXY_IPS` trusts the Docker bridge range by default; narrow it when other containers or networks share the host.
- **Single-host deployment:** Compose on one host has no high availability or automatic failover. Backups are documented but not scheduled, and restores should be tested.
- **PostgreSQL only:** SQLite is unsupported. Alembic migrations are forward-only in this release.
- **Live integrations:** Run a Stripe test-mode reservation end to end and one SMTP email before launch; automated tests use mocked Stripe and a fake SMTP server.
