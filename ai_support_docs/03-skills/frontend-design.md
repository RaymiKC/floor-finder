# Skill: frontend design

## When to load

- Adding or changing pages, components, styles, or user-facing copy.
- Replacing the demo role switcher with authenticated navigation.
- Fixing responsive, accessibility, loading, empty, or error states.
- Reviewing UI changes or planning Playwright walkthrough coverage.

## Status

- `verified`: React 19, Vite 8, TypeScript 5.9, React Router 7. Baseline pages: Search, Offers, OfferDetail, Reservation, Retailer, Admin. Components: AppShell, DemoGuide, Modal, Toast, StatusBadge, Logo, AsyncState. Shared design system in `frontend/src/styles.css`. Fonts Fraunces and Manrope via `@fontsource-variable`. Icons from `lucide-react`. No global state library.
- `verified` 2026-12-26: login and role-aware views replacing the demo role switcher. Files: `pages/LoginPage.tsx` (login and register modes, demo account buttons by email and role), `lib/auth.tsx` (session context, token in `sessionStorage` under key `ff_access_token`), `components/RequireRole.tsx`, `/login` route, and the header role switcher routing to login as the chosen demo role. Verified by `npm run build` and 64/64 Playwright checks including mobile. Role-specific pickup-pass actions are covered by e2e checks.

## Rules

- Reuse existing tokens, classes, and components before adding new ones. Extend `styles.css` in the established naming style.
- Keep API calls in `frontend/src/lib/api.ts` and shared types in `frontend/src/types.ts`. Pages do not call `fetch` directly.
- Handle every state: loading, empty, error, success, unauthorized, and role variant. Use `AsyncState` and `Toast` patterns.
- Errors: surface `ApiError` messages from the API. Add specific messages for 401 (sign in again) and 403 (not allowed) when auth lands.
- Role navigation: show only links the signed-in role can use, but treat the server as the authorization boundary. Never rely on hidden controls for security.
- Never render passwords, tokens, or demo credentials in UI, screenshots, or docs. Demo login hints list email and role only.
- Accessibility: semantic elements, labels for inputs, visible focus, keyboard-operable modals and menus, sufficient contrast. Respect reduced motion where animation exists.
- Responsive: verify desktop and mobile widths matching existing screenshots and layouts. Tables and stock counters must remain readable.
- Copy: use FloorFinder terms from [glossary.md](../04-project-context/glossary.md). Keep currency as CAD and show whole-box totals clearly.
- Do not add dependencies without task approval. Keep the bundle lean.

## Checklist

- [ ] All interaction states covered: loading, empty, error, success, unauthorized.
- [ ] Role-aware navigation matches the signed-in user and routes guard correctly.
- [ ] 401 and 403 responses produce clear, safe feedback.
- [ ] Forms validate before submit and show server validation messages.
- [ ] Keyboard path works for primary actions and modals; focus is visible and managed.
- [ ] Desktop and mobile layouts checked.
- [ ] No secrets or token values displayed or logged.
- [ ] `npm run build` passes from `frontend/`.
- [ ] Affected screens added to the Playwright walkthrough list.

## Key files

- Design system and screens: `frontend/src/styles.css`, `frontend/src/App.tsx`, `frontend/src/pages/`, `frontend/src/components/`.
- Client and types: `frontend/src/lib/api.ts`, `frontend/src/types.ts`, `frontend/src/lib/format.ts`, `frontend/src/lib/search.ts`.
- Facts: [product-overview.md](../04-project-context/product-overview.md), [business-rules.md](../04-project-context/business-rules.md), [authentication-authorization.md](../05-architecture/authentication-authorization.md).
- Baseline visuals: `docs/screenshots/`.
