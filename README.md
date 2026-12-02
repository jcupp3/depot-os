# Depot OS

Store system and website for Card Depot 412: stock and cost ledger, counter register, singles and slabs, Whatnot shows, events, the Lounge membership, the Drop Desk, and the public shop site. Card payments run on North.

This is a working demo. Everything runs in the browser on sample data saved in localStorage. Nothing is charged, sent or posted.

**Start here:**
- [PLAN.md](PLAN.md): the build plan (stack, monthly costs, features, daily processes, phases).
- [BACKLOG.md](BACKLOG.md): the ordered work list, each item with what "done" looks like. Work it top to bottom.
- [CHANGELOG.md](CHANGELOG.md): log every change that lands, newest first.
- [COLLAB.md](COLLAB.md): how Codex and Claude Code split the work, the mailbox in `docs/mailbox/`, claims in `docs/CLAIMS.md`, and merge rules.
- [DESIGN-BAR.md](DESIGN-BAR.md): the visual checklist every screen is graded against.
- `docs/prompts/`: the prompts that start each agent's session.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev
```

Then open the address Vite prints. The page has two halves: **The Shelf** (the public site) and **Back office** (the counter and the owner's screens).

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server for the site, with hot reload (demo mode, no server needed) |
| `npm run dev:server` | The API server with reload (`tsx watch`). Set `DATABASE_URL` to use Postgres |
| `npm test` | All unit and app tests (about 300). Database tests skip unless `DATABASE_URL` is set |
| `npm run db:up` | Start a local Postgres 16 in Docker (`docker-compose.yml`) |
| `npm run test:db` | The Postgres tests. Needs `DATABASE_URL` pointing at a database whose name contains `test`; it wipes it |
| `npm run e2e` | Playwright browser tests (checkout, trade-in, Lounge join, close-of-day count) on desktop and phone sizes, against the built server. Run `npm run build` first |
| `npm run lint` | Lint, including the layer boundaries (ADR-0002, ADR-0004) |
| `npm run typecheck` | TypeScript check of the app and the server |
| `npm run check` | Lint, typecheck and tests together (run before every push) |
| `npm run build` | Typecheck, then build the site to `dist/` and the server to `dist-server/` |
| `npm start` | Runs the built server (what Railway runs): the site, `/healthz`, and the API |
| `npm run migrate` | Apply database migrations with the built CLI (Railway runs this before each deploy) |
| `python3 scripts/inline.py out.html` | After a build, packs `dist/` into one HTML file (this is the shareable demo) |

Local Postgres in two commands:

```
npm run db:up
DATABASE_URL=postgres://depot:depot@localhost:5432/depot_test SEED=sample npm run dev:server
```

Run tests with `TZ=America/New_York` so dates match the shop's clock.

Demo staff PINs: owner 1111, manager 2222, counter 3333. To reset the sample shop, clear site data or bump `STORE_KEY` in `src/store.ts`.

## Deploy

Railway builds and serves `main`, using `railway.json`: `npm run build`, then `node dist-server/cli.js migrate` before each deploy, then `node dist-server/main.js`, with a health check at `/healthz`. Without `DATABASE_URL` the server serves the demo site only and the API answers 503, so the demo keeps working before Postgres is added.

Server settings (Railway variables; none are secrets except what North will need later):

| Variable | Default | Means |
| --- | --- | --- |
| `DATABASE_URL` | none | Railway Postgres. Turns on the API |
| `SEED` | `empty` | What a brand-new database starts with: `empty`, or `sample` (the demo shop, with demo PINs) |
| `PAYMENTS_PROVIDER` | `fake` | `fake`, or `north` (sandbox only, needs `NORTH_ENV=sandbox`; not built until North sends API access) |
| `ALLOW_INDEXING` | `0` | `1` lets search engines index the site. Flip it, and `public/robots.txt`, only when the shop's domain goes live |

Health: `/healthz` (process up), `/readyz` (database reachable and migrations current), `/api/health` (JSON). API description: `/api/openapi.json`.

First staff member on an empty database (Railway shell): `STAFF_PIN=<4-8 digits> node dist-server/cli.js add-staff "Name" owner`. The PIN is stored only as a scrypt hash.

CI (`.github/workflows/ci.yml`) runs on every push and pull request: lint, typecheck, tests, build and a server start check; the Postgres tests against a `postgres:16` service; and the Playwright browser tests.

## How it's built

React 19, TypeScript, Vite, Vitest; Node 22, Hono and Postgres on the server. The target architecture is ADR-0004; the domain model is `docs/domain.md`.

- `src/ledger/` is the core. Pure functions that take the shop's state and return a new one: `receiveBatch`, `createOrder`, `recordPayment`, `reserveForShow` and so on. Money is integer cents. Bad input throws `LedgerError`. Every change writes a history line. `commands.ts` is the one way to write: `runCommand(state, { name, input }, { at, by })`, used by the browser and the server alike.
- `src/contract/` is the shared contract in zod: every entity, every command input a client may send, the payments adapter types and the API. Locked to the ledger's types by compile-time tests.
- `src/api/` is the typed API client. Screens reach the server only through it.
- `server/` is the API: `app.ts` (routes), `ledgerStore.ts` (the journal + snapshot transaction, ADR-0006), `commands.ts` (card payments through the adapter, then the ledger), `auth.ts` (staff PINs and sessions), `payments/` (adapter, fake, North sandbox stub), `db/` (pool, migrations, read tables), `migrations/` (numbered SQL, never edited once merged).
- `src/ledger/sample.ts` builds the sample shop with dates relative to today, so the demo always looks current.
- `src/ledger/assist.ts` is the assistant interface: named actions that Dot, Duet or Muse can call. Anything that moves money or stock, or contacts a customer, waits for a staff tap.
- `src/BackOffice.tsx` and `src/office/` are the back office screens.
- `src/Shelf.tsx` (Sealed page) and `src/shop/` are the public site. `src/shop/Polish.tsx` holds the home page pieces.
- `src/store.ts` loads and saves state and offers `dispatch(command)`. `src/catalog.ts` is the sample catalog and card art. `src/pricing.ts` reads free market prices (TCGdex for Pokémon, Scryfall for Magic).
- `src/test/` has a small stand-in DOM, a harness that clicks through the real app, `flows.test.tsx` (the 12 main flows) and `crawl.test.tsx`.
- `DESIGN-BAR.md` is the visual checklist every screen is graded against.

UI changes call `dispatch({ name, input })` (or, in older screens, ledger functions through `run(fn, toast)`), so a failed rule shows a message instead of breaking the page.

## What's real and what's sample

- **Real:** the ledger rules (cost per unit, holds, oversell blocks, returns, store credit, gift cards as money held, layaway, consignment splits, tax math, end of day), and free market prices where the card is on file.
- **Sample:** stock, prices, customers, the membership price and perks, events, restock reports and the map. North runs in test mode only.
- **Placeholders until the shop confirms:** address, phone, hours, sales tax setup (7%: PA 6% plus Allegheny 1%, to be confirmed by the shop's accountant).

## Next build steps

1. **Server and database.** The server, Postgres schema, staff sign-in and command API are in place. Next: the demo switches to the API with one setting, and screens move to `dispatch` (BACKLOG 41, 59).
2. **North live.** Connect the North terminal and online checkout, and pull North's reporting so end of day matches each charge and fills in the fees.
3. **Website sales tax.** The Sealed page checkout still charges without tax. The fix is written up in `DOT-UPDATE.md`; after it lands, turn on `policies.tax.webOrders` in `sample.ts`. Same change renames "Collectors Club" to "Lounge" on that page.
4. **Card Depot's real data.** Import their current stock and costs, their existing membership (price, perks, members), hours, address and logo.
5. **Whatnot.** Import show sales from Whatnot's export so held stock settles itself.
6. **Customer texts.** Hook drafts in Marketing to a texting service, sending only to people who opted in, after staff approve.
7. **Domain.** The demo runs on Railway now; point the shop's domain at it once they pick one.

## Ground rules for anyone building on it

- Payments are North only.
- Nothing goes live, charges, or contacts a customer without the owner's say.
- Run `npm test` before every build. The flows and crawl tests catch broken buttons.
- Copy stays short and plain.
