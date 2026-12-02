# Depot OS build plan

What we're building for Card Depot 412, how it runs, what it costs each month, and the order we build it in. Prices were checked Dec 2, 2026. The same plan lives as a shared doc for the shop's team; this copy is for anyone working in the code.

Read with [BACKLOG.md](BACKLOG.md) (the ordered work list) and [README.md](README.md) (how to run it).

## Where it makes the shop money

- **Lower card fees:** the switch to North is priced against the shop's current statement.
- **Singles sell online, not just in the case:** a card bought at the counter is photographed, priced and listed in one step, so the website shows every single the shop owns.
- **Better buys:** trade-in offers come from market prices and the shop's own buy rates. Customers can upload a spreadsheet of their collection before they walk in.
- **No underpriced cards:** prices refresh nightly, and Depot flags any card more than 15% below market.
- **No oversold boxes:** boxes held for a Whatnot show can't be sold at the counter or online, and leftovers go back on the shelf after the show.
- **Recurring money:** Lounge memberships bill monthly, and points and store credit bring people back.
- **Repeat visits:** want lists, drop alerts and event invites text the right people, only those who opted in, after staff approve.
- **Staff time back:** counts, end of day, receiving and reorders are a few taps, or a text to an assistant.

## Stack

| Piece | What runs there | Why |
| --- | --- | --- |
| GitHub (this private repo) | All the code | One home; every change is tracked |
| Railway | The app server and the Postgres database | One bill, simple deploys, the database sits next to the app |
| Website | Served by the same Railway app at first; Vercel later only if needed | Saves a second bill until there's a reason |
| Cloudflare R2 | Card and product photos | Cheap storage, no fees when shoppers view photos |
| North | Counter terminal, website checkout, reporting | The shop's payments. North only, no other processor |
| Claude API | Reading card photos and the staff assistant | Pay per use |
| Card price source | Market prices for singles | Paid plan with a store license |
| Twilio (later) | Texts to customers who opted in | Pay per text |

Today the demo is a static Vite build served by `server.mjs` on Railway (see `railway.json`). Phase 1 adds the API and Postgres to the same Railway project.

## Monthly running costs

Passed to the providers at cost. Estimates are for one shop, a few staff and normal traffic.

| Service | Plan | Price as listed | Estimate |
| --- | --- | --- | --- |
| Railway | Pro | $20/month including $20 of usage | $20 to $40 |
| Cloudflare R2 | Pay as you go | $0.015 per GB a month, first 10 GB free, no download fees | $0 to $2 |
| Pokémon Price Tracker | Business | $99/month; its license page says a storefront showing prices needs Business | $99 |
| Scrydex (option) | Starter or Growth | $29 or $99/month | $29 to $99, store license not checked yet |
| Claude API | Pay per use | Sonnet $2 in / $10 out, Haiku $0.10 / $0.50 per million tokens | $10 to $40 (estimate) |
| Twilio (Phase 6) | Pay per text | $0.0083 per text plus carrier fees, $1.15/month per number, business texting registration | $10 to $30 |
| Vercel | Only if used | $20/month | $0 now |
| Domain | Yearly | Not checked | Small |

About $130 to $210 a month in all, mostly the price source. North processing fees are separate and come out of each sale.

## Features by area

- **Counter:** ring up by scan or search, charge on North, store credit, gift cards, layaway, returns, sales tax, staff PINs.
- **Stock:** receive by barcode, split cases into boxes, cost per unit, low stock, oldest stock, daily spot counts, seal checks on returns.
- **Singles and slabs:** snap a card to identify and price it, slab cert lookup, nightly price refresh, reprice list, consignment, grading submissions.
- **Buying:** trade-in requests from the website (typed or spreadsheet upload), offers from market prices and buy rates, bulk rates, cash or credit.
- **Website:** live stock counts, pay online and pick up, singles case, drops and restocks, events, Lounge, Sell to us.
- **Shows:** hold stock for Whatnot, record sales, settle, release leftovers.
- **Customers and the Lounge:** members, monthly billing on North, points, credit, renewals, check-ins, slab wish lists.
- **Events:** seats sold online and at the counter, check-in, pairings, prizes as store credit.
- **Drops:** incoming orders, release calendar, restock reports, want-list alerts.
- **Owner view:** sales, what the shop kept after cost and fees, stock value, end of day matched to North, Ask Depot in plain questions.
- **Assistants:** Dot, Duet or Muse can read and draft anything; money, stock and customer messages wait for a staff tap (`src/ledger/assist.ts`).

## Daily processes

| When | Who | What |
| --- | --- | --- |
| Opening | Assistant | Reads out the day: orders to pull, low stock, renewals, events, show holds |
| All day | Counter | Sales on the North terminal take stock off by themselves |
| Delivery | Staff | Scan boxes in, or forward the invoice and the assistant drafts the receiving |
| Buying cards | Staff | Snap each card, accept the offer, pay cash or credit; the card is listed online |
| Web orders | Staff | Pull, mark ready (customer gets a text), hand over |
| Show day | Staff | Hold boxes for Whatnot; after the show, record sales and release leftovers |
| Overnight | Depot | Refresh prices, build the reprice list, flag low stock |
| Close | Manager | Count the drawer, match against North's batch, close the day |
| Weekly | Owner | Ask Depot: what sold, what's sitting, what to reorder |

## Build phases

Hours are rough and include testing.

| Phase | What | Hours | Needs from Jeff | Needs from the shop |
| --- | --- | --- | --- | --- |
| 0. Online | Repo, Railway, domain; the demo live at a real address | 6 to 10 | Repo (done), Railway account | Domain name, or OK to buy one |
| 1. Real system | Server, Postgres, staff sign-in, phones as the main device | 40 to 60 | | Staff list and roles |
| 2. Real stock | Import items, costs, customers; barcode receiving; photo storage | 25 to 35 | | Export from the current system, membership details, hours, address, logo |
| 3. North | Counter terminal, website checkout, Lounge billing, end of day matched to North | 30 to 50 | North merchant setup, terminal, API access | Sign the switch, recent statement |
| 4. Card scanning | Snap a card to identify and price it, live prices | 30 to 40 | Price source plan, Claude API key | How they grade and price singles |
| 5. Assistants | Connect Dot, Duet or Muse with staff approvals | 15 to 25 | | Which staff use which assistant |
| 6. Growth | Website on the domain, Whatnot import, customer texts, sales tax confirmed | 25 to 35 | Twilio account | Accountant confirms tax setup |

About 170 to 255 hours in all.

## How Phase 1 should be built

- The ledger in `src/ledger/` is already pure functions over a `ShopState`. Move it server-side as is: each API call loads state (or the rows it needs), runs the same function, saves the result and the history line in one transaction.
- Keep the browser and server on the same ledger code so the tests keep covering both.
- Money stays integer cents. Every change keeps writing a history line with who and when.
- Staff PINs and roles are checked on the server, never only in the browser.
- No real keys in the repo. Railway variables hold them. `.env*` is git-ignored.

## Ground rules

- Payments are North only. Don't add or suggest any other processor.
- Nothing goes live, charges a card, or contacts a customer without the owner's say. North stays in test mode until Phase 3 is signed off.
- No real customer data in the repo or in sample files.
- Address and phone stay placeholders until the shop confirms them.
- Copy stays short and plain. No hype words, no emoji in the interface.
