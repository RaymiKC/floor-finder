# Glossary

Shared vocabulary for FloorFinder docs, UI copy, tests, and agent reports. Use these terms consistently.

## Product and domain

| Term | Meaning |
| --- | --- |
| FloorFinder | Marketplace concept where shoppers reserve local flooring stock and stores honour holds at pickup |
| Lot | One store's stock of one flooring product, with price per sq ft, box coverage, and on-hand boxes |
| Offer | A lot quoted for a specific project area and waste allowance |
| Offer summary | Lot, store, price, and stock counts without project-specific totals |
| Offer quote | Offer summary plus required boxes, sqft with waste, total, deposit, balance, and flags |
| Box coverage | Square feet covered by one box, 25 sq ft in sample data |
| Waste allowance | Extra percent added to area for cuts and mistakes, 0 to 50 percent allowed, 0 to 20 offered in UI |
| Required boxes | `max(1, ceil(area * (1 + waste/100) / box coverage))` |
| Whole-box total | Required boxes times box coverage times price per sq ft, in CAD before tax |
| Deposit | 5 percent of whole-box total, rounded half-up to cents, paid online in the concept |
| Balance | Whole-box total minus deposit, paid in store at pickup |
| Pickup pass | Reservation view with reference, QR code, store, totals, and status |
| Reference | Unique reservation code in the form `FF-<number>`, starting `FF-10245` |
| QR payload | URL encoded in the pickup QR code: `https://floorfinder.ca/scan/<reference>` |
| Reserved | Active reservation state that holds stock |
| Completed | Sale confirmed at pickup. Stock decremented, hold released, commission earned |
| Cancelled | Reservation cancelled before pickup. Hold released, commission void |
| On hand | Total physical boxes recorded for a lot |
| Held | Boxes reserved by active `reserved` reservations |
| Available | On hand minus held, floored at 0 |
| Hold protection | Rule that stock edits and sold out cannot drop on hand below held boxes |
| Referral | Admin ledger entry for a reservation and its commission state |
| Commission | FloorFinder fee equal to the deposit, earned once when a sale completes |
| Commission states | `earned` on completed, `pending` on reserved, `void` on cancelled |
| Demo reset | Admin-only action that restores seed stock, clears reservations, and resets the sequence |
| Retailer store scope | A retailer account is bound to one store location and sees only that location |
| Demo role switcher | Pre-auth header control that switched customer, retailer, and admin views. Being replaced by login and role-aware navigation |

## Technical and ICM

| Term | Meaning |
| --- | --- |
| ICM | Interpretable Context Methodology. Folder structure and small routed docs that act as agent architecture |
| L0 to L5 | Progressive context layers: governance, navigation, agent instructions, workflows, task knowledge, detailed references |
| CONTEXT.md | Short router file in a folder, under 80 lines, listing what lives there and when to load it |
| One source of truth | Each fact has one owning file. Other files link to it |
| One-way reference | Broad to specific links. Children do not point back into parent routers |
| Gate | Exit criterion with evidence, for example G1 Scope or G7 Security review |
| Handoff | Written transfer of task state between agents using the handoff template |
| Artifact | Produced evidence such as a report, screenshot, or review stored under `09-artifacts/` |
| ADR | Architecture Decision Record under `05-architecture/decisions/` |
| Dummy database | Local PostgreSQL on `localhost:5434` for demo and agent testing, credentials via env vars only |
| MCP server | Adapter that exposes FloorFinder REST operations as MCP tools using bearer auth |
| Overseer | Agent role that decomposes work, delegates, reviews, evaluates, and integrates |
| Harness subagent type | Runner-level agent kind: `general-purpose`, `code-review`, `security-review`, `explore`, `research` |
| Verified | Observed in code, tests, output, or a produced artifact |
| In progress | Underway, not yet verified |
| Planned | Agreed target, not started |
| Proposed | Suggested, awaiting a decision |
