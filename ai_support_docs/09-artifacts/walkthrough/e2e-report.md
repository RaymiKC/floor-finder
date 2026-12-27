# FloorFinder Playwright walkthrough report

- **Generated:** 2026-12-26T20:32:41.375Z
- **Status:** PASSED
- **Duration:** 68.5 s
- **Browser:** 159.0.8154.113
- **Frontend:** http://127.0.0.1:5173
- **API:** http://127.0.0.1:8000
- **Checks:** 64/64 passed

## Checks

| # | Step | Check | Result |
| --- | --- | --- | --- |
| 1 | Page 1 - Public home and demo guide | public search landing renders | PASS |
| 2 | Page 1 - Public home and demo guide | guest header shows Sign in | PASS |
| 3 | Page 1 - Public home and demo guide | sample search defaults are loaded | PASS |
| 4 | Page 1 - Public home and demo guide | demo guide opens | PASS |
| 5 | Page 1 - Public home and demo guide | guest sees reset restricted to Admin | PASS |
| 6 | Page 1 - Search validation and submit | empty area is rejected with inline validation | PASS |
| 7 | Page 2 - Compare offers, sorting and navigation | three matching offers are shown | PASS |
| 8 | Page 2 - Compare offers, sorting and navigation | Natural Oak is the lowest whole-box total at $2,200 | PASS |
| 9 | Page 2 - Compare offers, sorting and navigation | sort by most stock moves Smoked Walnut first | PASS |
| 10 | Page 2 - Compare offers, sorting and navigation | sort by lowest total restores Natural Oak first | PASS |
| 11 | Page 3 - Offer detail as guest and login redirect | reserve screen shows 22 boxes, $2,200 total and $110 deposit | PASS |
| 12 | Page 3 - Offer detail as guest and login redirect | balance and coverage are shown | PASS |
| 13 | Page 4 - Login page, failed login, customer sign-in | three demo role cards are shown | PASS |
| 14 | Page 4 - Login page, failed login, customer sign-in | demo customer email is visible | PASS |
| 15 | Page 4 - Login page, failed login, customer sign-in | wrong password shows a generic error | PASS |
| 16 | Page 4 - Login page, failed login, customer sign-in | customer session is shown in the header | PASS |
| 17 | Page 4 - Login page, failed login, customer sign-in | signed-in customer sees the reserve button | PASS |
| 18 | Page 5 - Reserve and pickup pass | pickup pass shows FF-10245 and the full price breakdown | PASS |
| 19 | Page 5 - Reserve and pickup pass | pickup pass renders a QR code | PASS |
| 20 | Page 6 - Customer-to-retailer role switch login | role switch explains the session replacement | PASS |
| 21 | Page 7 - Retailer inventory and assigned store | retailer is scoped to the assigned store | PASS |
| 22 | Page 7 - Retailer inventory and assigned store | retailer session is shown in the header | PASS |
| 23 | Page 7 - Retailer inventory and assigned store | retailer sees the active FF-10245 hold | PASS |
| 24 | Page 7 - Retailer inventory and assigned store | Natural Oak starts at 30 on hand / 22 held / 8 available | PASS |
| 25 | Page 7 - Retailer pickup pass role actions | retailer pickup pass hides the customer cancel action | PASS |
| 26 | Page 7 - Retailer edit quantity and held-stock protection | valid quantity edit updates on hand and available counts | PASS |
| 27 | Page 7 - Retailer edit quantity and held-stock protection | quantity below held boxes is rejected | PASS |
| 28 | Page 7 - Retailer edit quantity and held-stock protection | quantity restored to 30 on hand / 22 held / 8 available | PASS |
| 29 | Page 7 - Retailer mark sold out on Coastal Oak | sold-out confirmation opens | PASS |
| 30 | Page 7 - Retailer mark sold out on Coastal Oak | sold-out lot shows zero stock and Sold out | PASS |
| 31 | Page 7 - Simulated QR scan and confirm sale | scan modal shows FF-10245 with sale value | PASS |
| 32 | Page 7 - Simulated QR scan and confirm sale | sale confirmation releases the hold and leaves 8 / 0 / 8 | PASS |
| 33 | Page 7 - Simulated QR scan and confirm sale | completed reservation appears in recent activity | PASS |
| 34 | Page 8 - Admin referral earnings | admin KPI cards show $2,200 in completed sales and $110 commission earned | PASS |
| 35 | Page 8 - Admin referral earnings | FF-10245 referral row is Completed and Earned | PASS |
| 36 | Page 8 - Admin referral earnings | admin ledger contains one referral | PASS |
| 37 | Page 8 - Admin pickup pass role actions | admin pickup pass hides the customer cancel action | PASS |
| 38 | API function - idempotent confirmation does not double-count commission | repeat confirm returns 200 | PASS |
| 39 | API function - idempotent confirmation does not double-count commission | commission stays $110 and sales stay $2,200 after repeat confirm | PASS |
| 40 | API function - idempotent confirmation does not double-count commission | admin page still shows one referral and $110 after reload | PASS |
| 41 | Page 9 - Admin demo guide and reset | Admin sees the demo reset control | PASS |
| 42 | Page 9 - Admin demo guide and reset | reset signs the admin out | PASS |
| 43 | Page 9 - Admin demo guide and reset | reset restores Natural Oak stock to 30 available | PASS |
| 44 | Page 9 - Admin demo guide and reset | reset restores Coastal Oak stock to 60 | PASS |
| 45 | Page 10 - Customer self-registration and sign out | new customer is registered and signed in | PASS |
| 46 | Page 10 - Customer self-registration and sign out | sign out returns the header to guest state | PASS |
| 47 | Page 11 - Route guard and role enforcement | guest visiting /admin is redirected to login | PASS |
| 48 | Page 11 - Route guard and role enforcement | customer attempting /admin sees the access-restricted screen | PASS |
| 49 | Page 11 - Route guard and role enforcement | Switch account opens role sign-in with explanation | PASS |
| 50 | Page 12 - Swagger UI with OAuth2 authorization | Swagger UI loads | PASS |
| 51 | Page 12 - Swagger UI with OAuth2 authorization | Authorize control is present | PASS |
| 52 | Page 12 - Swagger UI with OAuth2 authorization | Swagger OAuth2 password form submitted | PASS |
| 53 | Page 12 - Swagger UI with OAuth2 authorization | authorized Swagger Execute returns 200 | PASS |
| 54 | Page 12 - Swagger UI with OAuth2 authorization | Swagger response shows live admin referral metrics | PASS |
| 55 | Mobile pass - complete sample flow | mobile login: no horizontal overflow (390 <= 390) | PASS |
| 56 | Mobile pass - complete sample flow | mobile home: no horizontal overflow (390 <= 390) | PASS |
| 57 | Mobile pass - complete sample flow | mobile offers: no horizontal overflow (390 <= 390) | PASS |
| 58 | Mobile pass - complete sample flow | mobile reserve: no horizontal overflow (390 <= 390) | PASS |
| 59 | Mobile pass - complete sample flow | mobile reservation: no horizontal overflow (390 <= 390) | PASS |
| 60 | Mobile pass - complete sample flow | mobile retailer: no horizontal overflow (390 <= 390) | PASS |
| 61 | Mobile pass - complete sample flow | mobile admin: no horizontal overflow (390 <= 390) | PASS |
| 62 | Mobile pass - complete sample flow | mobile admin shows completed FF-10245, $2,200 sale and $110 commission | PASS |
| 63 | Mobile pass - complete sample flow | mobile admin reset restores clean state and signs out | PASS |
| 64 | Final console check | no browser console errors () | PASS |

## Screenshots

- [01-public-home](screenshots/01-public-home.png)
- [02-offers](screenshots/02-offers.png)
- [03-offer-detail-guest](screenshots/03-offer-detail-guest.png)
- [04-login](screenshots/04-login.png)
- [05-offer-detail-customer](screenshots/05-offer-detail-customer.png)
- [06-reservation](screenshots/06-reservation.png)
- [07-login-switch](screenshots/07-login-switch.png)
- [08-retailer-hold](screenshots/08-retailer-hold.png)
- [09-edit-protected](screenshots/09-edit-protected.png)
- [10-retailer-coastal-soldout](screenshots/10-retailer-coastal-soldout.png)
- [11-scan-modal](screenshots/11-scan-modal.png)
- [12-retailer-sold](screenshots/12-retailer-sold.png)
- [13-admin-referrals](screenshots/13-admin-referrals.png)
- [14-demo-guide-admin](screenshots/14-demo-guide-admin.png)
- [15-home-after-reset](screenshots/15-home-after-reset.png)
- [16-register](screenshots/16-register.png)
- [17-forbidden](screenshots/17-forbidden.png)
- [18-swagger](screenshots/18-swagger.png)
- [19-swagger-authorized](screenshots/19-swagger-authorized.png)
- [20-mobile-login](screenshots/20-mobile-login.png)
- [21-mobile-home-customer](screenshots/21-mobile-home-customer.png)
- [22-mobile-offers](screenshots/22-mobile-offers.png)
- [23-mobile-reserve](screenshots/23-mobile-reserve.png)
- [24-mobile-reservation](screenshots/24-mobile-reservation.png)
- [25-mobile-retailer](screenshots/25-mobile-retailer.png)
- [26-mobile-admin](screenshots/26-mobile-admin.png)

## Browser errors

None recorded.
