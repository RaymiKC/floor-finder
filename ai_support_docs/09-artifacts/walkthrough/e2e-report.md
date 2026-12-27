# FloorFinder Playwright walkthrough report (production flows)

- **Generated:** 2026-12-27T02:21:47.344Z
- **Status:** PASSED
- **Duration:** 143.2 s
- **Browser:** 159.0.8154.113
- **Frontend:** http://127.0.0.1:5173 (production UI, VITE_DEMO_MODE=false)
- **Demo-mode pass:** http://127.0.0.1:5174 (VITE_DEMO_MODE=true)
- **API:** http://127.0.0.1:8000 (ENVIRONMENT=development, PAYMENTS_PROVIDER=manual)
- **Servers:** API started, web started
- **Checks:** 290/290 passed
- **Command:** `cd e2e; npm run walkthrough`

Redaction check: No secrets included. Reports contain URLs, outcomes and counts only. Demo emails appear in checks; passwords, access tokens, refresh cookie values and database credentials are never written.

## Checks by step

| # | Step | Passed | Failed | Checks |
| --- | --- | --- | --- | --- |
| 1 | Setup - Clean screenshots and launch fresh API and web app | 2 | 0 | API is ready in development with the manual payment provider; demo data reset before the run |
| 2 | Public - Home and production chrome | 4 | 0 | public search landing renders; guest header shows Sign in; production UI hides demo chrome; sample search defaults are loaded |
| 3 | Public - Search validation and submit | 1 | 0 | empty area is rejected with inline validation |
| 4 | Public - Offers list, lowest total and sorting | 5 | 0 | three matching offers are shown; offers list contains three cards; Natural Oak is badged Lowest total at $2,200 with $110 deposit and $2,090 balance; sort by most stock moves Smoked Walnut first; sort by lowest total restores Natural Oak first |
| 5 | Public - Offer detail | 3 | 0 | reserve screen shows 22 boxes, $2,200 total and $110 deposit; balance and coverage are shown; sticky reserve bar stays hidden on desktop |
| 6 | Public - Store directory and store detail | 7 | 0 | /stores renders heading "Stores near you."; /stores shows the expected content; store directory lists six stores; city filter narrows the directory to Brampton stores; clearing the city filter restores all stores; store detail lists its active lots and pickup details; Westside Mississauga shows two active lots |
| 7 | Public - Trust, help and legal pages | 13 | 0 | /how-it-works renders heading "Local flooring, with no surprises."; /how-it-works shows the expected content; /for-stores renders heading "Move slow stock without a listing fee."; /for-stores shows the expected content; /faq renders heading "Frequently asked questions."; /faq shows the expected content; FAQ renders its question accordion; /contact renders heading "We are here to help."; /contact shows the expected content; /terms renders heading "Terms of service"; /terms shows the expected content; /privacy renders heading "Privacy policy"; /privacy shows the expected content |
| 8 | Auth - Production login, wrong password and registration | 4 | 0 | production login hides demo accounts, cards and demo notes; production login shows the trust aside; wrong password shows a generic error; new customer is registered and signed in |
| 9 | Auth - Refresh cookie and browser storage | 5 | 0 | refresh cookie is set HttpOnly, SameSite=Lax, scoped to /api/auth; refresh cookie is non-secure in local development; no access token is persisted in localStorage or sessionStorage; refresh endpoint renews the session after reload (200); signed-in customer survives a full page reload via the refresh cookie |
| 10 | Customer - Account settings | 2 | 0 | account page shows the signed-in email; customer can save profile contact details |
| 11 | Customer - Reserve and pickup pass | 6 | 0 | pickup pass shows FF-10245 and the full price breakdown; confirmation flow states the hold is active; manual payment provider explains the in-store deposit; pickup pass shows Reserved and Deposit due in store badges; pickup pass shows an 8-character pickup code; pickup pass renders a QR code |
| 12 | Customer - My reservations | 4 | 0 | My reservations lists the new hold; active reservation offers Show pickup code; active filter count shows one reservation; reservation flow stores no tokens in localStorage or sessionStorage |
| 13 | Retailer - Sign in, assigned store and active hold | 5 | 0 | retailer is scoped to the assigned store; retailer session is shown in the header; retailer sees the active FF-10245 hold with customer and boxes; retailer hold card does not expose the customer pickup code; retailer has no store switcher for other stores |
| 14 | Retailer - Reservation view omits pickup code | 3 | 0 | retailer pickup pass explains codes are customer-only; retailer pickup pass does not render the customer pickup code; retailer pickup pass hides the customer cancel action |
| 15 | Retailer - Catalogue and held-stock protection | 5 | 0 | Natural Oak shows 30 on hand / 22 held / 8 available; catalogue explains the active hold on Natural Oak; stock edit below held boxes is rejected; deactivate explains that active holds block removal; deactivate lot is disabled while boxes are held |
| 16 | Retailer - Pickup code confirmation | 6 | 0 | wrong pickup code is rejected; customer pickup code completes the sale and shows the receipt; receipt shows 8 boxes remaining after pickup; completed reservation appears in recent activity as Picked up; active hold is released from the pickup queue; Natural Oak stock is 8 on hand / 0 held / 8 available after pickup |
| 17 | Retailer - Create, edit, stock and sold-out test lot | 11 | 0 | add lot dialog opens; add lot validates required fields; new lot is created with its SKU and 12 available boxes; new lot appears in public shopper search with 12 available boxes; edit lot dialog opens with the lot data; edit lot saves the new price; stock edit updates the test lot to 15 available boxes; sold-out confirmation opens for the test lot; test lot is marked sold out with zero stock; deactivate confirmation opens for the test lot; test lot is deactivated and hidden from shopper search |
| 18 | Retailer - CSV import with valid and invalid rows | 5 | 0 | CSV import reports one row created and one row rejected; CSV import identifies the invalid row while keeping valid rows; valid CSV row creates the imported lot with 9 available boxes; imported test lot is deactivated to keep shopper data clean; deactivated test lots do not appear in shopper search |
| 19 | Admin - Overview and metrics | 6 | 0 | production admin workspace has no demo guide or role switcher; overview shows one completed reservation; overview shows $2,200 in completed sales; overview shows $110 commission earned; pending commission is $0 after pickup; overview latest reservations shows the completed FF-10245 sale |
| 20 | Admin - Idempotent pickup confirmation | 4 | 0 | repeat pickup confirmation returns 200 (idempotent); repeat confirmation still reports the reservation as completed; commission stays $110 and sales stay $2,200 after repeat confirm; admin overview still shows $110 and one referral after reload |
| 21 | Admin - Stores tab | 3 | 0 | Stores tab lists the store network; Stores tab lists the seed stores; Stores tab exposes Add store |
| 22 | Admin - Accounts tab | 2 | 0 | Accounts tab lists the demo retailer, admin and the new customer; Accounts tab exposes Create account |
| 23 | Admin - Ledger and CSV export | 6 | 0 | ledger contains one reservation; ledger row shows the completed FF-10245 sale and $110 earned commission; ledger row includes the customer email; manual in-store deposit correctly offers no refund action; ledger export downloads floorfinder-reservations.csv; exported CSV contains the completed reservation, commission and customer email |
| 24 | Admin - Platform settings tab and fields | 12 | 0 | platform administrator can read platform settings via API; platform settings start at the seeded defaults (30 hold minutes, 5 login attempts); secret states expose only configured and overridden flags; Stripe and SMTP secrets start unset in local development; platform admin sees the Platform settings tab; desktop /admin?tab=settings: no horizontal overflow (1440 <= 1440); platform settings renders payments, holds, email, limits and audit headings; platform settings renders every expected field; settings fields show the current server values; stripe_secret_key shows its configured state without exposing a value; stripe_webhook_secret shows its configured state without exposing a value; audit history section renders its initial state |
| 25 | Admin - Platform settings update and audit history | 9 | 0 | Save platform settings enables after edits; saving platform settings returns 200; platform settings save shows the success toast; saved values are 45 hold minutes and 7 login attempts; changed keys are reported as overridden; form shows the saved hold and login values; login attempts field shows the Saved in panel override tag; audit history records both updated keys and the acting admin; API GET reflects the new 45 hold minutes and 7 login attempts |
| 26 | Admin - Platform settings write-only secrets | 15 | 0 | saving the SMTP secret returns 200; SMTP password is reported configured and overridden; PATCH response never contains the secret value; saved secret is absent from the page DOM and rendered text; SMTP secret input clears after saving; SMTP password field shows Configured in panel; API GET reports smtp_password configured and overridden without returning the value; smtp_password secret state exposes only configured and overridden flags; audit history records smtp_password without the secret value; SMTP password exposes Clear stored override; clearing the SMTP secret override returns 200; clearing the SMTP secret shows the cleared toast; clearing the SMTP secret restores the environment state; SMTP secret field returns to its environment state with no stored override; audit history records the smtp_password clear without the secret value |
| 27 | Admin - Platform settings restore values | 4 | 0 | restoring platform values returns 200; hold minutes and login attempts are restored to their original values; API GET confirms restored values and cleared SMTP secret; audit history has update and clear entries for the validation changes |
| 28 | Admin - Platform settings non-platform admin restrictions | 6 | 0 | test admin account is created without platform administrator access; non-platform admin receives 403 when reading platform settings; non-platform admin receives 403 when updating platform settings; blocked non-platform update did not change platform settings; non-platform admin does not see the Platform settings tab; non-platform admin visiting ?tab=settings falls back to the overview |
| 29 | Password help - Forgot password and reset pages | 6 | 0 | forgot-password returns the generic 202 response; forgot-password confirmation reveals no token or reset link; unknown email receives the same generic response; forgot-password validates the email field; reset-password without a token shows the invalid link state; reset-password rejects an invalid token with the safe error state |
| 30 | Demo mode - Demo chrome and guidance | 7 | 0 | demo mode shows the role switcher; demo mode shows the demo guide button; demo mode footer labels the prototype data; demo guide opens and restricts reset for guests; demo login shows three demo role cards; demo role card fills the admin email; demo mode signed-in admin sees the Reset demo control |
| 31 | Mobile - 390px guest home, drawer and sticky offer action | 7 | 0 | mobile 390 /: no horizontal overflow (390 <= 390); mobile 390 /: 29 interactive controls meet the 44px tap-target minimum; mobile menu button reports expanded; mobile drawer lists navigation, auth and policy links; mobile 390 open drawer: 44 interactive controls meet the 44px tap-target minimum; Escape closes the mobile drawer; focus returns to the menu button after the drawer closes |
| 32 | Mobile - 390px guest routes, offer detail and sticky bar | 26 | 0 | mobile 390 /offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (390 <= 390); mobile 390 /offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: 16 interactive controls meet the 44px tap-target minimum; mobile 390 /offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (390 <= 390); offer detail shows the sticky mobile action bar; guest sticky action bar is pinned inside the viewport; guest sticky action prompts sign in with the deposit; guest sticky primary button meets the 44px tap-target minimum; mobile 390 offer detail: 15 interactive controls meet the 44px tap-target minimum; mobile 390 /stores: no horizontal overflow (390 <= 390); mobile 390 /stores: 20 interactive controls meet the 44px tap-target minimum; mobile 390 /stores/westside-mississauga: no horizontal overflow (390 <= 390); mobile 390 /stores/westside-mississauga: 16 interactive controls meet the 44px tap-target minimum; mobile 390 /how-it-works: no horizontal overflow (390 <= 390); mobile 390 /for-stores: no horizontal overflow (390 <= 390); mobile 390 /faq: no horizontal overflow (390 <= 390); mobile 390 /contact: no horizontal overflow (390 <= 390); mobile 390 /terms: no horizontal overflow (390 <= 390); mobile 390 /privacy: no horizontal overflow (390 <= 390); mobile 390 /login: no horizontal overflow (390 <= 390); mobile 390 /login: 18 interactive controls meet the 44px tap-target minimum; mobile 390 /register: no horizontal overflow (390 <= 390); mobile 390 /register: 19 interactive controls meet the 44px tap-target minimum; mobile 390 /forgot-password: no horizontal overflow (390 <= 390); mobile 390 /reset-password: no horizontal overflow (390 <= 390); mobile 390 /register: no horizontal overflow (390 <= 390); mobile 390 /register: 19 interactive controls meet the 44px tap-target minimum |
| 33 | Mobile - 360px guest routes | 19 | 0 | mobile 360 /: no horizontal overflow (360 <= 360); mobile 360 /: 29 interactive controls meet the 44px tap-target minimum; mobile 360 /offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (360 <= 360); mobile 360 /offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: 16 interactive controls meet the 44px tap-target minimum; mobile 360 /offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (360 <= 360); mobile 360 /offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: 15 interactive controls meet the 44px tap-target minimum; mobile 360 /stores: no horizontal overflow (360 <= 360); mobile 360 /stores/westside-mississauga: no horizontal overflow (360 <= 360); mobile 360 /how-it-works: no horizontal overflow (360 <= 360); mobile 360 /for-stores: no horizontal overflow (360 <= 360); mobile 360 /faq: no horizontal overflow (360 <= 360); mobile 360 /contact: no horizontal overflow (360 <= 360); mobile 360 /terms: no horizontal overflow (360 <= 360); mobile 360 /privacy: no horizontal overflow (360 <= 360); mobile 360 /login: no horizontal overflow (360 <= 360); mobile 360 /login: 18 interactive controls meet the 44px tap-target minimum; mobile 360 /register: no horizontal overflow (360 <= 360); mobile 360 /forgot-password: no horizontal overflow (360 <= 360); mobile 360 /reset-password: no horizontal overflow (360 <= 360) |
| 34 | Mobile - Customer login, reservations and pickup pass | 21 | 0 | mobile 390 /account/reservations: no horizontal overflow (390 <= 390); mobile 390 /account/reservations: 21 interactive controls meet the 44px tap-target minimum; customer mobile bottom navigation is visible; bottom navigation shows Search, Stores, Reservations and Account; mobile My reservations lists FF-10245; mobile 390 /reservation/FF-10245: no horizontal overflow (390 <= 390); mobile 390 /reservation/FF-10245: 20 interactive controls meet the 44px tap-target minimum; completed reservation still shows the customer pickup code; reservation shows a sticky mobile action bar; completed reservation sticky action offers directions; reservation sticky primary action meets the 44px tap-target minimum; mobile 390 /account: no horizontal overflow (390 <= 390); mobile 390 /account: 25 interactive controls meet the 44px tap-target minimum; mobile 360 /: no horizontal overflow (360 <= 360); mobile 360 /offers?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (360 <= 360); mobile 360 /offers/2?city=Mississauga&type=Engineered%20hardwood&area=500&waste=10: no horizontal overflow (360 <= 360); mobile 360 /account: no horizontal overflow (360 <= 360); mobile 360 /account/reservations: no horizontal overflow (360 <= 360); mobile 360 /account/reservations: 21 interactive controls meet the 44px tap-target minimum; mobile 360 /reservation/FF-10245: no horizontal overflow (360 <= 360); mobile 360 /reservation/FF-10245: 20 interactive controls meet the 44px tap-target minimum |
| 35 | Mobile - Retailer workspace at 390px and 360px | 12 | 0 | mobile 390 /retailer: no horizontal overflow (390 <= 390); mobile 390 /retailer: 16 interactive controls meet the 44px tap-target minimum; mobile 390 /retailer?tab=catalogue: no horizontal overflow (390 <= 390); mobile 390 /retailer?tab=catalogue: 31 interactive controls meet the 44px tap-target minimum; mobile 390 /retailer?tab=store: no horizontal overflow (390 <= 390); mobile 390 /retailer?tab=store: 15 interactive controls meet the 44px tap-target minimum; mobile 360 /retailer: no horizontal overflow (360 <= 360); mobile 360 /retailer: 16 interactive controls meet the 44px tap-target minimum; mobile 360 /retailer?tab=catalogue: no horizontal overflow (360 <= 360); mobile 360 /retailer?tab=catalogue: 31 interactive controls meet the 44px tap-target minimum; mobile 360 /retailer?tab=store: no horizontal overflow (360 <= 360); mobile 360 /account: no horizontal overflow (360 <= 360) |
| 36 | Mobile - Admin workspace at 390px and 360px | 23 | 0 | mobile 390 /admin: no horizontal overflow (390 <= 390); mobile 390 /admin: 16 interactive controls meet the 44px tap-target minimum; mobile 390 /admin?tab=stores: no horizontal overflow (390 <= 390); mobile 390 /admin?tab=accounts: no horizontal overflow (390 <= 390); mobile 390 /admin?tab=ledger: no horizontal overflow (390 <= 390); mobile 390 /admin?tab=ledger: 20 interactive controls meet the 44px tap-target minimum; mobile 390 /account: no horizontal overflow (390 <= 390); mobile 390 /stores: no horizontal overflow (390 <= 390); mobile ledger card shows FF-10245; mobile ledger exposes Export CSV; mobile 390 /admin?tab=settings: no horizontal overflow (390 <= 390); mobile 390 /admin?tab=settings: 36 interactive controls meet the 44px tap-target minimum; mobile platform settings panel renders for the platform admin; mobile 360 /admin: no horizontal overflow (360 <= 360); mobile 360 /admin: 16 interactive controls meet the 44px tap-target minimum; mobile 360 /admin?tab=stores: no horizontal overflow (360 <= 360); mobile 360 /admin?tab=accounts: no horizontal overflow (360 <= 360); mobile 360 /admin?tab=ledger: no horizontal overflow (360 <= 360); mobile 360 /admin?tab=ledger: 20 interactive controls meet the 44px tap-target minimum; mobile 360 /admin?tab=settings: no horizontal overflow (360 <= 360); mobile 360 /admin?tab=settings: 36 interactive controls meet the 44px tap-target minimum; mobile 360 /account: no horizontal overflow (360 <= 360); mobile 360 /stores: no horizontal overflow (360 <= 360) |
| 37 | Cleanup - Admin demo reset and clean data verification | 10 | 0 | test lots were already deactivated before cleanup (0 extra deactivated); admin-only API demo reset restores the seeded demo state; demo reset restores Natural Oak to 30 on hand / 0 held / 30 available; demo reset restores Coastal Oak to 60 available boxes; no active E2E test lot appears in shopper search after cleanup; demo reset clears reservations, sales and commission; walkthrough test lots exist only as inactive catalogue entries; platform settings values are restored to the seeded defaults and the SMTP secret override is cleared; platform settings audit history keeps entries for the validation changes; non-platform validation admin account is suspended after the test |
| 38 | Final console check | 1 | 0 | no unexpected browser console or page errors recorded (0) |

Per-check records, details and timing: `e2e-report.json` (290 checks).

## Screenshots

- [desktop-01-home](screenshots/desktop-01-home.png)
- [desktop-02-offers](screenshots/desktop-02-offers.png)
- [desktop-03-offer-detail](screenshots/desktop-03-offer-detail.png)
- [desktop-04-stores](screenshots/desktop-04-stores.png)
- [desktop-05-store-detail](screenshots/desktop-05-store-detail.png)
- [desktop-06-login](screenshots/desktop-06-login.png)
- [desktop-07-account](screenshots/desktop-07-account.png)
- [desktop-08-reservation](screenshots/desktop-08-reservation.png)
- [desktop-09-my-reservations](screenshots/desktop-09-my-reservations.png)
- [desktop-10-retailer-pickups](screenshots/desktop-10-retailer-pickups.png)
- [desktop-11-retailer-reservation-view](screenshots/desktop-11-retailer-reservation-view.png)
- [desktop-12-retailer-catalogue](screenshots/desktop-12-retailer-catalogue.png)
- [desktop-13-held-stock-protected](screenshots/desktop-13-held-stock-protected.png)
- [desktop-14-deactivate-blocked](screenshots/desktop-14-deactivate-blocked.png)
- [desktop-15-pickup-wrong-code](screenshots/desktop-15-pickup-wrong-code.png)
- [desktop-16-pickup-confirmed](screenshots/desktop-16-pickup-confirmed.png)
- [desktop-17-add-lot-dialog](screenshots/desktop-17-add-lot-dialog.png)
- [desktop-18-import-dialog](screenshots/desktop-18-import-dialog.png)
- [desktop-19-import-result](screenshots/desktop-19-import-result.png)
- [desktop-20-admin-overview](screenshots/desktop-20-admin-overview.png)
- [desktop-21-admin-stores](screenshots/desktop-21-admin-stores.png)
- [desktop-22-admin-accounts](screenshots/desktop-22-admin-accounts.png)
- [desktop-23-admin-ledger](screenshots/desktop-23-admin-ledger.png)
- [desktop-27-platform-settings](screenshots/desktop-27-platform-settings.png)
- [desktop-24-forgot-password](screenshots/desktop-24-forgot-password.png)
- [desktop-25-reset-password-missing-token](screenshots/desktop-25-reset-password-missing-token.png)
- [desktop-26-reset-password-token-error](screenshots/desktop-26-reset-password-token-error.png)
- [desktop-demo-01-home-chrome](screenshots/desktop-demo-01-home-chrome.png)
- [desktop-demo-02-guide](screenshots/desktop-demo-02-guide.png)
- [desktop-demo-03-login](screenshots/desktop-demo-03-login.png)
- [desktop-demo-04-admin-guide](screenshots/desktop-demo-04-admin-guide.png)
- [mobile-390-01-home](screenshots/mobile-390-01-home.png)
- [mobile-390-02-drawer](screenshots/mobile-390-02-drawer.png)
- [mobile-390-03-offers](screenshots/mobile-390-03-offers.png)
- [mobile-390-04-offer-detail-sticky](screenshots/mobile-390-04-offer-detail-sticky.png)
- [mobile-390-05-login](screenshots/mobile-390-05-login.png)
- [mobile-360-01-home](screenshots/mobile-360-01-home.png)
- [mobile-390-06-my-reservations](screenshots/mobile-390-06-my-reservations.png)
- [mobile-390-07-reservation](screenshots/mobile-390-07-reservation.png)
- [mobile-360-02-reservation](screenshots/mobile-360-02-reservation.png)
- [mobile-390-08-retailer-pickups](screenshots/mobile-390-08-retailer-pickups.png)
- [mobile-390-09-retailer-catalogue](screenshots/mobile-390-09-retailer-catalogue.png)
- [mobile-390-10-admin-overview](screenshots/mobile-390-10-admin-overview.png)
- [mobile-390-11-admin-ledger](screenshots/mobile-390-11-admin-ledger.png)
- [mobile-390-12-platform-settings](screenshots/mobile-390-12-platform-settings.png)

## Expected network responses

These non-2xx responses are deliberate and are excluded from the console-error assertion:

- guest /api/auth/refresh: HTTP 401 (52)
- wrong password login: HTTP 401 (1)
- invalid pickup code: HTTP 404 (1)
- invalid reset token: HTTP 400 (1)

## Browser errors

None recorded.

## Notes

- The walkthrough starts fresh API, production Vite and demo-mode Vite servers, and stops every process it spawned in a `finally` block (including on failure). Existing listeners on ports 8000 or 5173 fail fast unless `FLOORFINDER_REUSE_SERVERS=1`.
- The main flow runs with `VITE_DEMO_MODE=false`; the production UI check asserts no demo guide, role switcher or demo account cards.
- The demo-mode pass starts a second Vite server with `VITE_DEMO_MODE=true` and verifies demo guidance plus the admin reset control.
- Mobile checks run at 390x844 and 360x800 for guest, customer, retailer and admin routes, including drawer Escape handling, sticky actions and 44px tap targets.
- Test lots created by the walkthrough are deactivated before the admin API demo reset. Demo reset restores seed stock and clears reservations; it does not remove registered validation customers or inactive non-seed lots.
- The platform settings section changes hold minutes (30 -> 45 -> 30) and login attempts (5 -> 7 -> 5), verifies audit history, sets and clears a synthetic SMTP secret without exposing it in the DOM or API responses, checks Stripe secret configured state, and verifies a non-platform admin receives 403 and sees no Platform settings tab.
- Non-secret platform override rows restored to their defaults can remain marked Saved in panel because the platform settings API has no endpoint to clear non-secret overrides; the effective values match the seeded defaults.
- The validation non-platform admin account is suspended after the run. No secrets are written to this report.
