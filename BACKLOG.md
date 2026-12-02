# Depot OS backlog

The ordered work list for the live demo and the build toward the real system. Work top to bottom. Each item says what "done" looks like. The full plan is in [PLAN.md](PLAN.md).

## How to work this list

- Work on a branch (for example `codex/polish`). `main` is what Railway serves, so keep it deployable.
- Before every commit: `npm run typecheck`, `TZ=America/New_York npm test`, `npm run build`. All green, every time. Don't skip, delete or loosen a test to get green; fix the code, or fix a test only when the test itself is wrong and say why in the commit.
- Add a line to [CHANGELOG.md](CHANGELOG.md) for each item you finish, and tick it here (`[x]`).
- If you change sample data or the shape of saved state, bump `STORE_KEY` in `src/store.ts` so old browsers start fresh.
- Ground rules from the plan hold for every item: payments are North only (no other processor, not even as an option); nothing live, no real card charges, no real texts or emails; no API keys or real customer data in the repo; address and phone stay placeholders (`src/shop/storeInfo.ts`); short, plain copy with no emoji in the interface.
- Check screens against [DESIGN-BAR.md](DESIGN-BAR.md) at 390px and 1280px wide.
- Skip an item that needs something only a person can give (an account, a key, the shop's data), and note in CHANGELOG what it's waiting on.

## A. Make the live demo solid (Phase 0)

1. [ ] **Railway deploy check.** Done when a fresh clone runs `npm ci && npm run build && npm start`, `/healthz` returns `ok`, and `/`, `/anything/else` and `/robots.txt` load. Nothing in the build depends on files outside the repo.
2. [ ] **Demo banner.** A slim, dismissible line at the top of both halves: "Demo with sample data. Nothing is charged." Done when it shows on first visit, stays hidden after dismiss (localStorage, wrapped in try/catch), and passes the design bar.
3. [ ] **Real URLs for the main screens.** Today the shop and back office switch with in-memory state, so a refresh or a shared link always opens the home page. Add hash routes (`#/shop`, `#/shop/singles`, `#/office`, `#/office/today` and so on) without a router library. Done when back/forward work, a refresh keeps the screen, and a link to `#/office/trades` opens Trades.
4. [ ] **Favicon and share image.** Add an SVG favicon (the 412 tag) and a 1200x630 `og:image` built from the existing brand colors, plus `apple-touch-icon`. Done when `index.html` and `seo-head.html` point to them and they're in `public/`.
5. [ ] **Robots for the demo.** The server already sends `noindex` unless `ALLOW_INDEXING=1`. Make `public/robots.txt` match (disallow all) and note in README that it flips when the shop's domain goes live. Done when both agree.
6. [ ] **Load speed.** The build is one large JS chunk. Split the back office from the shop with `React.lazy` so a shopper never downloads back-office code. Done when the shop's first load JS is at least 30% smaller and the crawl test still passes.
7. [ ] **Offline-safe storage.** Every `localStorage` read and write goes through one helper that never throws (private mode, full storage). Done when the app renders with storage blocked; add a test that stubs a throwing `localStorage`.
8. [ ] **Reset the demo.** A clear "Start over with sample data" button in Back office > More that resets after a confirm. Done when it works and the flow test covers it.

## B. Website sales tax and the Lounge label (written up in DOT-UPDATE.md)

9. [ ] **Web orders charge sales tax.** Follow the v24 section of `DOT-UPDATE.md` in `src/Shelf.tsx`: tax line from `taxPreview`, pay `orderTotal(order)`, show it on the terminal and the paid line. Then set `policies.tax.webOrders` to true in `sample.ts` and bump `STORE_KEY`. Dot was assigned this file, so first check whether `Shelf.tsx` already has the tax line and skip what's done. Done when a web order of a taxable box shows 7% and the paid amount matches the order's total in a test.
10. [ ] **"Collectors Club" to "Lounge".** The two labels in `Shelf.tsx` ("Lounge price", "I'm a Lounge member"), plus the "The Shelf · Mt. Lebanon" eyebrow, which should not name a neighborhood until the shop confirms its address. Done when `grep -rn "Collectors Club\|Mt. Lebanon" src` finds nothing outside tests that assert it's gone.

## C. Shop site polish

11. [ ] **Phone pass on every shop page.** At 390px: Home, Sealed, Singles, Drops, Events, Lounge, Sell to us. Done when nothing scrolls sideways, every tap target is at least 44px, and the search is on the first screen of Home.
12. [ ] **Empty and loading states.** Every list (singles filters with no match, sold-out sealed, no events this week) says so in a sentence with one next step. Done when each has a test that renders the empty case.
13. [ ] **Singles case filters.** Filter by game, set, raw or graded, grader and price band; sort by price and newest. Done when filters combine, the count updates, and the URL hash keeps the filter after item 3.
14. [ ] **Card detail drawer.** Big image, set and number, condition or grade and cert, price, market price with its source and date, "Hold for pickup". Done when every single opens one and the market line says where the price came from.
15. [ ] **Sell to us upload, real files.** Test the spreadsheet upload (`src/ledger/cardSheet.ts`) with real exports: a TCGplayer collection CSV, a Collectr export, an Excel file saved from Google Sheets, a file with a header row in row 2. Done when each is read correctly, with a test fixture for each in `src/ledger/fixtures/` (made-up cards only).
16. [ ] **Sell to us: drag and drop on desktop.** The drop zone already takes a drop; confirm the highlight, add a "Download a template" link (CSV with the expected headers). Done when the template round-trips through the reader in a test.
17. [ ] **Events page.** Each event shows date badge, format, entry fee, seats left from the ledger, and an add-to-calendar link (an `.ics` file built in the browser). Done when the `.ics` opens in Apple and Google Calendar with the right time zone (America/New_York).
18. [ ] **Drops page.** Release calendar sorted by date, "Notify me" saves to a want list (sample only, nothing sent). Done when a want list entry shows in the back office for that customer.
19. [ ] **Lounge page.** Perks and price read from `membershipDefaults.ts` with "Sample perks, to be set by the shop" until the shop gives its real ones. Done when no perk or price is hard-coded in the page.
20. [ ] **Accessibility sweep.** Labels on every input, focus rings visible, headings in order, images have alt text, color contrast per DESIGN-BAR item 3. Done when an automated check (add `axe-core` as a dev dependency and run it in the render tests) reports no serious issues on each shop page.
21. [ ] **Reduced motion and no-script.** Foil, ticker and the hand of cards stop with `prefers-reduced-motion`. Done when a test renders with reduced motion and finds no running animation class.

## D. Back office polish

22. [ ] **Split `BackOffice.tsx`.** It's 1,700+ lines. Move each screen into `src/office/` (Today, Counter, Stock, Shows, More, Story, Activity). Done when `BackOffice.tsx` is just navigation and layout, under 300 lines, with no behavior change (flow and crawl tests pass untouched).
23. [ ] **Today screen on a phone.** The first screen shows orders to pull, holds, low stock and today's events with counts. Done when it fits a 390x844 screen without scrolling for the sample shop.
24. [ ] **Counter: scan or search.** A search box that matches name, set, number and barcode, plus a "scan" button that takes a typed or pasted barcode (camera comes later). Done when ringing up three items takes no more than six taps in a flow test.
25. [ ] **Receipts.** A printable receipt view (and a plain-text version for a future text or email) for counter and web orders, showing tax, payment method and store credit used. Done when it prints cleanly on one page from the browser.
26. [ ] **End of day screen.** Expected cash, card total, store credit and gift cards; a field for counted cash; over/short shown plainly. Done when closing the day writes a history line and the sample shop's numbers add up in a test.
27. [ ] **Stock list.** Sort and filter by game, age (oldest first), margin, low stock. Bulk edit price for selected items with a preview before saving. Done when bulk edit is covered by a ledger test and a flow test.
28. [ ] **Reprice list.** From `pricing.ts` and the singles ledger: every single more than 15% below market, with one-tap "match market" and "keep". Done when accepting writes a history line with old and new price.
29. [ ] **Trades screen.** Requests from the website, with the uploaded file name, card list, offer per card and total cash or credit. Accept, counter or decline. Done when a spreadsheet request with 200 cards stays fast and readable (list cut at 40 with "show all").
30. [ ] **Shows (Whatnot).** Hold boxes, record sales, settle, release leftovers. Add a CSV import for a Whatnot sales export (make up a sample file with the columns Whatnot's export documents; mark it sample). Done when importing the sample settles a show in a test.
31. [ ] **Customers.** Search by name or phone, see visits, spend, credit, points, Lounge status, want list and slab wishes on one screen. Done when it renders for every sample customer without errors (crawl test).
32. [ ] **Staff and roles.** Owner, manager and counter see only what their role allows; the PIN screen is clear about who is signed in. Done when a counter PIN can't open money reports in a flow test.
33. [ ] **Ask Depot answers.** Add 10 more plain questions to `askDepot.ts` ("what sold most this week", "what's been sitting over 90 days", "how much credit is out") with tests. Done when each returns figures and a one-line answer.
34. [ ] **History screen.** Filter by type and by staff member, and search. Done when filters work on the sample history.

## E. Code health

35. [ ] **README run check.** Follow README from a fresh clone on a clean machine; fix anything that doesn't work as written. Done when every command in the table runs.
36. [ ] **Lint and format.** Add ESLint (typescript-eslint, react-hooks) and Prettier with the current style (2 spaces, single quotes, 160 columns). Done when `npm run lint` passes and CI runs it. Formatting-only changes go in their own commit.
37. [ ] **Coverage report.** Add `vitest --coverage` as `npm run coverage`. Done when ledger coverage is reported and any ledger file under 80% gets tests.
38. [ ] **Types tighten.** Remove `any` and unchecked casts in `src/ledger/`. Done when `grep -rn ": any\|as any" src/ledger` finds nothing.
39. [ ] **Dependency check.** Done when `npm audit` has no high or critical issues and versions are pinned in `package-lock.json`.
40. [ ] **Browser smoke test.** Add Playwright (dev dependency) with one test per main flow against `npm run build && npm start`: open shop, hold a box, sell to us with a file, open back office, ring a sale, close the day. Done when `npm run e2e` passes locally and in CI (separate job).

## F. Groundwork for the real system (Phase 1), behind the demo

Nothing here goes live or needs a real key. Build it so the demo keeps working with no server.

41. [ ] **API skeleton.** A `server/` folder with a small HTTP API (Node, no framework or a light one like Hono) that serves `dist/` and exposes `GET /api/state` and `POST /api/action` running the same ledger functions. Done when the demo can switch between browser storage and the API with one setting, and tests run the ledger through both.
42. [ ] **Postgres schema.** Tables for items, stock moves, orders, payments, customers, members, events, shows, trades, staff and history, with money in integer cents. Migrations in `server/migrations/`. Done when migrations run against a local Postgres (Docker) from a README command.
43. [ ] **Import from CSV.** Import items with cost and quantity, and customers, from CSV with a preview and error list before saving. Done when a made-up 500-row file imports in a test and bad rows are listed, not dropped silently.
44. [ ] **Server-side staff sign-in.** Staff PIN and role checked on the server, sessions in an HTTP-only cookie. Done when every write endpoint refuses without a valid session in a test.
45. [ ] **Photo upload interface.** An upload function with a local-disk version now and an R2 version later behind the same interface (no R2 keys yet). Done when product photos upload and show in the demo using the local version.
46. [ ] **North adapter interface.** A `payments/north.ts` interface (charge, refund, batch report) with a fake that the demo uses today. No other processor. Done when the counter and web checkout go through the interface and the fake is the only implementation.

## G. Ideas waiting on the shop

Leave these until the shop gives what they need; list questions in CHANGELOG as you find them.

47. [ ] Real membership price, perks and members (from the shop).
48. [ ] Real hours, address, phone and logo.
49. [ ] Their current item export and costs.
50. [ ] Their buy rates by condition and game.
51. [ ] Which staff use which assistant, and staff roles.
