# ChopMore: decisions

New decisions are added at the bottom with the date and the reason. "Proposed" becomes "Decided" only when you confirm it.

| Date | Decision | Reason | Status |
|---|---|---|---|
| 2026-12-31 | Name: ChopMore. Slogan: Hygienic Food. More Choices. Hausa line: Ci Ka Ƙoshi! | Owner's brief | Decided |
| 2026-12-31 | Launch city: Lafia, then Northern Nigeria | Owner's brief | Decided |
| 2026-12-31 | Stack: Node, Express, Mongoose, MongoDB Atlas; plain HTML, CSS and JS; Render and Vercel | Owner's default stack | Decided |
| 2026-12-31 | Logo v1.0: spoon-shaped C holding the m, lowercase wordmark | Shows food without words, stays readable at 16 px, prints in one colour | Decided |
| 2026-12-31 | Colours: orange #CB460E, brown #34130A, gold #FFC845, cream #FFF3E4 | Keeps the orange of the first logo, slightly deeper so white text is readable on it | Decided |
| 2026-12-31 | Both slogans set in Verdana (regular for the English line, bold for the Hausa line). The chopmore name keeps its own drawn letters | Owner's request | Decided |
| 2026-12-31 | Phase plan approved. Phase 0 started | Owner's approval in chat | Decided |
| 2026-12-31 | Node 22 for now; move to a newer long-term version before Node 22 support ends in April 2027 | It is the version the code was run on | Decided |
| 2026-12-31 | Security headers are written in our own small file instead of adding helmet | The API only returns JSON, so it needs six headers, not a package | Proposed |
| 2026-12-31 | Joi is added in Phase 1 with the first form | Phase 0 takes no input from users | Decided |
| 2026-12-31 | Render file says free plan, Frankfurt | No paid service without your approval. The region cannot be changed later, so confirm it before creating the service | Proposed |
| 2026-12-31 | Build all phases in one day | Owner's request | Decided |
| 2026-12-31 | Sign in with phone and password; a texted code only at sign-up and reset | Keeps SMS costs down | Assumed, please confirm |
| 2026-12-31 | Vendors deliver with their own riders and keep the delivery fee | No rider fleet needed to launch | Assumed, please confirm |
| 2026-12-31 | ChopMore earns a commission on food only, set per vendor at approval | No rate was given, so none is built in | Assumed, please confirm |
| 2026-12-31 | Paystack split payments; Termii for texts. Both stay off until you connect your own accounts | ChopMore never holds vendors' money | Assumed, please confirm |
| 2026-12-31 | Hygiene approval lasts 180 days; order details are removed after 30 days | Suggested in constraints.md | Assumed, please confirm |
| 2026-12-31 | Passwords use scrypt, built into Node, instead of bcrypt or argon2 | Strong, and one less package to trust | Assumed, please confirm |
| 2026-12-31 | jose added for sign-in tokens | Widely used, no dependencies | Assumed, please confirm |
| 2026-12-31 | Photos are small JPEGs kept in the database, rebuilt without hidden details. No virus scan | Avoids a paid storage account at launch. Move to a storage provider when they grow | Assumed, please confirm |
| 2026-12-31 | The mobile app is installed from the homepage (a web app), not from an app store | Owner wants any phone to download it from the homepage. iPhones do not allow other kinds of app from a website | Decided |
| 2026-12-31 | Ahmars Food is the first kitchen, added automatically and shown first | Owner's request | Decided |
| 2026-12-31 | On the live site Ahmars Food still needs a recorded hygiene visit before customers see it | Its page shows the date the check was passed, so the date must be real | Assumed, please confirm |
| 2026-12-31 | Delivery is a flat fee per area, not ₦600 per km as on the Ahmars Food site | ChopMore has no maps yet. The owner sets a fee for each area | Assumed, please confirm |
| 2026-12-31 | An approved kitchen's new name waits for an admin. Only owners see sales, not staff | Stops a checked kitchen posing as another business, and keeps earnings private | Assumed, please confirm |
| 2026-12-31 | ChopMore pays Paystack's fee from its commission, and keeps at least the local fee on every order | Owner asked for the best choice. Kitchens see a clear figure, and small local orders do not lose money. Cards from abroad can still cost more than the commission | Decided |

## Accounts and domains
Names only. Never put passwords or keys in this file.
- Domain: **[FILL IN]**
- GitHub repo: **[FILL IN]**
- Payment provider: **[FILL IN]**
- SMS provider: **[FILL IN]**
- Email provider: **[FILL IN]**
