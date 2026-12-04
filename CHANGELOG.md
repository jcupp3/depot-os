# Changelog

## 2026-12-04 (ledger fixes found reviewing Codex PRs, PR claude/bank-empty-import)
- Books: `importBankLines` refuses a bank file with no lines. Before, an empty file replaced the sample bank and left nothing. The rule now holds on the server and in shared mode, not only on the Books screen (PR 21).
- Member discounts are worked out in basis points, so 7.25% of $30.00 is $2.18, not $2.17. Floating point gave 217.4999... (PR 44). Checked against exact rounding for every price up to $100 at five rates.
- `shopMonthRange(day, monthsAgo)` in the ledger: a shop month from midnight on the 1st in Pittsburgh. The tax report screen (PR 33) and the server can share one window.

## 2026-12-04 (startup speed and Magic/One Piece stock, PR claude/sample-speed-games)
- Faster first visit. Building the sample shop copied the whole ledger 425 times. Ledger rules now copy through one helper (`src/ledger/clone.ts`), and only the sample builder runs its rules in place, with one copy at the end. Measured on a phone with CPU slowed 4x, median of 5 fresh visits: home page shown 2.6 s down to 1.1 s; longest freeze 1.9 s down to 0.4 s; total blocking 2.1 s down to 0.5 s. Desktop sample build: 273 ms down to 15 ms. A test builds the sample both ways at two fixed clocks and requires identical results. It caught the assistant's "would this work?" check changing the shop when edited in place, fixed with `forTrial`. Rules outside the builder still never change the state they are given (tested).
- Magic: The Gathering and One Piece in the sample shop: 3 sealed items each (made-up prices and costs) and one raw single each with market prices (Sheoldred, the Apocalypse; Monkey.D.Luffy OP05-119). A new "starter deck" box art shape.
- One list of games and departments (`src/ledger/games.ts`). The counter's Other TCG filter, the Sealed page filter (now "Magic, One Piece and more") and the Stock category picker read it, so a new game is added in one place.
- `STORE_KEY` bumped to v28: browsers with a saved demo start fresh with the new stock.

## 2026-12-03 (Counter recovery and on-demand Drop Desk integration)

- The integrated app shell shows payment details above the terminal actions. On phone and desktop, staff could retry a refusal with the first-visit tour invitation open. A later paid refresh restored the receipt and cleared the cart.
- The first combined build missed the 30% Home JavaScript reduction by 367 bytes. Loading Drop Desk on navigation brought the initial raw JavaScript from 1,049,553 to 718,900 bytes (31.50% smaller), or 296,349 to 221,473 bytes gzipped (25.27% smaller). Home hover and focus did not fetch Drop Desk. Direct links, failed load recovery, browser history and a test-paid pickup worked at 390px and 1280px. The single-file demo also completed the pickup with no external script.
- Twelve focused tests, 506 full tests (17 skipped), type checks, build and lint passed. A fresh Lighthouse 13.7.0 run scored 66 performance on mobile and 70 on desktop. Accessibility and Best Practices scored 100, and SEO scored 63 at both sizes. The performance target of 90 remains open.

## 2026-12-03 (startup stability follow-up; not deployed)
- Stop the first-visit tour invitation from pushing storefront content down. Keep its heading beside the 44px controls so phone prices remain clear; place the invitation in normal flow in the back office so it cannot cover approval actions. Use optional web-font display to avoid late font swaps.
- Built-browser proof passed all six phases at 390px and 1280px: invitation geometry/focus, full tour, shared session gates, featured cards, approval rows, and failed lazy-screen reloads. Preserved two failed intermediate runs: the first card covered prices, and the compact card then covered office actions; both were corrected without relaxing assertions.
- Six fresh layout probes recorded zero shifts. Lighthouse 13.7.0 now reports performance 67 mobile/77 desktop, accessibility 100 and best practices 100, with zero CLS at both widths. The 90 performance goal remains unmet; sample initialization remains a separately profiled backend issue. Staging noindex is unchanged.
- Final source passed the complete pre-commit gate: 494 tests/17 skipped, both typechecks/builds and lint with existing warnings. Rebuilt browser assets match the six-phase proof byte-for-byte. Integration checkpoint only; no deployment of this follow-up yet.

## 2026-12-03 (integrated demo verification; not deployed)
- Combine routed lazy screens, the dismissible tour, measured sticky header and featured-card accessibility in AppShell. Share typed loading/error UI and shorten tour descriptions without changing the stops or actions. Phone assistant requests now use the full row above the two actions.
- Corrected integration passed 494 tests with 17 skipped, both typechecks/builds and lint (existing warnings). Built Edge checks at 390px and 1280px passed delayed loading, shared PIN/session states, all tour targets, keyboard navigation, readable approvals, and both screen-download failure/reload paths. Initial scripts fell from 1,049,553 to 734,632 bytes (30.005% raw; 23.969% gzip).
- Lighthouse 13.7.0 measured performance 54 mobile/77 desktop, accessibility 100 and best practices 100 at both widths. Performance is below the required 90; mobile layout shift was 0.297, with web-font changes identified in the report. SEO remains 63 with intentional staging noindex. These results do not approve production launch. No ledger/server/payment changes.

Newest first. One entry per change that lands on main: date, what changed, and anything someone needs to do (bump `STORE_KEY`, set a Railway variable).

## 2026-12-03 (receipts)
- The counter and order history show full item names beside pre-discount line amounts, with discounts, tax, tips, returns and each tender itemized. A representative split-payment receipt prints on one page on Letter and 80 mm paper. Print and email drafts use the same 40-column receipt text.
## 2026-12-03 (storefront loading)
- The storefront loads the back office and the trade-in spreadsheet screen when someone opens them. The first shop page downloads 30.38% less JavaScript than the same navigation build before this change. Below-fold Home sections defer layout and remain reachable by keyboard. The portable demo keeps its screens in one HTML file.

## 2026-12-03 (screen links)
- Shop and back-office screens have shareable links. Refresh reopens the same screen, and Back and Forward restore the selected tab. Staff can link directly to Trades, a customer, a single card or any of the seven Close and staff tabs.
## 2026-12-03 (customer rows)
- On phones, Everyone gives each customer name and purchase details a full text column, with Lounge membership and stage badges underneath. Tap a row to open the customer profile.
## 2026-12-03 (Sealed checkout tax)
- Replayed the existing web-tax fix onto current main. Sealed pickup shows the ledger tax preview and pays/displays the saved order total, so enabling website tax no longer sends the old pre-tax amount to payment. Typecheck, four checkout regressions, the full New York suite (453 passed, 17 skipped), client/server builds and lint passed. At 390px and 1280px, a $134.98 box plus $9.45 tax paid $144.43 after a decline and retry, and appeared in the pickup queue; no outgoing writes or page errors.
- Sample web-tax policy and shared server checkout remain separate owner work; no payment configuration, keys or real charges changed.
## 2026-12-03 (single-card checkout)
- Closing an unpaid single-card checkout returns its card to the case. If cancellation fails, the shopper can retry. Paid pickup orders stay reserved. The drawer keeps keyboard focus inside, returns it to the card or case heading on close, and gives each control a target of at least 44 px.
## 2026-12-03 (History search and paging)

- History can search by text and filter by staff. The demo searches its entire local history. On the shared ledger, the filters cover loaded pages, and Show older brings more changes into the search.
- Retrying an older page keeps the entries already loaded. A delayed response from an earlier ledger version no longer replaces the current page or its status. Phone rows give the description a full line above the time and staff name.
## 2026-12-03 (On hand stock report)

- On hand reads quantities and weighted average cost from the ledger’s stock report. Searching or changing categories reuses the report for the current ledger.
- The screen test and built-browser checks at 390px and 1280px verified five available, two held and three reserved at an average cost of $32.40. Receiving two units at $42 brought available stock to seven and average cost to $34.00. Search, name order, category filters and the item drawer all passed. Viewing left the ledger unchanged.
- Both typechecks, the client and server builds and lint passed. The New York test suite passed 450 tests with 17 skipped.
## 2026-12-03 (box preview and reduced motion)

- Turning on reduced motion stops the box preview at its current angle. It stays still if the preference is turned off again. Arrow keys, touch dragging and mouse dragging still rotate the box.
- Five screen tests cover preference changes, manual controls, timer and listener cleanup, and browsers without a media query API. In the built app the preview stopped on frame 15 at 390px and frame 5 at 1280px. Both stayed still through a preference reversal, and fresh reduced-motion visits stayed on frame 1 until manual input.
- Both typechecks, client and server builds and lint passed. The New York suite passed 454 tests with 17 skipped.
## 2026-12-03 (Home event date badges)

- Home event badges grow to fit the month label, day and weekday as visitors enlarge text. Built-browser checks at 390px and 1280px verified all three labels at 100%, 150% and 200% text size. At 390px with 200% text the page as a whole still measured 397px wide.
## 2026-12-03 (Home member prices)
- The spotlight and Best sellers read the advertised plan discount from the ledger. Previously a $30.00 box at 7.25% could show a member price one cent below the ledger price.
## 2026-12-03 (Home Visit hours at enlarged text)

- The Visit hours table lets the today label wrap below the weekday. At 390px and 200% text this removes 7px of horizontal overflow.
- Browser checks at 390px and 1280px covered all seven day and time pairs and the visible, accessible today label at 100%, 150% and 200% text.

## 2026-12-03 (times on the shop's clock)
- The Tax screen selects report months using Pittsburgh midnight, including daylight-saving changes, so another device timezone cannot move late-evening sales into a different month. Tax calculation and policy rules are unchanged.
- Event times, order times, dates and the pickup line now show Pittsburgh time on any device. Before, a visitor or a laptop set to another zone saw Thursday's 6 PM Lorcana night as 11:00 PM, and the pickup line could say the shop was open when it wasn't.
- `shopClock` in `src/ledger/shopTime.ts`. Other screens that still read the device clock are BACKLOG 70.
- In Drops, opening a pickup reservation moves the keyboard to its controls. Closing an unpaid reservation releases the box. If the release fails, the reservation stays open for another try. Pressing Reserve one twice creates one hold.
- Lounge check-ins reset at Pittsburgh midnight. Planned Whatnot shows stay on the Events page through the end of their shop day.
- Lounge check-ins reset at Pittsburgh midnight. Planned Whatnot shows stay on the Events page through the end of their shop day.
- In-store event cards show the full Pittsburgh date, time and format. Add to calendar downloads the scheduled start so guests can save it in their own calendars.
- Home keeps a scheduled Whatnot show visible through its Pittsburgh date. Event badges and the highlighted day in Visit us use Pittsburgh time on any device. Dates printed on release calendars stay as entered. On a UTC device, phone and desktop checks covered the last second of the shop day and midnight in winter and summer.

## 2026-12-03 (shop days everywhere)
- Every rule that asks "which day is it" now uses the shop's day in Pittsburgh, not the UTC date. Before, from 7 pm (8 pm in summer) to midnight Depot thought it was already tomorrow: a Lounge member who checked in at 6 pm could check in again at 8, Ask Depot's "today" ran 7 pm to 7 pm, and renewals, tonight's events, drop dates and the assistant's day all flipped early.
- Ask Depot's periods start at the shop's midnight, daylight saving included.

## 2026-12-03 (high-end case on the site)
- Singles and slabs on the site opens with **The showcase**: the three priciest cards at $250 and up, shown larger, with the slab's cert number on the card. They aren't repeated in the grid under it. A new **$250 and up** filter shows the whole high end.
- A slab's details show its grader and cert number. Once the case shows the shop's real slabs, PSA slabs link to PSA's own cert lookup so a buyer can check it before paying. Demo slabs say sample number and have no link, since their numbers are made up.

## 2026-12-03 (hot list for singles and slabs)
- Singles, In the case, opens with a **Hot list**: cards moving up or cooling (recent sold prices against the weeks before, from the comps on file), raw near-mint cards in stock where a PSA 10 clears the raw price and the fee by $75 or more, and what customers asked for, grouped by card, marked In stock when something on hand fills it. Each row opens the item. The list says where its prices came from; in the demo that's Sample prices, with a few made-up price moves so it has something to show.
- `hotList` in `src/ledger/hotList.ts`. Read only: no new writes.

## 2026-12-03 (Books bank imports)

- Owners can open the bank file picker by keyboard, review every imported line, and sort transactions on a phone with each amount beside its description. Counter staff and signed-out tills do not see the Books balances or accountant exports.
- The demo reports added, duplicate and skipped rows. A connected shop labels the file preview while the server saves the import. Sample bank files are available in the demo.

## 2026-12-03 (North settlement and Whatnot import on screen)
- North and Whatnot file pickers work from the keyboard and show which file is being read. Replacing or cancelling a file removes its old actions immediately; a late read cannot replace the current preview. Switching Whatnot shows clears that show's file so an export cannot be submitted to a different show.
- Books gets a **North settlement** panel: load the report from North's portal and each shop day shows balanced to the penny, or the exact sales and refunds that differ. One button fills in card fees Depot doesn't know yet. In the demo, Try a sample report builds one from the demo's own test sales (marked as a sample; never offered on the shop's real books).
- A Whatnot show's Record sales step gets **Load Whatnot orders**: the order export comes in at once from the show's held stock, with cancelled orders, repeats and unreadable rows listed first.
- `sampleNorthReport` in `src/ledger/reconcile.ts`.
- `docs/GAPS.md`: each app the shop pays for, job by job, marked done, partly done or not done by Depot; what Depot replaces today and the monthly saving; the ten things that still separate Depot from software the shop can run on; how Lightspeed, Shopify, Clover, CollX and TCGplayer compare; and paid data sources with prices.
- For the accountant: a **Balance sheet** file (what the shop owns, owes and is worth on the last day of the month, with a check line that assets equal liabilities plus equity).

## 2026-12-03 (browser tests)
- Playwright 1.63.0 (`npm run e2e`): checkout at the counter on North test, trade-in from Sell to us, Lounge join with the first month paid, and the close-of-day count to even, plus the same close at 8 pm Eastern with the clock fixed, so the shop's day is checked where the UTC date has already turned over. Each runs at 1280px and on a Pixel 7, against the built server, and checks the saved ledger, not just the screen.
- CI gains an `e2e` job (report uploaded on failure). Vitest now skips `e2e/`.
- Fix the evening test found: after 7 pm the demo's sample shop showed today as already closed, because the sample counted days in UTC. It now counts the shop's days.

## 2026-12-03 (CSV import and the Square move)
- Close and staff gets a **Bring records over** tab: three steps (items and stock, customers, gift card balances), each with where to find the file in Square, an example file to download, and a preview listing every row it can't read before anything is saved.
- Gift card balances import (`previewGiftCards`, `importGiftCards`): each card keeps its Square number so it still scans at the counter. Empty and turned-off cards are left out and listed. A matching email or phone links the card to a customer already in Depot.
- Books fix: stock brought in by an import was booked as a bill owed to the supplier. It is now opening stock against Opening balances, and gift cards carried over book the same way, so the accountant sees opening entries and no fake bills. A test imports items, customers and gift cards and checks every books check stays green.
- `docs/SQUARE-CUTOVER.md`: the plan for the day the shop stops ringing sales in Square.
- BACKLOG 43: `src/ledger/importCsv.ts` previews and imports items and customers from CSV, all or nothing, with every bad row listed by number.
  - Items: SKU, name and price, plus optional barcode, category, cost, quantity, vendor and card fields for singles and slabs. A new SKU becomes an item with an opening lot at its cost; a known SKU gets a new lot and keeps its price. Stock without a cost is refused, so profit stays right.
  - Customers: name or first and last, phone, email, carried-over store credit (a balance, not a sale), member flag, and consent only where the file says yes, recorded with the file it came from. Duplicate phones and emails are listed, whether earlier in the file or already in Depot.
  - A made-up 500-row file imports in a test in well under a second, in one pass.
- In Bring records over, choosing another CSV or cancelling clears the previous preview. Staff can use a keyboard to choose a file and can import only the file they just reviewed.

## 2026-12-03 (Whatnot import and North reconcile)
- BACKLOG 30: `src/ledger/whatnot.ts` reads a Whatnot order export into a preview (orders, totals, estimated payout, skipped cancelled rows, problems by row number, warnings when more sold than was held), then imports it all or nothing: one paid Whatnot order per Whatnot order, from the show's held stock. A repeat import does nothing. A SKU that doesn't match is a problem, never a guess by name. Made-up sample file in `src/ledger/fixtures/`.
- BACKLOG 54 (sample data only, waiting on a real North report): `src/ledger/reconcile.ts` matches every North card payment and refund in a shop day to North's settlement by transaction id, gift cards by amount. It reports balanced or names each transaction found on one side only or with a different amount. Also reads North's report (all rows or nothing) and fills each sale's card fee from it.
- `src/ledger/csv.ts`: a CSV reader that handles quoted line breaks, and money to exact cents without floats, for every import.
- Fix: the day close and same-day void now use the shop's day (America/New_York) instead of the UTC date. Before, a card sale after 7 pm (8 pm in summer) counted on the next day's close. New `src/ledger/shopTime.ts`.
- Import checks from Codex's review: an impossible date (Feb 30) or a time that never happened (the skipped spring-forward hour) is a bad row; in the repeated fall-back hour the earlier time is taken. A blank Whatnot sold price is a bad row, not a $0 sale. A North batch id that shows up on two business days is a bad row, so the file can't balance under the wrong day. Generated `dist-server/` and `test-results/` are no longer in git.

## 2026-12-03 (history, backups, receipts)
- Close and staff gets a History tab. On the shop's server it lists every saved change from the command journal, newest first, with who was signed in, and pages back as far as the shop has been open; nothing there can be edited. The owner or a manager sees it. In the demo it shows this browser's log.
- Daily backups: migration `0002_backups.sql`. The server copies the whole ledger when the newest copy is a day old (checked hourly and at start) and keeps the latest 30. The owner lists, takes and downloads them in History, and downloads the ledger as it stands now. New `GET /api/audit`, `GET /api/export`, `GET|POST /api/backups`, `GET /api/backups/:id`. Downloads never include PIN hashes.
- Receipts: `receiptFor` and `receiptText` in `src/ledger/receipt.ts` (40 columns, fits an 80mm receipt printer). After a counter sale the receipt shows with Print receipt and Email receipt; every paid order under Orders has a Receipt button. Email receipt opens the staff member's own email app with the receipt filled in; Depot sends nothing. Test sales and unpaid orders are marked so nobody takes them for a paid receipt. Address and phone stay as "coming soon" until the shop confirms them.
- Railway: nothing new to set. Backups start on their own once Postgres is added.

## 2026-12-03 (shared ledger)
- With a database on the server, the back office runs on one shared ledger (ADR-0010). Staff sign in with their PIN (checked on the server); every change a screen makes is recorded and saved on the server as `ledger.apply`, with the server's own permission checks; other devices pick up changes within four seconds. A change another device beat to the server is refused and the screen reloads.
- The counter's card button becomes "Charge on North" on the shared ledger: the server charges through the payments adapter, then records the payment. Card money can't be recorded by hand there.
- Top bar shows who is signed in, a saving note and Sign out. The Till panel signs out on the server.
- New `GET /api/head` (the ledger version, staff only). New command `ledger.apply`. `scripts/ledger-writes.mjs` generates `src/ledger/recorded.ts`.
- Server review fixes from PR 2: a retried payment looks up its stored answer before any charge, a paid order takes no more money, a voided charge is never reused, keys replayed with another input or by another person are refused, the Lounge retry answers with the finished join, clerks can't sell held boxes or ring up with no tax, changed PINs survive restarts, the CLI refuses a PIN already in use, the client refuses a state missing what the screens read, and the shows read table counts units still set aside.
- `src/Shelf.tsx` imports the ledger through its index; its lint exception is gone.
- Railway: unchanged until Postgres is added (to-jeff).

## 2026-12-03 (server)
- New `server/` (ADR-0008): Hono app with `/healthz`, `/readyz`, `/api/health`, `/api/openapi.json` (generated from the contract), `/api/session` (staff PIN sign-in), `/api/state` and `POST /api/commands/:name`. Serves the built site with the same headers and `noindex` rule as the old `server.mjs`, which is removed.
- Postgres (ADR-0006): numbered migrations with checksums and an advisory lock; `0001_init.sql` has the ledger snapshot with its genesis, the command journal, the full log, staff PINs (scrypt) and sessions, and read tables for items, lots, sales, sale lines, payments, trade-ins, customers, members, events, shows, payouts and day closes. Every command is one transaction; idempotency keys make retries safe; replaying the journal from genesis equals the snapshot (tested).
- Payments adapter (ADR-0007): `FakePayments` (default) and a `NorthPayments` stub that refuses to run outside the sandbox. Card results come from the adapter, never the browser. A charge that can't be recorded is voided.
- Staff sign-in on the server: scrypt PINs, HttpOnly SameSite=Strict session cookie, a cap on wrong PINs. Shoppers may only send `trade.request` and `lounge.join`; managers or the owner close the day.
- `src/api/client.ts`: the one typed API client, checking every response against the contract. `src/store.ts` gains `dispatch(command)`.
- `src/ledger`: `staff.add` command (server only), `order.pay` takes `expectRestCents` so a charge always matches what is recorded, `finishJoin` records the real transaction id.
- Lint: the server can't import UI; screens can't call `fetch` or import server code; the API client can't import UI.
- CI: a `db` job runs the Postgres tests on `postgres:16`; the `check` job also starts the built server and checks `/healthz`, `/robots.txt` and the SPA fallback. `railway.json` runs migrations before each deploy and starts `dist-server/main.js`.
- `public/robots.txt` now disallows all, matching the server's `noindex` (BACKLOG 5). `docker-compose.yml` for a local Postgres.
- Railway: no new variables needed for the demo. To turn on the API, add Postgres and set `DATABASE_URL` and `SEED=sample` (asked in `to-jeff.md`).

## 2026-12-03 (books)
- Books (back office, Staff, Books). A double-entry journal built from what already happened in Depot: sales, returns, deliveries and supplier bills, buys for cash or credit, collections, grading, counts, gift cards, layaway, consignment, store credit and the drawer close. Cost of goods comes from each item's recorded cost. Chart of accounts in QuickBooks style.
- Bank lines: load the checking account's CSV (signed Amount, or money in and out columns, PNC-style Withdrawals and Deposits). North deposits that equal a day's card sales less fees to the cent, and supplier payments that equal a bill, sort themselves. Everything else is two taps, and a sorted payee is remembered. Unsorted lines sit in "Bank lines not sorted yet" so checking always equals the bank.
- Twelve checks tie the books to the shop's own records: debits equal credits, inventory equals stock at cost, grading, case splits, sales tax, store credit, gift cards, layaway, consignors, North on the way, checking and unsorted lines. The sample shop passes all of them.
- Profit and loss by month, bills paid from the drawer or by the owner, month close (locks that month's bills; flags any month whose profit changes after it closed), and downloads for the accountant: journal in QuickBooks Online's import layout (daily or every entry), P&L, trial balance and chart of accounts.
- Sample bank file, every line marked SAMPLE, with a sample opening balance. Loading the real file replaces the sample lines.
- Ledger: `books.ts`. New optional `books` and `creditLog` on the ledger: every store credit change is now logged with its kind so credit can tie out. No `STORE_KEY` bump. New permission `keep_books` (owner by default).
- Fix: the sample shop's "today so far" sales landed in the future in the first minutes after midnight, which failed the sealed-deal tests on main.
- Not yet: Lounge renewals move the date but don't ring up the dues (BACKLOG 61). Real numbers need the shop's bank CSV, opening balance and the accountant's chart (to-jeff).

## 2026-12-03 (architecture)
- ADR-0004 target architecture and folder layout (layers: ledger, contract, API client, UI, server; one import direction). ADR-0005 shared zod contract. ADR-0006 Postgres with command journal, snapshot and read tables. ADR-0007 payments adapter, North test mode only. ADR-0008 server runtime (Node 22, Hono, pg, Vite SSR build). ADR-0009 quality gates and the proofs we accept. ADR-0001's "Next" section is superseded by 0004.
- `docs/domain.md` finalised: every core entity with its interface, schema and read table; lifecycles; commands per workflow; reconciliation checks.
- New `src/contract/` (zod 4.6.7): entity schemas locked to `src/ledger/types.ts` by compile-time tests, client command inputs (strict; no card results or clock from a browser), payments adapter types, API types. The whole sample shop parses against the schemas in a test.
- New `src/ledger/commands.ts`: `runCommand(state, { name, input }, { at, by })`, the one entry point for writes, used by both the browser and the server. New `src/ledger/payouts.ts`: every payout (consignor, buy lot, card buy, event prize) as one derived list.
- Lint: the ledger may not import zod or the contract; the contract may not import UI, API client or server code.

## 2026-12-03
- Customer CRM, built from the patterns in Signature Vitality OS (code only, none of its data). Back office, Customers now opens on Today: who to reach out to and why, stage counts and automations ready to look over. Everyone gains stage and tag filters, search by phone, email, handle or tag, possible duplicates with merge, and the stage rules. Messages gains Saved lists (with a CSV of consented people only), Email look and Results. New Automations tab: welcome, win-back, store credit, birthday and renewal sequences that only draft; staff approve each batch. Customer card gains profile (how they found us, birthday, handles, referrer), tags, pinned notes and a full timeline.
- Ledger: `stages.ts` and `crm.ts`, sample data in `crmSample.ts`. New optional fields on `Customer` and an optional `crm` block on the ledger, so saved data still loads; no `STORE_KEY` bump. Consent changes are now logged with how and when. Lists skip bounced emails. Merging customers keeps the stricter consent.
- Nothing sends. Real email or texts need a provider and Jeff's yes.
- Sealed sports deal finder (Singles, Deal finder, Sealed sports). Hobby box and case listings priced per box with shipping, against the lower of the shelf price and the last 30 days of sales, with profit per box, the most to pay, and the shop's own distributor cost (received batches first, then open orders; nothing guessed). Flags resealed risk (wording, price far under sales, new or low-feedback sellers, no wrap photo) and overstock from the shop's own sell speed. Restock tab ranks sports boxes by sell speed and suggests preorders for upcoming releases from the closest line sold. Walk-in tab works out cash and credit offers (sample rates, capped at distributor cost, lower when overstocked). Assistant action `find_sealed_deals` (read only). Listings, sold prices and release news are sample data until an eBay feed is connected.

## 2026-12-02 (later)
- Two-agent setup: COLLAB.md (Codex owns screens, Claude Code owns ledger, server, data and tests), mailbox in `docs/mailbox/`, claims in `docs/CLAIMS.md`, start prompts in `docs/prompts/`.
- ADRs in `docs/adr/` (stack and layout, ledger boundary, CI gates) and a domain glossary in `docs/domain.md`.
- Ledger boundary: new `src/ledger/index.ts`; UI imports the ledger only through it. `siteCheck` moved from `src/office/` to `src/ledger/`. A ledger helper named `useGift` renamed `spendGift` (it isn't a React hook).
- Lint: oxlint 1.94.0 pinned, `npm run lint` and `npm run check`, lint added to CI. 16 warnings to clear (BACKLOG 36).
- BACKLOG items tagged by lane; added items 47 and 48. PLAN.md gains how it works end to end and the workflows to automate.

## 2026-12-02
- First push to GitHub. Demo v29 as shown to Card Depot 412.
- Added `server.mjs` (serves `dist/` with no dependencies, `/healthz`, keeps the demo out of search engines unless `ALLOW_INDEXING=1`), `railway.json`, `npm start`, and a CI workflow (typecheck, tests, build).
- Added PLAN.md and BACKLOG.md. Pitch brief moved to `docs/`.

## 2026-12-03 (staging release evening sample correction)

- Use Pittsburgh calendar days for sample release news and incoming deliveries, matching the catalog and preventing duplicate Drop Desk calendar entries after 7 PM in winter. Added winter, summer and daylight-saving boundary regression cases. Refresh the demo storage key so previously saved sample dates do not mask the correction. No money rules or real data changed.
- Release validation: 14 focused tests and 510 full tests passed (17 database-dependent tests skipped locally); type checks, production build and lint passed. No test deadlines or assertions were relaxed.

## 2026-12-04 (receipt review correction)
- Align screen item amounts with the printed slip and pre-discount subtotal. A two-item line at 12 dollars each now shows 24 dollars, followed by one 3-dollar discount, instead of showing 21 dollars above a 24-dollar subtotal. Keep the ledger, print text and email payload unchanged; clarify the discount annotation and use the same minus sign as reports. Remove the unused old receipt-text style.
- Validation on current main: 602 tests passed (17 database-dependent skips), typecheck, build and lint passed. Phone/desktop receipt flows passed at 390/1280, including taxed test-paid web pickup; Letter and 80 mm PDFs each kept the canonical slip on one page. The first run exposed Windows line-ending comparison and a loaded-host timing failure; canonical source line endings and audited test-process scheduling resolved both without test changes.
