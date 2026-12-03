# Depot OS: what it replaces, what it doesn't yet, and what's left

Written Dec 3, 2026 from the code on main. Prices are list prices from each vendor's page or a dated review on the day written; the shop's own bills decide the real savings. "Done" means it works in Depot today on sample data and is covered by tests. Nothing is live at the shop yet: no real card charges, emails or texts until the owner says go.

## 1. The paid apps, job by job

The shop is on Square today. This assumes the usual Square retail stack plus QuickBooks and an email tool; confirm against the shop's statements (to-jeff).

### Square for Retail Plus ($89 a month per location, 2.5% + 10¢ in person)

| Job | Depot | Notes |
| --- | --- | --- |
| Ring up by scan or search | Done | Counter screen, barcode wedge |
| Take card payments | Partly | Goes through a North adapter; the real North connection needs North's keys |
| Cash drawer, float, day close, over/short | Done | Shop days in Pittsburgh time |
| Receipts, print and email | Done | Email opens the staff member's own mail app; sending needs an email service |
| Returns and refunds | Done | Back to card, credit or cash |
| Gift cards | Done | Old Square cards keep working after import |
| Store credit, layaway, consignment | Done | |
| Sales tax | Done | Tax report and tax on the books |
| Inventory, cost per unit, receiving, counts | Done | Case splits, oldest stock, low stock |
| Staff logins, roles, who did what | Done | Server PINs, roles, full history |
| Reports | Done | Sales, inventory, profit by day and month |
| Offline mode when the internet drops | Not done | Square keeps ringing offline; Depot needs a connection |
| Card reader hardware | Not done | North supplies the readers |

### Square Online (free; $29 a month for a custom domain)

| Job | Depot | Notes |
| --- | --- | --- |
| Storefront with live stock | Done | The Shelf, one count with the counter and shows |
| Pay online, pick up in store | Partly | Checkout runs on North test mode |
| Singles and slabs case | Done | |
| High-end showcase, $250 and up filter, cert check | Done | PSA certs link to PSA's lookup once the slabs are real |
| Photos of the exact slab, front and back | Not done | Needs photo storage; the site draws a card picture today |
| Offers on high-end cards | Not done | |
| Events, Lounge sign-up, Sell to us | Done | |
| Shipping labels | Not done | Needs a label service |
| Real catalog from the server | Not done | The shop site still reads sample data in the browser (BACKLOG 63) |

### Square Marketing ($15 a month and up) or Mailchimp Standard ($20 a month at 500 contacts)

| Job | Depot | Notes |
| --- | --- | --- |
| Customer list with consent | Done | Consent records where it came from, imports included |
| Segments (game, member, slipping, VIP) | Done | |
| Campaigns with staff approval | Done | Drafts, approve, quiet hours |
| Event invites, drop and want-list alerts | Done | Drafted from the ledger |
| Actually sending email | Not done | Needs an email service and the owner's go |
| Texts | Not done | Needs Twilio, business texting registration and the owner's go |

### Square Loyalty ($45 a month and up)

| Job | Depot | Notes |
| --- | --- | --- |
| Points, rewards, store credit | Done | |
| Paid membership (the Lounge) | Partly | Dates move but monthly dues aren't rung up yet (BACKLOG 61) |

### CRM (follow-ups)

| Job | Depot | Notes |
| --- | --- | --- |
| Customer profile, timeline, notes | Done | |
| Stages worked out from what people do | Done | New, regular, VIP, slipping |
| Slab buyer wants, first look when one comes in | Done | |
| Hot list: movers, grading picks, what customers ask for | Done | Built from comps on file; market-wide movers need a price feed |
| Follow-up reminders on a schedule | Partly | Shown on Today; nothing sends on its own |

### QuickBooks Online Essentials ($85 a month)

| Job | Depot | Notes |
| --- | --- | --- |
| Double-entry books from every sale, buy, return | Done | Debits equal credits, checked on every screen load |
| Cost of goods sold at true cost | Done | Lots, grading costs, case splits |
| Profit and loss, balance sheet, trial balance | Done | CSV files for the accountant |
| Sales tax owed vs paid | Done | |
| Bank file import, North deposits matched to the penny | Done | Plus North's settlement matched per transaction |
| Bills from suppliers and grading | Done | |
| Month close and lock | Done | Changes after close are flagged |
| Opening balances from Square | Done | Stock, credit and gift cards book as opening balances |
| Accountant sign-off | Not done | The accountant needs to look at a month of Depot's books |
| Payroll, 1099s, invoices to business customers | Not done | Keep the payroll service; QuickBooks Simple Start ($38) if the accountant wants it |

## 2. Replaced now, and what it saves

| App | List price a month | Can Depot replace it today? |
| --- | --- | --- |
| Square for Retail Plus | $89 | Yes, once North is live and the database is on |
| Square Online domain | $29 | Yes, once the shop site reads the real catalog (BACKLOG 63) |
| Square Loyalty | $45 | Yes, once Lounge dues ring up (BACKLOG 61) |
| Square Marketing or Mailchimp | $15 to $20 | Not yet: needs an email service |
| QuickBooks Online Essentials | $85 | Yes, if the accountant accepts the exports; else drop to Simple Start ($38) |
| **Total** | **about $263 to $268** | |

Depot's own running cost for the same jobs is Railway at $20 to $40 a month. The price source ($99 a month) and the Claude assistant ($10 to $40) are new abilities, not replacements; see section 5. Card fees: Square in person is 2.5% + 10¢; North's rate depends on the shop's quote.

## 3. What still separates Depot from software a shop can run on

Ranked by what would hurt most on day one.

1. **North for real.** The adapter and test mode work; live charges, refunds and settlement need North's keys and a readers check.
2. **The database on.** Postgres on Railway with daily backups is built; it needs adding in Railway (to-jeff).
3. **Email and texts out.** Campaigns, receipts and alerts are drafted but can't leave Depot. Needs an email service and Twilio, and the owner's go.
4. **The shop site on the real catalog** (BACKLOG 63).
5. **Lounge dues and card money on the shared ledger** (BACKLOG 61, 62).
6. **Real files from the shop.** Square, North and Whatnot exports to check every column name. Today's imports are built on made-up files.
7. **Offline counter.** If the internet drops, the counter stops.
8. **Restore from a backup in one press.** Today it's a database job.
9. **Accountant review** of one closed month.
10. **The shop's address, phone and hours.** Placeholders until the shop confirms them.
11. **Photos of each slab and high-end single.** High-end buyers want the exact card, front and back.

## 4. Card shop software, and what each would build if starting over

| Tool | Price | Strong at | What it would do better starting over with unlimited coding |
| --- | --- | --- | --- |
| BinderPOS (TCGplayer) | $100 to $150 a month plus Shopify | Marketplace sync, buylist | Drop the Shopify dependency and keep one stock ledger; true cost per single |
| SortSwift | Free to $499 a month | Scanning, auto-pricing, 10 marketplaces | Books and tax inside, not exported; slab buyer wants tied to stock |
| Storepass | $99 a month plus 2% of sales | Buylist, price automation | Flat price; the counter, shows and books on the same records |
| TCGplayer Pro | 2.5% on shipped online sales | Site and kiosk for TCGplayer sellers | Shop-owned customer list and consent; Whatnot as a channel |
| Mascot | $990 to $3,990 a year plus about 1% | Listing to eBay, Whatnot, TikTok; slab search | Counter, grading and books on the same stock; a settle-to-cost show report |
| Card Dealer Pro | $9 to $59 a month | AI scanning and listing | Scanning that lands in the shop's own stock at cost |
| Grade Flow Tracker | $14.99 a month, Shopify only | PSA submission status | Grading cost and margin per slab, every grader, slab drops into stock |

What Depot does that none of these showed: one count across the counter, the site and Whatnot shows; a show settled to true profit; grading cost carried into the slab; slab buyers getting first look; and books an accountant can take without retyping.

## 5. Paid data sources (none signed up for)

| Source | What it gives | Price a month |
| --- | --- | --- |
| PSA cert lookup | Slab grade and card from the cert number | Free with a PSA account |
| Pokémon Price Tracker | Raw and graded prices, store license on Business | $9.99 or $99 |
| Scrydex | Prices for several games | $29, $99 or $399 |
| JustTCG | TCG prices by condition | about $19 or $49 |
| PriceCharting | Raw and graded prices, many games | $49 |
| Card Ladder, Market Movers | Sales history and trends | $9.99 to $49.99, no API |
| TCGplayer API, eBay Insights | | Closed to new users |

The hot list on Singles reads the comps Depot holds. In the demo those are sample prices; with one of these sources it covers every card the shop prices, and with Card Ladder-style history it could flag cards the shop has never stocked.

## 6. What we need from the shop

- Square item library, customer list and gift card export (practice copies, sent outside the repo).
- The last three months of Square, QuickBooks and email tool bills, to put real numbers in section 2.
- North account, readers and the first settlement report.
- One Whatnot order export.
- Address, phone and hours.
- The accountant's name, to review one month of Depot's books.
