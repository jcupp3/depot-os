# Depot OS backlog

The ordered work list for the live demo and the build toward the real system. Work top to bottom. Each item says what "done" looks like. The full plan is in [PLAN.md](PLAN.md).

## How to work this list

- Two agents work this list at once. Each item is marked with its lane: **(Codex)** for the screens and site, **(Claude)** for the ledger, server, data and tests. Roles, the mailbox, claims and merge rules are in [COLLAB.md](COLLAB.md). Claim an item in [docs/CLAIMS.md](docs/CLAIMS.md) before you start it.
- Work on your lane's branch (`codex/<topic>` or `claude/<topic>`). `main` is what Railway serves, so keep it deployable.
- Before every commit: `npm run typecheck`, `TZ=America/New_York npm test`, `npm run build`. All green, every time. Don't skip, delete or loosen a test to get green; fix the code, or fix a test only when the test itself is wrong and say why in the commit.
- Add a line to [CHANGELOG.md](CHANGELOG.md) for each item you finish, and tick it here (`[x]`).
- If you change sample data or the shape of saved state, bump `STORE_KEY` in `src/store.ts` so old browsers start fresh.
- Ground rules from the plan hold for every item: payments are North only (no other processor, not even as an option); nothing live, no real card charges, no real texts or emails; no API keys or real customer data in the repo; address and phone stay placeholders (`src/shop/storeInfo.ts`); short, plain copy with no emoji in the interface.
- Check screens against [DESIGN-BAR.md](DESIGN-BAR.md) at 390px and 1280px wide.
- Skip an item that needs something only a person can give (an account, a key, the shop's data), and note in CHANGELOG what it's waiting on.

## A. Make the live demo solid (Phase 0)

1. [x] **(Claude)** **Railway deploy check.** Done when a fresh clone runs `npm ci && npm run build && npm start`, `/healthz` returns `ok`, and `/`, `/anything/else` and `/robots.txt` load. Nothing in the build depends on files outside the repo.
2. [ ] **(Codex)** **Demo banner.** A slim, dismissible line at the top of both halves: "Demo with sample data. Nothing is charged." Done when it shows on first visit, stays hidden after dismiss (localStorage, wrapped in try/catch), and passes the design bar.
3. [x] **(Codex)** **Real URLs for the main screens.** Today the shop and back office switch with in-memory state, so a refresh or a shared link always opens the home page. Add hash routes (`#/shop`, `#/shop/singles`, `#/office`, `#/office/today` and so on) without a router library. Done when back/forward work, a refresh keeps the screen, and a link to `#/office/trades` opens Trades.
4. [ ] **(Codex)** **Favicon and share image.** Add an SVG favicon (the 412 tag) and a 1200x630 `og:image` built from the existing brand colors, plus `apple-touch-icon`. Done when `index.html` and `seo-head.html` point to them and they're in `public/`.
5. [x] **(Claude)** **Robots for the demo.** The server already sends `noindex` unless `ALLOW_INDEXING=1`. Make `public/robots.txt` match (disallow all) and note in README that it flips when the shop's domain goes live. Done when both agree.
6. [x] **(Codex)** **Load speed.** The build is one large JS chunk. Split the back office from the shop with `React.lazy` so a shopper never downloads back-office code. Done when the shop's first load JS is at least 30% smaller and the crawl test still passes.
7. [ ] **(Claude)** **Offline-safe storage.** Every `localStorage` read and write goes through one helper that never throws (private mode, full storage). Done when the app renders with storage blocked; add a test that stubs a throwing `localStorage`.
8. [ ] **(Codex)** **Reset the demo.** A clear "Start over with sample data" button in Back office > More that resets after a confirm. Done when it works and the flow test covers it.

## B. Website sales tax and the Lounge label (written up in DOT-UPDATE.md)

9. [ ] **(Codex)** **Web orders charge sales tax.** Follow the v24 section of `DOT-UPDATE.md` in `src/Shelf.tsx`: tax line from `taxPreview`, pay `orderTotal(order)`, show it on the terminal and the paid line. Then set `policies.tax.webOrders` to true in `sample.ts` and bump `STORE_KEY`. Dot was assigned this file, so first check whether `Shelf.tsx` already has the tax line and skip what's done. Done when a web order of a taxable box shows 7% and the paid amount matches the order's total in a test.
    - [x] Item 9 UI follow-up: Sealed tax preview and saved payment/confirmation totals validated on current main in `codex/web-tax`; required gates and taxed pickup decline/retry passed at 390px and 1280px. Item 9 remains open for the owner-controlled sample policy/store key; shared server checkout remains separate work.
10. [ ] **(Codex)** **"Collectors Club" to "Lounge".** The two labels in `Shelf.tsx` ("Lounge price", "I'm a Lounge member"), plus the "The Shelf · Mt. Lebanon" eyebrow, which should not name a neighborhood until the shop confirms its address. Done when `grep -rn "Collectors Club\|Mt. Lebanon" src` finds nothing outside tests that assert it's gone.

## C. Shop site polish

11. [ ] **(Codex)** **Phone pass on every shop page.** At 390px: Home, Sealed, Singles, Drops, Events, Lounge, Sell to us. Done when nothing scrolls sideways, every tap target is at least 44px, and the search is on the first screen of Home.
    - [x] Home event badges display the full month label, day and weekday at 390px and 1280px with text at 100%, 150% and 200%.
    - [x] Visit hours fit the phone at 200% text, including the weekday, today label and all seven day and time pairs. Verified at 390px and 1280px.
12. [ ] **(Codex)** **Empty and loading states.** Every list (singles filters with no match, sold-out sealed, no events this week) says so in a sentence with one next step. Done when each has a test that renders the empty case.
13. [ ] **(Codex)** **Singles case filters.** Filter by game, set, raw or graded, grader and price band; sort by price and newest. Done when filters combine, the count updates, and the URL hash keeps the filter after item 3.
14. [ ] **(Codex)** **Card detail drawer.** Big image, set and number, condition or grade and cert, price, market price with its source and date, "Hold for pickup". Done when every single opens one and the market line says where the price came from.
    - [x] Closing the drawer during unpaid checkout returns the single to the case. Keyboard users can cancel with Escape and resume browsing from the card.
15. [ ] **(Claude)** **Sell to us upload, real files.** Test the spreadsheet upload (`src/ledger/cardSheet.ts`) with real exports: a TCGplayer collection CSV, a Collectr export, an Excel file saved from Google Sheets, a file with a header row in row 2. Done when each is read correctly, with a test fixture for each in `src/ledger/fixtures/` (made-up cards only).
16. [ ] **(Codex)** **Sell to us: drag and drop on desktop.** The drop zone already takes a drop; confirm the highlight, add a "Download a template" link (CSV with the expected headers). Done when the template round-trips through the reader in a test.
17. [ ] **(Codex)** **Events page.** Each event shows date badge, format, entry fee, seats left from the ledger, and an add-to-calendar link (an `.ics` file built in the browser). Done when the `.ics` opens in Apple and Google Calendar with the right time zone (America/New_York).
    - [x] Show the full Pittsburgh date and format. Phone and desktop keyboard downloads preserve the winter and summer start times in an independent calendar reader. Direct Apple and Google Calendar imports still need a check.
18. [ ] **(Codex)** **Drops page.** Release calendar sorted by date, "Notify me" saves to a want list (sample only, nothing sent). Done when a want list entry shows in the back office for that customer.
19. [ ] **(Codex)** **Lounge page.** Perks and price read from `membershipDefaults.ts` with "Sample perks, to be set by the shop" until the shop gives its real ones. Done when no perk or price is hard-coded in the page.
    - [x] Check that Home advertises the first active plan on the current spotlight and Best sellers prices, including fractional discounts.
20. [ ] **(Codex)** **Accessibility sweep.** Labels on every input, focus rings visible, headings in order, images have alt text, color contrast per DESIGN-BAR item 3. Done when an automated check (add `axe-core` as a dev dependency and run it in the render tests) reports no serious issues on each shop page.
    - [x] The Drops pickup dialog keeps keyboard focus, releases unpaid stock on dismissal and offers a retry if cancellation fails. Verified at 390px and 1280px.
21. [ ] **(Codex)** **Reduced motion and no-script.** Foil, ticker and the hand of cards stop with `prefers-reduced-motion`. Done when a test renders with reduced motion and finds no running animation class.
   - [x] Turning on reduced motion stops an active box preview at its current angle. Turning the preference back off keeps that angle until someone rotates the box with the arrows or by dragging it. Verified at 390px and 1280px.

## D. Back office polish

22. [ ] **(Codex)** **Split `BackOffice.tsx`.** It's 1,700+ lines. Move each screen into `src/office/` (Today, Counter, Stock, Shows, More, Story, Activity). Done when `BackOffice.tsx` is just navigation and layout, under 300 lines, with no behavior change (flow and crawl tests pass untouched).
23. [ ] **(Codex)** **Today screen on a phone.** The first screen shows orders to pull, holds, low stock and today's events with counts. Done when it fits a 390x844 screen without scrolling for the sample shop.
24. [ ] **(Codex)** **Counter: scan or search.** A search box that matches name, set, number and barcode, plus a "scan" button that takes a typed or pasted barcode (camera comes later). Done when ringing up three items takes no more than six taps in a flow test.
25. [x] **(Codex)** **Receipts.** A printable receipt view (and a plain-text version for a future text or email) for counter and web orders, showing tax, payment method and store credit used. Done when it prints cleanly on one page from the browser.
    - Verified a representative split-payment receipt with a return on one Letter page and one 80 mm page. Long item names wrap on screen. The print and email versions keep their 40-column format.
- [x] **(Codex)** Integrated Counter recovery and notice placement with the first-visit tour invitation. Verified Drop Desk loads on navigation on phone and desktop and works in the portable demo.
26. [ ] **(Claude)** **End of day screen.** Expected cash, card total, store credit and gift cards; a field for counted cash; over/short shown plainly. Done when closing the day writes a history line and the sample shop's numbers add up in a test.
27. [ ] **(Codex)** **Stock list.** Sort and filter by game, age (oldest first), margin, low stock. Bulk edit price for selected items with a preview before saving. Done when bulk edit is covered by a ledger test and a flow test.
   - [x] Read On hand quantities and weighted average cost from the stock ledger report. Verify order holds, show reservations, and the updated cost after receiving more stock.
28. [ ] **(Claude)** **Reprice list.** From `pricing.ts` and the singles ledger: every single more than 15% below market, with one-tap "match market" and "keep". Done when accepting writes a history line with old and new price.
29. [ ] **(Codex)** **Trades screen.** Requests from the website, with the uploaded file name, card list, offer per card and total cash or credit. Accept, counter or decline. Done when a spreadsheet request with 200 cards stays fast and readable (list cut at 40 with "show all").
30. [x] **(Claude)** **Shows (Whatnot).** Hold boxes, record sales, settle, release leftovers. Add a CSV import for a Whatnot sales export (make up a sample file with the columns Whatnot's export documents; mark it sample). Done when importing the sample settles a show in a test.
    - [x] **(Codex)** North and Whatnot report pickers support keyboard selection and cancellation; late or replaced files cannot expose stale actions, and changing shows clears the old export.
31. [ ] **(Codex)** **Customers.** Search by name or phone, see visits, spend, credit, points, Lounge status, want list and slab wishes on one screen. Done when it renders for every sample customer without errors (crawl test).
    - [x] Everyone rows place membership and stage below the customer details on phones. All 11 sample profiles opened at phone and desktop widths.
32. [ ] **(Claude)** **Staff and roles.** Owner, manager and counter see only what their role allows; the PIN screen is clear about who is signed in. Done when a counter PIN can't open money reports in a flow test.
33. [ ] **(Claude)** **Ask Depot answers.** Add 10 more plain questions to `askDepot.ts` ("what sold most this week", "what's been sitting over 90 days", "how much credit is out") with tests. Done when each returns figures and a one-line answer.
34. [ ] **(Codex)** **History screen.** Filter by type and by staff member, and search. Done when filters work on the sample history.
    - [x] **Text search, staff filtering and phone rows.** Search the full local log or loaded journal pages. Retry an older page without losing newer entries. Action-type filtering remains open pending a shared type for local and server changes.

## E. Code health

35. [ ] **(Claude)** **README run check.** Follow README from a fresh clone on a clean machine; fix anything that doesn't work as written. Done when every command in the table runs.
36. [ ] **(Claude)** **Clear lint warnings.** Lint (oxlint, `npm run lint`) runs in CI with the ledger boundary as errors. It starts with 16 warnings: render-time `Date` calls, a ref read during render, components made inside `Shelf.tsx`'s render, and missing hook dependencies. Fix them (ask Codex in the mailbox for the screen files), then change the lint script to `--deny-warnings`. Done when lint passes with zero warnings and the flag is on.
37. [ ] **(Claude)** **Coverage report.** Add `vitest --coverage` as `npm run coverage`. Done when ledger coverage is reported and any ledger file under 80% gets tests.
38. [ ] **(Claude)** **Types tighten.** Remove `any` and unchecked casts in `src/ledger/`. Done when `grep -rn ": any\|as any" src/ledger` finds nothing.
39. [ ] **(Claude)** **Dependency check.** Done when `npm audit` has no high or critical issues and versions are pinned in `package-lock.json`.
40. [ ] **(Claude)** **Browser smoke test.** (Checkout, trade-in typed list, Lounge join and close the day landed 2026-12-02 with a CI job; still to add: hold a box, sell to us with a file.) Add Playwright (dev dependency) with one test per main flow against `npm run build && npm start`: open shop, hold a box, sell to us with a file, open back office, ring a sale, close the day. Done when `npm run e2e` passes locally and in CI (separate job).

## F. Groundwork for the real system (Phase 1), behind the demo

Nothing here goes live or needs a real key. Build it so the demo keeps working with no server.

41. [x] **(Claude)** **API skeleton.** (Server, command API and typed client landed 2026-12-02; the back office switches to the shared ledger whenever the server has a database, ADR-0010, 2026-12-03.) A `server/` folder with a small HTTP API (Node, no framework or a light one like Hono) that serves `dist/` and exposes `GET /api/state` and `POST /api/action` running the same ledger functions. Done when the demo can switch between browser storage and the API with one setting, and tests run the ledger through both.
42. [x] **(Claude)** **Postgres schema.** Tables for items, stock moves, orders, payments, customers, members, events, shows, trades, staff and history, with money in integer cents. Migrations in `server/migrations/`. Done when migrations run against a local Postgres (Docker) from a README command.
43. [x] **(Claude)** **Import from CSV.** Import items with cost and quantity, and customers, from CSV with a preview and error list before saving. Done when a made-up 500-row file imports in a test and bad rows are listed, not dropped silently.
    - [x] **(Codex)** Staff can choose a file by keyboard. Replacing or cancelling the file clears its preview, including while it is still being read.
44. [x] **(Claude)** **Server-side staff sign-in.** Staff PIN and role checked on the server, sessions in an HTTP-only cookie. Done when every write endpoint refuses without a valid session in a test. (The two shopper commands, trade-in and Lounge join, are open by design.)
45. [ ] **(Claude)** **Photo upload interface.** An upload function with a local-disk version now and an R2 version later behind the same interface (no R2 keys yet). Done when product photos upload and show in the demo using the local version.
46. [ ] **(Claude)** **North adapter interface.** (Interface and fake landed on the server 2026-12-02; still to do: the demo counter and web checkout go through it once screens use `dispatch`.) A `payments/north.ts` interface (charge, refund, batch report) with a fake that the demo uses today. No other processor. Done when the counter and web checkout go through the interface and the fake is the only implementation.

47. [ ] **(Claude)** **Clock as an argument.** Rules in `showDesk`, `askDepot`, `dealFinder`, `customers`, `siteCheck` and `reports` read `Date.now()` or `new Date()`. Pass the time in instead (ADR-0002). Done when `grep -rnE "Date\.now\(\)|new Date\(\)" src/ledger` finds only sample builders and tests.
48. [ ] **(Claude)** **Catalog into the ledger.** Move the sample catalog data from `src/catalog.ts` under `src/ledger/` and leave card-art helpers in the UI. Done when nothing in `src/ledger/` imports from outside it.
71. [x] **(Claude)** **Customer CRM.** (Was numbered 54 by mistake, a second 54.) Stages worked out from what people do (new, regular, VIP, slipping, lapsed), a daily follow-up list, notes, tags, a timeline per customer, saved lists, automations that wait for staff approval, email look, results and duplicate merge. Nothing sends. Done when every piece renders on the sample shop and an empty one, with ledger tests for the rules.

60. [x] **(Claude)** **Books.** Double-entry books from the ledger, bank CSV import with to-the-cent North and bill matching, P&L, month close and accountant exports, with checks that tie every balance to the shop's records. Done when the sample shop passes every check and a one-cent-off deposit is caught in a test.
    - [x] **(Codex)** **Books bank import screen.** Verified keyboard file selection, access to rows after the first 60, and owner access to balances and exports at 390px and 1280px. A shared shop offers real-file import and labels the file preview while the server saves.
61. [ ] **(Claude)** **Lounge dues rung up.** `renew` and `enroll` move dates but record no payment, so dues never reach sales or the books. Ring dues up as an order on a non-stock dues item. Done when a renewal paid on North shows in the day close and the books.

## H. Proof against real records (Claude, added 2026-12-02 by ADR-0009)

Each needs a real file from Jeff (asked in `docs/mailbox/to-jeff.md`). Until then, build against made-up files in the same columns, marked sample.

54. [ ] **(Claude)** **North settlement reconcile.** (Matching and the Books panel landed 2026-12-03; waiting on a real North report for the column names.) Read a North settlement report into `Settlement` (`src/contract/payments.ts`) and compare it to `daySheet` per business day: gross, count and fees. Done when a test per report file shows a match to the penny, and a mismatch names the transactions on one side only.
55. [ ] **(Claude)** **Square history import.** Import Square's item sales and transactions exports as orders (channel counter, `externalId` from Square) through commands, with a preview and an error list. Done when imported days give the same gross, tax, discounts and refunds as Square's sales summary, per day, in a test.
56. [ ] **(Claude)** **Square item and stock import.** (Import screen, item, customer and gift card imports, and the cutover checklist landed 2026-12-03; waiting on the shop's real export to check the column names.) The shop's Square item library and stock counts become items and opening lots. Done when item count and stock value match the export.
57. [ ] **(Claude)** **Whatnot order export import.** Real column names from the shop's export (replaces the made-up file in item 30). Done when a show settles and its payout matches Whatnot's.
58. [ ] **(Claude and Codex)** **Timed workflow script.** A written script for the five core workflows (sell, buy a collection, list a slab, run a Whatnot show, close the day), with a Playwright version that times each. Done when a staff member finishes all five without help and the times are logged in `docs/`.
59. [ ] **(Codex)** **Screens move to commands.** Replace `run(state => fn(state, ...))` with `dispatch({ name, input })` from `src/store.ts`, one screen per PR, starting with the counter, buy desk, shows, Lounge join and end of day (ADR-0004). Done when no screen in those five calls a ledger write function directly.

## G. Ideas waiting on the shop

Leave these until the shop gives what they need; list questions in CHANGELOG as you find them.

49. [ ] **(Jeff and the shop)** Real membership price, perks and members (from the shop).
50. [ ] **(Jeff and the shop)** Real hours, address, phone and logo.
51. [ ] **(Jeff and the shop)** Their current item export and costs.
52. [ ] **(Jeff and the shop)** Their buy rates by condition and game.
53. [ ] **(Jeff and the shop)** Which staff use which assistant, and staff roles.
62. [ ] **(Claude)** **Card money on the shared ledger.** Layaway payments, gift cards sold on card, card refunds and event fees by card are refused on the shared ledger (ADR-0010) until each has a server command that charges or refunds through North. Done when each works on the shared ledger with the fake processor and the books tie out.
63. [ ] **(Claude)** **Public catalog API.** The shop site still shows sample data in the browser when the back office is shared. Add a public read of the catalog, events and drops (no customers) and route web orders, wants and trade-ins through server commands. Done when a web order placed on a phone appears at the counter.
64. [x] **(Claude)** **Audit log, backups and receipts.** An owner screen listing who changed what from the command journal, a nightly snapshot kept in Postgres with a download, and a printable receipt with an email draft (nothing sent). Done when each has a test and works on staging.
65. [x] **(Claude)** **Shop days everywhere.** (Done 2026-12-03: check-ins, renewals, events, Ask Depot periods, the assistant, drops and reports use the shop's day; tests at 8 pm Eastern and across the November clock change.) Many rules still take a day as `iso.slice(0, 10)`, which is the UTC date: check-ins, renewals, events, Ask Depot, the assistant's day. Use `shopDay` from `src/ledger/shopTime.ts`. The day close and same-day void are already fixed. Done when `grep -rn "slice(0, 10)" src/ledger` finds only sample builders and date-only fields, and a test checks an 8 pm visit counts on its own day.
66. [ ] **(Claude)** **Gift cards keep their North id and fee.** A gift card sold on a card has no transaction id or fee in the ledger, so reconciliation matches it by amount and its fee has nowhere to go. Done when `GiftCard` keeps both and reconciliation matches it by id.
67. [x] **(Claude)** **Square gift card balances and the cutover plan.** Gift card balances import keeping each card's old number; opening stock, carried credit and carried gift cards book against Opening balances, not as bills or sales; Close and staff gets a Bring records over tab; `docs/SQUARE-CUTOVER.md` is the day-by-day plan.
68. [x] **(Claude)** **Hot list on Singles.** Above In the case: cards whose sold prices moved 10% or more over two weeks, raw near-mint cards in stock worth grading, and what customers asked the shop to find, grouped by card with stock that would fill them. Built from comps on file and the shop's own lists; market-wide movers wait on a paid price feed (`docs/GAPS.md`).
69. [x] **(Claude)** **High-end case on the site.** Singles and slabs opens with The showcase (the three priciest cards at $250 and up, shown big and left out of the grid), a $250 and up filter, and each slab's cert in its details with a link to PSA's own cert lookup once the case shows real slabs (demo slabs say sample number). Still to come: real front and back photos of each slab, and offers on high-end cards.
70. [ ] **(Codex)** **Every screen on the shop's clock.** `fmtDate`, `fmtTime`, `fmtClock` and `pickupLine` show Pittsburgh time on any device (Claude, 2026-12-03). Move the other 18 places that read the viewer's clock (`toLocaleDateString`, `getHours` and the like in BackOffice, BuyDesk, Tax, Trades, Polish, SellCards, storeInfo) to those helpers or `timeZone: SHOP_TZ`. Done when a test with `TZ=UTC` shows the same times as New York.
    - [x] **Public Lounge and Events.** Lounge members can check in once each Pittsburgh day, and the Events page lists planned Whatnot shows through their shop date.
    - [x] **Tax report month.** Current and earlier report windows use Pittsburgh midnight, including both daylight-saving transitions and year rollover.
    - [x] Verify the Home show list, event date badges and Visit us hours on a UTC device before and after Pittsburgh midnight in winter and summer.

- [ ] **(Codex)** **Integrated demo proof.** Verify PR10/14/15/18/9 together at phone and desktop widths: routed lazy screens, tour targets clear of measured header, shared session gates, featured-card names and prices, navigation/reload, initial payload and Lighthouse. Isolated codex/demo-integration passed all six browser phases at 390/1280 after correcting invitation overlap; raw initial payload remains over 30% smaller. Not merged. Latest Lighthouse performance67/77 misses90, with accessibility100, best practices100 and layout shift0 at both widths. Final pre-commit gate passed 494 tests/17 skipped, typechecks/builds and lint with existing warnings; this item remains open until performance and integration are complete.

- [x] Staging release: align sample release and incoming dates with the Pittsburgh catalog calendar, including evening and daylight-saving regression coverage.
