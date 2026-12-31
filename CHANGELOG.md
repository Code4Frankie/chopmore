# Changelog

## v2.5 (2026-12-31): clear earnings

Changed
- ChopMore pays Paystack's fee, so a kitchen's Sales page shows the share Paystack is told to send it
- Commission is never less than Paystack's local fee, so small local orders do not lose money. Cards from abroad can still cost more
- The admin Money page shows payment fees and what ChopMore keeps, using Paystack's real fee when known

Removed
- The PAYSTACK_FEE_PAID_BY setting

## v2.4 (2026-12-31): more for kitchens

Added
- Sales page for owners: today, 7 days and 30 days, day by day, and most ordered dishes
- Owners can reply to reviews, and customers see the reply
- Owners can change their business name. Once approved, an admin must accept the new one

## v2.3 (2026-12-31): Ahmars Food, the first kitchen

Added
- Ahmars Food with 12 dishes, prices and photos, added by `npm run migrate`
- "Hungry? Start here" on the home page: dishes with photos and prices
- A food photo in the home page banner on computers
- `npm run set-owner`, to give a kitchen to someone who has signed up

Changed
- Practice mode uses Ahmars Food instead of the made-up Practice Kitchen
- Menus show main meals first and drinks near the end

## v2.2 (2026-12-31): install the app from the homepage

Added
- "Get the app" on the homepage, with a real install button on Android and computers, and clear steps for iPhones
- `/app` page to share on flyers and WhatsApp
- A back button inside the installed app, and a "My orders" shortcut when the icon is held down

Not done yet
- Installing and paying have not been tried on real phones. See `docs/LAUNCH.md`
- The app cannot send notifications while it is closed

## v2.1 (2026-12-31): desktop screens

Added
- Layouts for tablets and computers on every page. Phones keep their own layout
- Menu page: the cart stays beside the menu
- Checkout and order pages: two columns
- Kitchen: a board with New, Preparing, Ready and On the way
- Kitchen and admin: a side menu

Changed
- On phones, kitchen orders are now grouped by step

## v2.0 (2026-12-31): phases 1 to 7

Added
- Accounts: sign-up with a texted code, sign-in, password reset, account deletion, roles
- Vendors: applications, hygiene approval that expires after 180 days, suspension, opening hours, delivery areas, team invitations
- Menus with photos, sold-out switch, and search by dish or vendor
- Orders: cart, checkout, kitchen screen with sound, rider screen, handover code
- Payments through Paystack split payments, with refunds, late and double payment handling, and sales reports
- Reviews, customer reports, admin screens, activity log and alerts
- Practice mode for the whole journey, with no real texts or money
- Fixes for all 14 points from a separate security review, mostly missed payments, suspended kitchens, old sign-ins and account lock-outs
- Offline page, privacy notice (draft), API document for every route, launch checklist

Changed
- The practice data is now a full kitchen with four practice accounts
- Database filters no longer use Mongoose's sanitizeFilter, which would have broken our own filters. Joi checks every input instead

Not done yet
- Never run against real MongoDB, Jest, Joi, Termii or Paystack. See `docs/LAUNCH.md`
- Phase 8 items that need your live accounts: speed test, backup drill, proxy check


## v1.2 (2026-12-31): Phase 0, foundation

Added
- API that starts safely, with health checks at `/health` and `/health/ready`
- Checks that stop the API starting with missing secrets, open website lists, or demo mode in production
- One error shape with plain-language messages
- Logs that can only hold approved fields, and an audit trail that refuses personal data
- Request limits, security headers and a strict list of websites allowed to call the API
- Access rule on every route, with a test that lists every public route
- Migrations (adds Lafia, closed until launch) and practice data marked as test data
- "Opening soon" website with the approved logo and slogans
- Fixes from a separate security review: safer crash logs, audit entries written before changes, bulk edits to the audit trail blocked, browser permission checks counted in the request limit
- GitHub checks, Docker setup, Render and Vercel settings, README, DEPLOY and OPERATIONS guides

Not done yet
- `api/package-lock.json` must be created by running `npm install` once with internet access
- The five database tests have not been run
- `TRUST_PROXY_HOPS` must be confirmed on Render
- GitHub Actions use version tags; pin them to exact commits in the final hardening phase

Next: Phase 1, accounts and access.

## v1.1 (2026-12-31)
- Both slogans set in Verdana

## v1.0 (2026-12-31)
- Logo pack and the four input files
