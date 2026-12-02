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
| `npm run dev` | Local dev server with hot reload |
| `npm test` | All tests (about 240), including 12 click-through flows and a crawl that taps every button two levels deep |
| `npm run lint` | Lint, including the ledger boundary (ADR-0002) |
| `npm run typecheck` | TypeScript check |
| `npm run check` | Lint, typecheck and tests together (run before every push) |
| `npm run build` | Typecheck, then build to `dist/` |
| `npm start` | Serves the built `dist/` with `server.mjs` (what Railway runs) |
| `python3 scripts/inline.py out.html` | After a build, packs `dist/` into one HTML file (this is the shareable demo) |

Run tests with `TZ=America/New_York` so dates match the shop's clock.

Demo staff PINs: owner 1111, manager 2222, counter 3333. To reset the sample shop, clear site data or bump `STORE_KEY` in `src/store.ts`.

## Deploy

Railway builds and serves `main`, using `railway.json`: `npm run build`, then `node server.mjs`, with a health check at `/healthz`. The server sends `noindex` so the demo stays out of search results; set `ALLOW_INDEXING=1` only once the shop's real domain goes live. CI (`.github/workflows/ci.yml`) runs typecheck, tests and build on every push and pull request.

## How it's built

React 19, TypeScript, Vite, Vitest. No server yet.

- `src/ledger/` is the core. Pure functions that take the shop's state and return a new one: `receiveBatch`, `createOrder`, `recordPayment`, `reserveForShow` and so on. Money is integer cents. Bad input throws `LedgerError`. Every change writes a history line. Each area has its own file and test file (`events.ts`, `membership.ts`, `singles.ts`, `dropDesk.ts`, `tax.ts`, `trades.ts`, `grading.ts`, `staff.ts` and more).
- `src/ledger/sample.ts` builds the sample shop with dates relative to today, so the demo always looks current.
- `src/ledger/assist.ts` is the assistant interface: named actions that Dot, Duet or Muse can call. Anything that moves money or stock, or contacts a customer, waits for a staff tap.
- `src/BackOffice.tsx` and `src/office/` are the back office screens.
- `src/Shelf.tsx` (Sealed page) and `src/shop/` are the public site. `src/shop/Polish.tsx` holds the home page pieces.
- `src/store.ts` loads and saves state. `src/catalog.ts` is the sample catalog and card art. `src/pricing.ts` reads free market prices (TCGdex for Pokémon, Scryfall for Magic).
- `src/test/` has a small stand-in DOM, a harness that clicks through the real app, `flows.test.tsx` (the 12 main flows) and `crawl.test.tsx`.
- `DESIGN-BAR.md` is the visual checklist every screen is graded against.

UI changes call ledger functions through `run(fn, toast)`, so a failed rule shows a message instead of breaking the page.

## What's real and what's sample

- **Real:** the ledger rules (cost per unit, holds, oversell blocks, returns, store credit, gift cards as money held, layaway, consignment splits, tax math, end of day), and free market prices where the card is on file.
- **Sample:** stock, prices, customers, the membership price and perks, events, restock reports and the map. North runs in test mode only.
- **Placeholders until the shop confirms:** address, phone, hours, sales tax setup (7%: PA 6% plus Allegheny 1%, to be confirmed by the shop's accountant).

## Next build steps

1. **Server and database.** Move the ledger onto a server (it's already pure functions, so it ports as is) with Postgres, real staff sign-in and PIN checks on the server.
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
