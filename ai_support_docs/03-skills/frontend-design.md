# Skill: frontend design

## When to load

- Adding or changing pages, components, styles, or user-facing copy.
- Changing authentication navigation, account pages, checkout or payment states, or role workspaces.
- Fixing responsive, accessibility, loading, empty, or error states.
- Reviewing UI changes or planning Playwright walkthrough coverage.

## Status

- `verified`: React 19, Vite 8, TypeScript 5.9, React Router 7, lucide-react, Fraunces and Manrope via `@fontsource-variable`. No global state library. Shared design system in `frontend/src/styles.css`.
- Pages: `Search`, `Offers`, `OfferDetail`, `Reservation`, `Account` (profile and My reservations), `Login` (login and register), `ForgotPassword`, `ResetPassword`, `Stores`, `Store`, `HowItWorks`, `ForStores`, `Faq`, `Contact`, `LegalPages` (Terms, Privacy), `Retailer`, `Admin`.
- Components: `AppShell`, `RequireRole`, `DemoGuide`, `Modal`, `Toast`, `StatusBadge`, `Logo`, `AsyncState`, `PasswordChecklist`, `PlatformSettingsPanel`.
- Lib: `lib/api.ts` (in-memory access token, `credentials: 'include'`, single-flight `/api/auth/refresh` retry on 401, blob download), `lib/auth.tsx` (session context, refresh on load), `lib/config.ts` (`VITE_DEMO_MODE`), `format.ts`, `search.ts`, `clipboard.ts`, `outlet.ts`.
- `verified` 2026-12-27 UTC: login, register, forgot/reset password, account profile, My reservations, checkout/payment states, pickup code and QR, retailer Pickups/Catalogue/Store profile tabs, admin Overview/Stores/Accounts/Ledger tabs, platform-admin-only Platform settings tab with write-only secret inputs/configured states/clear overrides/audit history, Accounts platform badge and checkbox, public pages, responsive navigation with skip link, mobile drawer, customer bottom nav, focus handling, 44 px targets, and 16 px inputs. `npm run build` (`tsc --noEmit && vite build`) passes.
- Demo mode: `VITE_DEMO_MODE` is false by default in builds, true in `frontend/.env.development` for Vite development, true in the local Compose build arg, and false in the production Compose build arg. The demo role switcher, demo guide, demo reset controls, and demo copy render only when demo mode is enabled. The demo guide copy now describes pickup codes and manual/Stripe deposits.
- Walkthrough: production Playwright e2e PASSED 290/290 checks with 45 screenshots and 0 unexpected console/page errors in [e2e-report.md](../09-artifacts/walkthrough/e2e-report.md) (generated 2026-12-27T02:21:47.344Z, Chrome 159, 143.2 s), covering production and demo-mode runs on desktop and mobile including platform settings desktop/mobile. The prior phase recorded 64/64 in [overseer-evaluation.md](../09-artifacts/reviews/overseer-evaluation.md).

## Rules

- Reuse existing tokens, classes, and components before adding new ones. Extend `styles.css` in the established naming style.
- Keep API calls in `frontend/src/lib/api.ts` and shared types in `frontend/src/types.ts`. Pages do not call `fetch` directly.
- Handle every state: loading, empty, error, success, unauthorized, and role variant. Use `AsyncState` and `Toast` patterns. Reservation and account views cover `pending_payment`, `reserved`, `completed`, `cancelled`, `expired` and refund states.
- Never write access tokens to `sessionStorage`, `localStorage`, cookies, or logs. Only non-sensitive UI hints may use local storage. The refresh cookie is `HttpOnly` and handled by the browser.
- Errors: surface `ApiError` messages from the API. Provide clear messages for 401 (session expired, sign in again), 403 (not allowed), 409 (business conflict), and 429 (wait and retry). Do not tell users to check that the backend is running.
- Role navigation: show only links the signed-in role can use, but treat the server as the authorization boundary. Never rely on hidden controls for security. Customers get a bottom tab bar on mobile; retailers get Pickups, Catalogue, Store profile; admins get Overview, Stores, Accounts, Ledger, and platform admins also get Platform settings.
- Platform settings UI: hide the tab and redirect `tab=settings` for non-platform admins while the API returns 403. Secret fields are password inputs that are never prefilled from API data; show `Not set` / `Configured by environment` / `Configured in panel`, offer Clear stored override only when overridden, show override tags and audit history (no values), and display the single-instance and environment-managed caveats. Show a degraded warning with `ignored_keys` when stored overrides could not be loaded, block saving (`409 platform_settings_degraded`) until every ignored key is repaired or cleared, clear non-secret overrides when set back to environment defaults, surface `platform_admin_protected` on Accounts edits, and rely on the API validation-error shape that strips submitted input values. Never toast or log secret values.
- Never render passwords, tokens, reset links, or demo credentials in UI, screenshots, or docs. Demo login hints list email and role only for demo mode.
- Accessibility: semantic elements, one h1 per page, labels for inputs, `aria-invalid` and error links, visible focus, keyboard-operable modals, drawer, and account menu, skip link, route title updates, sufficient contrast, and reduced-motion support.
- Responsive: verify desktop and mobile widths, including 390 px and 360 px; inputs at 16 px to avoid iOS zoom; primary actions reachable (sticky reserve bar and mobile actions); tables and stock counters remain readable.
- Images: lot and store image URLs may be site-relative or external `https:` URLs; the production CSP allows `img-src 'self' data: https:`. Use meaningful alt text.
- Copy: use FloorFinder terms from [glossary.md](../04-project-context/glossary.md). Keep currency as CAD, show whole-box totals, deposit, and balance. Keep demo-only copy behind demo mode.
- Do not add dependencies without task approval. Keep the bundle lean.

## Checklist

- [ ] All interaction states covered: loading, empty, error, success, unauthorized, payment and refund states.
- [ ] Role-aware navigation matches the signed-in user and routes guard correctly.
- [ ] 401, 403, 409, and 429 responses produce clear, safe feedback.
- [ ] Forms validate before submit and show server validation messages; password checklist matches policy.
- [ ] Keyboard path works for primary actions, drawer, account menu, and modals; focus is visible and managed.
- [ ] Desktop and mobile layouts checked at 390 px and 360 px.
- [ ] No secrets, tokens, pickup codes, or reset tokens displayed, logged, or persisted in browser storage.
- [ ] `npm run build` passes from `frontend/`.
- [ ] Affected screens and production/demo-mode behavior are covered by the Playwright walkthrough.
- [x] Platform settings tab is hidden from non-platform admins; write-only secrets are never prefilled; clear-override, clear-on-env, degraded fallback/ignored keys, and audit states are verified in the 290/290 e2e run.
- [ ] Production build hides demo chrome unless `VITE_DEMO_MODE=true` is intentional.

## Key files

- Design system and screens: `frontend/src/styles.css`, `frontend/src/App.tsx`, `frontend/src/pages/`, `frontend/src/components/`.
- Client and types: `frontend/src/lib/api.ts`, `frontend/src/lib/auth.tsx`, `frontend/src/lib/config.ts`, `frontend/src/types.ts`, `frontend/src/lib/format.ts`, `frontend/src/lib/search.ts`, `frontend/src/lib/clipboard.ts`.
- Build and serving: `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.env.development`, `.env.example` (`VITE_DEMO_MODE` note).
- Facts: [product-overview.md](../04-project-context/product-overview.md), [business-rules.md](../04-project-context/business-rules.md), [authentication-authorization.md](../05-architecture/authentication-authorization.md), [ux-mobile-review.md](../09-artifacts/reviews/ux-mobile-review.md).
- Baseline visuals: `docs/screenshots/` (37 curated production screenshots, including platform settings desktop and mobile).
