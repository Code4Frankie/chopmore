# ChopMore: requirements

Approved on 2026-12-31. Phases 0 to 7 are built. Phase 8 needs your live accounts: see `docs/LAUNCH.md`.

| Phase | What gets built | You can then... |
|---|---|---|
| 0 Foundation | Repo, CI checks, env handling, health check, seed data, docker-compose, DEPLOY.md | See an empty app running safely online |
| 1 Accounts and access | Sign-up and sign-in, roles (customer, vendor owner, vendor staff, rider, admin), vendor separation, audit log | Prove one vendor cannot see another's data |
| 2 Vendors and hygiene | Vendor application, hygiene checklist and evidence, admin approval, suspension, opening hours, delivery area | Approve your first real vendors |
| 3 Menus and discovery | Menus, photos, prices, sold-out switch, search, categories, public vendor pages | Share a vendor's menu link |
| 4 Cart and orders | One-vendor cart, checkout, order statuses, vendor order screen with alerts, cancellations | Run test orders end to end |
| 5 Payments and payouts | Online payment, webhooks, commission, vendor settlement, refunds, daily reconciliation | Take real money |
| 6 Delivery | Delivery fees, rider assignment, handover code, delivery status | Deliver orders with a clear trail |
| 7 Trust and support | Ratings after delivery only, complaints, hygiene reports, admin tools | Act on a bad vendor quickly |
| 8 Hardening and launch | Accessibility, load test, backup and restore drill, security review, launch checklist | Go live |

## Rules that shape the build
- A cart holds food from one vendor at a time in the first release.
- Prices and totals are always calculated by the API, never trusted from the browser.
- A vendor is not visible to customers until an admin has approved its hygiene check.
- An order is "paid" only after the payment provider confirms it to the API.

## Out of scope for the first release
- App Store and Google Play listings. Customers install the app from the homepage instead
- Wallets, stored balances and loyalty points
- Orders from several vendors in one cart
- Live rider map tracking
- ChopMore's own riders (vendors deliver with their own)
- Hausa translation of the screens (only the slogan is in Hausa so far)
- Cities outside Lafia (the data model supports them; the launch does not)
