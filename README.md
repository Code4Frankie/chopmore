# ChopMore

Hygienic Food. More Choices. **Ci Ka Ƙoshi!**

A food marketplace connecting customers with restaurants, local kitchens and food vendors, starting in Lafia.

**Status: all phases built, not yet live.** It runs in practice mode on your computer: texts show on screen and payments are pretend. See `docs/LAUNCH.md` for what stands between this and real customers.

## What is where

| Folder or file | What it holds |
|---|---|
| `api/` | The API (Node, Express, MongoDB) |
| `web/` | The website (plain HTML and CSS). Never put `api/` or `docs/` inside it |
| `docs/OPERATIONS.md` | Day-to-day running, in plain language |
| `docs/LAUNCH.md` | Checklist before real customers |
| `docs/brand/` | Logo pack |
| `DEPLOY.md` | How to put it online and how to undo a bad release |
| `context.md`, `requirements.md`, `constraints.md`, `decisions.md` | What we are building and why |

## Run it on your computer

You need Node 22.13 or newer in the 22 series, and Docker Desktop. Run these from the repo root.

```bash
cp api/.env.example api/.env
docker compose up -d mongo
cd api
npm install
npm run migrate
npm run seed          # prints practice accounts and their password
npm run dev
```

In a second terminal:

```bash
curl http://localhost:4000/health/ready
```

You should see `"status":"ok"` and `"database":"ok"`.

To see the website, run this from the repo root in a second terminal, then open http://localhost:3000:

```bash
npx serve web
```

## Try the whole journey

Sign in with the practice accounts `npm run seed` printed. Use a private window for each person. Ahmars Food is open in practice mode with its real menu and prices. Its approval, commission and delivery fees there are examples only.

1. **Customer:** open Ahmars Food, add food, check out, press "Pretend to pay". Note the handover code.
2. **Owner:** open `/kitchen`, accept the order, mark it ready, send it with the rider.
3. **Rider:** open `/rider` and enter the customer's code.
4. **Customer:** leave a review or report a problem.
5. **Admin:** open `/admin` to approve vendors, answer reports and see sales.

## Tests

From `api/`:

```bash
npm run lint
npm test
```

The database and marketplace tests need a real database and are skipped without one. To include them on Mac, Linux or Git Bash:

```bash
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/chopmore-test npm test
```

Those tests empty the database they are given, so they only accept one whose name ends in `test`.

## Ahmars Food, the first kitchen

`npm run migrate` adds it with its menu and photos from `api/src/tenants/ahmars-food/`. On the live site it stays hidden until an admin records a hygiene visit. After that, change the menu on the Kitchen page, not in the code.

## Adding a route

Add it to `api/src/routes/marketplace.js` with an `access` level and an input check from `api/src/validators/`, then run `npm run docs` in `api/`. The tests fail if a route is missing from the API document, lets in a role it should not, or is public without being on the approved list.
