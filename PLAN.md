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
| Vercel | The website and the demo, built from `main` on every merge, with a preview for every branch | Fast pages, preview links for review, no server to run |
| Railway (Phase 1) | The API server and the Postgres database | Simple deploys, the database sits next to the app |
| Cloudflare R2 | Card and product photos | Cheap storage, no fees when shoppers view photos |
| North | Counter terminal, website checkout, reporting | The shop's payments. North only, no other processor |
| Claude API | Reading card photos and the staff assistant | Pay per use |
| Card price source | Market prices for singles | Paid plan with a store license |
| Twilio (later) | Texts to customers who opted in | Pay per text |

Today the demo is a static Vite build on Vercel (`vercel.json`). Phase 1 adds the API and Postgres on Railway; the website on Vercel calls that API. `server.mjs` and `railway.json` stay for that.

## Monthly running costs

Passed to the providers at cost. Estimates are for one shop, a few staff and normal traffic.

| Service | Plan | Price as listed | Estimate |
| --- | --- | --- | --- |
| Vercel | Pro (Hobby is non-commercial only) | $20/month including $20 of usage | $20 |
| Railway (from Phase 1) | Pro | $20/month including $20 of usage | $20 to $40 |
| Cloudflare R2 | Pay as you go | $0.015 per GB a month, first 10 GB free, no download fees | $0 to $2 |
| Pokémon Price Tracker | Business | $99/month; its license page says a storefront showing prices needs Business | $99 |
| Scrydex (option) | Starter or Growth | $29 or $99/month | $29 to $99, store license not checked yet |
| Claude API | Pay per use | Sonnet $2 in / $10 out, Haiku $0.10 / $0.50 per million tokens | $10 to $40 (estimate) |
| Twilio (Phase 6) | Pay per text | $0.0083 per text plus carrier fees, $1.15/month per number, business texting registration | $10 to $30 |
| Domain | Yearly | Not checked | Small |

About $150 to $230 a month in all once the server is running, mostly the price source. Until Phase 1, only Vercel ($20). North processing fees are separate and come out of each sale.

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

## How it works end to end

One ledger holds the whole shop: every item, every lot and its cost, every sale, payment, customer, member, event and show. Every screen, the website and the assistants read and change that one ledger, so a count is never out of date in one place and right in another.

1. **Stock comes in.** Staff scan the boxes or forward the supplier's invoice; the assistant drafts the receiving and staff confirm. Each delivery becomes a lot with its cost per unit.
2. **Cards come in.** A customer uploads a list on Sell to us or walks in. Staff snap each card; Depot identifies it, pulls the market price and offers cash or credit at the shop's buy rates. Accepted cards become singles at known cost and appear on the website.
3. **Prices stay right.** Overnight, Depot refreshes market prices and builds a reprice list of anything more than 15% below market.
4. **It sells, anywhere.** The counter rings up on the North terminal, the website takes payment online for pickup, and Whatnot shows draw from held stock. Each sale takes units from the oldest lot, so profit is real.
5. **Customers come back.** Lounge members are billed monthly on North. Want lists, slab wishes and drops trigger message drafts; staff approve and only opted-in customers get them.
6. **The day closes.** The manager counts the drawer; Depot matches card sales to North's batch and shows over or short.
7. **The owner sees it.** Sales, what the shop kept after cost and fees, stock value and what's sitting, in plain answers from Ask Depot.

Assistants (Dot, Duet, Muse) sit on top of all of this: they can read anything and draft anything, and every action that moves money, moves stock or contacts a customer waits for a staff tap, with a log line saying who approved it.

## Workflows to automate

Each row is a shop job, how it goes when done by hand, and how Depot handles it. The shop's team should correct the "by hand" column to match how they really work. "Assistant" means it happens by text or voice; "Depot" means it runs on its own.

| Workflow | By hand | With Depot | Who does it |
| --- | --- | --- | --- |
| Receiving a delivery | Count boxes, key in each item and cost | Scan or forward the invoice; the draft fills itself; staff confirm | Staff, Assistant |
| Buying a collection | Look up each card by hand, add it up on paper | Snap cards or take the customer's spreadsheet; offers price themselves | Staff |
| Listing singles online | Each card listed one at a time | Every bought card is on the site the moment it's accepted | Depot |
| Repricing | Spot checks when someone notices | Nightly list of underpriced cards, one tap to fix | Depot, Staff |
| Whatnot show prep and settle | Pull boxes, hope the counter doesn't sell them, tally after | Hold boxes for the show, import the sales, leftovers go back | Staff, Depot |
| Web orders | Orders and pickups tracked by message | Paid online, staff pull, customer gets a ready text | Staff, Depot |
| Lounge billing and renewals | Charged and tracked one by one | Monthly charge on North, renewal reminders drafted | Depot, Staff |
| Events | Sign-up sheets, pairings by hand | Seats sold online and at the counter, check-in, pairings, prizes to credit | Staff |
| Want lists and slab wishes | Notes and memory | Match on arrival, draft a first-look message for approval | Depot, Assistant |
| Opening checklist | In someone's head | Assistant reads out the day: orders, holds, renewals, events | Assistant |
| End of day | Count, compare to the processor by hand | Count the drawer; Depot matches North's batch | Manager, Depot |
| Weekly review | Pulled together from reports | Ask Depot: what sold, what's sitting, what to reorder | Owner, Assistant |

The shop's team adds their own rows using the prompts in the shared plan.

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
| 0. Online | Repo, Vercel, domain; the demo live at a real address | 6 to 10 | Repo (done), Vercel account, make the repo private | Domain name, or OK to buy one |
| 1. Real system | Server and Postgres on Railway, staff sign-in, phones as the main device | 40 to 60 | Railway account | Staff list and roles |
| 2. Real stock | Import items, costs, customers; barcode receiving; photo storage | 25 to 35 | | Export from the current system, membership details, hours, address, logo |
| 3. North | Counter terminal, website checkout, Lounge billing, end of day matched to North | 30 to 50 | North merchant setup, terminal, API access | Sign the switch, recent statement |
| 4. Card scanning | Snap a card to identify and price it, live prices | 30 to 40 | Price source plan, Claude API key | How they grade and price singles |
| 5. Assistants | Connect Dot, Duet or Muse with staff approvals | 15 to 25 | | Which staff use which assistant |
| 6. Growth | Website on the domain, Whatnot import, customer texts, sales tax confirmed | 25 to 35 | Twilio account | Accountant confirms tax setup |

About 170 to 255 hours in all.

## For builders

- Domain words and data model: [docs/domain.md](docs/domain.md).
- Architecture decisions: [docs/adr/](docs/adr/) (stack and layout, the ledger boundary, CI gates).
- Who builds what, the mailbox and merge rules: [COLLAB.md](COLLAB.md).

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
