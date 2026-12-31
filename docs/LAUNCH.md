# Before real customers

Tick these in order. Each one protects someone's money, health or privacy.

## Prove it works

- [ ] `npm test` passes on your computer with the database running
- [ ] All GitHub checks are green
- [ ] You have done the whole journey in README.md yourself, on a real phone
- [ ] The app installs from the homepage on a real Android phone and a real iPhone
- [ ] In the installed app on both, paying with Paystack brings the customer back to their order
- [ ] A vendor who has never seen it can take an order without your help
- [ ] Termii: a real code arrives on MTN, Airtel, Glo and 9mobile
- [ ] Paystack **test** mode: pay, cancel and refund, on a separate test copy
- [ ] Paystack confirms in writing **who pays when a split payment is refunded**. Their guide does not say. If it all comes from ChopMore's balance, agree with vendors how you get their share back
- [ ] Vendor agreements say it plainly: ChopMore keeps the agreed percent of food, or the payment fee if that is more
- [ ] Paystack's prices still match `paymentFee` in `api/src/services/paymentProvider.js`
- [ ] After the first real orders, a kitchen's Sales page matches what reached its bank
- [ ] One real order with your own money, refunded, before anyone else pays

## Protect it

- [ ] Paid Render plan, so the API does not sleep during orders
- [ ] Vercel plan that allows business use
- [ ] Atlas plan with backups. Restore one into an empty database and check an order is there
- [ ] `TRUST_PROXY_HOPS` confirmed (see DEPLOY.md)
- [ ] An alert email for log lines containing `alert:`
- [ ] A free uptime monitor on `/health/ready`
- [ ] `DEMO_MODE` is `false` and `/health` agrees
- [ ] Two-step sign-in on GitHub, Render, Vercel, Atlas, Paystack and Termii
- [ ] A speed test on the live setup, on a normal phone with mobile data

## Get it checked by a qualified person

- [ ] Privacy notice (`web/privacy.html`), including the three [YOUR ...] gaps and data held outside Nigeria
- [ ] Whether you must register with the Nigeria Data Protection Commission
- [ ] Customer terms, refund rules, and vendor agreements covering commission, refunds and food safety
- [ ] What you may claim with "Hygienic Food", and how you prove it
- [ ] Food business permits vendors need in Lafia
- [ ] Company registration, tax, and the ChopMore name and logo as trademarks

## Be ready for people

- [ ] A phone number or WhatsApp for customers who need help. **The site does not show one yet**
- [ ] Someone responsible for reports every day, including weekends
- [ ] A written plan for a food-poisoning report: suspend, call the customer, visit, record
- [ ] Ahmars Food: owner added, hygiene visit recorded, opening hours, delivery fees and commission set
- [ ] Ahmars Food: prices match its own website, and you have decided which site takes its orders
- [ ] You have the right to use every food photo on the site
- [ ] Hygiene visits done for your other first vendors

## On the day

- [ ] Remove the `noindex` lines (see DEPLOY.md)
- [ ] Press "Open Lafia for orders" in admin
- [ ] Start with a few vendors and a small area, and watch every order for the first week
