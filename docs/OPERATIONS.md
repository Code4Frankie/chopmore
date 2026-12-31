# Running ChopMore

For whoever looks after ChopMore day to day. No technical knowledge needed for most of it.

## Is it working?

Open these in a browser, using your own API address:

| Address | Good answer | If not |
|---|---|---|
| `/health` | `"status":"ok"` | The API is down. Check Render > Logs |
| `/health/ready` | `"database":"ok"` | The API runs but cannot reach the database. Check Atlas status and Network Access |

On Render's free plan, the first visit after a quiet spell can take about a minute.

`"demoMode"` must be `false` on the live site. If it is `true`, set `DEMO_MODE` to `false` in Render straight away.

## Common problems

**The API will not start, and the log lists settings to fix.** Correct the named settings in Render > Environment. The log never shows their values.

**The log says "api could not start".** Usually the database address is wrong, or Atlas is blocking Render. The reason is not written out because it could contain the password.

**Someone reports an error.** Ask for the time it happened. Each answer from the API also carries a reference called `X-Request-Id`. Search for it in the Render logs.

**"Too many tries".** One address sent more than the limit in a minute. If many customers see it at once, see "Check the proxy setting" in `DEPLOY.md`.

## Every day

Open `/admin`. **Today** shows vendors waiting, refunds needing help, and whether Lafia is open.

**Reports.** Read hygiene reports first. If food may be unsafe, suspend the vendor, then investigate. Your reply is sent when you press "Reply and close".

**Refunds needing help.** Money > Refunds not finished. "Failed" means three tries did not work. Check the payment in Paystack, make sure your balance can cover it, then press "Try again".

## Approving a vendor

1. Visit the kitchen. Tick only what you saw yourself.
2. Create the vendor's subaccount in Paystack and paste the `ACCT_` code.
3. Enter the agreed commission. It applies to food, not delivery. ChopMore pays Paystack's fee out of it, and never keeps less than that fee.

Approval lasts 180 days. After that the vendor disappears from the site until you record a new visit. Vendor pages show the date you checked.

**New names.** An approved kitchen can ask to change its name. It waits in Vendors > New names. Check it is the same business, and not copying another one, before you accept.

**Suspending** hides a vendor at once. Orders the kitchen has not started are cancelled and refunded. Food already being made is left for you to judge: cancel those orders too if the food may be unsafe.

## Problems with an order

Ask for the order number, such as `CM-ABCD2345`, then use Orders in admin.

- **Paid, but the order still waits for payment.** It corrects itself within about 15 minutes. If not, look it up in Paystack.
- **Five wrong handover codes.** The code stops working. Phone the customer. If they have the food, press "Mark as completed".
- **Customer wants their money back after the kitchen started.** Agree it with the vendor, then "Cancel and refund".
- **Payment of the wrong amount.** Listed in Money. The kitchen did not get the order. Find it in Paystack and refund it there.
- **Paid twice.** The second payment is refunded automatically.

Every time an admin opens an order, it is recorded.

## Stop everything

"Close Lafia" on the Today page stops all new orders at once. Orders already placed continue.

## Alerts

These appear in the Render logs. Set up an email for any line containing `alert:`

- one account is under attack, or the daily limit for texts was reached
- many failed sign-ins, or many codes requested: someone may be attacking accounts
- a refund needs help
- a payment amount does not match its order: treat as possible fraud
- a hygiene complaint needs checking
- a role was given or removed, or an admin was added: check you expected it

## Closing an account

Customers delete their own on the Account page. For a vendor owner, finish their orders and payouts first, then ask your developer.

## Practice data

Only for your own computer or a demo site.

- Add: `npm run seed`
- Remove: `npm run seed:clear`

Both refuse to run unless `DEMO_MODE=true`. Removing touches only records marked as test data, and closes Lafia.

## Privacy rules for everyone

- Logs hold references, never names, phone numbers, addresses or messages.
- Never paste customer details into GitHub, Render, chat or email.
- If a password or key is ever shared by mistake, replace it at once. Deleting the message is not enough.

## If you think there has been a security problem

1. Write down what you saw and when.
2. Change the database password in Atlas, then update `MONGODB_URI` in Render.
3. Save the Render logs before they expire.
4. Speak to a lawyer quickly. Nigerian data protection law sets deadlines for reporting some breaches.
