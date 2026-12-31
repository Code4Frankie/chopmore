# Putting ChopMore online

Nothing here has been done yet. Each step uses your own accounts. Keep passwords and database addresses out of chat, email and the repo.

Work through `docs/LAUNCH.md` before real customers use it.

## 1. GitHub

1. Create a **private** repository called `chopmore`.
2. Push the code (commands are in the hand-off message).
3. Open **Actions** and wait for the checks to finish.
4. In **Settings > Rules > Rulesets**, protect `main`: require a pull request, and require the checks "API lint, tests and audit" and "Secret scan" to pass.

Two limits on private repositories:
- Protecting a branch may need a paid GitHub plan.
- "Code security scan" (CodeQL) needs GitHub Code Security. Without it that check fails. Either enable it, or turn that workflow off in Actions and note it in `decisions.md`.

## 2. MongoDB Atlas

1. Create a project and a cluster.
2. Create a database user for the API only, with **readWrite** on the `chopmore` database and nothing else. Use a long generated password.
3. Under **Network Access**, allow only the outbound addresses Render shows for your service. Avoid `0.0.0.0/0`, which lets anyone on the internet try to connect.
4. Copy the connection address. Put `/chopmore` after the host name.

Backups depend on your Atlas plan. Confirm yours has them before real customers use the app.

## 3. Render (API)

1. Choose **New > Blueprint** and pick the repository. Render reads `render.yaml`.
2. Check the region first. It cannot be changed later.
3. Render asks for these values. Leave the Termii and Paystack ones empty for now:
   - `MONGODB_URI`: the Atlas address
   - `CORS_ORIGINS`: your website address, for example `https://your-site.vercel.app`, with no slash at the end
4. After it deploys, check it from your terminal:

```bash
curl https://YOUR-API.onrender.com/health/ready
```

You want `"database":"ok"` and `"demoMode":false`.

### Make the first admin

Sign up on the website like any customer. Then, on your own computer, with `MONGODB_URI` in `api/.env` set to the live database for this one command:

```bash
cd api && npm run make-admin -- 08030000000
```

Use that person's phone number, then set `api/.env` back to your local database. They must sign in again. This needs your own address allowed in Atlas for a few minutes. Remove it afterwards.

### Open Ahmars Food

It is already there with its menu, waiting in Admin > Vendors. The website does not show it yet.

1. The owner signs up on the website. This must not be the admin's account, so use a different phone number.
2. Give them the kitchen, the same way you made the admin:

```bash
cd api && npm run set-owner -- ahmars-food 08030000000
```

3. The owner opens the Kitchen page and sets opening hours, delivery areas and fees in Settings.
4. An admin visits, then approves it in Admin > Vendors with the commission and Paystack subaccount.
5. The owner presses "Start taking orders".

### Texts (Termii)

In Render > Environment, set `TERMII_API_KEY`, `TERMII_BASE_URL` and `TERMII_SENDER`, then `SMS_PROVIDER` to `termii`. The first two are in your Termii dashboard. One-time codes use Termii's `dnd` route, which they must switch on for your account.

### Payments (Paystack)

1. Test with your Paystack **test** key first, on a separate test copy of the site, never the live one.
2. In Render, set `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYMENT_RECEIPT_EMAIL` (a ChopMore address), then `PAYMENT_PROVIDER` to `paystack`. ChopMore pays Paystack's fee out of its commission, so a kitchen's Sales page shows the share Paystack is told to send it. Cards from abroad cost more than local ones, and ChopMore covers the difference.
3. In Paystack, set the webhook address to `https://YOUR-API.onrender.com/payments/webhook`.
4. For each vendor, create a subaccount in Paystack and paste its `ACCT_` code when you approve them. Bank details stay in Paystack.

### Check the proxy setting

The API limits requests per visitor, so it must see each visitor's real address. `TRUST_PROXY_HOPS` tells it how many Render proxies to look past. It starts at 1 and is **not yet confirmed**. One Render user reported needing 3, so expect to raise it.

- Too low: many visitors share one limit and get "Too many tries".
- Too high: someone can fake their address and dodge the limit.

Test it after the first deploy:

1. From your phone on mobile data and your computer on Wi-Fi, open `/health` and look at the `RateLimit` response header. Each device should count down separately.
2. Then try to fool it. Run this a few times. The remaining count must keep falling:

```bash
curl -s -D - -o /dev/null -H "X-Forwarded-For: 1.2.3.$RANDOM" https://YOUR-API.onrender.com/health | grep -i ratelimit
```

Record the confirmed number in `decisions.md`.

## 4. Vercel (website)

1. Point the website at your API, then commit and push the two files it changes:

```bash
node scripts/set-api.mjs https://YOUR-API.onrender.com
```

2. Import the repository into Vercel.
3. Set **Root Directory** to `web`. Framework: Other. No build command.
4. After it deploys, check the security headers:

```bash
curl -sI https://YOUR-SITE.vercel.app | grep -i content-security-policy
```

The page tells search engines not to list it. Remove the `noindex` line in `web/index.html`, `web/vendor.html` and `web/sell.html` on launch day.

## Undoing a bad release

**Website:** Vercel > Deployments > pick the last good one > Promote to Production (Instant Rollback).

**API:** Render > your service > Events > pick the last good deploy > Rollback. Then undo the change in GitHub too, or the next deploy brings it back:

```bash
git revert COMMIT_ID
git push
```

**Database:** rolling back code does not undo database changes. Migrations must therefore only add things in one release, and remove old things in a later one. If data itself is damaged, restore from an Atlas backup.
