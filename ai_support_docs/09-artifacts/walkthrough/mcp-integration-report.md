# FloorFinder MCP live integration report

- **Generated:** 2026-12-27T01:33:55.514322+00:00
- **Status:** PASSED
- **API:** http://127.0.0.1:8000
- **Checks:** 19/19 passed
- **Transport:** MCP stdio server (`python -m floorfinder_mcp.server`) calling the live REST API
- **Note:** tokens are supplied through environment variables and are not recorded here.

## Checks

| # | Step | Check | Result |
| --- | --- | --- | --- |
| 1 | guest | read tools are registered | PASS |
| 2 | guest | write tools are hidden by default | PASS |
| 3 | guest | get_meta returns demo metadata | PASS |
| 4 | guest | search_offers returns the three sample offers and $2,200 / $110 quote | PASS |
| 5 | guest | get_offer returns 22 boxes and $2,090 balance | PASS |
| 6 | guest | authenticated tool without token returns a safe error | PASS |
| 7 | customer | write tools are registered when explicitly enabled | PASS |
| 8 | customer | get_my_profile returns the customer | PASS |
| 9 | customer | create_reservation creates FF-10245 with QR pass and pickup code | PASS |
| 10 | customer | get_reservation returns the owned hold | PASS |
| 11 | customer | customer token cannot use retailer inventory tool | PASS |
| 12 | retailer | retailer only sees the assigned store | PASS |
| 13 | retailer | inventory shows 30 on hand / 22 held / 8 available | PASS |
| 14 | retailer | update_stock keeps valid counts | PASS |
| 15 | retailer | mark_sold_out zeroes an unheld lot | PASS |
| 16 | retailer | confirm_sale completes FF-10245 and leaves 8 / 0 / 8 | PASS |
| 17 | admin | get_admin_overview shows $2,200 sale and $110 commission earned once | PASS |
| 18 | admin | reset_demo succeeds for admin | PASS |
| 19 | admin | reset restores Natural Oak to 30 available | PASS |
